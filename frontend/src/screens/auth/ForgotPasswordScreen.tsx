import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useForgotPasswordController } from '../../auth/hooks';
import { authColors, authSpacing, authType } from '../../auth/tokens';
import { AuthHeroVisual, AuthScaffold, Banner, Field, PrimaryButton } from '../../components/auth';

export function ForgotPasswordScreen() {
  const {
    email,
    error,
    fieldError,
    confirmation,
    loading,
    isValidEmail,
    setEmail,
    onEmailBlur,
    submit,
    goBack,
  } = useForgotPasswordController();

  return (
    <AuthScaffold
      onBack={goBack}
      busy={loading}
      backA11yLabel="Back to email login"
      step={1}
      totalSteps={2}
      titleLine1="Recover your"
      titleAccent="password"
      subtitle="We'll email reset instructions if an account exists."
      heroExtra={<AuthHeroVisual kind="key" />}
      footer={(
        <PrimaryButton
          title="Send reset instructions"
          loading={loading}
          disabled={!isValidEmail || loading}
          onPress={() => void submit()}
        />
      )}
    >
      <Field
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
        error={fieldError}
        showValidCheck={isValidEmail && !fieldError}
        onBlur={onEmailBlur}
        onSubmitEditing={() => void submit()}
      />

      <View style={styles.secureHint}>
        <Ionicons name="shield-checkmark-outline" size={12} color={authColors.textSecondary} />
        <Text style={styles.helper}>
          For your security, we never confirm whether an email is registered.
        </Text>
      </View>

      {confirmation ? (
        <Banner kind="success" message={confirmation} />
      ) : null}

      {error ? (
        <Banner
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
    gap: authSpacing.xxs,
  },
  helper: {
    flex: 1,
    ...authType.caption,
    color: authColors.textSecondary,
  },
});
