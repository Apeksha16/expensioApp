import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { colors, fontFamilies, radius, spacing, typography } from '../../theme';
import type { ExpenseItem } from '../../types/expenses';
import { formatINR } from '../../utils/format';
import { budgetIconName } from '../budgets/budgetIcons';
import { modeLabel } from './expenseFormat';

const ACTION_WIDTH = 60;
const ACTION_GAP = 8;
const swipeSpring = { damping: 24, stiffness: 280, mass: 0.55, reduceMotion: ReduceMotion.System };

interface ExpenseRowCardProps {
  item: ExpenseItem;
  index: number;
  openRowId: SharedValue<string | null>;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export const ExpenseRowCard = React.memo(function ExpenseRowCard({
  item,
  index,
  openRowId,
  onOpen,
  onEdit,
  onDelete,
}: ExpenseRowCardProps) {
  const canSwipe = item.canEdit || item.canDelete;
  const actionCount = (item.canEdit ? 1 : 0) + (item.canDelete ? 1 : 0);
  const revealWidth = actionCount > 1
    ? ACTION_WIDTH * 2 + ACTION_GAP
    : actionCount === 1
      ? ACTION_WIDTH
      : 0;

  const drag = useSharedValue(0);
  const start = useSharedValue(0);
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const tracking = useSharedValue(false);
  const [open, setOpen] = useState(false);

  useAnimatedReaction(
    () => openRowId.value,
    (id) => {
      if (id === item.id || drag.value === 0) return;
      drag.value = withSpring(0, swipeSpring);
      runOnJS(setOpen)(false);
    },
  );

  const pan = useMemo(() => Gesture.Pan()
    .enabled(canSwipe && revealWidth > 0)
    .manualActivation(true)
    .onTouchesDown((event) => {
      const touch = event.allTouches[0];
      if (!touch) return;
      touchX.value = touch.absoluteX;
      touchY.value = touch.absoluteY;
    })
    .onTouchesMove((event, state) => {
      const touch = event.allTouches[0];
      if (!touch) return;
      const dx = touch.absoluteX - touchX.value;
      const dy = touch.absoluteY - touchY.value;
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
        state.fail();
        return;
      }
      if (dx <= -12 || (dx >= 12 && drag.value < -8)) {
        tracking.value = true;
        state.activate();
      } else if (dx >= 16) {
        state.fail();
      }
    })
    .onTouchesUp((_, state) => {
      if (!tracking.value) state.fail();
    })
    .onStart(() => {
      start.value = drag.value;
      openRowId.value = item.id;
    })
    .onFinalize(() => {
      tracking.value = false;
    })
    .onUpdate((event) => {
      const next = start.value + event.translationX;
      if (next >= 0) {
        drag.value = 0;
        return;
      }
      const limit = -revealWidth;
      drag.value = next < limit ? limit + (next - limit) * 0.18 : next;
    })
    .onEnd((event) => {
      const shouldOpen = drag.value < -revealWidth * 0.42 || event.velocityX < -650;
      drag.value = withSpring(shouldOpen ? -revealWidth : 0, { ...swipeSpring, velocity: event.velocityX });
      tracking.value = false;
      if (shouldOpen) openRowId.value = item.id;
      else if (openRowId.value === item.id) openRowId.value = null;
      runOnJS(setOpen)(shouldOpen);
    }), [canSwipe, drag, item.id, openRowId, revealWidth, start, touchX, touchY, tracking]);

  const cardStyle = useAnimatedStyle(() => ({
    marginRight: revealWidth > 0
      ? interpolate(drag.value, [-revealWidth, 0], [revealWidth + ACTION_GAP, 0], Extrapolation.CLAMP)
      : 0,
  }));

  const revealStyle = useAnimatedStyle(() => ({
    opacity: revealWidth > 0
      ? interpolate(drag.value, [-revealWidth, -20, 0], [1, 0.4, 0], Extrapolation.CLAMP)
      : 0,
  }));

  const close = () => {
    drag.value = withSpring(0, swipeSpring);
    if (openRowId.value === item.id) openRowId.value = null;
    setOpen(false);
  };

  const displayAmount = item.isSplit ? item.userShare : item.amount;
  const showTotalSub = item.isSplit && Math.abs(item.amount - item.userShare) >= 0.5;
  const entering = FadeIn
    .duration(220)
    .delay(Math.min(index, 7) * 24)
    .easing(Easing.out(Easing.cubic))
    .reduceMotion(ReduceMotion.System);

  return (
    <Animated.View entering={entering} style={styles.swipeWrap}>
      {canSwipe ? (
        <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[styles.actionTray, { width: revealWidth }, revealStyle]}>
          {item.canEdit ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${item.name}`}
              onPress={() => {
                close();
                onEdit();
              }}
              style={({ pressed }) => [styles.editBtn, pressed && styles.pressed]}
            >
              <Ionicons name="pencil" size={18} color={colors.accentDark} />
            </Pressable>
          ) : null}
          {item.canDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${item.name}`}
              onPress={() => {
                close();
                onDelete();
              }}
              style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
            >
              <Ionicons name="trash" size={18} color={colors.white} />
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.cardSlot, cardStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityHint={item.canEdit ? 'Opens this expense' : 'Shows expense details'}
            onPress={() => {
              if (open) close();
              else onOpen();
            }}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <View style={styles.rowIcon}>
              <Ionicons name={budgetIconName(item.categoryId || item.iconId)} size={20} color={colors.accent} />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
              <View style={styles.metaLine}>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {modeLabel(item.paymentMode)}
                  {item.isSplit && !item.canEdit && item.creatorName ? ` · ${item.creatorName}` : ''}
                </Text>
                {item.isSplit ? (
                  <View style={styles.splitPill}>
                    <Text style={styles.splitPillText}>Split</Text>
                  </View>
                ) : null}
              </View>
            </View>
            <View style={styles.rowEnd}>
              <Text style={styles.rowAmount}>{formatINR(displayAmount)}</Text>
              {showTotalSub ? (
                <Text style={styles.rowSubAmount}>of {formatINR(item.amount)}</Text>
              ) : null}
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
});

export function ExpenseRowSkeleton() {
  return (
    <View style={styles.row}>
      <ShimmerBone width={46} height={46} borderRadius={16} />
      <View style={styles.rowBody}>
        <ShimmerBone width="56%" height={15} style={styles.skeletonLine} />
        <ShimmerBone width="44%" height={12} style={styles.skeletonLine} />
      </View>
      <ShimmerBone width={56} height={16} />
    </View>
  );
}

export function ExpensesListSkeleton() {
  return (
    <ShimmerGroup style={styles.skeletonGroup}>
      <View style={styles.skeletonDateGroup}>
        <ShimmerBone width={76} height={14} borderRadius={radius.xs} style={styles.skeletonDay} />
        <View style={styles.skeletonRows}>
          <ExpenseRowSkeleton />
          <ExpenseRowSkeleton />
          <ExpenseRowSkeleton />
        </View>
      </View>
    </ShimmerGroup>
  );
}

const styles = StyleSheet.create({
  swipeWrap: { position: 'relative' },
  cardSlot: { zIndex: 1 },
  actionTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: ACTION_GAP,
  },
  editBtn: {
    width: ACTION_WIDTH,
    borderRadius: ACTION_WIDTH / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  deleteBtn: {
    width: ACTION_WIDTH,
    borderRadius: ACTION_WIDTH / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.expense,
  },
  pressed: { opacity: 0.8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    padding: spacing.md,
  },
  rowPressed: { opacity: 0.92 },
  rowIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { ...typography.rowTitle, color: colors.textPrimary },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rowMeta: { ...typography.caption, color: colors.textSecondary, flexShrink: 1 },
  splitPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
  },
  splitPillText: {
    ...typography.micro,
    fontSize: 10,
    lineHeight: 14,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
  },
  rowEnd: { alignItems: 'flex-end', gap: 2 },
  rowAmount: {
    ...typography.bodySemibold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowSubAmount: {
    ...typography.micro,
    color: colors.textTertiary,
    fontVariant: ['tabular-nums'],
  },
  skeletonGroup: { gap: spacing.md },
  skeletonDateGroup: { gap: spacing.xs },
  skeletonRows: { gap: spacing.sm },
  skeletonLine: { marginVertical: 3 },
  skeletonDay: { marginVertical: 2 },
});
