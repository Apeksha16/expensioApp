import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { colors, fontFamilies, radius, shadows, spacing, typography } from '../../theme';
import type { SplitBalancesSummary } from '../../types/splits';
import { formatMinorToInr } from './splitFormat';

const HERO_GRADIENT = [colors.accentDark, '#124D37'] as const;
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

export function SplitHeroCard({
  balances,
  loading,
  error,
  stale,
  onRetry,
}: {
  balances: SplitBalancesSummary | null;
  loading: boolean;
  error: string;
  stale: boolean;
  onRetry: () => void;
}) {
  if (!balances && loading) {
    return (
      <View style={styles.heroShadow}>
        <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <ShimmerGroup style={styles.skeletonWrap}>
            <View style={styles.statsRow}>
              <View style={styles.statCell}>
                <ShimmerBone tone="dark" width={64} height={12} />
                <ShimmerBone tone="dark" width={92} height={24} />
              </View>
              <View style={styles.statRule} />
              <View style={styles.statCell}>
                <ShimmerBone tone="dark" width={82} height={12} />
                <ShimmerBone tone="dark" width={96} height={24} />
              </View>
            </View>
            <View style={styles.divider} />
            <View style={styles.netCenterSkeleton}>
              <ShimmerBone tone="dark" width={78} height={12} />
              <ShimmerBone tone="dark" width={128} height={28} />
            </View>
          </ShimmerGroup>
        </LinearGradient>
      </View>
    );
  }

  if (!balances && error) {
    return (
      <View style={styles.heroShadow}>
        <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.unavailableRow}>
            <View style={styles.unavailableCopy}>
              <Text style={styles.unavailableTitle}>Balances unavailable</Text>
              <Text style={styles.unavailableSub} numberOfLines={2}>{error}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryPill}>
              <Ionicons name="refresh" size={14} color={colors.accentDark} />
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        </LinearGradient>
      </View>
    );
  }

  const netMinor = balances?.netMinor ?? 0;
  const owedToYouMinor = balances?.owedToYouMinor ?? 0;
  const youOweMinor = balances?.youOweMinor ?? 0;
  const pendingTotal =
    (balances?.pendingIncomingMinor ?? 0) + (balances?.pendingOutgoingMinor ?? 0);

  const netRoundedRupees = Math.round(Math.abs(netMinor) / 100);
  const owedRoundedRupees = Math.round(owedToYouMinor / 100);
  const oweRoundedRupees = Math.round(youOweMinor / 100);

  const netPrefix = netMinor > 0 ? '+₹' : netMinor < 0 ? '-₹' : '₹';
  const netColor = netMinor > 0
    ? colors.surprise
    : netMinor < 0
      ? colors.heroErrorAccent
      : colors.white;

  return (
    <View style={styles.heroShadow}>
      <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <Animated.View entering={contentIn} style={styles.inner}>
          <View style={styles.statsRow}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>You owe</Text>
              <View style={styles.statAmountWrap}>
                <RollingCurrency
                  finalAmount={oweRoundedRupees}
                  durationMs={AMOUNT_REEL_DURATION_MS}
                  fadeColor={colors.accentDark}
                  style={[styles.statValue, youOweMinor > 0 ? styles.oweValueColor : styles.neutralValueColor]}
                />
              </View>
            </View>
            <View style={styles.statRule} />
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>You are owed</Text>
              <View style={styles.statAmountWrap}>
                <RollingCurrency
                  finalAmount={owedRoundedRupees}
                  durationMs={AMOUNT_REEL_DURATION_MS}
                  fadeColor={colors.accentDark}
                  style={[styles.statValue, owedToYouMinor > 0 ? styles.owedValueColor : styles.neutralValueColor]}
                />
              </View>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.netRow}>
            <Text style={styles.netLabel}>
              {netMinor === 0 ? 'All settled up' : 'Net balance'}
            </Text>
            <View style={styles.netAmountWrap}>
              <RollingCurrency
                finalAmount={netRoundedRupees}
                prefix={netPrefix}
                durationMs={AMOUNT_REEL_DURATION_MS}
                fadeColor={colors.accentDark}
                style={[styles.netAmount, { color: netColor }]}
              />
            </View>
          </View>

          {pendingTotal > 0 || stale ? (
            <View style={styles.footerRow}>
              {pendingTotal > 0 && balances ? (
                <View style={styles.pendingChip}>
                  <Ionicons name="time-outline" size={13} color={colors.heroTextMuted} />
                  <Text style={styles.pendingText} numberOfLines={1}>
                    {balances.pendingIncomingMinor > 0
                      ? `${formatMinorToInr(balances.pendingIncomingMinor)} incoming pending`
                      : `${formatMinorToInr(balances.pendingOutgoingMinor)} outgoing pending`}
                  </Text>
                </View>
              ) : null}
              {stale ? (
                <Pressable accessibilityRole="button" onPress={onRetry} style={styles.staleChip}>
                  <Ionicons name="cloud-offline-outline" size={13} color={colors.heroErrorAccent} />
                  <Text style={styles.staleText}>Stale · Retry</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </Animated.View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  heroShadow: {
    borderRadius: radius.xxl,
    backgroundColor: colors.accentDark,
    ...shadows.card,
  },
  hero: {
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  inner: {
    gap: spacing.sm,
  },
  skeletonWrap: {
    gap: spacing.sm,
  },
  netCenterSkeleton: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingVertical: 2,
  },
  statRule: {
    width: 1,
    backgroundColor: colors.heroBorder,
    marginHorizontal: spacing.sm,
  },
  statLabel: {
    ...typography.captionMedium,
    color: colors.heroTextMuted,
  },
  statAmountWrap: {
    minHeight: 28,
    marginTop: 2,
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.6,
    fontFamily: fontFamilies.bold,
  },
  oweValueColor: {
    color: colors.white,
  },
  owedValueColor: {
    color: colors.white,
  },
  neutralValueColor: {
    color: colors.heroTextMuted,
  },
  divider: {
    height: 1,
    backgroundColor: colors.heroBorder,
  },
  netRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 2,
    gap: 2,
  },
  netLabel: {
    ...typography.captionMedium,
    color: colors.heroTextMuted,
  },
  netAmountWrap: {
    minHeight: 32,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  netAmount: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.7,
    fontFamily: fontFamilies.extrabold,
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingTop: 2,
  },
  pendingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.heroChipBg,
  },
  pendingText: {
    ...typography.micro,
    color: colors.heroTextMuted,
  },
  staleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 184, 175, 0.14)',
  },
  staleText: {
    ...typography.micro,
    color: colors.heroErrorAccent,
  },
  unavailableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  unavailableCopy: {
    flex: 1,
    gap: 4,
  },
  unavailableTitle: {
    ...typography.rowTitle,
    color: colors.heroText,
  },
  unavailableSub: {
    ...typography.caption,
    color: colors.heroTextMuted,
  },
  retryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.full,
    backgroundColor: colors.surprise,
  },
  retryText: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
  },
});
