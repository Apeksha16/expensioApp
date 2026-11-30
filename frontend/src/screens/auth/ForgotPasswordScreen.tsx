import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AuthBanner, AuthScaffold } from '../../components/auth';
import { InputField } from '../../components/InputField';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../context/AppContext';
import { requestPasswordReset } from '../../services/authApi';
import { colors, fontFamilies, layout, radius, spacing, typography } from '../../theme';
import { normalizeAuthError } from '../../utils/errorNormalization';

export function ForgotPasswordScreen() {
  const {
    passwordResetEmail,
    setPasswordResetEmail,
    setAuthPhase,
  } = useApp();

  const [email, setEmail] = useState(passwordResetEmail || '');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);

  const normalizedEmail = email.trim().toLowerCase();
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    if (!isValidEmail) {
      setFieldError('Enter a valid email address.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError('');
    setFieldError('');
    try {
      await requestPasswordReset(normalizedEmail);
      setPasswordResetEmail(normalizedEmail);
      setConfirmation('If an account exists for that email, we sent reset instructions.');
      setAuthPhase('reset_password');
    } catch (requestError) {
      setError(normalizeAuthError(requestError, 'recovery').message);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <AuthScaffold
      onBack={() => setAuthPhase('email')}
      backAccessibilityLabel="Back to email login"
      step={1}
      totalSteps={2}
      icon="key-outline"
      titleLine1="Recover your"
      titleAccent="password"
      subtitle="We'll email reset instructions if an account exists."
      stickyFooter={(
        <PrimaryButton
          title="Send reset instructions"
          variant="lime"
          surface="dark"
          loading={loading}
          disabled={!isValidEmail || loading}
          onPress={() => void submit()}
          style={styles.ctaButton}
        />
      )}
    >
      <InputField
        label="Email address"
        value={email}
        onChangeText={(value) => {
          setEmail(value.slice(0, 254));
          setError('');
          setFieldError('');
          setConfirmation('');
        }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        maxLength={254}
        returnKeyType="done"
        error={fieldError}
        onBlur={() => {
          if (email.trim() && !isValidEmail) {
            setFieldError('Enter a valid email address.');
          }
        }}
        onSubmitEditing={() => void submit()}
      />

      <View style={styles.secureHint}>
        <Ionicons name="shield-checkmark-outline" size={12} color={colors.textSecondary} />
        <Text style={styles.helper}>
          For your security, we never confirm whether an email is registered.
        </Text>
      </View>

      {confirmation ? (
        <View style={styles.infoBox} accessibilityRole="alert">
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.accent} />
          <Text style={styles.infoText}>{confirmation}</Text>
        </View>
      ) : null}

      {error ? (
        <AuthBanner
          kind="error"
          message={error}
          actionLabel="Retry"
          onAction={() => void submit()}
        />
      ) : null}
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  secureHint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xxs,
  },
  helper: {
    flex: 1,
    ...typography.caption,
    color: colors.textSecondary,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  infoText: {
    ...typography.captionMedium,
    color: colors.accentDark,
    flex: 1,
    fontFamily: fontFamilies.medium,
  },
  ctaButton: {
    minHeight: layout.buttonHeight,
  },
});
