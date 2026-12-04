import * as AuthSession from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import Constants from 'expo-constants';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  authColors,
  authLayout,
  authSpacing,
  authType,
  fontFamilies,
} from '../../auth/tokens';
import { AuthLottieIcon } from '../../components/auth';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { ENV } from '../../config/env';
import { useApp } from '../../context/AppContext';
import { authenticateGoogle } from '../../services/authApi';
import { colors } from '../../theme';
import { normalizeAuthError } from '../../utils/errorNormalization';

const APP_VERSION =
  Constants.expoConfig?.version
  ?? Constants.nativeAppVersion
  ?? '1.0.0';

function GoogleSignInButton({
  onAuthenticated,
  onError,
}: {
  onAuthenticated: (idToken: string) => Promise<boolean>;
  onError: (message: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const redirectUri = AuthSession.makeRedirectUri({
    scheme: 'com.aptech.expensio.app',
    path: 'oauthredirect',
  });
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: ENV.GOOGLE_CLIENT_ID,
    iosClientId: ENV.GOOGLE_CLIENT_ID,
    androidClientId: ENV.GOOGLE_CLIENT_ID,
    webClientId: ENV.GOOGLE_CLIENT_ID,
    redirectUri,
  });

  useFocusEffect(
    useCallback(() => {
      submittingRef.current = false;
      setLoading(false);
    }, []),
  );

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success') {
      const idToken = response.params?.id_token || response.authentication?.idToken;
      if (!idToken) {
        submittingRef.current = false;
        setLoading(false);
        onError('Google did not return an ID token. Please try again.');
        return;
      }
      void onAuthenticated(idToken)
        .then((ok) => {
          if (!ok) {
            submittingRef.current = false;
            setLoading(false);
          }
          // Success keeps the button locked until auth phase leaves this screen.
        })
        .catch(() => {
          submittingRef.current = false;
          setLoading(false);
        });
    } else if (response.type === 'error') {
      submittingRef.current = false;
      setLoading(false);
      onError(response.error?.message || 'Google sign-in failed. Please try again.');
    } else {
      submittingRef.current = false;
      setLoading(false);
    }
  }, [onAuthenticated, onError, response]);

  const startGoogleAuth = async () => {
    if (loading || submittingRef.current || !request) return;
    submittingRef.current = true;
    setLoading(true);
    onError('');
    try {
      await promptAsync();
    } catch (err) {
      submittingRef.current = false;
      setLoading(false);
      onError(normalizeAuthError(err, 'login').message);
    }
  };

  return (
    <PrimaryButton
      title="Continue with Google"
      icon="logo-google"
      variant="secondary"
      surface="dark"
      loading={loading}
      disabled={!request || loading}
      onPress={() => void startGoogleAuth()}
      style={styles.ctaButton}
    />
  );
}

