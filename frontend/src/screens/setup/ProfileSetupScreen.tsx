import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated as RNAnimated,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { authColors, authLayout, authMotion, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import {
  AuthHeroVisual,
  AuthLottieIcon,
  AuthScaffold,
  Field,
  PhoneField,
  PrimaryButton,
  type AuthHeroVisualKind,
  type AuthLottieKind,
} from '../../components/auth';
import { CartoonAvatar, DEFAULT_CARTOON_AVATAR_ID } from '../../components/CartoonAvatar';
import { AvatarPickerBottomSheet } from '../../components/AvatarPickerBottomSheet';
import { useApp } from '../../context/AppContext';
import {
  DEFAULT_COUNTRY_DIAL,
  REQUIRE_MOBILE_IN_SETUP,
  REQUIRE_MOBILE_OTP_IN_SETUP,
} from '../../data/config';
import { countryCodes } from '../../data/mock';
import { onboardingApi } from '../../services/api/onboardingApi';
import { verificationApi } from '../../services/api/verificationApi';
import { completeOnboarding, restoreChallenge } from '../../services/authApi';
import type { CountryCode } from '../../types';
import type { OnboardingConfigResponse, OnboardingStatusResponse } from '../../types/api';
import { resolveSetupStepFromStatus } from '../../auth/logic/onboardingStep';
import { formatINRInput, parseINRInput } from '../../utils/format';
import { logger } from '../../utils/logger';
import { isValidIndianMobile } from '../../utils/validation';
import { normalizeAuthError } from '../../utils/errorNormalization';

interface EmploymentOption {
  value: string;
  backendType: string;
  label: string;
  detail: string;
  lottie: AuthLottieKind;
  income: string;
}

const DEFAULT_EMPLOYMENT_METADATA: Record<
  string,
  { label: string; detail: string; lottie: AuthLottieKind; income: string }
> = {
  SALARIED: { label: 'Salaried', detail: 'A regular paycheck', lottie: 'briefcase', income: 'Monthly salary' },
  BUSINESS: { label: 'Business', detail: 'Self-employed income', lottie: 'shoppingBag', income: 'Monthly minimum income' },
  STUDENT: { label: 'Student', detail: 'Allowance or stipend', lottie: 'book', income: 'Monthly pocket money' },
  RETIRED: { label: 'Retired', detail: 'Pension or retirement income', lottie: 'sun', income: 'Monthly pension' },
  HOMEMAKER: { label: 'Homemaker', detail: 'Household income', lottie: 'home', income: 'Monthly household budget' },
};

const DEFAULT_EMPLOYMENT_OPTIONS: EmploymentOption[] = [
  { value: 'salaried', backendType: 'SALARIED', label: 'Salaried', detail: 'A regular paycheck', lottie: 'briefcase', income: 'Monthly salary' },
  { value: 'business', backendType: 'BUSINESS', label: 'Business', detail: 'Self-employed income', lottie: 'shoppingBag', income: 'Monthly minimum income' },
  { value: 'student', backendType: 'STUDENT', label: 'Student', detail: 'Allowance or stipend', lottie: 'book', income: 'Monthly pocket money' },
  { value: 'retired', backendType: 'RETIRED', label: 'Retired', detail: 'Pension or retirement income', lottie: 'sun', income: 'Monthly pension' },
  { value: 'homemaker', backendType: 'HOMEMAKER', label: 'Homemaker', detail: 'Household income', lottie: 'home', income: 'Monthly household budget' },
];

function getCurrencySymbol(currency: string): string {
  switch (currency?.toUpperCase()) {
    case 'INR': return '₹';
    case 'USD': return '$';
    case 'EUR': return '€';
    case 'GBP': return '£';
    default: return currency || '₹';
  }
}

const STEP_HERO: Record<1 | 2 | 3 | 4, {
  titleLine1: string;
  titleAccent: string;
  subtitle: string;
  visual: AuthHeroVisualKind;
}> = {
  1: {
    titleLine1: 'First, the',
    titleAccent: 'basics',
    subtitle: 'A few details so your money space feels like yours.',
    visual: 'user',
  },
  2: {
    titleLine1: 'How do you',
    titleAccent: 'earn?',
    subtitle: 'Pick what fits. You can update this anytime.',
    visual: 'briefcase',
  },
  3: {
    titleLine1: 'Start with',
    titleAccent: 'balances',
    subtitle: 'Cash and savings — just a starting point.',
    visual: 'creditCard',
  },
  4: {
    titleLine1: 'Looking',
    titleAccent: 'good?',
    subtitle: 'Quick check — edit anything before you begin.',
    visual: 'checkCircle',
  },
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function ProfileSetupScreen() {
  const {
    setAuthPhase, phone, countryCode, setPhoneCredentials, setVerification,
    verificationChannel, verificationTarget,
    onboardingDraft, updateOnboardingDraft,
    applyAuthSession, onboardingStep, setOnboardingStep,
    emailVerified, phoneVerified, setPhoneVerified, avatarId, saveAvatarPreference,
    logout,
  } = useApp();
  const [mobileDraft, setMobileDraft] = useState('');
  const countryIso = countryCodes.find((item) => item.dial === (countryCode || DEFAULT_COUNTRY_DIAL))?.code || 'IN';
  const dial = countryCode || DEFAULT_COUNTRY_DIAL;

  const rawFirstName = onboardingDraft.firstName.trim();
  const initialFirstName = rawFirstName.toLowerCase() === 'expensio' ? '' : rawFirstName;
  const rawLastName = onboardingDraft.lastName.trim();
  const initialLastName = rawLastName.toLowerCase() === 'user' ? '' : rawLastName;
  const hasRealName = Boolean(initialFirstName && initialLastName);

  const [step, setStepState] = useState(() => onboardingStep || 1);
  const [config, setConfig] = useState<OnboardingConfigResponse | null>(null);
  const [serverStatus, setServerStatus] = useState<OnboardingStatusResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>(
    () => avatarId || DEFAULT_CARTOON_AVATAR_ID
  );
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  const firstNameDraft = useRef(initialFirstName);
  const lastNameDraft = useRef(initialLastName);
  const updateOnboardingDraftRef = useRef(updateOnboardingDraft);
  updateOnboardingDraftRef.current = updateOnboardingDraft;
  const hasLoadedRef = useRef(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (onboardingStep >= 1 && onboardingStep <= 4 && onboardingStep !== step) {
      setStepState(onboardingStep);
    }
  }, [onboardingStep, step]);

  useEffect(() => {
    setError('');
  }, [step]);

  // Stack keeps Setup mounted under OTP — clear leftover success locks on return.
  useFocusEffect(
    useCallback(() => {
      setLoading(false);
      isSubmittingRef.current = false;
    }, []),
  );

  // Load dynamic onboarding configuration and user's server-side progress
  useEffect(() => {
    if (hasLoadedRef.current) return;
    hasLoadedRef.current = true;
    let isMounted = true;

    async function loadOnboardingData() {
      try {
        const [configRes, statusRes] = await Promise.allSettled([
          onboardingApi.getConfig(),
          onboardingApi.getStatus(),
        ]);

        if (!isMounted) return;

        if (configRes.status === 'fulfilled' && configRes.value.data) {
          setConfig(configRes.value.data);
        }

        if (statusRes.status === 'fulfilled' && statusRes.value.data) {
          const status = statusRes.value.data;
          setServerStatus(status);
          if (status.isProfileComplete) {
            setAuthPhase('main');
            return;
          }

          const serverUpdates: Record<string, string> = {};
          if (status.employment) {
            if (status.employment.employmentType) {
              serverUpdates.employmentType = status.employment.employmentType.toLowerCase();
            }
            if (status.employment.monthlyIncomeMinor !== undefined && status.employment.monthlyIncomeMinor !== null) {
              serverUpdates.incomeRupees = String(Math.round(status.employment.monthlyIncomeMinor / 100));
            }
          }
          if (status.financialProfile) {
            if (status.financialProfile.cashBalanceMinor !== undefined && status.financialProfile.cashBalanceMinor !== null) {
              serverUpdates.cashRupees = String(Math.round(status.financialProfile.cashBalanceMinor / 100));
            }
            if (status.financialProfile.savingsBalanceMinor !== undefined && status.financialProfile.savingsBalanceMinor !== null) {
              serverUpdates.savingsRupees = String(Math.round(status.financialProfile.savingsBalanceMinor / 100));
            }
          }
          if (status.profile?.name) {
            const parts = status.profile.name.trim().split(/\s+/);
            if (parts[0] && !firstNameDraft.current) serverUpdates.firstName = parts[0];
            if (parts.slice(1).join(' ') && !lastNameDraft.current) serverUpdates.lastName = parts.slice(1).join(' ');
          }
          // Email signup: drop any leftover local phone until the user verifies one.
          if (!status.isPhoneVerified && !status.profile?.phone) {
            serverUpdates.phone = '';
            setPhoneCredentials(dial, '');
            setPhoneVerified(false);
            setMobileDraft('');
          } else if (status.profile?.phone) {
            const digits = status.profile.phone.replace(/\D/g, '');
            const dialDigits = dial.replace(/\D/g, '');
            const local = dialDigits && digits.startsWith(dialDigits)
              ? digits.slice(dialDigits.length)
              : digits;
            serverUpdates.phone = local;
            setMobileDraft(local);
            setPhoneCredentials(dial, local);
            if (status.isPhoneVerified) setPhoneVerified(true);
          }
          if (Object.keys(serverUpdates).length > 0) {
            updateOnboardingDraftRef.current(serverUpdates);
          }

          // Resume at the first incomplete step from saved server progress.
          // Do not trust a stale local onboardingStep that skipped unsubmitted pages.
          const targetStep = resolveSetupStepFromStatus(status, {
            localHasRealName: hasRealName,
            emailVerified,
            phoneVerified,
          });

          setStepState((current) => (current !== targetStep ? targetStep : current));
          setOnboardingStep(targetStep);
        }
      } catch {
        // Fallback to local session state if network is unreachable
      }
    }

    void loadOnboardingData();
    return () => { isMounted = false; };
  }, [hasRealName, setAuthPhase, setOnboardingStep]);

  const setStep = (nextStep: number) => {
    setStepState(nextStep);
    setOnboardingStep(nextStep);
  };

  const currencyCode = config?.defaultCurrency || 'INR';
  const currencySymbol = useMemo(() => getCurrencySymbol(currencyCode), [currencyCode]);

  // Dynamically map employment options from backend config
  const employmentOptions = useMemo<EmploymentOption[]>(() => {
    if (config?.employmentTypes?.length) {
      return config.employmentTypes.map((item) => {
        const typeKey = item.type.toUpperCase();
        const meta = DEFAULT_EMPLOYMENT_METADATA[typeKey] || {
          label: item.fieldLabel.split(' ')[0] || item.type,
          detail: `${item.fieldLabel} income`,
          lottie: 'briefcase' as const,
          income: item.fieldLabel,
        };
        return {
          value: item.type.toLowerCase(),
          backendType: typeKey,
          label: meta.label,
          detail: meta.detail,
          lottie: meta.lottie,
          income: item.fieldLabel || meta.income,
        };
      });
    }
    return DEFAULT_EMPLOYMENT_OPTIONS;
  }, [config]);

  const selectedEmployment = useMemo(
    () =>
      employmentOptions.find(
        (item) =>
          item.value === onboardingDraft.employmentType ||
          item.backendType === onboardingDraft.employmentType?.toUpperCase()
      ) ?? employmentOptions[0],
    [employmentOptions, onboardingDraft.employmentType],
  );

  // Verified contacts — only show phone when it is actually linked (never a stale leftover).
  const emailValue = onboardingDraft.email || (verificationChannel === 'email' ? verificationTarget : '');
  const isEmailVerified = Boolean(
    emailVerified
    || serverStatus?.isEmailVerified
    || (verificationChannel === 'email' && Boolean(verificationTarget || onboardingDraft.email))
  );
  // Prefer local phoneVerified so a just-completed setup OTP is not overwritten by stale status.
  // With OTP skipped, phone presence (draft/session/server) also counts as linked.
  const linkedPhoneRaw = (
    serverStatus?.profile?.phone
    || onboardingDraft.phone
    || phone
    || ''
  ).trim();
  const isPhoneVerified = Boolean(
    phoneVerified
    || serverStatus?.isPhoneVerified
    || (!REQUIRE_MOBILE_OTP_IN_SETUP && linkedPhoneRaw !== '')
  );
  const hasLinkedPhone = isPhoneVerified || linkedPhoneRaw !== '';
  const rawVerifiedPhone = hasLinkedPhone ? linkedPhoneRaw : '';
  const phoneDigits = rawVerifiedPhone.replace(/\D/g, '');
  const dialDigits = dial.replace(/\D/g, '');
  const localPhone = dialDigits && phoneDigits.startsWith(dialDigits)
    ? phoneDigits.slice(dialDigits.length)
    : phoneDigits;
  const phoneValue = localPhone
    ? `${dial} ${localPhone.slice(0, 5)} ${localPhone.slice(5)}`.trim()
    : '';
  const needsMobileNumber = REQUIRE_MOBILE_IN_SETUP && !hasLinkedPhone;
  const needsMobileOtp = needsMobileNumber && REQUIRE_MOBILE_OTP_IN_SETUP;
  const mobileDigits = mobileDraft.replace(/\D/g, '');
  const isMobileReady = dial === '+91'
    ? isValidIndianMobile(mobileDigits, dial)
    : /^\d{8,15}$/.test(mobileDigits);

  const next = async () => {
    if (loading || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setError('');

    // Step 1: Profile information
    if (step === 1) {
      const firstName = firstNameDraft.current.trim();
      const lastName = lastNameDraft.current.trim();
      updateOnboardingDraft({ firstName, lastName });
      if (!firstName || !lastName) {
        setError('Enter your first and last name');
        isSubmittingRef.current = false;
        return;
      }
      const emailToSubmit = onboardingDraft.email.trim().toLowerCase() || (verificationChannel === 'email' ? verificationTarget : '');
      if (needsMobileNumber) {
        const mobileOk = dial === '+91'
          ? isValidIndianMobile(mobileDigits, dial)
          : /^\d{8,15}$/.test(mobileDigits);
        if (!mobileOk) {
          setError(dial === '+91' ? 'Enter a valid 10-digit mobile number.' : 'Enter a valid mobile number.');
          isSubmittingRef.current = false;
          return;
        }
      }

      setLoading(true);
      setAvatarPickerOpen(false);
      let leftScreen = false;
      try {
        if (needsMobileOtp) {
          // Verify ownership via SMS OTP, then attach phone and advance.
          updateOnboardingDraft({ phone: mobileDigits, firstName, lastName, email: emailToSubmit });
          setPhoneCredentials(dial, mobileDigits);
          const res = await verificationApi.startMobileVerification({
            phone: mobileDigits,
            countryCode: countryIso,
          });
          if (res.data?.challengeId) restoreChallenge(mobileDigits, res.data.challengeId);
          setVerification(
            'phone',
            mobileDigits,
            res.data?.resendCooldownSeconds,
            res.data?.challengeId,
            'setup',
          );
          leftScreen = true;
          setAuthPhase('otp');
          // Keep locked until OTP mounts — clearing here allows a duplicate start OTP.
          return;
        }

        if (needsMobileNumber) {
          // Collect + validate mobile without SMS OTP (dev / temporary).
          updateOnboardingDraft({ phone: mobileDigits, firstName, lastName, email: emailToSubmit });
          setPhoneCredentials(dial, mobileDigits);
          await onboardingApi.updateProfile({
            firstName,
            lastName,
            email: emailToSubmit || undefined,
            phone: mobileDigits,
            countryCode: countryIso,
          });
          // Backend onboarding status treats phone presence as linked.
          setPhoneVerified(true);
          setStep(2);
          return;
        }

        await onboardingApi.updateProfile({
          firstName,
          lastName,
          email: emailToSubmit || undefined,
          phone: onboardingDraft.phone || phone || undefined,
          countryCode: countryIso,
        });
        setStep(2);
      } catch (requestError) {
        setError(
          normalizeAuthError(requestError, 'otp').message
          || (requestError instanceof Error
            ? requestError.message
            : 'Unable to connect. Check your internet connection and tap Retry.'),
        );
      } finally {
        if (!leftScreen) {
          setLoading(false);
          isSubmittingRef.current = false;
        }
      }
      return;
    }

    // Step 2: Employment and income
    if (step === 2) {
      if (!onboardingDraft.employmentType) {
        setError('Select your employment type');
        isSubmittingRef.current = false;
        return;
      }
      if (!onboardingDraft.incomeRupees) {
        setError(`Enter your ${selectedEmployment.income.toLowerCase()}`);
        isSubmittingRef.current = false;
        return;
      }
      const incomeRupees = Number(onboardingDraft.incomeRupees) || 0;
      const maxLimit = config?.maxAmountMinor ? Math.floor(config.maxAmountMinor / 100) : 1000000000;
      if (incomeRupees > maxLimit) {
        setError(`Income cannot exceed ${currencySymbol}${maxLimit.toLocaleString()}`);
        isSubmittingRef.current = false;
        return;
      }

      setLoading(true);
      try {
        const empType = (selectedEmployment.backendType || onboardingDraft.employmentType).toLowerCase();
        updateOnboardingDraft({ employmentType: empType, incomeRupees: String(incomeRupees) });
        await onboardingApi.updateEmployment({
          employmentType: (selectedEmployment.backendType || onboardingDraft.employmentType).toUpperCase(),
          monthlyIncomeMinor: Math.round(incomeRupees * 100),
          currency: currencyCode,
        });
        setStep(3);
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Unable to connect. Check your internet connection and tap Retry.',
        );
      } finally {
        setLoading(false);
        isSubmittingRef.current = false;
      }
      return;
    }

    // Step 3: Cash and savings balances
    if (step === 3) {
      if (onboardingDraft.cashRupees.trim() === '') {
        setError('Enter your cash balance, or 0 if you have none');
        isSubmittingRef.current = false;
        return;
      }
      const cashRupees = Number(onboardingDraft.cashRupees) || 0;
      const savingsRupees = Number(onboardingDraft.savingsRupees || '0') || 0;
      const maxLimit = config?.maxAmountMinor ? Math.floor(config.maxAmountMinor / 100) : 1000000000;
      if (cashRupees > maxLimit || savingsRupees > maxLimit) {
        setError(`Balances cannot exceed ${currencySymbol}${maxLimit.toLocaleString()}`);
        isSubmittingRef.current = false;
        return;
      }

      setLoading(true);
      try {
        updateOnboardingDraft({ cashRupees: String(cashRupees), savingsRupees: String(savingsRupees) });
        await onboardingApi.updateFinancialProfile({
          cashBalanceMinor: Math.round(cashRupees * 100),
          savingsBalanceMinor: Math.round(savingsRupees * 100),
          currency: currencyCode,
        });
        setStep(4);
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Unable to connect. Check your internet connection and tap Retry.',
        );
      } finally {
        setLoading(false);
        isSubmittingRef.current = false;
      }
      return;
    }

    // Step 4: Finalize and complete account activation
    setLoading(true);
    let succeeded = false;
    try {
      const normalizedEmail = onboardingDraft.email.trim().toLowerCase();
      const normalizedPhone = (onboardingDraft.phone || phone).trim();
      const response = await completeOnboarding({
        firstName: onboardingDraft.firstName.trim(),
        lastName: onboardingDraft.lastName.trim(),
        email: normalizedEmail || undefined,
        phone: normalizedPhone || undefined,
        countryCode: countryIso,
        employmentType: (selectedEmployment.backendType || onboardingDraft.employmentType).toUpperCase(),
        incomeAmountMinor: `${Math.round((Number(onboardingDraft.incomeRupees) || 0) * 100)}`,
        cashBalanceMinor: `${Math.round((Number(onboardingDraft.cashRupees) || 0) * 100)}`,
        savingsAmountMinor: `${Math.round((Number(onboardingDraft.savingsRupees || '0') || 0) * 100)}`,
        currency: currencyCode,
        avatarId: selectedAvatarId,
      });
      await applyAuthSession(response);
      succeeded = true;
      // Keep locked until main app mounts.
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to complete your account');
    } finally {
      if (!succeeded) {
        setLoading(false);
        isSubmittingRef.current = false;
      }
    }
  };

  const goBack = () => {
    if (loading) return;
    if (step === 1) {
      // Leave incomplete onboarding cleanly — do not dump a live session onto Email/Mobile.
      void logout();
      return;
    }
    setStep(step - 1);
  };

  const verifiedContacts = [
    emailValue && emailValue.trim() !== '' ? {
      id: 'email',
      label: 'EMAIL',
      value: emailValue.trim(),
      isVerified: isEmailVerified,
    } : null,
    phoneValue && phoneValue.trim() !== '' ? {
      id: 'phone',
      label: 'MOBILE NUMBER',
      value: phoneValue.trim(),
      isVerified: true,
    } : null,
  ].filter((item): item is { id: string; label: string; value: string; isVerified: boolean } => item !== null);

  const activeStep = step;
  const currentFirst = onboardingDraft.firstName.trim() || firstNameDraft.current.trim();
  const currentLast = onboardingDraft.lastName.trim() || lastNameDraft.current.trim();

  const canContinue = (() => {
    if (activeStep === 1) {
      const namesOk = Boolean(
        currentFirst &&
        currentLast &&
        currentFirst.toLowerCase() !== 'expensio' &&
        currentLast.toLowerCase() !== 'user'
      );
      if (!namesOk) return false;
      if (needsMobileNumber) return isMobileReady;
      return true;
    }
    if (activeStep === 2) {
      return Boolean(
        onboardingDraft.employmentType &&
        onboardingDraft.incomeRupees !== undefined &&
        onboardingDraft.incomeRupees !== ''
      );
    }
    return true;
  })();


  const hero = STEP_HERO[(activeStep as 1 | 2 | 3 | 4)] || STEP_HERO[1];

  const continueButtonText =
    activeStep === 1
      ? (needsMobileOtp ? 'Verify mobile' : 'Continue')
      : activeStep === 2 ? 'Continue'
      : activeStep === 3 ? 'Continue'
      : 'Create account';

  const footerHint =
    activeStep === 1 && needsMobileOtp
      ? "We'll send a one-time code to confirm this number."
      : null;

  const reviewName = `${onboardingDraft.firstName} ${onboardingDraft.lastName}`.trim();
  const reviewEmail = (onboardingDraft.email || '').trim();
  const reviewPhoneDigits = (onboardingDraft.phone || phone || '').replace(/\D/g, '');
  const reviewPhoneLocal = dialDigits && reviewPhoneDigits.startsWith(dialDigits)
    ? reviewPhoneDigits.slice(dialDigits.length)
    : reviewPhoneDigits;
  const reviewPhoneDisplay = reviewPhoneLocal
    ? `${dial} ${reviewPhoneLocal}`
    : '';
  const reviewIncome = formatINRInput(onboardingDraft.incomeRupees || '') || '0';
  const reviewCash = formatINRInput(onboardingDraft.cashRupees || '') || '0';
  const reviewSavings = formatINRInput(onboardingDraft.savingsRupees || '') || '0';

  const selectedCountry =
    countryCodes.find((item) => item.dial === dial) || countryCodes[0];

  const firstNameValue =
    onboardingDraft.firstName.trim().toLowerCase() === 'expensio'
      ? ''
      : onboardingDraft.firstName;
  const lastNameValue =
    onboardingDraft.lastName.trim().toLowerCase() === 'user'
      ? ''
      : onboardingDraft.lastName;

  const emailContact = verifiedContacts.find((contact) => contact.id === 'email');
  const phoneContact = verifiedContacts.find((contact) => contact.id === 'phone');

  return (
    <>
      <AuthScaffold
        key={`setup-step-${activeStep}`}
        onBack={goBack}
        backA11yLabel={step === 1 ? 'Back to sign in' : 'Go back to previous step'}
        busy={loading}
        step={activeStep}
        totalSteps={4}
        titleLine1={hero.titleLine1}
        titleAccent={hero.titleAccent}
        subtitle={hero.subtitle}
        heroExtra={
          activeStep === 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change avatar"
              accessibilityState={{ disabled: loading }}
              disabled={loading}
              onPress={() => {
                if (loading) return;
                setAvatarPickerOpen(true);
              }}
              style={[styles.heroAvatarBlock, loading && styles.heroAvatarDisabled]}
            >
              <View style={styles.heroAvatarRing}>
                <CartoonAvatar id={selectedAvatarId} size={120} />
              </View>
              <Text style={styles.heroAvatarHint}>
                {loading ? 'Saving…' : 'Tap to change avatar'}
              </Text>
            </Pressable>
          ) : activeStep === 2 || activeStep === 4 ? null : (
            <AuthHeroVisual kind={hero.visual} />
          )
        }
        footer={(
          <View style={[styles.footerBlock, activeStep === 4 && styles.footerBlockReview]}>
            {error ? (
              <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text>
            ) : null}
            <PrimaryButton
              title={error ? 'Retry' : continueButtonText}
              disabled={!canContinue || loading}
              loading={loading}
              onPress={() => void next()}
            />
            {footerHint ? <Text style={styles.footerHint}>{footerHint}</Text> : null}
          </View>
        )}
      >
        <Animated.View
          key={`step-body-${activeStep}`}
          entering={FadeInDown.duration(authMotion.collapse + 60).easing(Easing.out(Easing.cubic))}
          style={[styles.form, activeStep === 4 && styles.formReview]}
        >
          {activeStep === 1 ? (
            <>
              <View style={styles.nameRow}>
                <View style={styles.nameHalf}>
                  <Field
                    label="First name"
                    value={firstNameValue}
                    placeholder="Apeksha"
                    autoCapitalize="words"
                    autoCorrect={false}
                    accessibilityLabel="First name"
                    editable={!loading}
                    onChangeText={(value) => {
                      if (loading) return;
                      firstNameDraft.current = value;
                      updateOnboardingDraft({ firstName: value });
                    }}
                  />
                </View>
                <View style={styles.nameHalf}>
                  <Field
                    label="Last name"
                    value={lastNameValue}
                    placeholder="Doe"
                    autoCapitalize="words"
                    autoCorrect={false}
                    accessibilityLabel="Last name"
                    editable={!loading}
                    onChangeText={(value) => {
                      if (loading) return;
                      lastNameDraft.current = value;
                      updateOnboardingDraft({ lastName: value });
                    }}
                  />
                </View>
              </View>

              {emailContact ? (
                <Field
                  label="Email"
                  value={emailContact.value}
                  editable={false}
                  accessibilityLabel="Email"
                  leftElement={
                    <View style={styles.contactIcon}>
                      <Ionicons name="mail-outline" size={16} color={authColors.accent} />
                    </View>
                  }
                  rightElement={
                    emailContact.isVerified ? (
                      <View style={styles.verifiedLottie} accessibilityLabel="Verified">
                        <AuthLottieIcon kind="checkCircle" size={28} tone="forest" />
                      </View>
                    ) : null
                  }
                />
              ) : null}

              {phoneContact ? (
                <Field
                  label="Mobile number"
                  value={phoneContact.value}
                  editable={false}
                  accessibilityLabel="Mobile number"
                  leftElement={
                    <View style={styles.contactIcon}>
                      <Ionicons name="call-outline" size={16} color={authColors.accent} />
                    </View>
                  }
                  rightElement={
                    phoneContact.isVerified ? (
                      <View style={styles.verifiedLottie} accessibilityLabel="Verified">
                        <AuthLottieIcon kind="checkCircle" size={28} tone="forest" />
                      </View>
                    ) : null
                  }
                />
              ) : null}

              {needsMobileNumber ? (
                <View style={styles.section}>
                  <PhoneField
                    label="Mobile number"
                    dial={dial}
                    phone={mobileDraft}
                    selected={selectedCountry as CountryCode}
                    error={error.toLowerCase().includes('mobile') ? error : undefined}
                    showValidCheck={isMobileReady}
                    loading={loading}
                    onDialChange={(nextDial, _country) => {
                      if (loading) return;
                      setPhoneCredentials(nextDial, mobileDraft);
                    }}
                    onPhoneChange={(value) => {
                      if (loading) return;
                      setError('');
                      const digits = value.replace(/\D/g, '');
                      setMobileDraft(digits.slice(0, dial === '+91' ? 10 : 15));
                    }}
                  />
                </View>
              ) : null}
            </>
          ) : null}

          {activeStep === 2 ? (
            <>
              <View style={styles.employmentGrid}>
                {employmentOptions.map((item, index) => {
                  const selected =
                    onboardingDraft.employmentType === item.value ||
                    onboardingDraft.employmentType?.toUpperCase() === item.backendType;
                  return (
                    <EmploymentTile
                      key={item.value}
                      item={item}
                      selected={selected}
                      index={index}
                      disabled={loading}
                      onPress={() => {
                        if (loading) return;
                        setError('');
                        updateOnboardingDraft({ employmentType: item.value });
                      }}
                    />
                  );
                })}
              </View>

              <IncomeAmountCard
                label={selectedEmployment.income}
                value={Number(onboardingDraft.incomeRupees) || 0}
                currencySymbol={currencySymbol}
                disabled={loading}
                onChangeValue={(value) =>
                  updateOnboardingDraft({ incomeRupees: String(Math.max(0, Math.trunc(value))) })
                }
              />
            </>
          ) : null}

          {activeStep === 3 ? (
            <View style={styles.balancesStack}>
              <IncomeAmountCard
                label="Cash"
                hint="Money you keep handy"
                mark="activity"
                value={Number(onboardingDraft.cashRupees) || 0}
                currencySymbol={currencySymbol}
                disabled={loading}
                onChangeValue={(value) =>
                  updateOnboardingDraft({ cashRupees: String(Math.max(0, Math.trunc(value))) })
                }
              />
              <View style={styles.balancesDivider} />
              <IncomeAmountCard
                label="Savings"
                hint="Set aside for later"
                mark="bookmark"
                value={Number(onboardingDraft.savingsRupees) || 0}
                currencySymbol={currencySymbol}
                disabled={loading}
                onChangeValue={(value) =>
                  updateOnboardingDraft({ savingsRupees: String(Math.max(0, Math.trunc(value))) })
                }
              />
            </View>
          ) : null}

          {activeStep === 4 ? (
            <View style={styles.reviewStack}>
              <View style={styles.reviewProfile}>
                <View style={styles.reviewAvatar}>
                  <CartoonAvatar id={selectedAvatarId} size={52} />
                </View>
                <View style={styles.reviewIdentity}>
                  <Text style={styles.reviewName} numberOfLines={1}>{reviewName}</Text>
                  {reviewEmail ? (
                    <Text style={styles.reviewMeta} numberOfLines={1}>{reviewEmail}</Text>
                  ) : null}
                  {reviewPhoneDisplay ? (
                    <Text style={styles.reviewMeta} numberOfLines={1}>{reviewPhoneDisplay}</Text>
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit profile details"
                  accessibilityState={{ disabled: loading }}
                  disabled={loading}
                  hitSlop={10}
                  onPress={() => {
                    if (loading) return;
                    setStep(1);
                  }}
                >
                  <Text style={[styles.editLink, loading && styles.editLinkDisabled]}>Edit</Text>
                </Pressable>
              </View>

              <View style={styles.reviewDivider} />

              <View style={styles.reviewBlock}>
                <View style={styles.reviewBlockHead}>
                  <View style={styles.incomeMark}>
                    <AuthLottieIcon
                      kind={selectedEmployment.lottie}
                      size={18}
                      compact
                      tone="forest"
                      loop={false}
                    />
                  </View>
                  <View style={styles.reviewBlockCopy}>
                    <Text style={styles.incomeCardLabel}>{selectedEmployment.label}</Text>
                    <Text style={styles.incomeCardHint}>Monthly income</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Edit work and income"
                    accessibilityState={{ disabled: loading }}
                    disabled={loading}
                    hitSlop={10}
                    onPress={() => {
                      if (loading) return;
                      setStep(2);
                    }}
                  >
                    <Text style={[styles.editLinkMuted, loading && styles.editLinkDisabled]}>Edit</Text>
                  </Pressable>
                </View>
                <Text style={styles.reviewHeroAmount}>
                  {currencySymbol}{reviewIncome}
                  <Text style={styles.reviewHeroAmountSuffix}> / mo</Text>
                </Text>
              </View>

              <View style={styles.reviewDivider} />

              <View style={styles.reviewBlock}>
                <View style={styles.reviewBlockHead}>
                  <View style={styles.incomeMark}>
                    <AuthLottieIcon kind="creditCard" size={18} compact tone="forest" loop={false} />
                  </View>
                  <View style={styles.reviewBlockCopy}>
                    <Text style={styles.incomeCardLabel}>Balances</Text>
                    <Text style={styles.incomeCardHint}>Cash and savings</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Edit balances"
                    accessibilityState={{ disabled: loading }}
                    disabled={loading}
                    hitSlop={10}
                    onPress={() => {
                      if (loading) return;
                      setStep(3);
                    }}
                  >
                    <Text style={[styles.editLinkMuted, loading && styles.editLinkDisabled]}>Edit</Text>
                  </Pressable>
                </View>
                <View style={styles.reviewBalances}>
                  <View style={styles.reviewBalanceTile}>
                    <View style={styles.reviewBalanceHead}>
                      <View style={styles.incomeMark}>
                        <AuthLottieIcon kind="activity" size={16} compact tone="forest" loop={false} />
                      </View>
                      <Text style={styles.incomeCardLabel}>Cash</Text>
                    </View>
                    <Text style={styles.reviewBalanceAmount}>
                      {currencySymbol}{reviewCash}
                    </Text>
                  </View>
                  <View style={styles.reviewBalanceTile}>
                    <View style={styles.reviewBalanceHead}>
                      <View style={styles.incomeMark}>
                        <AuthLottieIcon kind="bookmark" size={16} compact tone="forest" loop={false} />
                      </View>
                      <Text style={styles.incomeCardLabel}>Savings</Text>
                    </View>
                    <Text style={styles.reviewBalanceAmount}>
                      {currencySymbol}{reviewSavings}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          ) : null}
        </Animated.View>
      </AuthScaffold>

      <AvatarPickerBottomSheet
        visible={avatarPickerOpen && !loading}
        selectedAvatarId={selectedAvatarId}
        onSelect={(avatarId) => {
          if (loading) return;
          setSelectedAvatarId(avatarId);
          void saveAvatarPreference(avatarId).catch((err) => {
            logger.warn('Could not save avatar preference', err);
          });
        }}
        onClose={() => setAvatarPickerOpen(false)}
      />
    </>
  );
}

function EmploymentTile({
  item,
  selected,
  index,
  disabled = false,
  onPress,
}: {
  item: EmploymentOption;
  selected: boolean;
  index: number;
  disabled?: boolean;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="radio"
      accessibilityLabel={`${item.label}. ${item.detail}`}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        scale.value = withTiming(0.96, { duration: 80 }, () => {
          scale.value = withTiming(1, { duration: 120 });
        });
        onPress();
      }}
      entering={FadeIn.delay(index * 40).duration(180)}
      style={[
        styles.employmentTile,
        selected && styles.employmentTileActive,
        disabled && styles.employmentTileDisabled,
        animatedStyle,
      ]}
    >
      <View style={[styles.employmentIcon, selected && styles.employmentIconActive]}>
        <AuthLottieIcon
          kind={item.lottie}
          size={22}
          compact
          loop={selected}
          tone={selected ? 'lime' : 'forest'}
        />
      </View>
      <Text style={[styles.employmentLabel, selected && styles.employmentLabelActive]}>
        {item.label}
      </Text>
    </AnimatedPressable>
  );
}

