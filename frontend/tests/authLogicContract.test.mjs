import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../.test-dist/cjs');

const {
  AUTH_MESSAGES,
  validateEmailField,
  validateEmailOnBlur,
  validateNameField,
  validateNameOnBlur,
  sanitizePhoneDigits,
  isPhoneReady,
  validatePhoneSubmit,
  validateLoginPassword,
  validateConfirmPassword,
  validateSignupPasswords,
  validateOtpLength,
  validateResetCredentials,
  validatePasswordPolicy,
} = await import(path.join(distDir, 'auth/logic/validators.js'));

const {
  buildMobileOtpStartPayload,
  buildMobileOtpVerifyPayload,
  buildEmailLoginPayload,
  buildEmailSignupPayload,
  buildForgotPasswordPayload,
  buildResetPasswordPayload,
  buildGoogleAuthPayload,
  buildVerificationMobileVerifyPayload,
} = await import(path.join(distDir, 'auth/logic/payloads.js'));

test('phone validators preserve exact messages and digit rules', () => {
  assert.equal(sanitizePhoneDigits('98a76-543210', '+91'), '9876543210');
  assert.equal(sanitizePhoneDigits('123456789012345999', '+1'), '123456789012345');
  assert.equal(isPhoneReady('+91', '9876543210'), true);
  assert.equal(isPhoneReady('+91', '5876543210'), false);
  assert.equal(validatePhoneSubmit('+91', '123'), AUTH_MESSAGES.phoneInvalidIN);
  assert.equal(validatePhoneSubmit('+1', '123'), AUTH_MESSAGES.phoneInvalidOther);
  assert.equal(validatePhoneSubmit('+91', '9876543210'), null);
});

test('email/name validators preserve exact messages and blur timing', () => {
  assert.equal(validateEmailField(''), AUTH_MESSAGES.emailEmpty);
  assert.equal(validateEmailField('bad'), AUTH_MESSAGES.emailInvalid);
  assert.equal(validateEmailField('  You@Example.com '), null);
  assert.equal(validateEmailOnBlur(''), null);
  assert.equal(validateEmailOnBlur('bad'), AUTH_MESSAGES.emailInvalid);
  assert.equal(validateNameField('A'), AUTH_MESSAGES.nameTooShort);
  assert.equal(validateNameOnBlur(''), null);
  assert.equal(validateNameOnBlur('A'), AUTH_MESSAGES.nameTooShort);
  assert.equal(validateNameField('Ananya'), null);
});

test('password validators preserve exact policy and confirm messages', () => {
  assert.equal(validateLoginPassword(''), AUTH_MESSAGES.passwordRequired);
  assert.equal(validateLoginPassword('x'), null);
  assert.equal(validateConfirmPassword('Abcd1234!', ''), AUTH_MESSAGES.confirmRequired);
  assert.equal(validateConfirmPassword('Abcd1234!', 'other'), AUTH_MESSAGES.passwordMismatch);
  assert.equal(validatePasswordPolicy('short'), 'Password must be at least 8 characters long');
  assert.equal(validatePasswordPolicy('abcdefgh'), 'Password must contain at least one uppercase letter (A-Z)');
  assert.equal(validatePasswordPolicy('ABCDEFGH'), 'Password must contain at least one lowercase letter (a-z)');
  assert.equal(validatePasswordPolicy('Abcdefgh'), 'Password must contain at least one digit (0-9)');
  assert.equal(validatePasswordPolicy('Abcdefg1'), 'Password must contain at least one special character (!@#$%...)');
  assert.equal(validatePasswordPolicy('password123'), 'Password must contain at least one uppercase letter (A-Z)');
  assert.match(String(validatePasswordPolicy.toString()), /Password is too common or easily guessable/);
  assert.equal(validateSignupPasswords('GoodPass1!', 'GoodPass1!'), null);
});

test('otp/reset validators preserve exact messages', () => {
  assert.equal(validateOtpLength('12345'), AUTH_MESSAGES.otpLength);
  assert.equal(validateOtpLength('123456'), null);
  assert.equal(validateResetCredentials('otp', '12', ''), AUTH_MESSAGES.resetMissingOtp);
  assert.equal(validateResetCredentials('token', '', 'short'), AUTH_MESSAGES.resetMissingToken);
  assert.equal(validateResetCredentials('token', '', 'longtoken'), null);
});

test('request payloads match existing API shapes', () => {
  assert.deepEqual(buildMobileOtpStartPayload('+91 98765-43210', 'IN'), {
    phone: '919876543210',
    countryCode: 'IN',
  });
  assert.deepEqual(buildMobileOtpStartPayload('9876543210', 'IN'), {
    phone: '9876543210',
    countryCode: 'IN',
  });
  assert.deepEqual(
    buildMobileOtpVerifyPayload({ phone: '9876543210', otp: '123456', countryCode: 'IN', challengeId: 'c1' }),
    { phone: '9876543210', countryCode: 'IN', challengeId: 'c1', otp: '123456' },
  );
  assert.deepEqual(buildEmailLoginPayload(' You@Ex.com ', 'secret'), {
    email: 'you@ex.com',
    password: 'secret',
  });
  assert.deepEqual(buildEmailSignupPayload(' You@Ex.com ', 'secret', '  Ananya Verma '), {
    email: 'you@ex.com',
    password: 'secret',
    name: 'Ananya Verma',
  });
  assert.deepEqual(buildForgotPasswordPayload(' You@Ex.com '), { email: 'you@ex.com' });
  assert.deepEqual(
    buildResetPasswordPayload({ mode: 'otp', email: 'You@Ex.com', otp: '123456', newPassword: 'GoodPass1!' }),
    { email: 'you@ex.com', otp: '123456', newPassword: 'GoodPass1!' },
  );
  assert.deepEqual(
    buildResetPasswordPayload({ mode: 'token', token: '  abcdefgh  ', newPassword: 'GoodPass1!' }),
    { token: 'abcdefgh', newPassword: 'GoodPass1!' },
  );
  assert.deepEqual(buildGoogleAuthPayload('id.token'), { idToken: 'id.token' });
  assert.deepEqual(
    buildVerificationMobileVerifyPayload({ phone: '9876543210', otp: '111111', countryCode: 'IN', challengeId: 'x' }),
    { phone: '9876543210', otp: '111111', countryCode: 'IN', challengeId: 'x' },
  );
});

test('contract message constants stay frozen for UI rewrite', () => {
  assert.equal(AUTH_MESSAGES.otpMismatchFallback, "That code didn't match. Try again.");
  assert.equal(AUTH_MESSAGES.forgotConfirmation, 'If an account exists for that email, we sent reset instructions.');
  assert.equal(AUTH_MESSAGES.resetSuccessToast, 'Password reset. Sign in with your new password.');
});
