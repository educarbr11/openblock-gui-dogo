/* eslint-disable react/jsx-no-bind */
import React, {useEffect, useRef, useState} from 'react';
import PropTypes from 'prop-types';

import {register, startRegistration} from '../../lib/dogoblock-api';
import {ProfileFields, PasswordFields, CodeFields, usernamePattern} from './registration-fields.jsx';
import styles from '../dogoblock-web-app.css';
import registrationStyles from './registration-onboarding.css';

const PROFILE = 0;
const PASSWORD = 1;
const CODE = 2;
const steps = ['Seu perfil', 'Senha e termos', 'Confirmação'];
const codePattern = /^[0-9]{8}$/;
const secondsUntil = timestamp => Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));

const RegistrationOnboarding = ({onComplete, onLogin}) => {
    const [step, setStep] = useState(PROFILE);
    const [profile, setProfile] = useState({name: '', username: '', email: ''});
    const [password, setPassword] = useState('');
    const [passwordConfirmation, setPasswordConfirmation] = useState('');
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [code, setCode] = useState('');
    const [challenge, setChallenge] = useState(null);
    const [retryAfter, setRetryAfter] = useState(null);
    const [remainingSeconds, setRemainingSeconds] = useState(0);
    const [pending, setPending] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const heading = useRef(null);
    const activeRequest = useRef(null);

    useEffect(() => {
        heading.current.focus();
    }, [step]);

    useEffect(() => () => {
        activeRequest.current = null;
    }, []);

    const normalizedEmail = profile.email.trim().toLowerCase();
    const retryAt = retryAfter && retryAfter.email === normalizedEmail ? retryAfter.at : 0;
    useEffect(() => {
        const initialSeconds = secondsUntil(retryAt);
        setRemainingSeconds(initialSeconds);
        if (!initialSeconds) return () => {};
        const timer = setInterval(() => {
            const seconds = secondsUntil(retryAt);
            setRemainingSeconds(seconds);
            if (!seconds) clearInterval(timer);
        }, 1000);
        return () => clearInterval(timer);
    }, [retryAt]);

    const goTo = nextStep => {
        setError('');
        setNotice('');
        setCode('');
        setStep(nextStep);
    };

    const handleProfileChange = event => {
        const {name, value} = event.target;
        setProfile(current => ({...current, [name]: value}));
    };

    const handlePasswordChange = event => setPassword(event.target.value);
    const handlePasswordConfirmationChange = event => setPasswordConfirmation(event.target.value);
    const handleTermsChange = event => setAcceptedTerms(event.target.checked);
    const handleCodeChange = event => setCode(event.target.value.replace(/\D/g, '').slice(0, 8));
    const handleEditProfile = () => goTo(PROFILE);
    const handleBack = () => goTo(step - 1);
    const applyCooldown = seconds => setRetryAfter({
        email: normalizedEmail,
        at: Date.now() + (seconds * 1000)
    });

    const runRequest = (action, request, onSuccess) => {
        if (activeRequest.current) return;
        activeRequest.current = action;
        setPending(action);
        setError('');
        setNotice('');
        request()
            .then(result => {
                if (activeRequest.current === action) onSuccess(result);
            })
            .catch(requestError => {
                if (activeRequest.current !== action) return;
                if (requestError.retryAfterSeconds > 0) applyCooldown(requestError.retryAfterSeconds);
                setError(requestError.message);
            })
            .finally(() => {
                if (activeRequest.current === action) {
                    activeRequest.current = null;
                    setPending(null);
                }
            });
    };

    const requestCode = () => {
        if (secondsUntil(retryAt) > 0) return;
        const resend = step === CODE;
        runRequest('send', () => startRegistration(normalizedEmail), result => {
            if (!result || typeof result.challengeId !== 'string' || !result.challengeId) {
                throw new Error('Não foi possível solicitar o código. Tente novamente.');
            }
            setChallenge({email: normalizedEmail, id: result.challengeId});
            if (result.resendAfterSeconds > 0) applyCooldown(result.resendAfterSeconds);
            goTo(CODE);
            if (resend) setNotice('Novo código solicitado. Use o código mais recente.');
        });
    };

    const handleSubmit = event => {
        event.preventDefault();
        if (activeRequest.current) return;
        if (step === PROFILE) {
            if (profile.name.trim().length < 2) {
                setError('Informe um nome com pelo menos 2 caracteres.');
                return;
            }
            if (!usernamePattern.test(profile.username.trim())) {
                setError('Use de 3 a 30 letras sem acento, números, hífens ou sublinhados no usuário.');
                return;
            }
            goTo(PASSWORD);
            return;
        }
        if (step === PASSWORD) {
            if (password.length < 8 || new Blob([password]).size > 72) {
                setError('Use pelo menos 8 caracteres e até 72 bytes. Emojis e acentos podem ocupar mais de um byte.');
                return;
            }
            if (password !== passwordConfirmation) {
                setError('As senhas não conferem.');
                return;
            }
            if (!acceptedTerms) {
                setError('Aceite os termos para continuar.');
                return;
            }
            if (challenge && challenge.email === normalizedEmail) goTo(CODE);
            else requestCode();
            return;
        }
        if (!codePattern.test(code) || !challenge || challenge.email !== normalizedEmail) {
            setError('Digite os 8 dígitos do código recebido por e-mail.');
            return;
        }
        runRequest('confirm', () => register({
            name: profile.name.trim(),
            username: profile.username.trim(),
            email: normalizedEmail,
            password,
            acceptedTerms,
            challengeId: challenge.id,
            code
        }), session => {
            setPassword('');
            setPasswordConfirmation('');
            setCode('');
            onComplete(session);
        });
    };

    const matchesChallenge = challenge && challenge.email === normalizedEmail;
    const waitingForCode = remainingSeconds > 0;
    const coolingDown = step === PASSWORD && !matchesChallenge && waitingForCode;
    let submitLabel = 'Continuar';
    if (step === PASSWORD && !matchesChallenge) submitLabel = 'Solicitar código';
    if (step === CODE) submitLabel = 'Confirmar e criar conta';
    if (pending === 'send' && step === PASSWORD) submitLabel = 'Solicitando…';
    if (pending === 'confirm') submitLabel = 'Confirmando…';
    let resendLabel = 'Reenviar código';
    if (waitingForCode) resendLabel = `Reenviar em ${remainingSeconds}s`;
    if (pending === 'send') resendLabel = 'Solicitando…';

    return (
        <div className={styles.authSection}>
            <div className={styles.authCardWrap}>
                <form
                    aria-labelledby="registration-title"
                    className={styles.panel}
                    onSubmit={handleSubmit}
                >
                    <h1 id="registration-title">{'Criar conta'}</h1>
                    <ol
                        aria-label="Etapas do cadastro"
                        className={registrationStyles.steps}
                    >
                        {steps.map((label, index) => (
                            <li
                                aria-current={step === index ? 'step' : null}
                                key={label}
                            >
                                {label}
                            </li>
                        ))}
                    </ol>
                    <h2
                        ref={heading}
                        className={registrationStyles.stepTitle}
                        tabIndex="-1"
                    >
                        {steps[step]}
                    </h2>
                    {error ? (
                        <div
                            className={styles.error}
                            role="alert"
                        >
                            {error}
                        </div>
                    ) : null}
                    {notice ? (
                        <p
                            className={registrationStyles.hint}
                            role="status"
                        >
                            {notice}
                        </p>
                    ) : null}
                    <fieldset
                        aria-label={steps[step]}
                        className={registrationStyles.fields}
                        disabled={Boolean(pending)}
                    >
                        {step === PROFILE ? (
                            <ProfileFields
                                profile={profile}
                                onChange={handleProfileChange}
                            />
                        ) : null}
                        {step === PASSWORD ? (
                            <PasswordFields
                                acceptedTerms={acceptedTerms}
                                password={password}
                                passwordConfirmation={passwordConfirmation}
                                onConfirmationChange={handlePasswordConfirmationChange}
                                onPasswordChange={handlePasswordChange}
                                onTermsChange={handleTermsChange}
                            />
                        ) : null}
                        {step === CODE ? (
                            <CodeFields
                                code={code}
                                email={normalizedEmail}
                                onCodeChange={handleCodeChange}
                                onEditProfile={handleEditProfile}
                            />
                        ) : null}
                    </fieldset>
                    <div className={registrationStyles.actions}>
                        {step > PROFILE ? (
                            <button
                                className={styles.secondaryButton}
                                disabled={Boolean(pending)}
                                type="button"
                                onClick={handleBack}
                            >
                                {'Voltar'}
                            </button>
                        ) : null}
                        <button
                            className={styles.primaryButton}
                            disabled={Boolean(pending) || coolingDown}
                            type="submit"
                        >
                            {coolingDown ? `Aguarde ${remainingSeconds}s` : submitLabel}
                        </button>
                    </div>
                    {step === CODE ? (
                        <p className={styles.formHint}>
                            <button
                                className={styles.inlineButton}
                                disabled={Boolean(pending) || waitingForCode}
                                type="button"
                                onClick={requestCode}
                            >
                                {resendLabel}
                            </button>
                        </p>
                    ) : null}
                    <p className={styles.formHint}>
                        {'Já tem conta? '}
                        <button
                            className={styles.inlineButton}
                            disabled={Boolean(pending)}
                            type="button"
                            onClick={onLogin}
                        >
                            {'Entrar'}
                        </button>
                    </p>
                </form>
            </div>
        </div>
    );
};

RegistrationOnboarding.propTypes = {
    onComplete: PropTypes.func.isRequired,
    onLogin: PropTypes.func.isRequired
};

export default RegistrationOnboarding;
