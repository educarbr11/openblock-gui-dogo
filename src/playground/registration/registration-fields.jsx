import React from 'react';
import PropTypes from 'prop-types';

import styles from '../dogoblock-web-app.css';
import registrationStyles from './registration-onboarding.css';

const usernamePattern = /^[a-zA-Z0-9_\x2d]{3,30}$/;

const ProfileFields = ({profile, onChange}) => (
    <React.Fragment>
        <label className={styles.field}>
            {'Nome'}
            <input
                required
                autoComplete="name"
                maxLength={80}
                minLength={2}
                name="name"
                value={profile.name}
                onChange={onChange}
            />
        </label>
        <label className={styles.field}>
            {'Usuário'}
            <input
                required
                aria-describedby="registration-username-hint"
                autoCapitalize="none"
                autoComplete="username"
                maxLength={30}
                minLength={3}
                name="username"
                pattern={usernamePattern.source}
                spellCheck={false}
                value={profile.username}
                onChange={onChange}
            />
        </label>
        <p
            className={registrationStyles.hint}
            id="registration-username-hint"
        >
            {'Use de 3 a 30 letras sem acento, números, hífens ou sublinhados.'}
        </p>
        <label className={styles.field}>
            {'E-mail'}
            <input
                required
                autoComplete="email"
                maxLength={254}
                name="email"
                type="email"
                value={profile.email}
                onChange={onChange}
            />
        </label>
    </React.Fragment>
);

ProfileFields.propTypes = {
    profile: PropTypes.shape({
        name: PropTypes.string.isRequired,
        username: PropTypes.string.isRequired,
        email: PropTypes.string.isRequired
    }).isRequired,
    onChange: PropTypes.func.isRequired
};

const PasswordFields = ({
    password,
    passwordConfirmation,
    acceptedTerms,
    onPasswordChange,
    onConfirmationChange,
    onTermsChange
}) => (
    <React.Fragment>
        <label className={styles.field}>
            {'Senha'}
            <input
                required
                aria-describedby="registration-password-hint"
                autoComplete="new-password"
                minLength={8}
                name="password"
                type="password"
                value={password}
                onChange={onPasswordChange}
            />
        </label>
        <p
            className={registrationStyles.hint}
            id="registration-password-hint"
        >
            {'Use pelo menos 8 caracteres.'}
        </p>
        <label className={styles.field}>
            {'Repetir senha'}
            <input
                required
                autoComplete="new-password"
                name="passwordConfirmation"
                type="password"
                value={passwordConfirmation}
                onChange={onConfirmationChange}
            />
        </label>
        <label className={styles.legalConsent}>
            <input
                required
                checked={acceptedTerms}
                name="acceptedTerms"
                type="checkbox"
                onChange={onTermsChange}
            />
            <span>
                {'Li e concordo com os '}
                <a
                    href="#/termos-de-uso"
                    rel="noopener noreferrer"
                    target="_blank"
                >{'Termos de Uso'}</a>
                {' e com a '}
                <a
                    href="#/politica-de-privacidade"
                    rel="noopener noreferrer"
                    target="_blank"
                >{'Política de Privacidade'}</a>
                {'. Declaro ter 18 anos ou autorização do meu responsável legal.'}
            </span>
        </label>
    </React.Fragment>
);

PasswordFields.propTypes = {
    password: PropTypes.string.isRequired,
    passwordConfirmation: PropTypes.string.isRequired,
    acceptedTerms: PropTypes.bool.isRequired,
    onPasswordChange: PropTypes.func.isRequired,
    onConfirmationChange: PropTypes.func.isRequired,
    onTermsChange: PropTypes.func.isRequired
};

const CodeFields = ({email, code, onCodeChange, onEditProfile}) => (
    <React.Fragment>
        <p
            className={registrationStyles.hint}
            id="registration-email-hint"
        >
            {'Enviamos um código para '}
            <strong>{email}</strong>
            {'. Confira também a caixa de spam.'}
        </p>
        <button
            className={`${styles.inlineButton} ${registrationStyles.changeEmail}`}
            type="button"
            onClick={onEditProfile}
        >
            {'Corrigir e-mail'}
        </button>
        <label className={styles.field}>
            {'Código de 8 dígitos'}
            <input
                required
                aria-describedby="registration-email-hint"
                autoComplete="one-time-code"
                inputMode="numeric"
                name="verificationCode"
                pattern="[0-9]{8}"
                value={code}
                onChange={onCodeChange}
            />
        </label>
    </React.Fragment>
);

CodeFields.propTypes = {
    email: PropTypes.string.isRequired,
    code: PropTypes.string.isRequired,
    onCodeChange: PropTypes.func.isRequired,
    onEditProfile: PropTypes.func.isRequired
};

export {ProfileFields, PasswordFields, CodeFields, usernamePattern};
