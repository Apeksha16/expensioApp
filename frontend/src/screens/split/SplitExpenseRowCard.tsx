import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { colors, fontFamilies, radius, spacing, typography } from '../../theme';
import type { SplitExpenseRecord } from '../../types/splits';
import { budgetIconName } from '../budgets/budgetIcons';
import { formatMinorToInr, getUserExpenseImpact } from './splitFormat';

export const SplitExpenseRowCard = React.memo(function SplitExpenseRowCard({
  item,
  index,
  currentUserId,
  groupName,
  onPress,
}: {
  item: SplitExpenseRecord;
  index: number;
  currentUserId: string | null;
  groupName?: string | null;
  onPress: () => void;
}) {
  const impact = getUserExpenseImpact(item, currentUserId);
  const isVoided = item.status === 'VOIDED';
  const payerLabel = currentUserId && item.payerParticipantId === currentUserId
    ? 'Paid by you'
    : `Paid by ${item.payerName.split(' ')[0]}`;
  const peopleCount = item.shares.length;
  const subParts = [
    payerLabel,
    `${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}`,
    groupName || null,
  ].filter(Boolean);

  const entering = FadeIn
    .duration(220)
    .delay(Math.min(index, 7) * 24)
    .easing(Easing.out(Easing.cubic))
    .reduceMotion(ReduceMotion.System);

  return (
    <Animated.View entering={entering}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${formatMinorToInr(item.totalMinor)}, ${impact.label}`}
        onPress={onPress}
        style={({ pressed }) => [styles.row, isVoided && styles.rowVoided, pressed && styles.pressed]}
      >
        <View style={[styles.iconBox, isVoided && styles.iconBoxVoided]}>
          <Ionicons
            name={budgetIconName(item.category || 'others')}
            size={21}
            color={isVoided ? colors.textTertiary : colors.accentDark}
          />
        </View>
        <View style={styles.body}>
          <Text style={[styles.title, isVoided && styles.titleVoided]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {subParts.join(' · ')}
          </Text>
        </View>
        <View style={styles.right}>
          <Text
            style={[
              styles.impactAmount,
              impact.tone === 'owed' && styles.owedText,
              impact.tone === 'owe' && styles.oweText,
              (impact.tone === 'settled' || impact.tone === 'voided') && styles.settledText,
            ]}
            numberOfLines={1}
          >
            {impact.tone === 'owed'
              ? `+${formatMinorToInr(impact.minor)}`
              : impact.tone === 'owe'
                ? `-${formatMinorToInr(impact.minor)}`
                : formatMinorToInr(item.totalMinor)}
          </Text>
          <Text
            style={[
              styles.impactLabel,
              impact.tone === 'owed' && styles.owedText,
              impact.tone === 'owe' && styles.oweText,
            ]}
            numberOfLines={1}
          >
            {impact.tone === 'settled' || impact.tone === 'voided'
              ? impact.label
              : `${impact.label} · ${formatMinorToInr(item.totalMinor)}`}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
});

export function SplitExpenseRowSkeleton() {
  return (
    <View style={styles.row}>
      <ShimmerBone width={46} height={46} borderRadius={16} />
      <View style={styles.body}>
        <ShimmerBone width="56%" height={15} style={styles.skeletonLine} />
        <ShimmerBone width="40%" height={12} style={styles.skeletonLine} />
      </View>
      <View style={styles.right}>
        <ShimmerBone width={66} height={15} style={styles.skeletonLine} />
        <ShimmerBone width={48} height={11} style={styles.skeletonLine} />
      </View>
    </View>
  );
}

export function SplitsListSkeleton() {
  return (
    <ShimmerGroup style={styles.skeleton}>
      <SplitExpenseRowSkeleton />
      <SplitExpenseRowSkeleton />
      <SplitExpenseRowSkeleton />
    </ShimmerGroup>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
  },
  rowVoided: {
    opacity: 0.65,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxVoided: {
    backgroundColor: colors.borderLight,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...typography.rowTitle,
    color: colors.textPrimary,
  },
  titleVoided: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  meta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  right: {
    alignItems: 'flex-end',
    gap: 2,
  },
  impactAmount: {
    ...typography.rowTitle,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  impactLabel: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  owedText: {
    color: colors.income,
  },
  oweText: {
    color: colors.expense,
  },
  settledText: {
    color: colors.textTertiary,
  },
  skeleton: {
    gap: spacing.sm,
  },
  skeletonLine: {
    marginVertical: 2,
  },
});
