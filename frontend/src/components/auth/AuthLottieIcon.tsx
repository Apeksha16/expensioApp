import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import LottieView from 'lottie-react-native';
import { authLayout, authSpacing } from '../../auth/tokens';

export type AuthLottieKind =
  | 'activity'
  | 'phone'
  | 'lock'
  | 'mail'
  | 'otp'
  | 'user'
  | 'userPlus'
  | 'users'
  | 'key'
  | 'shield'
  | 'trendingUp'
  | 'target'
  | 'pieChart'
  | 'barChart'
  | 'bookmark'
  | 'calendar'
  | 'checkCircle'
  | 'briefcase'
  | 'home'
  | 'book'
  | 'sun'
  | 'shoppingBag'
  | 'creditCard';

export type AuthLottieTone = 'lime' | 'forest';

type LottieSource = React.ComponentProps<typeof LottieView>['source'];

const LIME_SOURCES: Record<AuthLottieKind, LottieSource> = {
  activity: require('../../../assets/lottie/auth/auth-activity.json'),
  phone: require('../../../assets/lottie/auth/auth-phone.json'),
  lock: require('../../../assets/lottie/auth/auth-lock.json'),
  mail: require('../../../assets/lottie/auth/auth-mail.json'),
  otp: require('../../../assets/lottie/auth/auth-message-square.json'),
  user: require('../../../assets/lottie/auth/auth-user.json'),
  userPlus: require('../../../assets/lottie/auth/auth-user-plus.json'),
  users: require('../../../assets/lottie/auth/auth-users.json'),
  key: require('../../../assets/lottie/auth/auth-key.json'),
  shield: require('../../../assets/lottie/auth/auth-shield.json'),
  trendingUp: require('../../../assets/lottie/auth/auth-trending-up.json'),
  target: require('../../../assets/lottie/auth/auth-target.json'),
  pieChart: require('../../../assets/lottie/auth/auth-pie-chart.json'),
  barChart: require('../../../assets/lottie/auth/auth-bar-chart.json'),
  bookmark: require('../../../assets/lottie/auth/auth-bookmark.json'),
  calendar: require('../../../assets/lottie/auth/auth-calendar.json'),
  checkCircle: require('../../../assets/lottie/auth/auth-check-circle.json'),
  briefcase: require('../../../assets/lottie/auth/auth-briefcase.json'),
  home: require('../../../assets/lottie/auth/auth-home.json'),
  book: require('../../../assets/lottie/auth/auth-book.json'),
  sun: require('../../../assets/lottie/auth/auth-sun.json'),
  shoppingBag: require('../../../assets/lottie/auth/auth-shopping-bag.json'),
  creditCard: require('../../../assets/lottie/auth/auth-credit-card.json'),
};

/** Forest-stroke variants for light / lime onboarding slides. */
const FOREST_SOURCES: Partial<Record<AuthLottieKind, LottieSource>> = {
  activity: require('../../../assets/lottie/auth/auth-activity-forest.json'),
  user: require('../../../assets/lottie/auth/auth-user-forest.json'),
  users: require('../../../assets/lottie/auth/auth-users-forest.json'),
  lock: require('../../../assets/lottie/auth/auth-lock-forest.json'),
  shield: require('../../../assets/lottie/auth/auth-shield-forest.json'),
  trendingUp: require('../../../assets/lottie/auth/auth-trending-up-forest.json'),
  target: require('../../../assets/lottie/auth/auth-target-forest.json'),
  pieChart: require('../../../assets/lottie/auth/auth-pie-chart-forest.json'),
  barChart: require('../../../assets/lottie/auth/auth-bar-chart-forest.json'),
  bookmark: require('../../../assets/lottie/auth/auth-bookmark-forest.json'),
  calendar: require('../../../assets/lottie/auth/auth-calendar-forest.json'),
  checkCircle: require('../../../assets/lottie/auth/auth-check-circle-forest.json'),
  briefcase: require('../../../assets/lottie/auth/auth-briefcase-forest.json'),
  home: require('../../../assets/lottie/auth/auth-home-forest.json'),
  book: require('../../../assets/lottie/auth/auth-book-forest.json'),
  sun: require('../../../assets/lottie/auth/auth-sun-forest.json'),
  shoppingBag: require('../../../assets/lottie/auth/auth-shopping-bag-forest.json'),
  creditCard: require('../../../assets/lottie/auth/auth-credit-card-forest.json'),
};

interface AuthLottieIconProps {
  kind: AuthLottieKind;
  /** Default: authLayout.heroLottie (280). */
  size?: number;
  /** Default true — loops unless Reduce Motion is on. */
  loop?: boolean;
  /** lime (default) for deep-green heroes; forest for cream/lime slides. */
  tone?: AuthLottieTone;
  /** Strip vertical padding for dense inline/tile use. */
  compact?: boolean;
}

/**
 * Premium useAnimations Lottie mark for auth / onboarding.
 * Decorative only — pauses/resets when Reduce Motion is preferred.
 */
export function AuthLottieIcon({
  kind,
  size = authLayout.heroLottie,
  loop = true,
  tone = 'lime',
  compact = false,
}: AuthLottieIconProps) {
  const animationRef = useRef<LottieView>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const source =
    tone === 'forest' && FOREST_SOURCES[kind]
      ? FOREST_SOURCES[kind]!
      : LIME_SOURCES[kind];

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (mounted) setReduceMotion(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      animationRef.current?.pause();
      animationRef.current?.reset();
      return;
    }
    animationRef.current?.play();
  }, [reduceMotion, kind, tone]);

  return (
    <View
      style={[styles.wrap, compact && styles.wrapCompact]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <LottieView
        ref={animationRef}
        source={source}
        autoPlay={!reduceMotion}
        loop={loop && !reduceMotion}
        style={{ width: size, height: size }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: authSpacing.xs,
    paddingBottom: authSpacing.xs,
  },
  wrapCompact: {
    paddingTop: 0,
    paddingBottom: 0,
  },
});
