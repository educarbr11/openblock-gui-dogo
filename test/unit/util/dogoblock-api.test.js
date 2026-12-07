import {
    getMyProfile,
    getProjectDetails,
    isApiUnavailableError,
    listProjects,
    listPublicProjects,
    login,
    logout,
    register,
    setAuthSessionChangeHandler,
    uploadProjectCover
} from '../../../src/lib/dogoblock-api';
import {getApiHost} from '../../../src/lib/dogoblock-api-config';
import {readAuthSession, writeAuthSession} from '../../../src/lib/auth-session';

const response = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body === null ? '' : JSON.stringify(body))
});

describe('Dogoblock API authentication', () => {
    beforeEach(() => {
        const values = {};
        Object.defineProperty(window, 'localStorage', {
            configurable: true,
            value: {
                clear: () => Object.keys(values).forEach(key => delete values[key]),
                getItem: key => {
                    if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
                    return null;
                },
                removeItem: key => delete values[key],
                setItem: (key, value) => {
                    values[key] = String(value);
                }
            }
        });
        window.localStorage.clear();
        setAuthSessionChangeHandler(null);
        global.fetch = jest.fn();
    });

    afterEach(() => {
        delete global.fetch;
    });

    test('explains a WebKit network failure in projects, login and registration', () => {
        const credentials = {email: 'test@example.com', password: 'sample-password'};
        const session = {accessToken: 'access', user: {id: 'user-1'}};
        writeAuthSession(session);
        global.fetch.mockImplementation(() => Promise.reject(new TypeError('Load failed')));

        return Promise.all([
            listPublicProjects(),
            login(credentials),
            register({...credentials, name: 'Test', username: 'test'})
        ].map(request => request.then(() => {
            throw new Error('Expected the network request to fail');
        }, error => {
            expect(error.message).toContain('Confira sua conexão e tente novamente.');
            expect(isApiUnavailableError(error)).toBe(true);
        }))).then(() => expect(readAuthSession()).toEqual(session));
    });

    test('keeps the server validation message and status for a rejected registration', () => {
        const message = 'E-mail já cadastrado';
        global.fetch.mockImplementation(() => Promise.resolve(response(409, {message})));

        return register({email: 'test@example.com'}).then(() => {
            throw new Error('Expected the registration to be rejected');
        }, error => {
            expect(error.message).toBe(message);
            expect(error.status).toBe(409);
            expect(isApiUnavailableError(error)).toBe(false);
            expect(readAuthSession()).toBe(null);
        });
    });

    test('renews an expired session and retries the original request', () => {
        const user = {id: 'user-1', name: 'Dogo'};
        writeAuthSession({accessToken: 'expired', refreshToken: 'r'.repeat(96), user});
        const onSessionChange = jest.fn();
        setAuthSessionChangeHandler(onSessionChange);

        global.fetch.mockImplementation((url, options) => {
            if (url.endsWith('/auth/refresh')) {
                return Promise.resolve(response(200, {
                    accessToken: 'renewed',
                    refreshToken: 'n'.repeat(96),
                    user
                }));
            }
            if (options.headers.Authorization === 'Bearer expired') {
                return Promise.resolve(response(401, {message: 'Unauthorized'}));
            }
            return Promise.resolve(response(200, {id: 'profile-1'}));
        });

        return getMyProfile().then(profile => {
            expect(profile).toEqual({id: 'profile-1'});
            expect(readAuthSession().accessToken).toBe('renewed');
            expect(onSessionChange).toHaveBeenCalledWith(expect.objectContaining({accessToken: 'renewed'}));
            expect(global.fetch).toHaveBeenCalledTimes(3);
        });
    });

    test('shares one refresh request between concurrent protected requests', () => {
        const user = {id: 'user-1', name: 'Dogo'};
        writeAuthSession({accessToken: 'expired', refreshToken: 'r'.repeat(96), user});
        let refreshCalls = 0;

        global.fetch.mockImplementation((url, options) => {
            if (url.endsWith('/auth/refresh')) {
                refreshCalls += 1;
                return Promise.resolve(response(200, {
                    accessToken: 'renewed',
                    refreshToken: 'n'.repeat(96),
                    user
                }));
            }
            if (options.headers.Authorization === 'Bearer expired') {
                return Promise.resolve(response(401, {message: 'Unauthorized'}));
            }
            return Promise.resolve(response(200, []));
        });

        return Promise.all([getMyProfile(), listProjects()]).then(() => {
            expect(refreshCalls).toBe(1);
        });
    });

    test('keeps the session after a network error renewing it and allows a later retry', () => {
        const session = {accessToken: 'expired', refreshToken: 'r'.repeat(96), user: {id: 'user-1'}};
        writeAuthSession(session);
        const renewed = {...session, accessToken: 'renewed'};
        const onSessionChange = jest.fn();
        setAuthSessionChangeHandler(onSessionChange);
        global.fetch.mockImplementationOnce(() => Promise.resolve(response(401, {message: 'Unauthorized'})))
            .mockImplementationOnce(() => Promise.reject(new TypeError('Load failed')))
            .mockImplementationOnce(() => Promise.resolve(response(401, {message: 'Unauthorized'})))
            .mockImplementationOnce(() => Promise.resolve(response(200, renewed)))
            .mockImplementationOnce(() => Promise.resolve(response(200, {id: 'profile-1'})));

        return getMyProfile()
            .then(() => {
                throw new Error('Expected the refresh to fail');
            }, error => {
                expect(error.message).toContain('Confira sua conexão');
                expect(readAuthSession()).toEqual(session);
                expect(onSessionChange).not.toHaveBeenCalled();
                return getMyProfile();
            })
            .then(profile => {
                expect(profile).toEqual({id: 'profile-1'});
                expect(readAuthSession()).toEqual(renewed);
            });
    });

    test('keeps the session after a server error renewing it', () => {
        const session = {accessToken: 'expired', refreshToken: 'r'.repeat(96), user: {id: 'user-1'}};
        writeAuthSession(session);
        global.fetch.mockImplementationOnce(() => Promise.resolve(response(401, {message: 'Unauthorized'})))
            .mockImplementationOnce(() => Promise.resolve(response(503, {message: 'Service unavailable'})));

        return getMyProfile().then(() => {
            throw new Error('Expected the refresh to fail');
        }, error => {
            expect(error.status).toBe(503);
            expect(readAuthSession()).toEqual(session);
        });
    });

    test('clears the session when the API rejects its refresh token', () => {
        writeAuthSession({accessToken: 'expired', refreshToken: 'r'.repeat(96), user: {id: 'user-1'}});
        const onSessionChange = jest.fn();
        setAuthSessionChangeHandler(onSessionChange);
        global.fetch.mockImplementation(() => Promise.resolve(response(401, {message: 'Unauthorized'})));

        return getMyProfile().then(() => {
            throw new Error('Expected the refresh to fail');
        }, error => {
            expect(error.status).toBe(401);
            expect(readAuthSession()).toBe(null);
            expect(onSessionChange).toHaveBeenCalledWith(null);
        });
    });

    test('clears a legacy session when it cannot be renewed', () => {
        writeAuthSession({accessToken: 'expired', user: {id: 'user-1'}});
        const onSessionChange = jest.fn();
        setAuthSessionChangeHandler(onSessionChange);
        global.fetch.mockImplementation(() => Promise.resolve(response(401, {message: 'Unauthorized'})));

        return getMyProfile()
            .then(() => Promise.reject(new Error('Expected request to fail')))
            .catch(error => {
                expect(error.status).toBe(401);
                expect(readAuthSession()).toBe(null);
                expect(onSessionChange).toHaveBeenCalledWith(null);
            });
    });

    test('clears local state before the logout request finishes', () => {
        writeAuthSession({
            accessToken: 'access',
            refreshToken: 'r'.repeat(96),
            user: {id: 'user-1'}
        });
        global.fetch.mockImplementation(() => Promise.resolve(response(200, {message: 'Sessao encerrada'})));

        const request = logout();
        expect(readAuthSession()).toBe(null);

        return request.then(() => {
            expect(global.fetch.mock.calls[0][0]).toMatch(/\/auth\/logout$/);
        });
    });

    test('uses the API host for legacy cover URLs in project details', () => {
        global.fetch.mockImplementation(() => Promise.resolve(response(200, {
            id: 'project-1',
            thumbnailUrl: 'http://localhost:3000/project-covers/project-1.png?v=123'
        })));

        return getProjectDetails('project-1').then(project => {
            expect(project.thumbnailUrl).toBe(`${getApiHost()}/project-covers/project-1.png?v=123`);
        });
    });

    test('normalizes cover URLs returned after upload and in project lists', () => {
        global.fetch.mockImplementation(() => Promise.resolve(response(200, [{
            id: 'project-1',
            thumbnailUrl: '/project-covers/project-1.png?v=123'
        }, {
            id: 'project-2',
            thumbnailUrl: 'https://images.example.com/cover.png'
        }])));

        return listPublicProjects().then(projects => {
            expect(projects[0].thumbnailUrl).toBe(`${getApiHost()}/project-covers/project-1.png?v=123`);
            expect(projects[1].thumbnailUrl).toBe('https://images.example.com/cover.png');
            global.fetch.mockImplementation(() => Promise.resolve(response(200, {
                id: 'project-1',
                thumbnailUrl: 'http://localhost:3000/project-covers/project-1.png?v=124'
            })));
            return uploadProjectCover('project-1', new File(['image'], 'cover.png', {type: 'image/png'}));
        })
            .then(project => {
                expect(project.thumbnailUrl).toBe(`${getApiHost()}/project-covers/project-1.png?v=124`);
            });
    });
});
