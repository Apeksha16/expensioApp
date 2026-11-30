import { readSession } from '../core/storage/session';
import { removeSecureValue, removeValue, STORAGE_KEYS } from '../core/storage/localPersistence';
import { authApi } from './api/authApi';
import { verificationApi } from './api/verificationApi';
import { onboardingApi } from './api/onboardingApi';
import { ApiError } from './api/apiClient';

export interface AuthUser {
  id?: string;
  name?: string;
  username?: string;
  phone?: string;
  email?: string;
  salary?: number;
  incomeAmountMinor?: string;
  cashBalanceMinor?: string;
  savingsAmountMinor?: string;
  avatarId?: string;
}

export interface AuthResponse {
  success: boolean;
  token?: string;
  refreshToken?: string;
  tokenType?: string;
  onboardingStatus?: string;
  user?: AuthUser;
  isProfileComplete?: boolean;
  error?: string;
  message?: string;
  requiresVerification?: 'email' | 'phone';
  verifiedChannel?: 'email' | 'phone';
  resendCooldownSeconds?: number;
  challengeId?: string;
  nextStep?: 'dashboard' | 'onboarding' | 'profile' | 'employment' | 'financial' | 'review' | 'verify_email' | 'verify_phone';
}

export interface CompleteOnboardingInput {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  countryCode?: string;
  employmentType: 'salaried' | 'business' | 'student' | 'retired' | 'homemaker' | string;
  incomeAmountMinor: string;
  cashBalanceMinor: string;
  savingsAmountMinor?: string;
  currency?: string;
  avatarId?: string;
}

// In-memory only challenge IDs & transient signup state (never persisted to storage)
const activeChallenges: Record<string, string> = {};
const pendingEmailCredentials: Record<string, { email: string; password: string; name?: string; expiresAt: number }> = {};

const PENDING_SIGNUP_TTL_MS = 10 * 60 * 1000;

export function clearPendingAuthState(): void {
  for (const key of Object.keys(activeChallenges)) {
    delete activeChallenges[key];
  }
  for (const key of Object.keys(pendingEmailCredentials)) {
    delete pendingEmailCredentials[key];
  }
}

/**
 * One-time migration cleanup: purge any legacy plaintext local account or OTP keys
 * created by older dev builds.
 */
export async function purgeLegacyInsecureAuthKeys(email?: string | null, phone?: string | null): Promise<void> {
  const keys: string[] = [];
  if (email) {
    const clean = email.trim().toLowerCase().replace(/[^a-zA-Z0-9.\-_]/g, '_');
    keys.push(`${STORAGE_KEYS.localAccountPrefix}${clean}`);
    keys.push(`${STORAGE_KEYS.localOtpPrefix}email_${clean}`);
  }
  if (phone) {
    const cleanPhone = phone.trim().replace(/[^a-zA-Z0-9.\-_]/g, '_');
    keys.push(`${STORAGE_KEYS.localAccountByPhonePrefix}${cleanPhone}`);
    keys.push(`${STORAGE_KEYS.localOtpPrefix}phone_${cleanPhone}`);
  }
  const removals: Array<Promise<void>> = [];
  for (const key of keys) {
    removals.push(removeValue(key));
    removals.push(removeSecureValue(key));
  }
  await Promise.allSettled(removals);
}

export async function updateLocalAccountEmail(
  _currentEmail: string,
  _nextEmail: string,
  _user: AuthUser,
): Promise<void> {
  // No-op: email credentials are authoritative on the backend; no plaintext local account records are stored.
}

function rememberChallenge(key: string, challengeId?: string | null): void {
  const id = typeof challengeId === 'string' ? challengeId.trim() : '';
  if (id) activeChallenges[key] = id;
}

export function restoreChallenge(key: string, challengeId?: string | null): void {
  rememberChallenge(key.trim(), challengeId);
}

export function readChallenge(key: string): string {
  return activeChallenges[key] || '';
}

