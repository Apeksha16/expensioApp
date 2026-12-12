import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  useResetPasswordController,
  type RecoveryCredentialMode,
} from '../../auth/hooks';
import { authColors, authLayout, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import {
  AuthHeroVisual,
  AuthScaffold,
  Banner,
  Field,
  OtpInput,
  PasswordField,
  PrimaryButton,
  StrengthBar,
} from '../../components/auth';
import { formatCountdown } from '../../utils/errorNormalization';

function ModeTabs({
  value,
  onChange,
}: {
  value: RecoveryCredentialMode;
  onChange: (next: RecoveryCredentialMode) => void;
}) {
  const options: { key: RecoveryCredentialMode; label: string }[] = [
    { key: 'otp', label: '6-digit code' },
    { key: 'token', label: 'Reset token' },
  ];

  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {options.map((option) => {
        const active = value === option.key;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.key)}
            style={[styles.tab, active && styles.tabActive]}
          >
            <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ResetPasswordScreen() {
  const {
    credentialMode,
    otp,
    resetToken,
    newPassword,
    confirmPassword,
    error,
    seconds,
    resending,
    resentNotice,
    loading,
    isReady,
    masked,
    setCredentialMode,
    setOtp,
    setResetToken,
    setNewPassword,
    setConfirmPassword,
    handleResend,
    handleReset,
    goBack,
    confirmMismatchMessage,
  } = useResetPasswordController();

  return (
    <AuthScaffold
      onBack={goBack}
      busy={loading || resending}
      backA11yLabel="Back to forgot password"
      step={2}
      totalSteps={2}
      titleLine1="Set a new"
      titleAccent="password"
      subtitle={`Enter the code or token sent to ${masked}.`}
      heroExtra={<AuthHeroVisual kind="shield" />}
      footer={(
        <PrimaryButton
          title="Reset password"
          loading={loading}
          disabled={!isReady || loading}
          onPress={() => void handleReset()}
        />
      )}
    >
      <ModeTabs value={credentialMode} onChange={setCredentialMode} />

      {credentialMode === 'otp' ? (
        <View style={styles.codeSection}>
          <Text style={styles.codeLabel}>Verification code</Text>
          <OtpInput
            value={otp}
            hasError={Boolean(error) && credentialMode === 'otp'}
            onChange={setOtp}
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
      ) : (
        <Field
          label="Reset token"
          value={resetToken}
          onChangeText={setResetToken}
          placeholder="Paste reset token"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={128}
        />
      )}

      <PasswordField
        label="New password"
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="Enter new password"
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
      />

      <StrengthBar password={newPassword} />

      <PasswordField
        label="Confirm new password"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Re-enter your new password"
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        error={confirmMismatchMessage}
        onSubmitEditing={() => void handleReset()}
      />

      {error ? (
        <Banner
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
  tabs: {
    flexDirection: 'row',
    gap: authSpacing.xs,
    backgroundColor: authColors.surfaceMuted,
    borderRadius: authLayout.fieldRadius,
    padding: authSpacing.xxs,
  },
  tab: {
    flex: 1,
    minHeight: authLayout.hit - 8,
    borderRadius: authLayout.fieldRadius - 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: authSpacing.sm,
  },
  tabActive: {
    backgroundColor: authColors.white,
  },
  tabLabel: {
    ...authType.label,
    color: authColors.textSecondary,
  },
  tabLabelActive: {
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
  },
  codeSection: {
    gap: authSpacing.xs,
  },
  codeLabel: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
  },
  resendRow: {
    minHeight: authLayout.hit - 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resendMuted: {
    ...authType.label,
    color: authColors.textSecondary,
  },
  seconds: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  resendButton: {
    minHeight: authLayout.hit - 8,
    justifyContent: 'center',
  },
  resendLink: {
    ...authType.label,
    color: authColors.accent,
    fontFamily: fontFamilies.bold,
    textDecorationLine: 'underline',
  },
  codeSentTag: {
    ...authType.caption,
    color: authColors.accent,
    fontFamily: fontFamilies.bold,
  },
});
