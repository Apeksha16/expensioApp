import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AuthBanner, AuthDivider, AuthScaffold } from '../../components/auth';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { InputField } from '../../components/InputField';
import { PasswordRequirements } from '../../components/PasswordRequirements';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useApp } from '../../context/AppContext';
import { authenticateEmail } from '../../services/authApi';
import { fontFamilies, colors, layout, spacing, typography } from '../../theme';
import { normalizeAuthError } from '../../utils/errorNormalization';
import { validatePasswordPolicy } from '../../utils/validation';

type FieldRef = React.ElementRef<typeof TextInput>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EmailAuthScreen() {
  const {
    setAuthPhase,
    applyAuthSession,
    beginVerification,
    setPasswordResetEmail,
    emailAuthMode,
    setEmailAuthMode,
    onboardingDraft,
    verificationTarget,
    verificationChannel,
  } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>(emailAuthMode);
  const [name, setName] = useState(onboardingDraft.firstName
    ? `${onboardingDraft.firstName}${onboardingDraft.lastName ? ` ${onboardingDraft.lastName}` : ''}`.trim()
    : '');
  const [email, setEmail] = useState(
    (verificationChannel === 'email' && verificationTarget) || onboardingDraft.email || '',
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; password?: string; confirm?: string }>({});
  const [loading, setLoading] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const isSubmittingRef = useRef(false);
  const nameRef = useRef<FieldRef>(null);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const confirmRef = useRef<FieldRef>(null);

  useEffect(() => {
    if (emailAuthMode !== mode) setMode(emailAuthMode);
  }, [emailAuthMode, mode]);

  const isRegister = mode === 'register';
  const confirmMismatch = isRegister && confirmPassword.length > 0 && password !== confirmPassword;

  const trimmedEmail = email.trim().toLowerCase();
  const isEmailValid = EMAIL_PATTERN.test(trimmedEmail);
  const passwordPolicyError = validatePasswordPolicy(password);
  const showPasswordHints = isRegister && (passwordFocused || password.length > 0);

  const switchMode = (nextMode: 'login' | 'register') => {
    if (loading || nextMode === mode) return;
    setMode(nextMode);
    setEmailAuthMode(nextMode);
    setError('');
    setFieldErrors({});
    setPassword('');
    setConfirmPassword('');
    setPasswordFocused(false);
  };

  const fail = (message: string, focus?: React.RefObject<FieldRef | null>, field?: keyof typeof fieldErrors) => {
    setError(message);
    if (field) setFieldErrors((prev) => ({ ...prev, [field]: message }));
    requestAnimationFrame(() => focus?.current?.focus());
  };

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    setFieldErrors({});

    if (isRegister && name.trim().length < 2) {
      fail('Enter your full name (at least 2 characters).', nameRef, 'name');
      return;
    }
    if (!trimmedEmail) {
      fail('Enter your email address.', emailRef, 'email');
      return;
    }
    if (!isEmailValid) {
      fail('Enter a valid email address.', emailRef, 'email');
      return;
    }
    if (isRegister) {
      if (passwordPolicyError) {
        fail(passwordPolicyError, passwordRef, 'password');
        return;
      }
      if (!confirmPassword) {
        fail('Confirm your password.', confirmRef, 'confirm');
        return;
      }
      if (password !== confirmPassword) {
        fail('Passwords do not match.', confirmRef, 'confirm');
        return;
      }
    } else if (!password) {
      fail('Password is required.', passwordRef, 'password');
      return;
    }

    isSubmittingRef.current = true;
    setError('');
    setLoading(true);
    try {
      const result = await authenticateEmail(trimmedEmail, password, mode, name.trim());
      if (isRegister) {
        await beginVerification(result, 'email', trimmedEmail);
      } else {
        await applyAuthSession({ ...result, verifiedChannel: 'email' });
      }
    } catch (requestError) {
      setError(normalizeAuthError(requestError, isRegister ? 'signup' : 'login').message);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const modeOptions = [
    { key: 'login' as const, label: 'Log in' },
    { key: 'register' as const, label: 'Sign up' },
  ];

  const validateEmailOnBlur = () => {
    if (!email.trim()) return;
    if (!EMAIL_PATTERN.test(email.trim().toLowerCase())) {
      setFieldErrors((prev) => ({ ...prev, email: 'Enter a valid email address.' }));
    }
  };

  return (
    <AuthScaffold
      onBack={() => setAuthPhase('login')}
      backAccessibilityLabel="Back to auth options"
      step={1}
      totalSteps={isRegister ? 2 : 1}
      icon={isRegister ? 'person-add-outline' : 'lock-closed-outline'}
      titleLine1={isRegister ? 'Create your' : 'Welcome'}
      titleAccent={isRegister ? 'account' : 'back'}
      subtitle={
        isRegister
          ? 'Set up your email and a strong password.'
          : 'Sign in with your email and password.'
      }
      topSlot={(
        <SegmentedControl
          options={modeOptions}
          value={mode}
          variant="hero"
          onChange={switchMode}
        />
      )}
      belowCard={(
        <View style={styles.below}>
          <AuthDivider label="or" tone="dark" />
          <PrimaryButton
            title="Continue with phone"
            variant="secondary"
            surface="dark"
            icon="phone-portrait-outline"
            disabled={loading}
            onPress={() => setAuthPhase('mobile')}
            style={styles.secondaryCta}
          />
        </View>
      )}
      stickyFooter={(
        <PrimaryButton
          title={isRegister ? 'Create account' : 'Log in'}
          variant="lime"
          surface="dark"
          loading={loading}
          disabled={loading}
          onPress={() => void submit()}
          style={styles.submitButton}
        />
      )}
    >
      <View style={styles.form}>
        <CollapsibleSection open={isRegister} estimatedHeight={88}>
          <InputField
            ref={nameRef}
            label="Full name"
            value={name}
            onChangeText={(value) => {
              setName(value.slice(0, 100));
              setError('');
              setFieldErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="e.g. Ananya Verma"
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            maxLength={100}
            returnKeyType="next"
            blurOnSubmit={false}
            error={fieldErrors.name}
            onBlur={() => {
              if (isRegister && name.trim().length > 0 && name.trim().length < 2) {
                setFieldErrors((prev) => ({ ...prev, name: 'Enter your full name (at least 2 characters).' }));
              }
            }}
            onSubmitEditing={() => emailRef.current?.focus()}
          />
        </CollapsibleSection>

        <InputField
          ref={emailRef}
          label="Email address"
          value={email}
          onChangeText={(value) => {
            setEmail(value.slice(0, 254));
            setError('');
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType={isRegister ? 'emailAddress' : 'username'}
          maxLength={254}
          returnKeyType="next"
          blurOnSubmit={false}
          error={fieldErrors.email}
          onBlur={validateEmailOnBlur}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <View style={styles.passwordGroup}>
          <InputField
            ref={passwordRef}
            label="Password"
            value={password}
            onChangeText={(value) => {
              setPassword(value.slice(0, 128));
              setError('');
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }}
            placeholder={isRegister ? 'Enter a password' : 'Enter your password'}
            secureTextEntry
            showPasswordToggle
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            textContentType={isRegister ? 'newPassword' : 'password'}
            maxLength={128}
            returnKeyType={isRegister ? 'next' : 'done'}
            blurOnSubmit={!isRegister}
            error={fieldErrors.password}
            onFocus={() => setPasswordFocused(true)}
            onBlur={() => setPasswordFocused(false)}
            onSubmitEditing={() => {
              if (isRegister) {
                confirmRef.current?.focus();
                return;
              }
              void submit();
            }}
          />

          {isRegister ? (
            <View style={styles.secureHint}>
              <Ionicons name="lock-closed-outline" size={12} color={colors.textSecondary} />
              <Text style={styles.secureHintText}>Stored securely · never shared</Text>
            </View>
          ) : null}

          <PasswordRequirements password={password} visible={showPasswordHints} />

          <CollapsibleSection open={!isRegister} estimatedHeight={28}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
              onPress={() => {
                setPasswordResetEmail(trimmedEmail);
                setAuthPhase('forgot_password');
              }}
              style={styles.forgotLinkWrap}
            >
              <Text style={styles.forgotLink}>Forgot password?</Text>
            </Pressable>
          </CollapsibleSection>
        </View>

        <CollapsibleSection open={isRegister} estimatedHeight={88}>
          <InputField
            ref={confirmRef}
            label="Confirm password"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value.slice(0, 128));
              setError('');
              setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
            }}
            placeholder="Re-enter your password"
            secureTextEntry
            showPasswordToggle
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            maxLength={128}
            returnKeyType="done"
            error={fieldErrors.confirm || (confirmMismatch ? 'Passwords do not match.' : undefined)}
            onSubmitEditing={() => void submit()}
          />
        </CollapsibleSection>

        {error && !fieldErrors.name && !fieldErrors.email && !fieldErrors.password && !fieldErrors.confirm ? (
          <AuthBanner
            kind="error"
            message={error}
            actionLabel="Retry"
            onAction={() => void submit()}
          />
        ) : null}
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.xs,
  },
  passwordGroup: {
    gap: 0,
  },
  secureHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    marginTop: spacing.xxs,
    marginBottom: spacing.xxs,
  },
  secureHintText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  forgotLinkWrap: {
    alignSelf: 'flex-end',
    minHeight: layout.touchTarget - 16,
    justifyContent: 'center',
    paddingHorizontal: spacing.xxs,
    marginBottom: spacing.xxs,
  },
  forgotLink: {
    ...typography.captionMedium,
    color: colors.accent,
    fontFamily: fontFamilies.bold,
  },
  submitButton: {
    minHeight: layout.buttonHeight,
  },
  below: {
    gap: spacing.sm,
  },
  secondaryCta: {
    minHeight: layout.buttonHeight,
  },
});
