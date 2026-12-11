import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../../components/EmptyState';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { useApp } from '../../context/AppContext';
import type { SplitStackParamList } from '../../navigation/SplitStack';
import { splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, radius, shadows, spacing, typography } from '../../theme';
import type {
  SplitBalancesSummary,
  SplitExpenseRecord,
  SplitGroupRecord,
} from '../../types/splits';
import { budgetIconName } from '../budgets/budgetIcons';
import { SplitGroupSheet } from './SplitGroupSheet';
import { formatMinorToInr, formatSplitDay } from './splitFormat';

type Props = NativeStackScreenProps<SplitStackParamList, 'GroupDetail'>;

const HERO_GRADIENT = [colors.accentDark, '#124D37'] as const;
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 1) || 'M').toUpperCase();
}

export function GroupDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { profile, friends, refreshSplitBalances, showToast } = useApp();
  const currentUserId = profile?.id ?? null;
  const { groupId, initialGroup } = route.params;

  const [group, setGroup] = useState<SplitGroupRecord | null>(initialGroup ?? null);
  const [expenses, setExpenses] = useState<SplitExpenseRecord[]>([]);
  const [balances, setBalances] = useState<SplitBalancesSummary | null>(null);
  const [loading, setLoading] = useState(!initialGroup);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [manageOpen, setManageOpen] = useState(false);

  const hasLoadedRef = useRef(false);

  const loadGroupDetail = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial' && !hasLoadedRef.current) setLoading(true);
    try {
      const [groupRes, expRes, balRes] = await Promise.all([
        splitsApi.getGroup(groupId),
        splitsApi.listExpenses(groupId),
        splitsApi.getBalances(),
      ]);
      setGroup(groupRes);
      setExpenses(expRes);
      setBalances(balRes);
      setError('');
      hasLoadedRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load group.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [groupId]);

  const loadRef = useRef(loadGroupDetail);
  loadRef.current = loadGroupDetail;

  useFocusEffect(
    useCallback(() => {
      void loadRef.current(hasLoadedRef.current ? 'silent' : 'initial');
    }, []),
  );

  const activeExpenses = useMemo(
    () => expenses.filter((e) => e.status === 'ACTIVE'),
    [expenses],
  );

  const totalExpensesMinor = useMemo(
    () => activeExpenses.reduce((sum, e) => sum + e.totalMinor, 0),
    [activeExpenses],
  );

  const yourShareMinor = useMemo(() => {
    if (!currentUserId) return 0;
    return activeExpenses.reduce((sum, e) => {
      const share = e.shares.find((s) => s.participantId === currentUserId);
      return sum + (share?.shareMinor ?? 0);
    }, 0);
  }, [activeExpenses, currentUserId]);

  const groupBalanceMinor = useMemo(
    () => balances?.groups.find((g) => g.groupId === groupId)?.netMinor ?? 0,
    [balances?.groups, groupId],
  );

  const sortedExpenses = useMemo(
    () => [...expenses].sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || '')),
    [expenses],
  );

  const memberCount = group?.members.length ?? 0;
  const shownMembers = (group?.members ?? []).slice(0, 5);
  const extraMembers = Math.max(0, memberCount - shownMembers.length);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}>
      <ScreenStatusBar surface="light" />
      <View style={styles.headerWrap}>
        <ScreenHeader
          tone="light"
          title={group?.name ?? 'Group'}
          onBack={() => navigation.goBack()}
          backAccessibilityLabel="Back to Groups"
          rightElement={(
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Group options and simplified debts"
              onPress={() => setManageOpen(true)}
              style={styles.headerMoreBtn}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={colors.accentDark} />
            </Pressable>
          )}
        />
      </View>

      {loading && !group ? (
        <View style={styles.scrollContent}>
          <ShimmerGroup style={styles.skeletonWrap}>
            <View style={styles.heroShadow}>
              <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                <ShimmerBone tone="dark" width="85%" height={42} />
              </LinearGradient>
            </View>
            <ShimmerBone width="100%" height={54} borderRadius={radius.xl} />
            <ShimmerBone width="100%" height={180} borderRadius={radius.xxl} />
          </ShimmerGroup>
        </View>
      ) : !group ? (
        <View style={styles.scrollContent}>
          <EmptyState
            icon="people-outline"
            title="Group unavailable"
            description={error || 'Unable to open this group.'}
            ctaLabel="Try again"
            onCtaPress={() => void loadGroupDetail('initial')}
          />
        </View>
      ) : (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            refreshControl={(
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadGroupDetail('refresh')}
                tintColor={colors.accent}
              />
            )}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 20) + 84 }]}
          >
            <Animated.View entering={contentIn} style={styles.bodyStack}>
              <View style={styles.heroShadow}>
                <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                  <View style={styles.heroStatsRow}>
                    <View style={styles.heroStatCell}>
                      <Text style={styles.heroStatLabel} numberOfLines={1}>Total expenses</Text>
                      <View style={styles.heroAmountWrap}>
                        <RollingCurrency
                          finalAmount={Math.round(totalExpensesMinor / 100)}
                          durationMs={AMOUNT_REEL_DURATION_MS}
                          fadeColor={colors.accentDark}
                          style={styles.heroStatValue}
                        />
                      </View>
                    </View>

                    <View style={styles.heroRule} />

                    <View style={styles.heroStatCell}>
                      <Text style={styles.heroStatLabel} numberOfLines={1}>Your share</Text>
                      <View style={styles.heroAmountWrap}>
                        <RollingCurrency
                          finalAmount={Math.round(yourShareMinor / 100)}
                          durationMs={AMOUNT_REEL_DURATION_MS}
                          fadeColor={colors.accentDark}
                          style={styles.heroStatValue}
                        />
                      </View>
                    </View>

                    <View style={styles.heroRule} />

                    <View style={styles.heroStatCell}>
                      <Text style={styles.heroStatLabel} numberOfLines={1}>Your balance</Text>
                      <View style={styles.heroAmountWrap}>
                        <RollingCurrency
                          finalAmount={Math.round(Math.abs(groupBalanceMinor) / 100)}
                          prefix={groupBalanceMinor > 0 ? '+₹' : groupBalanceMinor < 0 ? '-₹' : '₹'}
                          durationMs={AMOUNT_REEL_DURATION_MS}
                          fadeColor={colors.accentDark}
                          style={[
                            styles.heroStatValue,
                            groupBalanceMinor > 0 && styles.limeText,
                            groupBalanceMinor < 0 && styles.coralText,
                          ]}
                        />
                      </View>
                    </View>
                  </View>
                </LinearGradient>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${memberCount} members, manage or simplify debts`}
                onPress={() => setManageOpen(true)}
                style={({ pressed }) => [styles.membersBar, pressed && styles.pressed]}
              >
                <Text style={styles.membersBarText}>
                  {memberCount} {memberCount === 1 ? 'member' : 'members'}
                </Text>
                <View style={styles.membersBarRight}>
                  <View style={styles.avatarPillsRow}>
                    {shownMembers.map((m) => (
                      <View key={m.participantId} style={styles.initialCircle}>
                        <Text style={styles.initialLetter}>{initialsOf(m.displayName)}</Text>
                      </View>
                    ))}
                    {extraMembers > 0 ? (
                      <View style={[styles.initialCircle, styles.extraCircle]}>
                        <Text style={styles.initialLetter}>+{extraMembers}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </View>
              </Pressable>

              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleGroup}>
                  <Ionicons name="receipt-outline" size={16} color={colors.accentDark} />
                  <Text style={styles.sectionTitle}>Group expenses</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setManageOpen(true)}>
                  <Text style={styles.simplifyLink}>Simplify →</Text>
                </Pressable>
              </View>

              {sortedExpenses.length === 0 ? (
                <EmptyState
                  icon="receipt-outline"
                  title="No group expenses yet"
                  description="Add the first shared expense in this group."
                  compact
                />
              ) : (
                <View style={styles.groupedCard}>
                  {sortedExpenses.map((item, idx) => {
                    const payerLabel = currentUserId && item.payerParticipantId === currentUserId
                      ? 'Paid by you'
                      : `Paid by ${item.payerName.split(' ')[0]}`;
                    return (
                      <View key={item.id}>
                        {idx > 0 ? <View style={styles.rowRule} /> : null}
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => navigation.navigate('SplitDetail', { splitId: item.id })}
                          style={({ pressed }) => [styles.expenseRow, pressed && styles.pressed]}
                        >
                          <View style={styles.expenseIconBox}>
                            <Ionicons
                              name={budgetIconName(item.category || 'others')}
                              size={20}
                              color={colors.accentDark}
                            />
                          </View>
                          <View style={styles.expenseBody}>
                            <Text style={styles.expenseTitle} numberOfLines={1}>{item.title}</Text>
                            <Text style={styles.expenseMeta} numberOfLines={1}>{payerLabel}</Text>
                          </View>
                          <View style={styles.expenseRight}>
                            <Text style={styles.expenseAmount}>{formatMinorToInr(item.totalMinor)}</Text>
                            <Text style={styles.expenseDate}>{formatSplitDay(item.expenseDate)}</Text>
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </Animated.View>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <PrimaryButton
              title="+ Add expense"
              onPress={() => navigation.navigate('CreateSplit', { groupId })}
            />
          </View>
        </>
      )}

      <SplitGroupSheet
        visible={manageOpen}
        group={group}
        groupNetMinor={groupBalanceMinor}
        currentUserId={currentUserId}
        friends={friends}
        onClose={() => setManageOpen(false)}
        onSaved={async (message, savedGroup) => {
          if (savedGroup) setGroup(savedGroup);
          showToast('success', message);
          await Promise.all([loadGroupDetail('silent'), refreshSplitBalances()]);
        }}
        onSplitInGroup={(targetGroupId) => navigation.navigate('CreateSplit', { groupId: targetGroupId })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerWrap: {
    paddingHorizontal: spacing.lg,
  },
  headerMoreBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.md,
  },
  skeletonWrap: {
    gap: spacing.md,
  },
  bodyStack: {
    gap: spacing.md,
  },
  heroShadow: {
    borderRadius: radius.xxl,
    backgroundColor: colors.accentDark,
    ...shadows.card,
  },
  hero: {
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  heroStatCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  heroRule: {
    width: 1,
    backgroundColor: colors.heroBorder,
    marginVertical: 2,
  },
  heroStatLabel: {
    ...typography.micro,
    color: colors.heroTextMuted,
  },
  heroAmountWrap: {
    minHeight: 28,
    marginTop: 4,
    justifyContent: 'center',
  },
  heroStatValue: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.4,
    fontFamily: fontFamilies.extrabold,
    color: colors.white,
  },
  limeText: { color: colors.surprise },
  coralText: { color: colors.heroErrorAccent },
  membersBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 54,
    ...shadows.soft,
  },
  membersBarText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  membersBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  avatarPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  initialCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extraCircle: {
    backgroundColor: colors.toneLimeBg,
  },
  initialLetter: {
    ...typography.micro,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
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
  simplifyLink: {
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
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  pressed: {
    opacity: 0.88,
  },
  expenseIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  expenseTitle: {
    ...typography.rowTitle,
    color: colors.textPrimary,
  },
  expenseMeta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  expenseRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  expenseAmount: {
    ...typography.rowTitle,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  expenseDate: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderLight,
  },
});
