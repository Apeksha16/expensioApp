import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthBanner, AuthScaffold } from '../../components/auth';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { InputField } from '../../components/InputField';
import { OtpInput } from '../../components/OtpInput';
import { PasswordRequirements } from '../../components/PasswordRequirements';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useApp } from '../../context/AppContext';
import { OTP_RESEND_SECONDS } from '../../data/config';
import { requestPasswordReset, submitPasswordReset } from '../../services/authApi';
import { colors, fontFamilies, layout, spacing, typography } from '../../theme';
import { formatCountdown, normalizeAuthError } from '../../utils/errorNormalization';
import { maskEmail } from '../../utils/format';
import { validatePasswordPolicy } from '../../utils/validation';

type RecoveryCredentialMode = 'otp' | 'token';

export function ResetPasswordScreen() {
  const {
    passwordResetEmail,
    pendingResetToken,
    setPendingResetToken,
    setAuthPhase,
    showToast,
  } = useApp();

  const [credentialMode, setCredentialMode] = useState<RecoveryCredentialMode>('token');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState(pendingResetToken || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(OTP_RESEND_SECONDS);
  const [resending, setResending] = useState(false);
  const [resentNotice, setResentNotice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (pendingResetToken) {
      setResetToken(pendingResetToken);
      setCredentialMode('token');
      setPendingResetToken('');
    }
  }, [pendingResetToken, setPendingResetToken]);

  useEffect(() => {
    return () => {
      setOtp('');
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
    };
  }, []);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const confirmMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const hasValidCodeOrToken = credentialMode === 'otp'
    ? otp.length === 6
    : resetToken.trim().length >= 8;
  const isReady = hasValidCodeOrToken
    && validatePasswordPolicy(newPassword) === null
    && newPassword === confirmPassword;

  const handleResend = async () => {
    if (resending || seconds > 0 || !passwordResetEmail) return;
    setResending(true);
    setError('');
    setResentNotice(false);
    try {
      await requestPasswordReset(passwordResetEmail);
      setSeconds(OTP_RESEND_SECONDS);
      setOtp('');
      setResentNotice(true);
      showToast('success', 'Reset instructions sent.');
    } catch (err) {
      const normalized = normalizeAuthError(err, 'recovery');
      if (normalized.retryAfterSeconds) {
        setSeconds(normalized.retryAfterSeconds);
      }
      setError(normalized.message);
    } finally {
      setResending(false);
    }
  };

  const handleReset = async () => {
    if (loading || isSubmittingRef.current) return;
    if (!hasValidCodeOrToken) {
      setError(credentialMode === 'otp' ? 'Enter the 6-digit code.' : 'Enter the reset token from your email.');
      return;
    }
    const pwdError = validatePasswordPolicy(newPassword);
    if (pwdError) {
      setError(pwdError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      await submitPasswordReset(
        credentialMode === 'otp'
          ? { email: passwordResetEmail, otp, newPassword }
          : { token: resetToken.trim(), newPassword },
      );
      showToast('success', 'Password reset. Sign in with your new password.');
      setAuthPhase('email');
    } catch (err) {
      setError(normalizeAuthError(err, 'recovery').message);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const masked = passwordResetEmail ? maskEmail(passwordResetEmail) : 'your email';

  return (
    <AuthScaffold
      onBack={() => setAuthPhase('forgot_password')}
      backAccessibilityLabel="Back to forgot password"
      step={2}
      totalSteps={2}
      icon="shield-checkmark-outline"
      titleLine1="Set a new"
      titleAccent="password"
      subtitle={`Enter the code or token sent to ${masked}.`}
      topSlot={(
        <SegmentedControl
          options={[
            { key: 'otp' as const, label: '6-digit code' },
            { key: 'token' as const, label: 'Reset token' },
          ]}
          value={credentialMode}
          variant="hero"
          onChange={(next) => {
            setCredentialMode(next);
            setError('');
          }}
        />
      )}
      stickyFooter={(
        <PrimaryButton
          title="Reset password"
          variant="lime"
          surface="dark"
          loading={loading}
          disabled={!isReady || loading}
          onPress={() => void handleReset()}
          style={styles.ctaButton}
        />
      )}
    >
      <CollapsibleSection open={credentialMode === 'otp'} estimatedHeight={140}>
        <View style={styles.codeSection}>
          <Text style={styles.codeLabel}>Verification code</Text>
          <OtpInput
            value={otp}
            hasError={Boolean(error) && credentialMode === 'otp'}
            onChange={(value) => {
              setOtp(value);
              if (error) setError('');
            }}
          />
          <View style={styles.resendRow}>
            {seconds > 0 ? (
              <Text style={styles.resendMuted}>
                Didn&apos;t get it? Resend in{' '}
                <Text style={styles.seconds}>{formatCountdown(seconds)}</Text>
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Resend reset instructions"
                onPress={() => void handleResend()}
                disabled={resending}
                style={styles.resendButton}
              >
                <Text style={styles.resendLink}>{resending ? 'Sending…' : 'Resend instructions'}</Text>
              </Pressable>
            )}
            {resentNotice ? <Text style={styles.codeSentTag}>Code sent</Text> : null}
          </View>
        </View>
      </CollapsibleSection>

      <CollapsibleSection open={credentialMode === 'token'} estimatedHeight={88}>
        <InputField
          label="Reset token"
          value={resetToken}
          onChangeText={(value) => { setResetToken(value.slice(0, 128)); setError(''); }}
          placeholder="Paste reset token"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={128}
        />
      </CollapsibleSection>

      <InputField
        label="New password"
        value={newPassword}
        onChangeText={(value) => { setNewPassword(value.slice(0, 128)); setError(''); }}
        placeholder="Enter new password"
        secureTextEntry
        showPasswordToggle
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        onFocus={() => setPasswordFocused(true)}
        onBlur={() => setPasswordFocused(false)}
      />

      <View style={styles.secureHint}>
        <Ionicons name="lock-closed-outline" size={12} color={colors.textSecondary} />
        <Text style={styles.secureHintText}>Choose a strong, unique password</Text>
      </View>

      <PasswordRequirements
        password={newPassword}
        visible={passwordFocused || newPassword.length > 0}
      />

      <InputField
        label="Confirm new password"
        value={confirmPassword}
        onChangeText={(value) => { setConfirmPassword(value.slice(0, 128)); setError(''); }}
        placeholder="Re-enter your new password"
        secureTextEntry
        showPasswordToggle
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        error={confirmMismatch ? 'Passwords do not match.' : undefined}
        onSubmitEditing={() => void handleReset()}
      />

      {error ? (
        <AuthBanner
          kind="error"
          message={error}
          actionLabel="Retry"
          onAction={() => void handleReset()}
        />
      ) : null}
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  codeSection: {
    gap: spacing.xs,
  },
  codeLabel: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
  },
  resendRow: {
    minHeight: layout.touchTarget - 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resendMuted: {
    ...typography.captionMedium,
    color: colors.textSecondary,
  },
  seconds: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  resendButton: {
    minHeight: layout.touchTarget - 8,
    justifyContent: 'center',
  },
  resendLink: {
    ...typography.captionMedium,
    color: colors.accent,
    fontFamily: fontFamilies.bold,
    textDecorationLine: 'underline',
  },
  codeSentTag: {
    ...typography.micro,
    color: colors.income,
    fontFamily: fontFamilies.bold,
  },
  secureHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    marginTop: -spacing.xxs,
  },
  secureHintText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  ctaButton: {
    minHeight: layout.buttonHeight,
  },
});
