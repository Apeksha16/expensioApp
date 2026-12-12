import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated';
import { useLoginController, useSignupController } from '../../auth/hooks';
import { isEmailFormatValid } from '../../auth/logic/validators';
import { authColors, authLayout, authMotion, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import {
  AuthHeroVisual,
  AuthScaffold,
  Field,
  PasswordField,
  PrimaryButton,
  StrengthBar,
  TextButton,
} from '../../components/auth';
import { useApp } from '../../context/AppContext';

const MODE_ENTER = FadeIn.duration(authMotion.collapse + 80).easing(Easing.out(Easing.cubic));
const MODE_EXIT = FadeOut.duration(authMotion.press + 40).easing(Easing.in(Easing.cubic));

function InlineServerError({ message }: { message: string }) {
  return (
    <Text style={styles.inlineError} accessibilityRole="alert">
      {message}
    </Text>
  );
}

function LoginView() {
  const {
    email,
    password,
    error,
    fieldErrors,
    loading,
    emailRef,
    passwordRef,
    setEmail,
    setPassword,
    submit,
    onEmailBlur,
    goForgot,
    goBack,
    switchToRegister,
    showServerBanner,
  } = useLoginController();

  return (
    <AuthScaffold
      onBack={goBack}
      backA11yLabel="Back to auth options"
      busy={loading}
      rightAction={{
        label: 'Sign up',
        onPress: switchToRegister,
        a11yLabel: 'Switch to sign up',
      }}
      titleLine1="Welcome"
      titleAccent="back"
      subtitle="Sign in with your email and password."
      heroExtra={<AuthHeroVisual kind="lock" />}
      footer={(
        <PrimaryButton
          title="Log in"
          loading={loading}
          disabled={loading}
          onPress={() => void submit()}
        />
      )}
    >
      <View style={styles.form}>
        <Field
          ref={emailRef}
          label="Email address"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          maxLength={254}
          returnKeyType="next"
          blurOnSubmit={false}
          error={fieldErrors.email}
          showValidCheck={isEmailFormatValid(email) && !fieldErrors.email}
          onBlur={onEmailBlur}
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <PasswordField
          ref={passwordRef}
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="Enter your password"
          autoComplete="current-password"
          textContentType="password"
          maxLength={128}
          returnKeyType="done"
          error={fieldErrors.password}
          onSubmitEditing={() => void submit()}
        />

        <View style={styles.forgotRow}>
          <TextButton
            label="Forgot password?"
            tone="onCream"
            accessibilityLabel="Forgot password"
            onPress={goForgot}
            style={styles.forgotButton}
            textStyle={styles.forgotText}
          />
        </View>

        {showServerBanner ? <InlineServerError message={error} /> : null}
      </View>
    </AuthScaffold>
  );
}

function SignupView() {
  const {
    step,
    name,
    email,
    password,
    confirmPassword,
    error,
    fieldErrors,
    loading,
    nameRef,
    emailRef,
    passwordRef,
    confirmRef,
    setName,
    setEmail,
    setPassword,
    setConfirmPassword,
    onNameBlur,
    onEmailBlur,
    goNext,
    goBackStep,
    submit,
    switchToLogin,
    confirmMismatchMessage,
    showServerBanner,
  } = useSignupController();

  return (
    <AuthScaffold
      onBack={goBackStep}
      backA11yLabel={step === 2 ? 'Back to name and email' : 'Back to auth options'}
      busy={loading}
      rightAction={{
        label: 'Log in',
        onPress: switchToLogin,
        a11yLabel: 'Switch to log in',
      }}
      step={step}
      totalSteps={2}
      titleLine1="Create your"
      titleAccent="account"
      subtitle={
        step === 1
          ? 'Start with your name and email.'
          : 'Choose a strong password to finish.'
      }
      heroExtra={<AuthHeroVisual kind={step === 1 ? 'userPlus' : 'lock'} />}
      footer={(
        <PrimaryButton
          title={step === 1 ? 'Continue' : 'Create account'}
          loading={loading}
          disabled={loading}
          onPress={() => {
            if (step === 1) {
              goNext();
              return;
            }
            void submit();
          }}
        />
      )}
    >
      <View style={styles.form}>
        {step === 1 ? (
          <>
            <Field
              ref={nameRef}
              label="Full name"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Ananya Verma"
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              maxLength={100}
              returnKeyType="next"
              blurOnSubmit={false}
              error={fieldErrors.name}
              onBlur={onNameBlur}
              onSubmitEditing={() => emailRef.current?.focus()}
            />
            <Field
              ref={emailRef}
              label="Email address"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              returnKeyType="done"
              blurOnSubmit={false}
              error={fieldErrors.email}
              showValidCheck={isEmailFormatValid(email) && !fieldErrors.email}
              onBlur={onEmailBlur}
              onSubmitEditing={goNext}
            />
          </>
        ) : (
          <>
            <PasswordField
              ref={passwordRef}
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter a password"
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={128}
              returnKeyType="next"
              blurOnSubmit={false}
              error={fieldErrors.password}
              onSubmitEditing={() => confirmRef.current?.focus()}
            />
            <StrengthBar password={password} />
            <PasswordField
              ref={confirmRef}
              label="Confirm password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter your password"
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={128}
              returnKeyType="done"
              error={fieldErrors.confirm || confirmMismatchMessage}
              onSubmitEditing={() => void submit()}
            />
          </>
        )}

        {showServerBanner ? <InlineServerError message={error} /> : null}
      </View>
    </AuthScaffold>
  );
}

export function EmailAuthScreen() {
  const { emailAuthMode } = useApp();
  const isRegister = emailAuthMode === 'register';

  return (
    <View style={styles.root}>
      <Animated.View
        key={isRegister ? 'register' : 'login'}
        entering={MODE_ENTER}
        exiting={MODE_EXIT}
        style={styles.modePane}
      >
        {isRegister ? <SignupView /> : <LoginView />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  modePane: {
    flex: 1,
  },
  form: {
    gap: authSpacing.sm,
    paddingBottom: authSpacing.md,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: -authSpacing.xxs,
  },
  forgotButton: {
    alignSelf: 'flex-end',
    minHeight: authLayout.hit - 16,
    paddingHorizontal: authSpacing.xxs,
  },
  forgotText: {
    ...authType.label,
    color: authColors.accent,
    fontFamily: fontFamilies.bold,
  },
  inlineError: {
    ...authType.caption,
    color: authColors.error,
    lineHeight: 16,
  },
});
