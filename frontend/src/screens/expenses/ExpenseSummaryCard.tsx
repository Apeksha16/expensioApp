import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { colors, fontFamilies, radius, shadows, spacing, typography } from '../../theme';
import type { ExpenseSummary } from '../../types/expenses';

const HERO_GRADIENT = [colors.accentDark, '#124D37'] as const;
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

export function ExpenseSummaryCard({ summary }: { summary: ExpenseSummary | null }) {
  if (!summary) {
    return (
      <View style={styles.heroShadow}>
        <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View accessibilityLabel="Loading expenses summary" style={styles.heroHeadline}>
            <ShimmerGroup style={styles.heroHeadline}>
              <ShimmerBone tone="dark" width={68} height={13} style={styles.skeletonLabel} />
              <ShimmerBone tone="dark" width={96} height={28} style={styles.skeletonAmount} />
            </ShimmerGroup>
          </View>
        </LinearGradient>
      </View>
    );
  }

  const roundedTotal = Math.round(summary.total);

  return (
    <View style={styles.heroShadow}>
      <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <Animated.View entering={contentIn} style={styles.heroHeadline}>
          <Text style={styles.heroLabel} numberOfLines={1}>Total spent</Text>
          <View style={styles.heroAmountWrap}>
            <RollingCurrency
              finalAmount={roundedTotal}
              durationMs={AMOUNT_REEL_DURATION_MS}
              fadeColor={colors.accentDark}
              style={styles.heroAmount}
            />
          </View>
        </Animated.View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  heroShadow: {
    width: '100%',
    height: '100%',
    borderRadius: radius.xxl,
    backgroundColor: colors.accentDark,
    ...shadows.card,
  },
  hero: {
    width: '100%',
    height: '100%',
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
  },
  heroHeadline: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4 },
  heroLabel: { ...typography.captionMedium, color: colors.heroTextMuted },
  heroAmountWrap: { minHeight: 32, justifyContent: 'center', overflow: 'hidden' },
  heroAmount: {
    fontSize: 23,
    letterSpacing: -0.6,
    fontFamily: fontFamilies.extrabold,
    color: colors.white,
  },
  skeletonLabel: { marginVertical: 2 },
  skeletonAmount: { marginVertical: 2 },
});
