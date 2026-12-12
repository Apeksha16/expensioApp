import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  LinearTransition,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { EmptyState } from '../../components/EmptyState';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { FRIENDS_CONFIG } from '../../config/friendsConfig';
import { useApp } from '../../context/AppContext';
import type { SplitStackParamList } from '../../navigation/SplitStack';
import { splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, radius, shadows, spacing, typography } from '../../theme';
import type { SplitBalancesSummary, SplitExpenseRecord } from '../../types/splits';
import { triggerLightHaptic } from '../../utils/haptics';
import { budgetIconName } from '../budgets/budgetIcons';
import { SettleUpSheet } from './SettleUpSheet';
import { SplitsListSkeleton } from './SplitExpenseRowCard';
import { SplitHeroCard } from './SplitHeroCard';
import {
  formatMinorToInr,
  formatSplitDay,
  getUserExpenseImpact,
} from './splitFormat';

type Props = NativeStackScreenProps<SplitStackParamList, 'SplitHome'>;

const SCROLL_FADE = 32;
const RECENT_LIMIT = 6;
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const listShift = LinearTransition.duration(240).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

export function SplitHomeScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const {
    profile,
    friends,
    friendCounts,
    splitBalances,
    refreshSplitBalances,
    prefetchFriends,
  } = useApp();

  const currentUserId = profile?.id ?? null;

  const [balances, setBalances] = useState<SplitBalancesSummary | null>(splitBalances);
  const [balancesLoading, setBalancesLoading] = useState(!splitBalances);
  const [balancesError, setBalancesError] = useState('');
  const [balancesStale, setBalancesStale] = useState(false);

  const [expenses, setExpenses] = useState<SplitExpenseRecord[]>([]);
  const [expensesLoading, setExpensesLoading] = useState(true);
  const [expensesError, setExpensesError] = useState('');
  const [showAllActivity, setShowAllActivity] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [settleSheetOpen, setSettleSheetOpen] = useState(false);

  const generationRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    if (splitBalances && !balances) {
      setBalances(splitBalances);
      setBalancesLoading(false);
    }
  }, [balances, splitBalances]);

  const loadAll = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
    const gen = ++generationRef.current;
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial' && !hasLoadedOnceRef.current) {
      setBalancesLoading(true);
      setExpensesLoading(true);
    }

    const balancesTask = splitsApi.getBalances()
      .then((res) => {
        if (generationRef.current !== gen) return;
        setBalances(res);
        setBalancesError('');
        setBalancesStale(false);
      })
      .catch((err: unknown) => {
        if (generationRef.current !== gen) return;
        setBalancesError(err instanceof Error ? err.message : 'Unable to load balances.');
        if (balances) setBalancesStale(true);
      })
      .finally(() => {
        if (generationRef.current === gen) setBalancesLoading(false);
      });

    const expensesTask = splitsApi.listExpenses()
      .then((list) => {
        if (generationRef.current !== gen) return;
        setExpenses(list);
        setExpensesError('');
      })
      .catch((err: unknown) => {
        if (generationRef.current !== gen) return;
        setExpensesError(err instanceof Error ? err.message : 'Unable to load activity.');
      })
      .finally(() => {
        if (generationRef.current === gen) setExpensesLoading(false);
      });

    await Promise.all([balancesTask, expensesTask, refreshSplitBalances()]);
    if (generationRef.current === gen) {
      hasLoadedOnceRef.current = true;
      setRefreshing(false);
    }
  }, [balances, refreshSplitBalances]);

  const loadRef = useRef(loadAll);
  loadRef.current = loadAll;

  useFocusEffect(
    useCallback(() => {
      if (FRIENDS_CONFIG.FRIENDS_ENABLED) prefetchFriends();
      void loadRef.current(hasLoadedOnceRef.current ? 'silent' : 'initial');
    }, [prefetchFriends]),
  );

  const sortedExpenses = useMemo(
    () => [...expenses].sort((a, b) => {
      const d = (b.expenseDate || '').localeCompare(a.expenseDate || '');
      if (d !== 0) return d;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    }),
    [expenses],
  );

  const visibleExpenses = useMemo(
    () => (showAllActivity ? sortedExpenses : sortedExpenses.slice(0, RECENT_LIMIT)),
    [showAllActivity, sortedExpenses],
  );

  const unsettledPeople = useMemo(
    () => (balances?.people ?? [])
      .filter((p) => p.netMinor !== 0)
      .sort((a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor)),
    [balances?.people],
  );

  const friendAvatarById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const f of friends) map.set(f.id, f.avatarId ?? null);
    return map;
  }, [friends]);

  const scrollY = useSharedValue(0);
  const scrollSpan = useSharedValue(0);
  const onPageScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
      scrollSpan.value = event.contentSize.height - event.layoutMeasurement.height;
    },
  });
  const topFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 20], [0, 1], Extrapolation.CLAMP),
  }));
  const bottomFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollSpan.value - scrollY.value, [0, 20], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.sm }]}>
      <ScreenStatusBar surface="light" focused={isFocused} />

      <View style={styles.header}>
        <Text style={styles.title}>Splits</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add split expense"
          onPress={() => {
            triggerLightHaptic();
            navigation.navigate('CreateSplit');
          }}
          style={({ pressed }) => [styles.headerAddBtn, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={24} color={colors.white} />
        </Pressable>
      </View>

      <View style={styles.listArea}>
        <Animated.ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={onPageScroll}
          refreshControl={(
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadAll('refresh')}
              tintColor={colors.accent}
            />
          )}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 20) + spacing.lg }]}
        >
          <SplitHeroCard
            balances={balances}
            loading={balancesLoading}
            error={balancesError}
            stale={balancesStale}
            onRetry={() => void loadAll('initial')}
          />

          <View style={styles.quickRow}>
            {FRIENDS_CONFIG.FRIENDS_ENABLED ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  friendCounts.incoming > 0
                    ? `Friends, ${friendCounts.incoming} incoming request${friendCounts.incoming === 1 ? '' : 's'}`
                    : 'Friends'
                }
                onPress={() => {
                  triggerLightHaptic();
                  navigation.navigate('Friends');
                }}
                style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}
              >
                <View style={styles.quickTile}>
                  <Ionicons name="people-outline" size={23} color={colors.accentDark} />
                  {friendCounts.incoming > 0 ? (
                    <View style={styles.quickBadge}>
                      <Text style={styles.quickBadgeText}>
                        {friendCounts.incoming > 9 ? '9+' : friendCounts.incoming}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>Friends</Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                navigation.navigate('SplitGroups');
              }}
              style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}
            >
              <View style={styles.quickTile}>
                <Ionicons name="albums-outline" size={23} color={colors.accentDark} />
              </View>
              <Text style={styles.quickLabel} numberOfLines={1}>Groups</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                navigation.navigate('CreateSplit');
              }}
              style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}
            >
              <View style={[styles.quickTile, styles.quickTileHighlight]}>
                <Ionicons name="add" size={26} color={colors.accentDark} />
              </View>
              <Text style={styles.quickLabel} numberOfLines={1}>Add Split</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                setSettleSheetOpen(true);
              }}
              style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}
            >
              <View style={styles.quickTile}>
                <Ionicons name="flash-outline" size={22} color={colors.accentDark} />
                {unsettledPeople.length > 0 ? <View style={styles.dotIndicator} /> : null}
              </View>
              <Text style={styles.quickLabel} numberOfLines={1}>Settle Up</Text>
            </Pressable>
          </View>

          {unsettledPeople.length > 0 ? (
            <View style={styles.balancesStripWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.balancesStrip}
              >
                {unsettledPeople.map((person) => {
                  const isOwed = person.netMinor > 0;
                  return (
                    <Pressable
                      key={person.participantId}
                      accessibilityRole="button"
                      onPress={() => {
                        if (!FRIENDS_CONFIG.FRIENDS_ENABLED) return;
                        navigation.navigate('FriendDetail', {
                          friendId: person.participantId,
                          displayName: person.displayName,
                          avatarId: friendAvatarById.get(person.participantId) ?? null,
                        });
                      }}
                      style={({ pressed }) => [styles.balanceChip, pressed && styles.pressed]}
                    >
                      <Avatar
                        id={person.participantId}
                        name={person.displayName}
                        presetId={friendAvatarById.get(person.participantId) ?? null}
                        size={24}
                        isGuest={person.isGuest}
                      />
                      <Text style={styles.balanceChipName} numberOfLines={1}>
                        {person.displayName.split(' ')[0]}
                      </Text>
                      <Text style={[styles.balanceChipAmt, isOwed ? styles.owedText : styles.oweText]}>
                        {isOwed
                          ? `+${formatMinorToInr(person.netMinor)}`
                          : `-${formatMinorToInr(Math.abs(person.netMinor))}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleGroup}>
              <Ionicons name="receipt-outline" size={16} color={colors.accentDark} />
              <Text style={styles.sectionTitle}>Recent activity</Text>
            </View>
            {sortedExpenses.length > RECENT_LIMIT ? (
              <Pressable accessibilityRole="button" onPress={() => setShowAllActivity((v) => !v)}>
                <Text style={styles.viewAllText}>
                  {showAllActivity ? 'Show recent' : 'View all →'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {expensesLoading && expenses.length === 0 ? (
            <SplitsListSkeleton />
          ) : expensesError && expenses.length === 0 ? (
            <Animated.View entering={contentIn}>
              <EmptyState
                icon="cloud-offline-outline"
                title="Couldn't load activity"
                description={expensesError}
                ctaLabel="Try again"
                onCtaPress={() => void loadAll('initial')}
              />
            </Animated.View>
          ) : visibleExpenses.length === 0 ? (
            <Animated.View entering={contentIn}>
              <EmptyState
                icon="git-compare-outline"
                title="No splits yet"
                description="Split a bill with friends or a group to see activity here."
                ctaLabel="Add Split"
                onCtaPress={() => navigation.navigate('CreateSplit')}
              />
            </Animated.View>
          ) : (
            <Animated.View entering={contentIn} layout={listShift} style={styles.groupedCard}>
              {visibleExpenses.map((item, idx) => {
                const impact = getUserExpenseImpact(item, currentUserId);
                const isVoided = item.status === 'VOIDED';
                const subtitle = isVoided
                  ? 'Voided'
                  : currentUserId && item.payerParticipantId === currentUserId
                    ? 'You added an expense'
                    : impact.tone === 'owe'
                      ? `You owe ${item.payerName.split(' ')[0]}`
                      : `Paid by ${item.payerName.split(' ')[0]}`;

                const primaryValue = impact.tone === 'owe'
                  ? formatMinorToInr(impact.minor)
                  : impact.tone === 'owed'
                    ? `+${formatMinorToInr(impact.minor)}`
                    : formatMinorToInr(item.totalMinor);

                return (
                  <View key={item.id}>
                    {idx > 0 ? <View style={styles.rowRule} /> : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('SplitDetail', { splitId: item.id })}
                      style={({ pressed }) => [styles.activityRow, isVoided && styles.rowVoided, pressed && styles.pressed]}
                    >
                      <View style={styles.activityIcon}>
                        <Ionicons
                          name={budgetIconName(item.category || 'others')}
                          size={20}
                          color={isVoided ? colors.textTertiary : colors.accentDark}
                        />
                      </View>
                      <View style={styles.activityBody}>
                        <Text style={[styles.activityTitle, isVoided && styles.strikeText]} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={styles.activitySub} numberOfLines={1}>{subtitle}</Text>
                      </View>
                      <View style={styles.activityRight}>
                        <Text
                          style={[
                            styles.activityAmount,
                            impact.tone === 'owe' && styles.oweText,
                            impact.tone === 'owed' && styles.owedText,
                          ]}
                        >
                          {primaryValue}
                        </Text>
                        <Text style={styles.activityDate}>{formatSplitDay(item.expenseDate)}</Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })}
            </Animated.View>
          )}
        </Animated.ScrollView>

        <Animated.View pointerEvents="none" style={[styles.scrollFade, styles.scrollFadeTop, topFadeStyle]}>
          <LinearGradient colors={[colors.background, colors.backgroundTransparent]} style={styles.scrollFadeFill} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.scrollFade, styles.scrollFadeBottom, bottomFadeStyle]}>
          <LinearGradient colors={[colors.backgroundTransparent, colors.background]} style={styles.scrollFadeFill} />
        </Animated.View>
      </View>

      <SettleUpSheet
        visible={settleSheetOpen}
        people={balances?.people ?? []}
        avatarById={friendAvatarById}
        onClose={() => setSettleSheetOpen(false)}
        onSelectPerson={(person) => {
          if (!FRIENDS_CONFIG.FRIENDS_ENABLED) return;
          navigation.navigate('FriendDetail', {
            friendId: person.participantId,
            displayName: person.displayName,
            avatarId: friendAvatarById.get(person.participantId) ?? null,
          });
        }}
        onOpenFriends={() => navigation.navigate('Friends')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...typography.display,
    color: colors.accentDark,
  },
  headerAddBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.button,
  },
  listArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  scrollFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: SCROLL_FADE,
    zIndex: 2,
  },
  scrollFadeTop: { top: 0 },
  scrollFadeBottom: { bottom: 0 },
  scrollFadeFill: { flex: 1 },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xxs,
  },
  quickItem: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  quickTile: {
    width: '100%',
    height: 60,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  quickTileHighlight: {
    backgroundColor: colors.toneLimeBg,
    borderWidth: 1,
    borderColor: colors.accentMuted,
  },
  quickBadge: {
    position: 'absolute',
    top: 6,
    right: 8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBadgeText: {
    ...typography.microTag,
    color: colors.white,
  },
  dotIndicator: {
    position: 'absolute',
    top: 10,
    right: 12,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.accent,
  },
  quickLabel: {
    ...typography.micro,
    fontFamily: fontFamilies.semibold,
    color: colors.accentDark,
    textAlign: 'center',
  },
  balancesStripWrap: {
    marginHorizontal: -spacing.lg,
  },
  balancesStrip: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
  },
  balanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    paddingLeft: 6,
    paddingRight: spacing.sm,
    paddingVertical: 5,
  },
  balanceChipName: {
    ...typography.micro,
    fontFamily: fontFamilies.medium,
    color: colors.textPrimary,
    maxWidth: 80,
  },
  balanceChipAmt: {
    ...typography.micro,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xxs,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.accentDark,
  },
  viewAllText: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.semibold,
    color: colors.accent,
  },
  groupedCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    paddingHorizontal: spacing.md,
    ...shadows.soft,
  },
  rowRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderLight,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowVoided: {
    opacity: 0.6,
  },
  activityIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  activityTitle: {
    ...typography.rowTitle,
    color: colors.textPrimary,
  },
  strikeText: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  activitySub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  activityRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  activityAmount: {
    ...typography.rowTitle,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  activityDate: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  owedText: { color: colors.income },
  oweText: { color: colors.expense },
  pressed: { opacity: 0.86 },
});
