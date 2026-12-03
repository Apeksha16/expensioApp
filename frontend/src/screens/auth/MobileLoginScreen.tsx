import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { usePhoneController } from '../../auth/hooks';
import { authColors, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import { AuthHeroVisual, AuthScaffold, PhoneField, PrimaryButton } from '../../components/auth';
import { LegalDocumentSheet } from '../../components/LegalDocumentSheet';

/**
 * Mobile sign-in — tall green hero with a smaller phone Lottie + SVG accents;
 * hero extras collapse when the native number pad opens.
 */
export function MobileLoginScreen() {
  const keyboardVisible = useKeyboardState((state) => state.isVisible);
  const {
    dial,
    phone,
    error,
    loading,
    legalDoc,
    setLegalDoc,
    selected,
    isReady,
    inputRef,
    submit,
    onPhoneChange,
    onDialChange,
    goBack,
    goEmail,
  } = usePhoneController();

  return (
    <>
      <AuthScaffold
        onBack={goBack}
        busy={loading}
        backA11yLabel="Back to auth options"
        rightAction={{
          label: 'Use email',
          onPress: goEmail,
          a11yLabel: 'Sign in with email instead',
        }}
        step={1}
        totalSteps={2}
        titleLine1="Sign in with"
        titleAccent="mobile"
        subtitle="We'll text you a 6-digit code to confirm it's you."
        heroExtra={<AuthHeroVisual kind="phone" />}
        footer={(
          <View style={styles.footerBlock}>
            <PrimaryButton
              title="Send code →"
              loading={loading}
              disabled={!isReady || loading}
              onPress={() => void submit()}
              accessibilityLabel="Send code"
            />
            <Text style={styles.terms}>
              By continuing you agree to our{' '}
              <Text accessibilityRole="button" onPress={() => setLegalDoc('terms')} style={styles.termLink}>Terms</Text>
              {' '}·{' '}
              <Text accessibilityRole="button" onPress={() => setLegalDoc('privacy')} style={styles.termLink}>Privacy</Text>
            </Text>
          </View>
        )}
      >
        <PhoneField
          dial={dial}
          phone={phone}
          selected={selected}
          error={error}
          helper={!error && !keyboardVisible ? 'SMS code · expires in a few minutes' : undefined}
          loading={loading}
          showValidCheck={isReady}
          inputRef={inputRef}
          onDialChange={onDialChange}
          onPhoneChange={onPhoneChange}
          onSubmitEditing={() => void submit()}
        />
      </AuthScaffold>

      <LegalDocumentSheet doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  footerBlock: {
    gap: authSpacing.xs,
  },
  terms: {
    ...authType.caption,
    fontSize: 11,
    lineHeight: 15,
    color: authColors.textSecondary,
    textAlign: 'center',
  },
  termLink: {
    color: authColors.deepGreen,
    fontFamily: fontFamilies.semibold,
    textDecorationLine: 'underline',
  },
});
