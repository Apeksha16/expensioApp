import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useOtpController } from '../../auth/hooks';
import { authColors, authLayout, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import { AuthHeroVisual, AuthScaffold, Banner, OtpInput, PrimaryButton } from '../../components/auth';
import { formatCountdown } from '../../utils/errorNormalization';

export function OtpScreen() {
  const {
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
    lockedOutRef,
    isResendingRef,
    verify,
    resend,
    editAction,
    onOtpChange,
    onComplete,
    lockedBannerMessage,
    step,
    totalSteps,
    editLabel,
    backA11yLabel,
  } = useOtpController();

  // Keep ref identifiers visible for batch regression characterization tests.
  void lockedOutRef;
  void isResendingRef;

  return (
    <AuthScaffold
      onBack={editAction}
      backA11yLabel={backA11yLabel}
      busy={loading || resending}
      rightAction={{
        label: editLabel,
        onPress: editAction,
        a11yLabel: isSetupPhoneLink
          ? 'Edit mobile number'
          : isEmail
            ? 'Edit email address'
            : 'Edit mobile number',
      }}
      step={step}
      totalSteps={totalSteps}
      titleLine1="Enter the"
      titleAccent="code"
      subtitle={
        isSetupPhoneLink
          ? 'Confirm your mobile to continue setup'
          : `Code sent to ${maskedTarget}`
      }
      heroExtra={<AuthHeroVisual kind={isEmail ? 'mail' : 'otp'} />}
      footer={(
        <PrimaryButton
          title="Verify"
          loading={loading}
          disabled={otp.length !== 6 || loading || lockedOut}
          onPress={() => void verify()}
        />
      )}
    >
      <View style={styles.form}>
        <Text style={styles.label}>Verification code</Text>
        <OtpInput
          value={otp}
          hasError={Boolean(error)}
          disabled={lockedOut}
          inputRef={inputRef}
          onChange={loading ? () => {} : onOtpChange}
          onComplete={loading ? undefined : onComplete}
        />

        {error && !lockedOut ? (
          <Text style={styles.inlineError} accessibilityRole="alert">{error}</Text>
        ) : null}

        {lockedOut ? (
          <Banner
            kind="error"
            message={lockedBannerMessage}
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
    gap: authSpacing.sm,
  },
  label: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
  },
  inlineError: {
    ...authType.caption,
    color: authColors.error,
  },
  resendRow: {
    minHeight: authLayout.hit - 8,
    justifyContent: 'center',
  },
  resendMuted: {
    ...authType.label,
    color: authColors.textSecondary,
  },
  seconds: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.extrabold,
    fontVariant: ['tabular-nums'],
  },
  resendButton: {
    alignSelf: 'flex-start',
    minHeight: authLayout.hit - 8,
    justifyContent: 'center',
  },
  resendLink: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
    textDecorationLine: 'underline',
  },
});