/** Normalize backend auth payloads that may use `accessToken` or `token`. */
function mapSessionFromPayload(
  payload: {
    accessToken?: string;
    token?: string;
    refreshToken?: string;
    tokenType?: string;
    onboardingStatus?: string;
    isProfileComplete?: boolean;
    user?: { id?: string; name?: string; email?: string; phone?: string };
    message?: string;
  } | null | undefined,
  fallbacks: { email?: string; phone?: string; verifiedChannel?: 'email' | 'phone' },
): AuthResponse {
  const record = (payload || {}) as Record<string, unknown>;
  const token = [record.accessToken, record.token]
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
    ?.trim();
  const refreshToken = typeof record.refreshToken === 'string' ? record.refreshToken : undefined;
  const tokenType = typeof record.tokenType === 'string' ? record.tokenType : undefined;
  const onboardingStatus = typeof record.onboardingStatus === 'string' ? record.onboardingStatus : undefined;
  const userRaw = (record.user && typeof record.user === 'object')
    ? record.user as { id?: string; name?: string; email?: string; phone?: string }
    : undefined;
  const isProfileComplete = record.isProfileComplete === true
    && tokenType !== 'ONBOARDING'
    && onboardingStatus !== 'PENDING_ONBOARDING';

  return {
    success: true,
    token,
    refreshToken,
    tokenType,
    onboardingStatus,
    user: {
      id: userRaw?.id != null ? String(userRaw.id) : undefined,
      name: userRaw?.name,
      email: userRaw?.email || fallbacks.email,
      phone: userRaw?.phone || fallbacks.phone,
    },
    isProfileComplete,
    verifiedChannel: fallbacks.verifiedChannel,
    message: typeof record.message === 'string' ? record.message : undefined,
  };
}

export async function sendOtp(phone: string, countryCode?: string): Promise<AuthResponse & { challengeId?: string }> {
  const cleanPhone = phone.trim();
  const res = await authApi.mobileOtpStart({ phone: cleanPhone, countryCode });
  rememberChallenge(cleanPhone, res.data?.challengeId);
  return {
    success: true,
    message: res.message || 'Verification code sent.',
    resendCooldownSeconds: res.data?.resendCooldownSeconds,
    challengeId: res.data?.challengeId,
  };
}

export async function verifyOtp(phone: string, otp: string, countryCode?: string): Promise<AuthResponse> {
  const cleanPhone = phone.trim();
  const challengeId = readChallenge(cleanPhone);
  const res = await authApi.mobileOtpVerify({
    phone: cleanPhone,
    countryCode,
    challengeId,
    otp,
  });
  delete activeChallenges[cleanPhone];
  const mapped = mapSessionFromPayload(res.data, { phone: cleanPhone, verifiedChannel: 'phone' });
  if (!mapped.token) {
    throw new Error('Sign-in succeeded but no session token was returned. Please try again.');
  }
  return {
    ...mapped,
    message: res.message || mapped.message,
  };
}

export async function authenticateEmail(
  email: string,
  password: string,
  mode: 'login' | 'register',
  name?: string,
): Promise<AuthResponse> {
  const normalizedEmail = email.trim().toLowerCase();
  void purgeLegacyInsecureAuthKeys(normalizedEmail, null);

  if (mode === 'login') {
    const res = await authApi.emailLogin({ email: normalizedEmail, password });
    const mapped = mapSessionFromPayload(res.data, { email: normalizedEmail, verifiedChannel: 'email' });
    if (!mapped.token) {
      throw new Error('Sign-in succeeded but no session token was returned. Please try again.');
    }
    return {
      ...mapped,
      message: res.message || mapped.message,
    };
  }

  const resolvedName = name?.trim() || normalizedEmail.split('@')[0];
  pendingEmailCredentials[normalizedEmail] = {
    email: normalizedEmail,
    password,
    name: resolvedName,
    expiresAt: Date.now() + PENDING_SIGNUP_TTL_MS,
  };

  try {
    const res = await authApi.emailSignup({ email: normalizedEmail, password, name: resolvedName });
    rememberChallenge(normalizedEmail, res.data?.challengeId);
    return {
      success: true,
      user: { email: normalizedEmail, name: resolvedName },
      isProfileComplete: false,
      requiresVerification: 'email',
      resendCooldownSeconds: res.data?.resendCooldownSeconds,
      challengeId: res.data?.challengeId,
      message: res.message,
    };
  } catch (err) {
    delete pendingEmailCredentials[normalizedEmail];
    throw err;
  }
}

export async function authenticateGoogle(idToken: string): Promise<AuthResponse> {
  try {
    const res = await authApi.googleAuth({ idToken });
    const mapped = mapSessionFromPayload(res.data, { verifiedChannel: 'email' });
    if (!mapped.token) {
      throw new Error('Sign-in succeeded but no session token was returned. Please try again.');
    }
    return mapped;
  } catch (err: unknown) {
    if (err instanceof ApiError && err.isNetworkError) {
      throw new Error('Google sign-in is unavailable while offline.');
    }
    throw err;
  }
}

