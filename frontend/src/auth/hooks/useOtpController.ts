import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, TextInput } from 'react-native';
import { STORAGE_KEYS, removeValue } from '../../core/storage/localPersistence';
import { useApp } from '../../context/AppContext';
import { OTP_RESEND_SECONDS } from '../../data/config';
import { countryCodes } from '../../data/mock';
import type { AuthStackParamList } from '../../navigation/AuthStack';
import { onboardingApi } from '../../services/api/onboardingApi';
import { verificationApi } from '../../services/api/verificationApi';
import {
  readChallenge,
  restoreChallenge,
  sendEmailOtp,
  sendOtp,
  verifyEmailOtp,
  verifyOtp,
} from '../../services/authApi';
import { normalizeAuthError } from '../../utils/errorNormalization';
import { maskEmail, maskPhone } from '../../utils/format';
import { AUTH_MESSAGES, validateOtpLength } from '../logic/validators';

export function useOtpController() {
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const {
    verificationChannel,
    verificationTarget,
    verificationReturnPhase,
    otpCooldownSeconds,
    phone,
    countryCode,
    setAuthPhase,
    setVerification,
    setPhoneCredentials,
    setPhoneVerified,
    setOnboardingStep,
    updateOnboardingDraft,
    onboardingDraft,
    applyAuthSession,
    showToast,
  } = useApp();

  const isEmail = verificationChannel === 'email';
  const isSetupPhoneLink = !isEmail && verificationReturnPhase === 'setup';
  const initialCooldown = otpCooldownSeconds ?? OTP_RESEND_SECONDS;
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [lockedOut, setLockedOut] = useState(false);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(initialCooldown);
  const [resending, setResending] = useState(false);

  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const isVerifyingRef = useRef(false);
  const verifySucceededRef = useRef(false);
  const lockedOutRef = useRef(false);
  const isResendingRef = useRef(false);
  const countryIso = countryCodes.find((item) => item.dial === countryCode)?.code;

  // New challenge (email → mobile, etc.): AuthStack may reuse the same Otp
  // route instance, so always clear leftover success/loading/OTP state.
  useEffect(() => {
    verifySucceededRef.current = false;
    isVerifyingRef.current = false;
    setLoading(false);
    setOtp('');
    setError('');
    lockedOutRef.current = false;
    setLockedOut(false);
    setSeconds(otpCooldownSeconds ?? OTP_RESEND_SECONDS);

    const timer = setTimeout(() => {
      if (isVerifyingRef.current || verifySucceededRef.current) return;
      inputRef.current?.focus();
    }, 180);

    return () => {
      clearTimeout(timer);
    };
    // otpCooldownSeconds intentionally omitted — handled below so success handoff
    // clearing cooldown does not flash empty boxes before Setup mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only on new challenge
  }, [verificationChannel, verificationTarget]);

  useEffect(() => {
    // After a successful verify, applyAuthSession clears cooldown while Otp is
    // still mounted — do not wipe the UI for that brief handoff window.
    if (isVerifyingRef.current || verifySucceededRef.current) return;
    setSeconds(otpCooldownSeconds ?? OTP_RESEND_SECONDS);
  }, [otpCooldownSeconds]);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const verify = useCallback(async (value = otp) => {
    if (loading || isVerifyingRef.current || lockedOutRef.current) return;
    const lengthError = validateOtpLength(value);
    if (lengthError) {
      setError(lengthError);
      AccessibilityInfo.announceForAccessibility?.(lengthError);
      return;
    }

    isVerifyingRef.current = true;
    setLoading(true);
    setError('');
    // Dismiss once for verify — do not auto-refocus on failure (avoids keypad
    // flash + cream-sheet scroll glitch that hides the OTP boxes).
    Keyboard.dismiss();
    inputRef.current?.blur();
    try {
      if (isSetupPhoneLink) {
        const targetPhone = (phone || verificationTarget || '').replace(/\D/g, '');
        await verificationApi.verifyMobile({
          phone: targetPhone,
          otp: value,
          countryCode: countryIso,
          challengeId: readChallenge(targetPhone) || undefined,
        });
        const firstName = onboardingDraft.firstName.trim();
        const lastName = onboardingDraft.lastName.trim();
        const email = onboardingDraft.email.trim().toLowerCase();
        if (firstName.length < 2 || lastName.length < 1) {
          throw new Error(AUTH_MESSAGES.setupNameGate);
        }
        await onboardingApi.updateProfile({
          firstName,
          lastName,
          email: email || undefined,
          phone: targetPhone,
          countryCode: countryIso,
        });
        setPhoneCredentials(countryCode, targetPhone);
        updateOnboardingDraft({ phone: targetPhone });
        setPhoneVerified(true);
        setOnboardingStep(2);
        void removeValue(STORAGE_KEYS.pendingVerification).catch(() => {});
        verifySucceededRef.current = true;
        setAuthPhase('setup');
        // Keep loading/OTP UI until Setup mounts — clearing here flashes empty boxes.
        return;
      }

      const response = isEmail
        ? await verifyEmailOtp(verificationTarget, value)
        : await verifyOtp(phone || verificationTarget, value, countryIso);
      verifySucceededRef.current = true;
      await applyAuthSession(response);
      // Keep loading true until AuthStack leaves Otp (avoids ~1s empty OTP flash).
    } catch (requestError) {
      verifySucceededRef.current = false;
      const normalized = normalizeAuthError(requestError, 'otp');
      setError(normalized.message || AUTH_MESSAGES.otpMismatchFallback);
      setOtp('');
      if (normalized.isLockedOut) {
        lockedOutRef.current = true;
        setLockedOut(true);
      }
      AccessibilityInfo.announceForAccessibility?.(normalized.message);
    } finally {
      if (!verifySucceededRef.current) {
        setLoading(false);
        isVerifyingRef.current = false;
      }
    }
  }, [
    applyAuthSession,
    countryCode,
    countryIso,
    isEmail,
    isSetupPhoneLink,
    loading,
    onboardingDraft.email,
    onboardingDraft.firstName,
    onboardingDraft.lastName,
    otp,
    phone,
    setAuthPhase,
    setOnboardingStep,
    setPhoneCredentials,
    setPhoneVerified,
    updateOnboardingDraft,
    verificationTarget,
  ]);

  const resend = async () => {
    if (isResendingRef.current || resending || seconds > 0 || loading) return;
    isResendingRef.current = true;
    setResending(true);
    setError('');
    try {
      let cooldown = OTP_RESEND_SECONDS;
      if (isEmail) {
        const res = await sendEmailOtp(verificationTarget);
        if (res.resendCooldownSeconds) cooldown = res.resendCooldownSeconds;
        setVerification('email', verificationTarget, cooldown, res.challengeId);
      } else if (isSetupPhoneLink) {
        const rawPhone = (phone || verificationTarget || '').trim();
        const targetPhone = rawPhone.replace(/\D/g, '') || rawPhone;
        const res = await verificationApi.startMobileVerification({
          phone: targetPhone,
          countryCode: countryIso,
        });
        if (res.data?.challengeId) restoreChallenge(targetPhone, res.data.challengeId);
        if (res.data?.resendCooldownSeconds) cooldown = res.data.resendCooldownSeconds;
        setVerification('phone', targetPhone, cooldown, res.data?.challengeId, 'setup');
      } else {
        const rawPhone = (phone || verificationTarget || '').trim();
        const activePhone = rawPhone.replace(/\D/g, '');
        const targetPhone = activePhone || rawPhone;
        const res = await sendOtp(targetPhone, countryIso);
        if (res.resendCooldownSeconds) cooldown = res.resendCooldownSeconds;
        setVerification('phone', targetPhone, cooldown, res.challengeId);
      }
      setSeconds(cooldown);
      setOtp('');
      lockedOutRef.current = false;
      setLockedOut(false);
      showToast('success', AUTH_MESSAGES.otpResendToast);
      AccessibilityInfo.announceForAccessibility?.(AUTH_MESSAGES.otpResendA11y);
      inputRef.current?.focus();
    } catch (requestError) {
      const normalized = normalizeAuthError(requestError, 'otp');
      if (normalized.retryAfterSeconds) {
        setSeconds(normalized.retryAfterSeconds);
      }
      setError(normalized.message);
      AccessibilityInfo.announceForAccessibility?.(normalized.message);
    } finally {
      isResendingRef.current = false;
      setResending(false);
    }
  };

  const maskedTarget = isEmail
    ? maskEmail(verificationTarget)
    : maskPhone(countryCode, phone || verificationTarget);

  const editAction = () => {
    if (loading || resending) return;
    setOtp('');
    setError('');
    if (isSetupPhoneLink) {
      setAuthPhase('setup');
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    setAuthPhase(verificationReturnPhase === 'setup' ? 'setup' : verificationReturnPhase);
  };

  const onOtpChange = (value: string) => {
    setOtp(value);
    if (error) setError('');
  };

  const onComplete = (code: string) => {
    if (!loading && !lockedOut) void verify(code);
  };

  return {
    otp,
    error,
    lockedOut,
    loading,
    seconds,
    resending,
    isEmail,
    isSetupPhoneLink,
    maskedTarget,
    inputRef,
    isVerifyingRef,
    lockedOutRef,
    isResendingRef,
    verify,
    resend,
    editAction,
    onOtpChange,
    onComplete,
    lockedBannerMessage: error || AUTH_MESSAGES.otpLockedBanner,
    step: isSetupPhoneLink ? 1 : 2,
    totalSteps: isSetupPhoneLink ? 4 : 2,
    editLabel: isEmail ? 'Edit email' : 'Edit number',
    backA11yLabel: isSetupPhoneLink
      ? 'Back to basics'
      : isEmail
        ? 'Change email address'
        : 'Change mobile number',
  };
}
