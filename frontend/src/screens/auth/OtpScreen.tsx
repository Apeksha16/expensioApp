import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AuthBanner, AuthScaffold } from '../../components/auth';
import { FieldError } from '../../components/FieldError';
import { OtpInput } from '../../components/OtpInput';
import { PrimaryButton } from '../../components/PrimaryButton';
import { STORAGE_KEYS, removeValue } from '../../core/storage/localPersistence';
import { useApp } from '../../context/AppContext';
import { OTP_RESEND_SECONDS } from '../../data/config';
import { countryCodes } from '../../data/mock';
import type { AuthStackParamList } from '../../navigation/AuthStack';
import { onboardingApi } from '../../services/api/onboardingApi';
import { verificationApi } from '../../services/api/verificationApi';
import { readChallenge, sendEmailOtp, sendOtp, restoreChallenge, verifyEmailOtp, verifyOtp } from '../../services/authApi';
import { fontFamilies, colors, layout, radius, spacing, typography } from '../../theme';
import { formatCountdown, normalizeAuthError } from '../../utils/errorNormalization';
import { maskEmail, maskPhone } from '../../utils/format';

export function OtpScreen() {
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
  const lockedOutRef = useRef(false);
  const isResendingRef = useRef(false);
  const countryIso = countryCodes.find((item) => item.dial === countryCode)?.code;

  useEffect(() => {
    setOtp('');
    setError('');
    lockedOutRef.current = false;
    setLockedOut(false);
    setSeconds(otpCooldownSeconds ?? OTP_RESEND_SECONDS);

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 180);

    return () => {
      clearTimeout(timer);
      setOtp('');
      setError('');
    };
  }, [otpCooldownSeconds, verificationChannel, verificationTarget]);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const verify = useCallback(async (value = otp) => {
    if (loading || isVerifyingRef.current || lockedOutRef.current) return;
    if (value.length !== 6) {
      const msg = 'Enter the 6-digit code.';
      setError(msg);
      AccessibilityInfo.announceForAccessibility?.(msg);
      return;
    }

    isVerifyingRef.current = true;
    setLoading(true);
    setError('');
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
          throw new Error('Add your first and last name on the basics page, then verify again.');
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
        setOtp('');
        void removeValue(STORAGE_KEYS.pendingVerification).catch(() => {});
        setAuthPhase('setup');
        return;
      }

      const response = isEmail
        ? await verifyEmailOtp(verificationTarget, value)
        : await verifyOtp(phone || verificationTarget, value, countryIso);
      await applyAuthSession(response);
      setOtp('');
    } catch (requestError) {
      const normalized = normalizeAuthError(requestError, 'otp');
      setError(normalized.message || "That code didn't match. Try again.");
      setOtp('');
      if (normalized.isLockedOut) {
        lockedOutRef.current = true;
        setLockedOut(true);
      }
      AccessibilityInfo.announceForAccessibility?.(normalized.message);
    } finally {
      setLoading(false);
      isVerifyingRef.current = false;
      if (!lockedOutRef.current) {
        requestAnimationFrame(() => inputRef.current?.focus());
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
      showToast('success', 'New code sent.');
      AccessibilityInfo.announceForAccessibility?.('A new verification code has been sent.');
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

  return (
    <AuthScaffold
      onBack={editAction}
      backAccessibilityLabel={
        isSetupPhoneLink
          ? 'Back to basics'
          : isEmail
            ? 'Change email address'
            : 'Change mobile number'
      }
      step={isSetupPhoneLink ? 1 : 2}
      totalSteps={isSetupPhoneLink ? 4 : 2}
      icon={isEmail ? 'mail-outline' : 'key-outline'}
      titleLine1="Enter the"
      titleAccent="code"
      subtitle={
        isSetupPhoneLink
          ? 'Confirm your mobile to continue setup'
          : isEmail
            ? 'Sent to your email'
            : 'Sent by SMS to'
      }
      heroExtra={(
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isSetupPhoneLink
              ? 'Edit mobile number'
              : isEmail
                ? 'Edit email address'
                : 'Edit mobile number'
          }
          onPress={editAction}
          style={({ pressed }) => [styles.contactChip, pressed && styles.chipPressed]}
        >
          <Text style={styles.targetText} numberOfLines={1}>{maskedTarget}</Text>
          <Ionicons name="pencil" size={14} color={colors.surprise} />
        </Pressable>
      )}
      stickyFooter={(
        <PrimaryButton
          title="Verify"
          variant="lime"
          surface="dark"
          loading={loading}
          disabled={otp.length !== 6 || loading || lockedOut}
          onPress={() => void verify()}
          style={styles.verifyButton}
        />
      )}
    >
      <View style={styles.form}>
        <Text style={styles.label}>Verification code</Text>
        <OtpInput
          value={otp}
          hasError={Boolean(error)}
          disabled={loading || lockedOut}
          inputRef={inputRef}
          onChange={(value) => {
            setOtp(value);
            if (error) setError('');
          }}
          onComplete={(code) => {
            if (!loading && !lockedOut) void verify(code);
          }}
        />

        <FieldError message={error} />

        {lockedOut ? (
          <AuthBanner
            kind="error"
            message={error || 'Too many attempts. Request a new code.'}
            actionLabel={seconds <= 0 ? 'Resend' : undefined}
            onAction={seconds <= 0 ? () => void resend() : undefined}
          />
        ) : null}

        <View style={styles.resendRow}>
          {seconds > 0 ? (
            <Text style={styles.resendMuted} accessibilityLiveRegion="polite">
              Didn&apos;t get it? Resend in{' '}
              <Text style={styles.seconds}>{formatCountdown(seconds)}</Text>
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Resend verification code"
              accessibilityState={{ disabled: resending || loading, busy: resending }}
              onPress={() => void resend()}
              disabled={resending || loading}
              hitSlop={8}
              style={styles.resendButton}
            >
              <Text style={styles.resendLink}>{resending ? 'Sending…' : 'Resend code'}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.sm,
  },
  label: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
  },
  contactChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xxs,
    minHeight: layout.touchTarget - 8,
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.heroChipBg,
    maxWidth: '100%',
  },
  chipPressed: {
    opacity: 0.85,
  },
  targetText: {
    ...typography.captionMedium,
    color: colors.heroText,
    fontFamily: fontFamilies.bold,
  },
  resendRow: {
    minHeight: layout.touchTarget - 8,
    justifyContent: 'center',
  },
  resendMuted: {
    ...typography.captionMedium,
    color: colors.textSecondary,
  },
  seconds: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.extrabold,
    fontVariant: ['tabular-nums'],
  },
  resendButton: {
    alignSelf: 'flex-start',
    minHeight: layout.touchTarget - 8,
    justifyContent: 'center',
  },
  resendLink: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
    textDecorationLine: 'underline',
  },
  verifyButton: {
    minHeight: layout.buttonHeight,
  },
});