export async function sendEmailOtp(email: string): Promise<AuthResponse & { challengeId?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  const res = await verificationApi.startEmailVerification({ email: normalizedEmail });
  rememberChallenge(normalizedEmail, res.data?.challengeId);
  return {
    success: true,
    resendCooldownSeconds: res.data?.resendCooldownSeconds,
    challengeId: res.data?.challengeId,
    message: res.message || 'Verification code sent.',
  };
}

export async function verifyEmailOtp(email: string, otp: string): Promise<AuthResponse> {
  const normalizedEmail = email.trim().toLowerCase();
  const challengeId = readChallenge(normalizedEmail) || undefined;

  await verificationApi.verifyEmail({ email: normalizedEmail, challengeId, otp });
  delete activeChallenges[normalizedEmail];

  const pending = pendingEmailCredentials[normalizedEmail];
  delete pendingEmailCredentials[normalizedEmail];

  if (pending && Date.now() <= pending.expiresAt) {
    const loginRes = await authApi.emailLogin({
      email: pending.email,
      password: pending.password,
    });
    const mapped = mapSessionFromPayload(loginRes.data, {
      email: normalizedEmail,
      verifiedChannel: 'email',
    });
    if (!mapped.token) {
      throw new Error('Email verified, but sign-in could not be completed. Please log in with your password.');
    }
    return {
      ...mapped,
      user: {
        ...mapped.user,
        name: mapped.user?.name || pending.name,
        email: mapped.user?.email || normalizedEmail,
      },
      message: loginRes.message || mapped.message,
    };
  }

  const session = await readSession();
  if (session?.accessToken) {
    return {
      success: true,
      token: session.accessToken,
      refreshToken: session.refreshToken,
      user: { email: normalizedEmail },
      isProfileComplete: session.isProfileComplete ?? false,
      verifiedChannel: 'email',
    };
  }

  // Email verification alone does not issue JWTs — password login or signup credentials are required.
  throw new Error('Email verified. Please continue with email and password to sign in.');
}

export async function requestPasswordReset(email: string): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const res = await authApi.forgotPassword({ email: normalizedEmail });
  return res.message || 'If an account exists with this email, password reset instructions have been sent.';
}

export async function submitPasswordReset(payload: {
  email?: string;
  otp?: string;
  token?: string;
  newPassword: string;
}): Promise<string> {
  const res = await authApi.resetPassword({
    email: payload.email?.trim().toLowerCase(),
    otp: payload.otp?.trim(),
    token: payload.token?.trim(),
    newPassword: payload.newPassword,
  });
  return res.message || 'Password has been reset successfully.';
}

export async function completeOnboarding(input: CompleteOnboardingInput): Promise<AuthResponse> {
  const currency = input.currency || 'INR';
  const normalizedEmail = input.email?.trim().toLowerCase() || undefined;
  const normalizedPhone = input.phone?.trim() || undefined;
  const normalizedCountryCode = input.countryCode?.trim() || undefined;
  await Promise.all([
    onboardingApi.updateProfile({
      firstName: input.firstName,
      lastName: input.lastName,
      email: normalizedEmail,
      phone: normalizedPhone,
      countryCode: normalizedCountryCode,
    }),
    onboardingApi.updateEmployment({
      employmentType: input.employmentType.toUpperCase(),
      monthlyIncomeMinor: Number(input.incomeAmountMinor) || 0,
      currency,
    }),
    onboardingApi.updateFinancialProfile({
      cashBalanceMinor: Number(input.cashBalanceMinor) || 0,
      savingsBalanceMinor: Number(input.savingsAmountMinor || '0') || 0,
      currency,
    }),
  ]);

  const res = await onboardingApi.completeOnboarding();
  const email = normalizedEmail ?? '';
  const mapped = mapSessionFromPayload(res.data, { email, phone: normalizedPhone, verifiedChannel: undefined });
  if (!mapped.token) {
    throw new Error('Profile saved but no session token was returned. Please sign in again.');
  }

  return {
    ...mapped,
    tokenType: 'APPLICATION',
    onboardingStatus: 'COMPLETED',
    user: {
      id: mapped.user?.id || res.data.user?.id,
      name: `${input.firstName} ${input.lastName}`.trim(),
      username: res.data.username,
      email,
      phone: normalizedPhone ?? '',
      incomeAmountMinor: input.incomeAmountMinor,
      cashBalanceMinor: input.cashBalanceMinor,
      savingsAmountMinor: input.savingsAmountMinor ?? '0',
    },
    isProfileComplete: true,
    message: res.message || 'Account created successfully',
  };
}
