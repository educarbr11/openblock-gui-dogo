/* eslint-env jest */
import React from 'react';
import {mount} from 'enzyme';

import RegistrationOnboarding from '../../../src/playground/registration/registration-onboarding.jsx';
import {readAuthSession} from '../../../src/lib/auth-session';

const password = 'sample-password';
const profile = {name: 'Nova Pessoa', username: 'novapessoa', email: 'aluna@example.test'};
const session = {accessToken: 'access', refreshToken: 'refresh', user: {id: 'new-user'}};
const response = (status, body) => Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body))
});

describe('registration onboarding', () => {
    let wrapper;
    let onComplete;
    let onLogin;
    let previousFetch;

    const nextFrame = () => new Promise(resolve => setImmediate(resolve));
    const submit = () => wrapper.find('form').simulate('submit', {preventDefault: jest.fn()});
    const fill = (name, value) => wrapper.find(`input[name="${name}"]`)
        .simulate('change', {target: {name, value}});
    const changeConsent = checked => wrapper.find('input[name="acceptedTerms"]')
        .simulate('change', {target: {checked}});
    const button = label => wrapper.find('button')
        .filterWhere(node => node.text() === label)
        .first();
    const requests = () => global.fetch.mock.calls.map(([url, options]) => ({
        url: new URL(url).pathname,
        body: JSON.parse(options.body)
    }));
    const fillProfile = () => {
        Object.keys(profile).forEach(key => fill(key, profile[key]));
        submit();
    };
    const setPassword = () => {
        fill('password', password);
        fill('passwordConfirmation', password);
        changeConsent(true);
    };
    const reachConfirmation = async () => {
        fillProfile();
        setPassword();
        submit();
        await nextFrame();
        wrapper.update();
    };

    beforeEach(() => {
        previousFetch = global.fetch;
        global.fetch = jest.fn();
        onComplete = jest.fn();
        onLogin = jest.fn();
        wrapper = mount(<RegistrationOnboarding
            onComplete={onComplete}
            onLogin={onLogin}
        />);
    });

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        global.fetch = previousFetch;
    });

    test('requests verification using only email and completes signup after the confirmed code', async () => {
        global.fetch
            .mockImplementationOnce(() => response(201, {challengeId: 'request-1', resendAfterSeconds: 60}))
            .mockImplementationOnce(() => response(201, session));

        expect(wrapper.find('[aria-current="step"]').text()).toBe('Seu perfil');
        await reachConfirmation();

        expect(wrapper.find('[aria-current="step"]').text()).toBe('Confirmação');
        expect(requests()).toEqual([{url: '/auth/register/start', body: {email: profile.email}}]);
        expect(onComplete).not.toHaveBeenCalled();
        expect(readAuthSession()).toBe(null);
        expect(button('Reenviar em 60s').prop('disabled')).toBe(true);
        fill('verificationCode', '01 23 45 67');
        submit();
        await nextFrame();

        expect(requests()[1]).toEqual({
            url: '/auth/register',
            body: {...profile, password, acceptedTerms: true, challengeId: 'request-1', code: '01234567'}
        });
        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(onComplete).toHaveBeenCalledWith(session);
    });

    test('blocks requests when passwords disagree or consent is missing', () => {
        fillProfile();
        fill('password', password);
        fill('passwordConfirmation', 'different');
        submit();
        expect(wrapper.find('[role="alert"]').text()).toContain('As senhas não conferem');
        fill('passwordConfirmation', password);
        submit();
        expect(wrapper.find('[role="alert"]').text()).toContain('Aceite os termos');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('displays code failure and uses the new challenge after resending', async () => {
        global.fetch
            .mockImplementationOnce(() => response(201, {challengeId: 'request-1', resendAfterSeconds: 0}))
            .mockImplementationOnce(() => response(400, {message: 'Código inválido ou vencido.'}))
            .mockImplementationOnce(() => response(201, {challengeId: 'request-2', resendAfterSeconds: 60}))
            .mockImplementationOnce(() => response(201, session));

        await reachConfirmation();
        fill('verificationCode', '11111111');
        submit();
        await nextFrame();
        wrapper.update();
        expect(wrapper.find('[role="alert"]').text()).toBe('Código inválido ou vencido.');
        expect(onComplete).not.toHaveBeenCalled();

        button('Reenviar código').simulate('click');
        await nextFrame();
        wrapper.update();
        expect(wrapper.find('input[name="verificationCode"]').prop('value')).toBe('');
        expect(wrapper.find('[role="status"]').text()).toContain('Novo código solicitado');
        expect(button('Reenviar em 60s').prop('disabled')).toBe(true);
        fill('verificationCode', '22222222');
        submit();
        await nextFrame();
        expect(requests()[3].body).toMatchObject({challengeId: 'request-2', code: '22222222'});
        expect(onComplete).toHaveBeenCalledWith(session);
    });

    test('allows correcting the email during a cooldown and requests a new challenge', async () => {
        global.fetch
            .mockImplementationOnce(() => response(201, {challengeId: 'request-1', resendAfterSeconds: 60}))
            .mockImplementationOnce(() => response(201, {challengeId: 'request-2', resendAfterSeconds: 60}));
        await reachConfirmation();

        button('Corrigir e-mail').simulate('click');
        fill('email', 'corrigido@example.test');
        submit();
        submit();
        await nextFrame();
        wrapper.update();
        expect(requests()).toEqual([
            {url: '/auth/register/start', body: {email: profile.email}},
            {url: '/auth/register/start', body: {email: 'corrigido@example.test'}}
        ]);
        expect(wrapper.text()).toContain('corrigido@example.test');
        expect(onComplete).not.toHaveBeenCalled();
    });

    test('shows the server cooldown after a rate-limited request and avoids duplicate sends', async () => {
        global.fetch.mockImplementationOnce(() => response(429, {
            message: 'Aguarde antes de solicitar outro código.',
            retryAfterSeconds: 17
        }));
        fillProfile();
        setPassword();
        submit();
        submit();
        await nextFrame();
        wrapper.update();

        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(wrapper.find('[role="alert"]').text()).toBe('Aguarde antes de solicitar outro código.');
        expect(button('Aguarde 17s').prop('disabled')).toBe(true);
        expect(readAuthSession()).toBe(null);
    });

    test('does not sign the user in after leaving the form during verification', async () => {
        let finish;
        global.fetch
            .mockImplementationOnce(() => response(201, {challengeId: 'request-1', resendAfterSeconds: 0}))
            .mockImplementationOnce(() => new Promise(resolve => {
                finish = resolve;
            }));
        await reachConfirmation();
        fill('verificationCode', '01234567');
        submit();
        wrapper.unmount();
        wrapper = null;
        finish(await response(201, session));
        await nextFrame();

        expect(onComplete).not.toHaveBeenCalled();
        expect(readAuthSession()).toBe(null);
    });
});
