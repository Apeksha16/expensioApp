import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AuthScaffold, PhoneField } from '../../components/auth';
import { LegalDocumentSheet, type LegalDocKind } from '../../components/LegalDocumentSheet';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../context/AppContext';
import { DEFAULT_COUNTRY_DIAL } from '../../data/config';
import { countryCodes } from '../../data/mock';
import { sendOtp } from '../../services/authApi';
import { colors, fontFamilies, layout, spacing, typography } from '../../theme';
import { normalizeAuthError } from '../../utils/errorNormalization';
import { isValidIndianMobile } from '../../utils/validation';

export function MobileLoginScreen() {
  const {
    setAuthPhase,
    setPhoneCredentials,
    setVerification,
    verificationChannel,
    verificationTarget,
    phone: savedPhone,
    countryCode: savedCountryCode,
    onboardingDraft,
  } = useApp();

  const rawSavedPhone = savedPhone || (verificationChannel === 'phone' ? verificationTarget : '') || onboardingDraft.phone || '';
  const initialDial = savedCountryCode || DEFAULT_COUNTRY_DIAL;
  const dialDigits = initialDial.replace(/\D/g, '');
  const digitsOnly = rawSavedPhone.replace(/\D/g, '');
  const cleanPrefilledPhone = dialDigits && digitsOnly.startsWith(dialDigits) && digitsOnly.length > dialDigits.length
    ? digitsOnly.slice(dialDigits.length)
    : digitsOnly;

  const [dial, setDial] = useState(initialDial);
  const [phone, setPhone] = useState(cleanPrefilledPhone);
  const [error, setError] = useState('');
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  useEffect(() => {
    if (cleanPrefilledPhone && !phone) setPhone(cleanPrefilledPhone);
    if (initialDial && dial !== initialDial) setDial(initialDial);
  }, [cleanPrefilledPhone, dial, initialDial, phone]);

  const selected = countryCodes.find((item) => item.dial === dial) ?? countryCodes[0];
  const phoneDigits = phone.replace(/\D/g, '');
  const isReady = dial === '+91'
    ? isValidIndianMobile(phoneDigits, dial)
    : /^\d{8,15}$/.test(phoneDigits);

  const onPhoneChange = (value: string) => {
    setPhone(value.replace(/\D/g, '').slice(0, dial === '+91' ? 10 : 15));
    if (error) setError('');
  };

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    if (!isReady) {
      setError(dial === '+91' ? 'Enter a valid 10-digit mobile number.' : 'Enter a valid mobile number.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const cleanPhone = phone.replace(/\D/g, '');
      const res = await sendOtp(cleanPhone, selected.code);
      setPhoneCredentials(dial, cleanPhone);
      setVerification('phone', cleanPhone, res.resendCooldownSeconds, res.challengeId);
      setAuthPhase('otp');
    } catch (requestError) {
      setError(normalizeAuthError(requestError, 'otp').message);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <>
      <AuthScaffold
        onBack={() => setAuthPhase('login')}
        backAccessibilityLabel="Back to auth options"
        step={1}
        totalSteps={2}
        icon="phone-portrait-outline"
        titleLine1="Sign in with"
        titleAccent="mobile"
        subtitle="We'll text you a 6-digit code."
        belowCard={(
          <View style={styles.below}>
            <Text style={styles.terms}>
              By continuing, you agree to our{' '}
              <Text accessibilityRole="button" onPress={() => setLegalDoc('terms')} style={styles.termLink}>Terms</Text>
              {' '}and{' '}
              <Text accessibilityRole="button" onPress={() => setLegalDoc('privacy')} style={styles.termLink}>Privacy Policy</Text>.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign in with email instead"
              disabled={loading}
              onPress={() => setAuthPhase('email')}
              style={({ pressed }) => [styles.altLink, pressed && styles.altLinkPressed]}
            >
              <Text style={styles.altLinkText}>Use email instead</Text>
            </Pressable>
          </View>
        )}
        stickyFooter={(
          <PrimaryButton
            title="Send code"
            variant="lime"
            surface="dark"
            loading={loading}
            disabled={!isReady || loading}
            onPress={() => void submit()}
            style={styles.cta}
          />
        )}
      >
        <PhoneField
          dial={dial}
          phone={phone}
          selected={selected}
          error={error}
          helper={!error ? 'SMS code · expires in a few minutes' : undefined}
          loading={loading}
          inputRef={inputRef}
          onDialChange={(nextDial) => {
            setDial(nextDial);
            setPhone('');
            setError('');
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          onPhoneChange={onPhoneChange}
          onSubmitEditing={() => void submit()}
        />
      </AuthScaffold>

      <LegalDocumentSheet doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  below: {
    gap: spacing.sm,
    alignItems: 'center',
  },
  terms: {
    ...typography.caption,
    color: colors.heroTextSubtle,
    textAlign: 'center',
    marginHorizontal: spacing.sm,
  },
  termLink: {
    color: colors.heroText,
    fontFamily: fontFamilies.semibold,
    textDecorationLine: 'underline',
  },
  altLink: {
    minHeight: layout.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  altLinkPressed: {
    opacity: 0.7,
  },
  altLinkText: {
    ...typography.captionMedium,
    color: colors.surprise,
    fontFamily: fontFamilies.semibold,
    textDecorationLine: 'underline',
  },
  cta: {
    minHeight: layout.buttonHeight,
  },
});
