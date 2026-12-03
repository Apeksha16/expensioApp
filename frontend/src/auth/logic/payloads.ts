/**
 * Pure request payload builders — characterization-tested so UI rewrites
 * cannot silently change API shapes.
 */

export function buildMobileOtpStartPayload(phone: string, countryIsoCode: string) {
  return {
    phone: phone.replace(/\D/g, ''),
    countryCode: countryIsoCode,
  };
}

export function buildMobileOtpVerifyPayload(input: {
  phone: string;
  otp: string;
  countryCode?: string;
  challengeId?: string;
}) {
  return {
    phone: input.phone.replace(/\D/g, ''),
    countryCode: input.countryCode,
    challengeId: input.challengeId,
    otp: input.otp,
  };
}

export function buildEmailLoginPayload(email: string, password: string) {
  return {
    email: email.trim().toLowerCase(),
    password,
  };
}

export function buildEmailSignupPayload(email: string, password: string, name: string) {
  return {
    email: email.trim().toLowerCase(),
    password,
    name: name.trim(),
  };
}

export function buildForgotPasswordPayload(email: string) {
  return { email: email.trim().toLowerCase() };
}

export function buildResetPasswordPayload(input: {
  mode: 'otp' | 'token';
  email?: string;
  otp?: string;
  token?: string;
  newPassword: string;
}) {
  if (input.mode === 'otp') {
    return {
      email: (input.email || '').trim().toLowerCase(),
      otp: input.otp || '',
      newPassword: input.newPassword,
    };
  }
  return {
    token: (input.token || '').trim(),
    newPassword: input.newPassword,
  };
}

export function buildGoogleAuthPayload(idToken: string) {
  return { idToken };
}

export function buildVerificationMobileVerifyPayload(input: {
  phone: string;
  otp: string;
  countryCode?: string;
  challengeId?: string;
}) {
  return {
    phone: input.phone.replace(/\D/g, ''),
    otp: input.otp,
    countryCode: input.countryCode,
    challengeId: input.challengeId,
  };
}

export function buildMaskedOtpTarget(input: {
  isEmail: boolean;
  countryCode: string;
  phone: string;
  email: string;
  maskEmail: (value: string) => string;
  maskPhone: (countryCode: string, phone: string) => string;
}): string {
  return input.isEmail
    ? input.maskEmail(input.email)
    : input.maskPhone(input.countryCode, input.phone);
}
