import type { OnboardingStatusResponse } from '../../types/api';
import { REQUIRE_MOBILE_IN_SETUP } from '../../data/config';

export type SetupStep = 1 | 2 | 3 | 4;

function isUsableName(name?: string | null): boolean {
  const raw = (name || '').trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  if (lower === 'expensio' || lower === 'expensio user') return false;
  const parts = raw.split(/\s+/).filter(Boolean);
  return parts.length >= 2
    && parts[0].toLowerCase() !== 'expensio'
    && parts.slice(1).join(' ').toLowerCase() !== 'user';
}

/**
 * First incomplete setup step from server onboarding status.
 * Never advances past missing profile / employment / balances.
 */
export function resolveSetupStepFromStatus(
  status: OnboardingStatusResponse,
  options?: {
    localHasRealName?: boolean;
    emailVerified?: boolean;
    phoneVerified?: boolean;
  },
): SetupStep {
  const emailOk = Boolean(status.isEmailVerified || options?.emailVerified);
  const phoneOk = Boolean(
    status.isPhoneVerified
    || options?.phoneVerified
    || (status.profile?.phone && status.profile.phone.trim() !== ''),
  );
  const contactsOk = REQUIRE_MOBILE_IN_SETUP
    ? (emailOk && phoneOk)
    : (emailOk || phoneOk);

  const nameOk = Boolean(options?.localHasRealName) || isUsableName(status.profile?.name);
  if (!nameOk || !contactsOk) return 1;

  const employmentOk = Boolean(
    status.isEmploymentComplete
    || (
      status.employment?.employmentType
      && status.employment.monthlyIncomeMinor !== undefined
      && status.employment.monthlyIncomeMinor !== null
    ),
  );
  if (!employmentOk) return 2;

  const financialOk = Boolean(
    status.isFinancialProfileComplete
    || status.financialProfile,
  );
  if (!financialOk) return 3;

  return 4;
}
