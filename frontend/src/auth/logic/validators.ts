import { isValidIndianMobile, validatePasswordPolicy } from '../../utils/validation';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AUTH_MESSAGES = {
  phoneInvalidIN: 'Enter a valid 10-digit mobile number.',
  phoneInvalidOther: 'Enter a valid mobile number.',
  nameTooShort: 'Enter your full name (at least 2 characters).',
  emailEmpty: 'Enter your email address.',
  emailInvalid: 'Enter a valid email address.',
  passwordRequired: 'Password is required.',
  confirmRequired: 'Confirm your password.',
  passwordMismatch: 'Passwords do not match.',
  otpLength: 'Enter the 6-digit code.',
  otpMismatchFallback: "That code didn't match. Try again.",
  otpLockedBanner: 'Too many attempts. Request a new code.',
  otpResendToast: 'New code sent.',
  otpResendA11y: 'A new verification code has been sent.',
  setupNameGate: 'Add your first and last name on the basics page, then verify again.',
  resetMissingOtp: 'Enter the 6-digit code.',
  resetMissingToken: 'Enter the reset token from your email.',
  resetSuccessToast: 'Password reset. Sign in with your new password.',
  resetResendToast: 'Reset instructions sent.',
  forgotConfirmation: 'If an account exists for that email, we sent reset instructions.',
} as const;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isEmailFormatValid(value: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(value));
}

export function validateEmailField(value: string, { requireNonEmpty = true } = {}): string | null {
  const trimmed = normalizeEmail(value);
  if (!trimmed) return requireNonEmpty ? AUTH_MESSAGES.emailEmpty : null;
  if (!EMAIL_PATTERN.test(trimmed)) return AUTH_MESSAGES.emailInvalid;
  return null;
}

export function validateEmailOnBlur(value: string): string | null {
  if (!value.trim()) return null;
  return isEmailFormatValid(value) ? null : AUTH_MESSAGES.emailInvalid;
}

export function validateNameField(value: string): string | null {
  return value.trim().length < 2 ? AUTH_MESSAGES.nameTooShort : null;
}

export function validateNameOnBlur(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length < 2 ? AUTH_MESSAGES.nameTooShort : null;
}

export function sanitizePhoneDigits(value: string, dial: string): string {
  return value.replace(/\D/g, '').slice(0, dial === '+91' ? 10 : 15);
}

export function isPhoneReady(dial: string, phoneDigits: string): boolean {
  return dial === '+91'
    ? isValidIndianMobile(phoneDigits, dial)
    : /^\d{8,15}$/.test(phoneDigits);
}

export function validatePhoneSubmit(dial: string, phoneDigits: string): string | null {
  if (isPhoneReady(dial, phoneDigits)) return null;
  return dial === '+91' ? AUTH_MESSAGES.phoneInvalidIN : AUTH_MESSAGES.phoneInvalidOther;
}

export function validateLoginPassword(password: string): string | null {
  return password ? null : AUTH_MESSAGES.passwordRequired;
}

export function validateConfirmPassword(password: string, confirmPassword: string): string | null {
  if (!confirmPassword) return AUTH_MESSAGES.confirmRequired;
  if (password !== confirmPassword) return AUTH_MESSAGES.passwordMismatch;
  return null;
}

export function validateSignupPasswords(password: string, confirmPassword: string): string | null {
  return validatePasswordPolicy(password) || validateConfirmPassword(password, confirmPassword);
}

export function validateOtpLength(value: string): string | null {
  return value.length === 6 ? null : AUTH_MESSAGES.otpLength;
}

export function isResetTokenValid(token: string): boolean {
  return token.trim().length >= 8;
}

export function validateResetCredentials(
  mode: 'otp' | 'token',
  otp: string,
  resetToken: string,
): string | null {
  if (mode === 'otp') {
    return otp.length === 6 ? null : AUTH_MESSAGES.resetMissingOtp;
  }
  return isResetTokenValid(resetToken) ? null : AUTH_MESSAGES.resetMissingToken;
}

export { validatePasswordPolicy };
