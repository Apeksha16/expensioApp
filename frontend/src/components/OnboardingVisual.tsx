import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useReducedMotion,
} from 'react-native-reanimated';
import {
  AuthLottieIcon,
  type AuthLottieKind,
  type AuthLottieTone,
} from './auth/AuthLottieIcon';
import { authColors, authSpacing, authType, fontFamilies } from '../auth/tokens';
import type { OnboardingFeature, OnboardingSlide } from '../types';

const FEATURE_ICON = 20;
const FEATURE_TILE = 32;
const HERO_MIN = 120;
const HERO_MAX = 320;

interface HeroProps {
  visual: OnboardingSlide['visual'];
  tone: AuthLottieTone;
  /** Measured leftover space above the copy — Lottie scales to fill it. */
  size: number;
}

interface FeaturesProps {
  features: OnboardingFeature[];
  tone: AuthLottieTone;
}

const HERO_MAP: Record<OnboardingSlide['visual'], AuthLottieKind> = {
  overview: 'barChart',
  split: 'users',
  budget: 'pieChart',
  allinone: 'briefcase',
};

export function clampOnboardingHeroSize(available: number): number {
  if (!Number.isFinite(available) || available <= 0) return HERO_MIN;
  return Math.max(HERO_MIN, Math.min(HERO_MAX, Math.floor(available)));
}

/** Centered hero Lottie sized to fill leftover vertical space. */
export function OnboardingVisual({ visual, tone, size }: HeroProps) {
  return (
    <View style={styles.hero}>
      <AuthLottieIcon kind={HERO_MAP[visual]} tone={tone} size={size} />
    </View>
  );
}

/** Compact animated feature pointers under the subtitle. */
export function OnboardingFeatures({ features, tone }: FeaturesProps) {
  const reduceMotion = useReducedMotion();
  const textColor = tone === 'lime' ? authColors.heroText : authColors.deepGreen;

  return (
    <View style={styles.features} accessibilityRole="summary">
      {features.map((feature, index) => (
        <Animated.View
          key={`${feature.icon}-${feature.label}`}
          entering={
            reduceMotion
              ? undefined
              : FadeInDown.delay(80 + index * 70)
                .duration(360)
                .easing(Easing.out(Easing.cubic))
          }
          style={styles.featureRow}
        >
          <View style={[styles.featureIcon, tone === 'lime' ? styles.featureIconDark : styles.featureIconLight]}>
            <AuthLottieIcon kind={feature.icon} tone={tone} size={FEATURE_ICON} />
          </View>
          <Text style={[styles.featureLabel, { color: textColor }]} numberOfLines={1}>
            {feature.label}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  features: {
    gap: 6,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
  },
  featureIcon: {
    width: FEATURE_TILE,
    height: FEATURE_TILE,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureIconDark: {
    backgroundColor: 'rgba(198, 243, 107, 0.12)',
  },
  featureIconLight: {
    backgroundColor: 'rgba(12, 61, 44, 0.08)',
  },
  featureLabel: {
    flex: 1,
    ...authType.caption,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilies.medium,
  },
});