export function AuthEntryScreen() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { setAuthPhase, applyAuthSession } = useApp();
  const [googleError, setGoogleError] = useState('');
  const isCompactHeight = height < 830;
  const hasGoogleClientId = ENV.GOOGLE_CLIENT_ID.trim().length > 0;
  const lottieSize = isCompactHeight ? authLayout.heroLottie - 40 : authLayout.heroLottie + 40;

  const handleGoogleIdToken = async (idToken: string): Promise<boolean> => {
    try {
      const res = await authenticateGoogle(idToken);
      await applyAuthSession({ ...res, verifiedChannel: 'email' });
      return true;
    } catch (err) {
      setGoogleError(normalizeAuthError(err, 'login').message);
      return false;
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenStatusBar surface="dark" />
      <View style={[styles.headerWrap, { paddingTop: insets.top + authSpacing.xs }]}>
        <ScreenHeader
          tone="dark"
          showBrand
          rightElement={(
            <View style={styles.versionWrap}>
              <Text
                accessibilityLabel={`App version ${APP_VERSION}`}
                maxFontSizeMultiplier={1.1}
                style={styles.versionText}
              >
                v{APP_VERSION}
              </Text>
            </View>
          )}
        />
      </View>
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[
          styles.container,
          {
            paddingBottom: Math.max(insets.bottom, authSpacing.md) + authSpacing.sm,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, isCompactHeight && styles.heroCompact]}>
          <AuthLottieIcon kind="trendingUp" size={lottieSize} />
        </View>

        <View style={[styles.copy, isCompactHeight && styles.copyCompact]}>
          <Text style={[styles.title, isCompactHeight && styles.titleCompact]}>
            Your money,{'\n'}
            <Text style={styles.titleAccent}>your way</Text>
          </Text>
          <Text style={styles.subtitle}>Track, split, and plan — all in one place.</Text>
          <Text style={styles.balanceLabel}>THIS MONTH</Text>
          <RollingCurrency
            durationMs={AMOUNT_REEL_DURATION_MS}
            fadeColor={authColors.deepGreen}
            style={[styles.balanceValue, isCompactHeight && styles.balanceValueCompact]}
          />
        </View>

        <View style={[styles.actions, isCompactHeight && styles.actionsCompact]}>
          <PrimaryButton
            title="Continue with Mobile Number"
            variant="lime"
            surface="dark"
            onPress={() => setAuthPhase('mobile')}
            style={styles.ctaButton}
          />
          <PrimaryButton
            title="Continue with Email"
            variant="secondary"
            surface="dark"
            onPress={() => setAuthPhase('email')}
            style={styles.ctaButton}
          />
          {hasGoogleClientId ? (
            <GoogleSignInButton
              onAuthenticated={handleGoogleIdToken}
              onError={setGoogleError}
            />
          ) : null}
          {googleError ? (
            <Text accessibilityRole="alert" style={styles.errorBanner}>{googleError}</Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: authColors.deepGreen,
  },
  headerWrap: {
    paddingHorizontal: authSpacing.screenMargin,
    width: '100%',
    maxWidth: authLayout.maxContentWidth,
    alignSelf: 'center',
  },
  versionWrap: {
    minWidth: authLayout.hit,
    height: authLayout.hit,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: authSpacing.xxs,
  },
  versionText: {
    ...authType.caption,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.2,
    color: authColors.heroTextSubtle,
    fontFamily: fontFamilies.medium,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: authSpacing.screenMargin,
    width: '100%',
    maxWidth: authLayout.maxContentWidth,
    alignSelf: 'center',
  },
  hero: {
    flexGrow: 1,
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: authSpacing.sm,
  },
  heroCompact: {
    minHeight: 160,
    marginTop: 0,
  },
  copy: {
    marginBottom: authSpacing.lg,
  },
  copyCompact: {
    marginBottom: authSpacing.md,
  },
  title: {
    ...authType.display,
    color: authColors.heroText,
    marginBottom: authSpacing.xs,
  },
  titleCompact: {
    ...authType.titleCompact,
    fontSize: 28,
    lineHeight: 32,
    marginBottom: authSpacing.xxs,
  },
  titleAccent: {
    color: authColors.lime,
  },
  subtitle: {
    ...authType.body,
    color: authColors.heroTextMuted,
    maxWidth: 280,
  },
  balanceLabel: {
    ...authType.caption,
    color: authColors.heroTextSubtle,
    marginTop: authSpacing.md,
  },
  balanceValue: {
    ...authType.display,
    color: authColors.lime,
  },
  balanceValueCompact: {
    fontSize: 28,
    lineHeight: 32,
  },
  actions: {
    gap: authSpacing.sm,
  },
  actionsCompact: {
    gap: authSpacing.xs,
  },
  ctaButton: {
    minHeight: authLayout.ctaHeight,
  },
  errorBanner: {
    ...authType.caption,
    color: colors.heroErrorAccent,
    textAlign: 'center',
  },
});