function IncomeAmountCard({
  label,
  hint,
  mark,
  align = 'center',
  value,
  currencySymbol,
  disabled = false,
  onChangeValue,
}: {
  label: string;
  hint?: string;
  mark?: AuthLottieKind;
  align?: 'left' | 'center';
  value: number;
  currencySymbol: string;
  disabled?: boolean;
  onChangeValue: (value: number) => void;
}) {
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const cursorOpacity = useRef(new RNAnimated.Value(1)).current;
  const display = value > 0 ? formatINRInput(String(value)) : '';
  const isLeft = align === 'left';

  useEffect(() => {
    if (disabled) {
      inputRef.current?.blur();
      setFocused(false);
    }
  }, [disabled]);

  useEffect(() => {
    if (!focused || disabled) {
      cursorOpacity.setValue(0);
      return;
    }
    cursorOpacity.setValue(1);
    const animation = RNAnimated.loop(
      RNAnimated.sequence([
        RNAnimated.delay(450),
        RNAnimated.timing(cursorOpacity, { toValue: 0, duration: 350, useNativeDriver: true }),
        RNAnimated.timing(cursorOpacity, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [cursorOpacity, disabled, focused]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} input field`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        inputRef.current?.focus();
      }}
      style={[styles.incomeCard, isLeft && styles.incomeCardLeft, disabled && styles.incomeCardDisabled]}
    >
      <View style={styles.incomeCardHead}>
        {mark ? (
          <View style={styles.incomeMark}>
            <AuthLottieIcon kind={mark} size={18} compact tone="forest" loop={false} />
          </View>
        ) : null}
        <View style={styles.incomeCardCopy}>
          <Text style={styles.incomeCardLabel}>{label}</Text>
          {hint ? <Text style={styles.incomeCardHint}>{hint}</Text> : null}
        </View>
      </View>

      <View
        style={[
          styles.incomeAmountStage,
          isLeft ? styles.incomeAmountStageLeft : styles.incomeAmountStageCenter,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          layout={
            isLeft
              ? undefined
              : LinearTransition.duration(180).easing(Easing.out(Easing.cubic))
          }
          style={[
            styles.incomeAmountCluster,
            isLeft ? styles.incomeAmountClusterLeft : styles.incomeAmountClusterCenter,
          ]}
        >
          <Text style={styles.incomeCurrency}>{currencySymbol}</Text>
          <Text
            style={[
              styles.incomeAmountText,
              display ? styles.incomeAmountValue : styles.incomeAmountPlaceholder,
            ]}
          >
            {display || '0'}
          </Text>
          {focused ? (
            <RNAnimated.View
              style={[styles.incomeCursor, { opacity: cursorOpacity }]}
            />
          ) : null}
        </Animated.View>
        <TextInput
          ref={inputRef}
          value={display}
          editable={!disabled}
          onChangeText={(text) => {
            if (disabled) return;
            onChangeValue(parseINRInput(text));
          }}
          onFocus={() => {
            if (disabled) return;
            setFocused(true);
          }}
          onBlur={() => setFocused(false)}
          keyboardType="numeric"
          caretHidden
          selectTextOnFocus={false}
          autoCorrect={false}
          spellCheck={false}
          style={[
            styles.incomeTransparentInput,
            isLeft && styles.incomeTransparentInputLeft,
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: authSpacing.md,
    paddingBottom: authSpacing.md,
  },
  formReview: {
    gap: 0,
    paddingBottom: authSpacing.sm,
  },
  balancesStack: {
    gap: authSpacing.sm,
  },
  balancesDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: authColors.border,
  },
  footerBlock: {
    gap: authSpacing.xs,
  },
  footerBlockReview: {
    marginTop: authSpacing.md,
    paddingTop: authSpacing.sm,
  },
  inlineError: {
    ...authType.caption,
    color: authColors.error,
    fontFamily: fontFamilies.medium,
  },
  footerHint: {
    ...authType.caption,
    color: authColors.textSecondary,
    textAlign: 'center',
  },
  heroAvatarBlock: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: authSpacing.xs,
  },
  heroAvatarDisabled: {
    opacity: 0.55,
  },
  heroAvatarRing: {
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 2.5,
    borderColor: authColors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: authColors.white,
    overflow: 'hidden',
  },
  heroAvatarHint: {
    ...authType.caption,
    color: authColors.heroTextMuted,
    fontFamily: fontFamilies.medium,
  },
  nameRow: {
    flexDirection: 'row',
    gap: authSpacing.xs,
  },
  nameHalf: {
    flex: 1,
    minWidth: 0,
  },
  section: {
    gap: authSpacing.xs,
  },
  contactIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: authColors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedLottie: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  employmentGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: authSpacing.sm,
  },
  employmentTile: {
    width: '48%',
    height: 92,
    padding: authSpacing.sm,
    borderRadius: authLayout.fieldRadius,
    borderWidth: 1.5,
    borderColor: authColors.border,
    backgroundColor: authColors.white,
    justifyContent: 'space-between',
  },
  employmentTileDisabled: {
    opacity: 0.55,
  },
  employmentTileActive: {
    borderColor: authColors.deepGreen,
    backgroundColor: authColors.deepGreen,
  },
  employmentIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: authColors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  employmentIconActive: {
    backgroundColor: 'rgba(198, 243, 107, 0.22)',
  },
  employmentLabel: {
    ...authType.label,
    color: authColors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  employmentLabelActive: {
    color: authColors.white,
  },
  incomeCardDisabled: {
    opacity: 0.55,
  },
  incomeCard: {
    gap: 12,
  },
  incomeCardLeft: {
    gap: 12,
  },
  incomeCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
  },
  incomeMark: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: authColors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  incomeCardCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  incomeCardLabel: {
    ...authType.label,
    lineHeight: 18,
    color: authColors.textPrimary,
    fontFamily: fontFamilies.semibold,
    textAlign: 'left',
  },
  incomeCardHint: {
    ...authType.caption,
    lineHeight: 16,
    color: authColors.textSecondary,
  },
  incomeAmountStage: {
    position: 'relative',
    minHeight: 44,
    justifyContent: 'center',
  },
  incomeAmountStageCenter: {
    alignItems: 'center',
  },
  incomeAmountStageLeft: {
    alignItems: 'flex-start',
  },
  incomeAmountCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
  },
  incomeAmountClusterCenter: {
    justifyContent: 'center',
  },
  incomeAmountClusterLeft: {
    justifyContent: 'flex-start',
  },
  incomeCurrency: {
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -1,
    fontFamily: fontFamilies.extrabold,
    color: authColors.deepGreen,
    includeFontPadding: false,
  },
  incomeAmountText: {
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -1,
    fontFamily: fontFamilies.extrabold,
    includeFontPadding: false,
  },
  incomeAmountValue: {
    color: authColors.deepGreen,
  },
  incomeAmountPlaceholder: {
    color: '#B7B2A6',
  },
  incomeCursor: {
    width: 2.5,
    height: 30,
    borderRadius: 1,
    backgroundColor: authColors.deepGreen,
    marginLeft: 2,
  },
  incomeTransparentInput: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 36,
    lineHeight: 44,
    fontFamily: fontFamilies.extrabold,
    paddingVertical: 0,
    textAlign: 'center',
  },
  incomeTransparentInputLeft: {
    textAlign: 'left',
  },
  reviewStack: {
    gap: 0,
  },
  reviewProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.sm,
    paddingVertical: authSpacing.sm,
  },
  reviewAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: authColors.deepGreen,
  },
  reviewIdentity: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  reviewName: {
    ...authType.titleCompact,
    color: authColors.textPrimary,
  },
  reviewMeta: {
    ...authType.caption,
    color: authColors.textSecondary,
  },
  editLink: {
    ...authType.label,
    color: authColors.accent,
    fontFamily: fontFamilies.bold,
  },
  editLinkMuted: {
    ...authType.label,
    color: authColors.accent,
    fontFamily: fontFamilies.bold,
  },
  editLinkDisabled: {
    opacity: 0.4,
  },
  reviewDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: authColors.border,
    marginVertical: authSpacing.md,
  },
  reviewBlock: {
    gap: authSpacing.sm,
    paddingVertical: authSpacing.xs,
  },
  reviewBlockHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.sm,
  },
  reviewBlockCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  reviewHeroAmount: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1,
    fontFamily: fontFamilies.extrabold,
    color: authColors.deepGreen,
    textAlign: 'center',
    includeFontPadding: false,
    marginTop: authSpacing.xs,
  },
  reviewHeroAmountSuffix: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilies.medium,
    color: authColors.textSecondary,
  },
  reviewBalances: {
    flexDirection: 'row',
    gap: authSpacing.md,
    marginTop: authSpacing.sm,
  },
  reviewBalanceTile: {
    flex: 1,
    minWidth: 0,
    gap: 12,
    paddingVertical: authSpacing.xs,
  },
  reviewBalanceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
  },
  reviewBalanceAmount: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.6,
    fontFamily: fontFamilies.extrabold,
    color: authColors.deepGreen,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
