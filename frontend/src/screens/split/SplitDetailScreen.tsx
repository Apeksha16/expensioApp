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
  TextInput,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { Badge } from '../../components/Badge';
import { BottomSheet } from '../../components/BottomSheet';
import { EmptyState } from '../../components/EmptyState';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { useApp } from '../../context/AppContext';
import type { SplitStackParamList } from '../../navigation/SplitStack';
import { createIdempotencyKey, splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, radius, shadows, spacing, textInputTypography, typography } from '../../theme';
import type { SplitExpenseRecord, SplitPaymentMethod } from '../../types/splits';
import { budgetIconName } from '../budgets/budgetIcons';
import { paymentMethodLabel, todayIsoDate } from '../friends/friendBalanceFormat';
import {
  formatMinorToInr,
  formatSplitDay,
  getUserExpenseImpact,
  resolveCurrentUserIdInExpense,
  shareReviewLabel,
  splitMethodLabel,
} from './splitFormat';

type Props = NativeStackScreenProps<SplitStackParamList, 'SplitDetail'>;

const HERO_GRADIENT = [colors.accentDark, '#124D37'] as const;
const METHODS: SplitPaymentMethod[] = ['UPI', 'CASH', 'BANK_TRANSFER', 'OTHER'];
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

export function SplitDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { profile, friends, refreshSplitBalances, showToast } = useApp();
  const { splitId } = route.params;

  const [expense, setExpense] = useState<SplitExpenseRecord | null>(null);
  const [groupName, setGroupName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState('');

  const [flagOpen, setFlagOpen] = useState(false);
  const [flagReason, setFlagReason] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [settleOpen, setSettleOpen] = useState(false);
  const [settleAmountText, setSettleAmountText] = useState('');
  const [settleMethod, setSettleMethod] = useState<SplitPaymentMethod>('UPI');
  const [settleNote, setSettleNote] = useState('');
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleError, setSettleError] = useState('');
  const settleKeyRef = useRef(createIdempotencyKey('settle_split'));

  const friendIds = useMemo(() => new Set(friends.map((f) => f.id)), [friends]);
  const friendAvatarById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const f of friends) map.set(f.id, f.avatarId ?? null);
    return map;
  }, [friends]);

  const loadExpense = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial', minDelayMs = 0) => {
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial' && !expense) setLoading(true);
    try {
      const delay = minDelayMs > 0
        ? new Promise<void>((resolve) => setTimeout(resolve, minDelayMs))
        : Promise.resolve();
      const [fetched] = await Promise.all([splitsApi.getExpense(splitId), delay]);
      setExpense(fetched);
      setError('');
      if (fetched.groupId) {
        splitsApi.getGroup(fetched.groupId)
          .then((grp) => setGroupName(grp.name))
          .catch(() => {});
      } else {
        setGroupName(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load split details.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [expense, splitId]);

  const loadRef = useRef(loadExpense);
  loadRef.current = loadExpense;

  useFocusEffect(
    useCallback(() => {
      void loadRef.current(expense ? 'silent' : 'initial');
    }, [expense]),
  );

  const currentUserId = useMemo(
    () => (expense ? resolveCurrentUserIdInExpense(expense, profile?.id, friendIds) : profile?.id ?? null),
    [expense, friendIds, profile?.id],
  );

  const impact = useMemo(
    () => (expense ? getUserExpenseImpact(expense, currentUserId) : null),
    [currentUserId, expense],
  );

  const myShare = useMemo(
    () => (expense && currentUserId ? expense.shares.find((s) => s.participantId === currentUserId) ?? null : null),
    [currentUserId, expense],
  );

  const isCreator = Boolean(expense && currentUserId && expense.creatorUserId === currentUserId);
  const isActive = expense?.status === 'ACTIVE';
  const canEdit = isCreator && isActive;
  const canAcknowledge = Boolean(isActive && myShare && !isCreator && myShare.reviewStatus !== 'ACKNOWLEDGED');
  const canSettleWithPayer = Boolean(
    isActive
    && myShare
    && myShare.shareMinor > 0
    && currentUserId
    && expense?.payerParticipantId !== currentUserId,
  );

  const handleReview = async (status: 'ACKNOWLEDGED' | 'FLAGGED', reason?: string) => {
    if (!expense || reviewBusy) return;
    setReviewBusy(true);
    try {
      const updated = await splitsApi.reviewShare(expense.id, status, reason);
      setExpense(updated);
      setFlagOpen(false);
      setFlagReason('');
      showToast('success', status === 'ACKNOWLEDGED' ? 'Share confirmed.' : 'Share flagged.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update share.');
    } finally {
      setReviewBusy(false);
    }
  };

  const openSettleSheet = () => {
    if (!myShare || !expense) return;
    settleKeyRef.current = createIdempotencyKey('settle_split');
    const rupees = myShare.shareMinor / 100;
    setSettleAmountText(Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2));
    setSettleMethod('UPI');
    setSettleNote(`Split: ${expense.title}`);
    setSettleError('');
    setSettleOpen(true);
  };

  const submitSettlement = async () => {
    if (!expense || settleBusy) return;
    const parsed = Number.parseFloat(settleAmountText.replace(/,/g, ''));
    const minor = Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    if (minor <= 0) {
      setSettleError('Enter a positive amount.');
      return;
    }
    setSettleBusy(true);
    setSettleError('');
    try {
      await splitsApi.settleWithFriend(
        expense.payerParticipantId,
        {
          amountMinor: minor,
          method: settleMethod,
          paymentDate: todayIsoDate(),
          note: settleNote.trim() || null,
          groupId: expense.groupId,
        },
        settleKeyRef.current,
      );
      setSettleOpen(false);
      showToast('success', `Recorded ${formatMinorToInr(minor)} settlement.`);
      void Promise.all([refreshSplitBalances(), loadExpense('silent', 260)]);
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : 'Settlement failed.');
    } finally {
      setSettleBusy(false);
    }
  };

  const handleVoid = async () => {
    if (!expense || voidBusy) return;
    setVoidBusy(true);
    setVoidError('');
    try {
      await splitsApi.voidExpense(expense.id, 'Voided from Split details');
      setVoidOpen(false);
      await refreshSplitBalances();
      showToast('success', 'Split voided.');
      navigation.navigate('SplitHome');
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : 'Unable to void split.');
    } finally {
      setVoidBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}>
      <ScreenStatusBar surface="light" />
      <View style={styles.headerWrap}>
        <ScreenHeader
          tone="light"
          title={expense?.title ?? 'Split details'}
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('SplitHome'))}
          backAccessibilityLabel="Back to Splits"
          rightElement={
            canEdit && expense ? (
              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit split"
                  onPress={() => navigation.navigate('CreateSplit', { expenseId: expense.id })}
                  style={styles.headerIconBtn}
                >
                  <Ionicons name="pencil" size={18} color={colors.accentDark} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Void split"
                  onPress={() => {
                    setVoidError('');
                    setVoidOpen(true);
                  }}
                  style={styles.headerDangerBtn}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.expense} />
                </Pressable>
              </View>
            ) : undefined
          }
        />
      </View>

      {loading && !expense ? (
        <View style={styles.scrollContent}>
          <ShimmerGroup style={styles.skeletonWrap}>
            <View style={styles.heroShadow}>
              <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                <ShimmerBone tone="dark" width={120} height={14} />
                <ShimmerBone tone="dark" width={170} height={36} />
                <View style={styles.heroDivider} />
                <ShimmerBone tone="dark" width="75%" height={16} />
              </LinearGradient>
            </View>
            <View style={styles.sharesCard}>
              <ShimmerBone width="65%" height={18} />
              <ShimmerBone width="85%" height={16} />
              <ShimmerBone width="72%" height={16} />
            </View>
          </ShimmerGroup>
        </View>
      ) : !expense ? (
        <View style={styles.scrollContent}>
          <EmptyState
            icon="receipt-outline"
            title="Split unavailable"
            description={error || 'This split could not be found.'}
            ctaLabel="Try again"
            onCtaPress={() => void loadExpense('initial')}
          />
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={(
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadExpense('refresh')}
              tintColor={colors.accent}
            />
          )}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) + spacing.lg }]}
        >
          <Animated.View entering={contentIn} style={styles.heroShadow}>
            <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
              <View style={styles.heroBadgeRow}>
                <View style={styles.heroCategoryChip}>
                  <Ionicons name={budgetIconName(expense.category || 'others')} size={14} color={colors.surprise} />
                  <Text style={styles.heroChipText}>{formatSplitDay(expense.expenseDate)}</Text>
                </View>
                <View style={styles.heroChip}>
                  <Text style={styles.heroChipText}>{splitMethodLabel(expense.splitMethod)}</Text>
                </View>
                {groupName ? (
                  <View style={styles.heroChip}>
                    <Text style={styles.heroChipText}>{groupName}</Text>
                  </View>
                ) : null}
                {expense.status === 'VOIDED' ? (
                  <View style={styles.voidChip}>
                    <Text style={styles.voidChipText}>Voided</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.totalAmountWrap}>
                <RollingCurrency
                  finalAmount={Math.round(expense.totalMinor / 100)}
                  durationMs={AMOUNT_REEL_DURATION_MS}
                  fadeColor={colors.accentDark}
                  style={styles.totalAmount}
                />
              </View>

              <View style={styles.heroDivider} />

              <View style={styles.heroFooterRow}>
                <View style={styles.heroFooterCell}>
                  <Text style={styles.heroFooterLabel}>Paid by</Text>
                  <Text style={styles.heroFooterValue} numberOfLines={1}>
                    {currentUserId && expense.payerParticipantId === currentUserId ? 'You' : expense.payerName}
                  </Text>
                </View>
                {impact ? (
                  <View style={[styles.heroFooterCell, styles.alignEnd]}>
                    <Text style={styles.heroFooterLabel}>{impact.label}</Text>
                    <Text
                      style={[
                        styles.heroFooterValue,
                        impact.tone === 'owed' && styles.limeText,
                        impact.tone === 'owe' && styles.coralText,
                      ]}
                    >
                      {impact.minor > 0 ? formatMinorToInr(impact.minor) : impact.label}
                    </Text>
                  </View>
                ) : null}
              </View>

              {expense.note ? (
                <Text style={styles.heroNote}>“{expense.note}”</Text>
              ) : null}
            </LinearGradient>
          </Animated.View>

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>Participants ({expense.shares.length})</Text>
            <View style={styles.sharesCard}>
              {expense.shares.map((share, idx) => {
                const isSelf = currentUserId !== null && share.participantId === currentUserId;
                const isPayer = share.participantId === expense.payerParticipantId;
                return (
                  <View key={share.participantId}>
                    {idx > 0 ? <View style={styles.rowRule} /> : null}
                    <View style={styles.shareRow}>
                      <Avatar
                        id={share.participantId}
                        name={share.displayName}
                        presetId={friendAvatarById.get(share.participantId) ?? null}
                        size={40}
                        isGuest={share.isGuest}
                      />
                      <View style={styles.shareBody}>
                        <View style={styles.shareNameRow}>
                          <Text style={styles.shareName} numberOfLines={1}>
                            {isSelf ? 'You' : share.displayName}
                          </Text>
                          {isPayer ? <Badge label="Payer" variant="accent" /> : null}
                          {share.isGuest ? <Badge label="Guest" variant="neutral" /> : null}
                        </View>
                        <Text
                          style={[
                            styles.reviewText,
                            share.reviewStatus === 'FLAGGED' && styles.flaggedText,
                          ]}
                        >
                          {shareReviewLabel(share.reviewStatus)}
                          {share.flagReason ? ` · ${share.flagReason}` : ''}
                        </Text>
                      </View>
                      <Text style={styles.shareAmount}>{formatMinorToInr(share.shareMinor)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {canAcknowledge ? (
            <View style={styles.reviewRow}>
              <PrimaryButton
                title="Confirm share"
                variant="secondary"
                loading={reviewBusy}
                disabled={reviewBusy}
                style={styles.flex}
                onPress={() => void handleReview('ACKNOWLEDGED')}
              />
              <PrimaryButton
                title="Flag issue"
                variant="secondary"
                disabled={reviewBusy}
                style={styles.flex}
                onPress={() => setFlagOpen(true)}
              />
            </View>
          ) : null}

          {canSettleWithPayer ? (
            <PrimaryButton
              title={`Settle up with ${expense.payerName.split(' ')[0]}`}
              onPress={openSettleSheet}
            />
          ) : null}
        </ScrollView>
      )}

      <BottomSheet
        visible={settleOpen}
        onClose={settleBusy ? () => {} : () => setSettleOpen(false)}
        overlay
        accessibilityLabel="Settle split balance"
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Settle with {expense?.payerName.split(' ')[0]}</Text>
          <Text style={styles.sheetSubtitle}>Records a confirmed settlement payment against your balance.</Text>

          <View style={styles.sheetCard}>
            <View style={styles.sheetInputRow}>
              <Text style={styles.sheetLabel}>Amount</Text>
              <View style={styles.amountInputWrap}>
                <Text style={styles.currencyPrefix}>₹</Text>
                <TextInput
                  value={settleAmountText}
                  onChangeText={(text) => {
                    setSettleAmountText(text.replace(/[^0-9.]/g, ''));
                    if (settleError) setSettleError('');
                  }}
                  keyboardType="decimal-pad"
                  style={styles.sheetInput}
                />
              </View>
            </View>
            <View style={styles.rowRule} />
            <View style={styles.sheetInputRow}>
              <Text style={styles.sheetLabel}>Note</Text>
              <TextInput
                value={settleNote}
                onChangeText={setSettleNote}
                placeholder="Optional reference"
                placeholderTextColor={colors.textTertiary}
                keyboardType="ascii-capable"
                style={styles.sheetInput}
              />
            </View>
          </View>

          <View style={styles.methodRow}>
            {METHODS.map((m) => (
              <Pressable
                key={m}
                accessibilityRole="button"
                onPress={() => setSettleMethod(m)}
                style={[styles.methodChip, settleMethod === m && styles.methodChipActive]}
              >
                <Text style={[styles.methodChipText, settleMethod === m && styles.methodChipTextActive]}>
                  {paymentMethodLabel(m)}
                </Text>
              </Pressable>
            ))}
          </View>

          {settleError ? <Text style={styles.errorText}>{settleError}</Text> : null}

          <PrimaryButton
            title={settleBusy ? 'Recording...' : 'Record settlement'}
            loading={settleBusy}
            disabled={settleBusy}
            onPress={() => void submitSettlement()}
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={flagOpen}
        onClose={reviewBusy ? () => {} : () => setFlagOpen(false)}
        overlay
        accessibilityLabel="Flag share"
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Flag your share</Text>
          <Text style={styles.sheetSubtitle}>Let the payer know what looks off in this split.</Text>
          <View style={styles.sheetCard}>
            <TextInput
              value={flagReason}
              onChangeText={setFlagReason}
              placeholder="e.g. Wrong amount or I wasn't included"
              placeholderTextColor={colors.textTertiary}
              keyboardType="ascii-capable"
              maxLength={200}
              style={styles.flagInput}
            />
          </View>
          <View style={styles.sheetActions}>
            <PrimaryButton title="Cancel" variant="secondary" onPress={() => setFlagOpen(false)} style={styles.flex} />
            <PrimaryButton
              title="Flag share"
              variant="danger"
              loading={reviewBusy}
              disabled={reviewBusy}
              style={styles.flex}
              onPress={() => void handleReview('FLAGGED', flagReason.trim() || 'Share flagged')}
            />
          </View>
        </View>
      </BottomSheet>

      <BottomSheet
        visible={voidOpen}
        onClose={voidBusy ? () => {} : () => setVoidOpen(false)}
        overlay
        accessibilityLabel="Void split"
      >
        <View style={styles.sheet}>
          <View style={styles.voidHeader}>
            <View style={styles.voidIconTile}>
              <Ionicons name="trash-outline" size={22} color={colors.expense} />
            </View>
            <View style={styles.voidTitleBlock}>
              <Text style={styles.sheetTitle}>Void {expense?.title}?</Text>
              {expense ? <Text style={styles.voidAmount}>{formatMinorToInr(expense.totalMinor)}</Text> : null}
            </View>
          </View>
          <Text style={styles.sheetSubtitle}>
            This removes it from active balances while keeping its record in audit history.
          </Text>
          {voidError ? <Text style={styles.errorText}>{voidError}</Text> : null}
          <View style={styles.sheetActions}>
            <PrimaryButton
              title="Cancel"
              variant="secondary"
              disabled={voidBusy}
              onPress={() => setVoidOpen(false)}
              style={styles.flex}
            />
            <PrimaryButton
              title="Void split"
              variant="danger"
              loading={voidBusy}
              disabled={voidBusy}
              style={styles.flex}
              onPress={() => void handleVoid()}
            />
          </View>
        </View>
      </BottomSheet>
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerDangerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.dangerSoft,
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
  heroShadow: {
    borderRadius: radius.xxl,
    backgroundColor: colors.accentDark,
    ...shadows.card,
  },
  hero: {
    borderRadius: radius.xxl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  heroBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  heroCategoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.heroIconBg,
  },
  heroChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.heroChipBg,
  },
  heroChipText: {
    ...typography.micro,
    color: colors.heroText,
  },
  voidChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 184, 175, 0.18)',
  },
  voidChipText: {
    ...typography.micro,
    color: colors.heroErrorAccent,
  },
  totalAmountWrap: {
    minHeight: 40,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  totalAmount: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1,
    fontFamily: fontFamilies.extrabold,
    color: colors.white,
  },
  heroDivider: {
    height: 1,
    backgroundColor: colors.heroBorder,
  },
  heroFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  heroFooterCell: {
    flex: 1,
    gap: 2,
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  heroFooterLabel: {
    ...typography.micro,
    color: colors.heroTextMuted,
  },
  heroFooterValue: {
    ...typography.rowTitle,
    color: colors.heroText,
    fontVariant: ['tabular-nums'],
  },
  limeText: { color: colors.surprise },
  coralText: { color: colors.heroErrorAccent },
  heroNote: {
    ...typography.caption,
    color: colors.heroTextMuted,
    fontStyle: 'italic',
  },
  sectionBlock: {
    gap: spacing.xs,
  },
  sectionTitle: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
    paddingLeft: 2,
  },
  sharesCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    padding: spacing.md,
    gap: spacing.xs,
  },
  rowRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderLight,
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  shareBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  shareNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  shareName: {
    ...typography.rowTitle,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  reviewText: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  flaggedText: {
    color: colors.expense,
  },
  shareAmount: {
    ...typography.rowTitle,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    color: colors.accentDark,
  },
  reviewRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flex: { flex: 1 },
  sheet: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  sheetTitle: {
    ...typography.h2,
    color: colors.accentDark,
  },
  sheetSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  sheetCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  sheetInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    gap: spacing.sm,
  },
  sheetLabel: {
    ...typography.captionMedium,
    color: colors.textSecondary,
    width: 64,
  },
  amountInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
  },
  currencyPrefix: {
    ...typography.bodySemibold,
    color: colors.accentDark,
  },
  sheetInput: {
    flex: 1,
    ...textInputTypography(typography.bodyMedium),
    color: colors.textPrimary,
    textAlign: 'right',
    paddingVertical: 4,
  },
  flagInput: {
    ...textInputTypography(typography.body),
    color: colors.textPrimary,
    minHeight: 56,
    paddingVertical: spacing.xs,
  },
  methodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  methodChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  methodChipActive: {
    backgroundColor: colors.accentDark,
  },
  methodChipText: {
    ...typography.captionMedium,
    color: colors.textSecondary,
  },
  methodChipTextActive: {
    color: colors.white,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  voidHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  voidIconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voidTitleBlock: {
    flex: 1,
    gap: 2,
  },
  voidAmount: {
    ...typography.captionMedium,
    fontVariant: ['tabular-nums'],
    color: colors.textSecondary,
  },
  errorText: {
    ...typography.caption,
    color: colors.expense,
  },
});
