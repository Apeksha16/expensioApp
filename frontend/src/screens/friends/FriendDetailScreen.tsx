import Ionicons from '@expo/vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { Badge } from '../../components/Badge';
import { BottomSheet } from '../../components/BottomSheet';
import { EmptyState } from '../../components/EmptyState';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { SkeletonBox } from '../../components/Skeleton';
import { useApp } from '../../context/AppContext';
import type { SplitStackParamList } from '../../navigation/SplitStack';
import { createIdempotencyKey, splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, layout, radius, spacing, typography } from '../../theme';
import type {
  FriendBalanceDirection,
  FriendDetail,
  FriendHistoryItem,
  SplitPaymentMethod,
} from '../../types/splits';
import {
  balanceDirectionLabel,
  balanceSummaryText,
  formatPaiseToInr,
  mergeFriendHistoryItems,
  parseIsoDateInput,
  parseRupeesToPaise,
  paymentMethodLabel,
  todayIsoDate,
  validateSettleAmountPaise,
} from './friendBalanceFormat';

type Props = NativeStackScreenProps<SplitStackParamList, 'FriendDetail'>;

const PAYMENT_METHODS: SplitPaymentMethod[] = ['UPI', 'CASH', 'BANK_TRANSFER', 'OTHER'];

function directionColors(direction: FriendBalanceDirection): { fg: string; bg: string } {
  if (direction === 'THEY_OWE') {
    return { fg: colors.income, bg: colors.accentSoft };
  }
  if (direction === 'YOU_OWE') {
    return { fg: colors.expense, bg: colors.dangerSoft };
  }
  return { fg: colors.textSecondary, bg: colors.surfaceMuted };
}

function prefillRupees(netMinor: number): string {
  const abs = Math.abs(Math.round(Number.isFinite(netMinor) ? netMinor : 0));
  if (abs <= 0) return '';
  const rupees = abs / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

export function FriendDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { refreshFriends, refreshSplitBalances, showToast } = useApp();
  const { friendId, displayName: initialName, avatarId: initialAvatarId } = route.params;

  const [detail, setDetail] = useState<FriendDetail | null>(null);
  const [history, setHistory] = useState<FriendHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [settleOpen, setSettleOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<SplitPaymentMethod>('UPI');
  const [dateInput, setDateInput] = useState(() => todayIsoDate());
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey('settle'));

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [detailRes, historyRes] = await Promise.all([
        splitsApi.getFriendDetail(friendId),
        splitsApi.getFriendHistory(friendId, null, 20),
      ]);
      setDetail(detailRes);
      setHistory(historyRes.items);
      setNextCursor(historyRes.nextCursor);
      setHasMore(historyRes.hasMore);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load friend details.';
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [friendId]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const loadMoreHistory = useCallback(async () => {
    if (!hasMore || !nextCursor || loadingMore || loading) return;
    setLoadingMore(true);
    try {
      const page = await splitsApi.getFriendHistory(friendId, nextCursor, 20);
      setHistory((prev) => mergeFriendHistoryItems(prev, page.items));
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch {
      showToast('error', 'Could not load older activity. Tap to retry.');
    } finally {
      setLoadingMore(false);
    }
  }, [friendId, hasMore, nextCursor, loadingMore, loading, showToast]);

  const syncAfterMutation = useCallback(async () => {
    await Promise.allSettled([
      loadAll(true),
      refreshFriends(),
      refreshSplitBalances(),
    ]);
  }, [loadAll, refreshFriends, refreshSplitBalances]);

  const openSettleSheet = useCallback(() => {
    if (!detail || !detail.canSettle || detail.netMinor === 0) return;
    idempotencyKeyRef.current = createIdempotencyKey('settle');
    setAmountInput(prefillRupees(detail.netMinor));
    setMethod('UPI');
    setDateInput(todayIsoDate());
    setNoteInput('');
    setFormError(null);
    setSettleOpen(true);
  }, [detail]);

  const handleSettleSubmit = useCallback(async () => {
    if (!detail || submittingRef.current) return;
    const amountPaise = parseRupeesToPaise(amountInput);
    const validationError = validateSettleAmountPaise(amountPaise, detail.netMinor);
    if (validationError || amountPaise === null) {
      setFormError(validationError ?? 'Invalid amount.');
      return;
    }
    const parsedDate = dateInput.trim() ? parseIsoDateInput(dateInput) : todayIsoDate();
    if (!parsedDate) {
      setFormError('Enter a valid date (YYYY-MM-DD).');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      await splitsApi.settleWithFriend(
        friendId,
        {
          amountMinor: amountPaise,
          method,
          paymentDate: parsedDate,
          note: noteInput.trim() ? noteInput.trim() : null,
        },
        idempotencyKeyRef.current,
      );
      setSettleOpen(false);
      showToast('success', `Recorded ${formatPaiseToInr(amountPaise)} settlement.`);
      await syncAfterMutation();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Settlement failed. Please try again.';
      setFormError(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [detail, amountInput, dateInput, method, noteInput, friendId, showToast, syncAfterMutation]);

  const handleUndoSettlement = useCallback((item: FriendHistoryItem) => {
    if (undoingId) return;
    Alert.alert(
      'Undo settlement?',
      `This will reverse the ${formatPaiseToInr(item.totalMinor)} settlement and restore the balance.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Undo settlement',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setUndoingId(item.id);
              try {
                await splitsApi.undoSettlement(item.id);
                showToast('success', 'Settlement undone.');
                await syncAfterMutation();
              } catch (err) {
                const message = err instanceof Error ? err.message : 'Could not undo settlement.';
                showToast('error', message);
              } finally {
                setUndoingId(null);
              }
            })();
          },
        },
      ],
    );
  }, [undoingId, showToast, syncAfterMutation]);

  const name = detail?.displayName ?? initialName ?? 'Friend';
  const avatarId = detail?.avatarId ?? initialAvatarId ?? null;
  const tone = directionColors(detail?.direction ?? 'SETTLED');
  const canSettle = Boolean(detail && detail.canSettle && detail.netMinor !== 0);

  const renderHeader = () => (
    <View style={styles.headerSection}>
      <View style={styles.profileCard}>
        <Avatar
          id={friendId}
          name={name}
          presetId={avatarId}
          size={56}
          isGuest={detail?.isGuest ?? false}
        />
        <View style={styles.profileText}>
          <View style={styles.nameRow}>
            <Text style={styles.friendName} numberOfLines={1}>{name}</Text>
            {detail?.isGuest ? <Badge label="Guest" variant="neutral" /> : null}
            {detail?.relationshipStatus === 'REMOVED' ? <Badge label="Removed" variant="danger" /> : null}
            {detail?.relationshipStatus === 'BLOCKED' ? <Badge label="Blocked" variant="danger" /> : null}
          </View>
          <View style={[styles.balancePill, { backgroundColor: tone.bg }]}>
            <Text style={[styles.balanceLabel, { color: tone.fg }]}>
              {detail ? balanceDirectionLabel(detail.direction) : 'Loading...'}
            </Text>
            {detail && detail.netMinor !== 0 ? (
              <Text style={[styles.balanceAmount, { color: tone.fg }]}>
                {formatPaiseToInr(Math.abs(detail.netMinor))}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      {detail && !detail.canSettle ? (
        <View style={styles.noticeBanner}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.noticeText}>
            This friendship is removed or blocked. Existing balances stay visible, but new settlements are disabled.
          </Text>
        </View>
      ) : null}

      {detail ? (
        <View style={styles.actionRow}>
          <PrimaryButton
            title={detail.netMinor === 0 ? 'Settled up' : 'Settle up'}
            variant="primary"
            disabled={!canSettle}
            onPress={openSettleSheet}
          />
        </View>
      ) : null}

      {detail && (detail.directNetMinor !== 0 || detail.groupBreakdowns.length > 0) ? (
        <View style={styles.breakdownCard}>
          <Text style={styles.sectionTitle}>Balance breakdown</Text>
          {detail.directNetMinor !== 0 ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Direct splits</Text>
              <Text
                style={[
                  styles.breakdownValue,
                  { color: detail.directNetMinor > 0 ? colors.income : colors.expense },
                ]}
              >
                {balanceSummaryText(detail.directNetMinor)}
              </Text>
            </View>
          ) : null}
          {detail.groupBreakdowns.map((group) => (
            <View key={group.groupId} style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel} numberOfLines={1}>{group.groupName}</Text>
              <Text
                style={[
                  styles.breakdownValue,
                  { color: directionColors(group.direction).fg },
                ]}
              >
                {balanceSummaryText(group.netMinor, group.direction)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Shared history</Text>
    </View>
  );

  const renderItem = ({ item }: { item: FriendHistoryItem }) => {
    const isSettlement = item.itemType === 'SETTLEMENT';
    const isReversed = item.paymentStatus === 'REVERSED';
    const impactColor = isReversed
      ? colors.textTertiary
      : item.netImpactMinor > 0
        ? colors.income
        : item.netImpactMinor < 0
          ? colors.expense
          : colors.textSecondary;

    return (
      <View style={styles.historyCard}>
        <View style={styles.historyRow}>
          <View style={styles.historyIcon}>
            <Ionicons
              name={isSettlement ? 'checkmark-done-outline' : 'receipt-outline'}
              size={18}
              color={isReversed ? colors.textTertiary : colors.accent}
            />
          </View>
          <View style={styles.historyMeta}>
            <Text style={[styles.historyTitle, isReversed && styles.struckText]} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.historySub} numberOfLines={1}>
              {item.occurredDate}
              {item.groupName ? ` · ${item.groupName}` : ''}
              {isSettlement && isReversed ? ' · Undone' : ''}
            </Text>
            {!isSettlement ? (
              <Text style={styles.sharesText}>
                Paid by {item.payerName} · Your share {formatPaiseToInr(item.yourShareMinor)} · {name}&apos;s share {formatPaiseToInr(item.friendShareMinor)}
              </Text>
            ) : item.note ? (
              <Text style={styles.sharesText} numberOfLines={2}>{item.note}</Text>
            ) : null}
          </View>
          <View style={styles.historyRight}>
            <Text style={[styles.historyTotal, isReversed && styles.struckText]}>
              {formatPaiseToInr(item.totalMinor)}
            </Text>
            <Text style={[styles.historyImpact, { color: impactColor }]}>
              {isReversed ? 'Reversed' : formatPaiseToInr(item.netImpactMinor)}
            </Text>
          </View>
        </View>
        {item.canUndo ? (
          <View style={styles.undoRow}>
            <Pressable
              accessibilityRole="button"
              disabled={undoingId === item.id}
              onPress={() => handleUndoSettlement(item)}
              style={styles.undoButton}
            >
              <Ionicons name="arrow-undo-outline" size={14} color={colors.expense} />
              <Text style={styles.undoText}>
                {undoingId === item.id ? 'Undoing...' : 'Undo settlement'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenStatusBar surface="light" />
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>{name}</Text>
        <View style={styles.topSpacer} />
      </View>

      {loading && !detail ? (
        <View style={styles.loadingWrap}>
          <SkeletonBox width="100%" height={88} borderRadius={radius.lg} />
          <SkeletonBox width="100%" height={48} borderRadius={radius.md} />
          <SkeletonBox width="100%" height={76} borderRadius={radius.md} />
          <SkeletonBox width="100%" height={76} borderRadius={radius.md} />
        </View>
      ) : error && !detail ? (
        <View style={styles.centerState}>
          <EmptyState
            icon="cloud-offline-outline"
            title="Could not load friend"
            description={error}
            ctaLabel="Retry"
            onCtaPress={() => void loadAll(false)}
          />
        </View>
      ) : (
        <FlatList
          data={history}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={
            <EmptyState
              icon="receipt-outline"
              title="No shared activity yet"
              description={`Expenses and settlements with ${name} will appear here.`}
            />
          }
          ListFooterComponent={
            hasMore ? (
              <View style={styles.footerWrap}>
                {loadingMore ? (
                  <ActivityIndicator color={colors.accent} />
                ) : (
                  <Pressable onPress={() => void loadMoreHistory()} style={styles.loadMoreBtn}>
                    <Text style={styles.loadMoreText}>Load more</Text>
                  </Pressable>
                )}
              </View>
            ) : <View style={{ height: spacing.xl }} />
          }
          onEndReached={() => void loadMoreHistory()}
          onEndReachedThreshold={0.3}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadAll(true)}
              tintColor={colors.accent}
            />
          }
          contentContainerStyle={styles.listContent}
        />
      )}

      <BottomSheet
        visible={settleOpen}
        onClose={() => { if (!submitting) setSettleOpen(false); }}
        accessibilityLabel={`Settle up with ${name}`}
      >
        <Text style={styles.sheetTitle}>Settle up with {name}</Text>
        {detail ? (
          <Text style={styles.sheetSubtitle}>
            {detail.direction === 'YOU_OWE'
              ? `You owe ${formatPaiseToInr(Math.abs(detail.netMinor))}`
              : `${name} owes you ${formatPaiseToInr(Math.abs(detail.netMinor))}`}
          </Text>
        ) : null}

        <Text style={styles.fieldLabel}>Amount (₹)</Text>
        <TextInput
          value={amountInput}
          onChangeText={(text) => {
            setAmountInput(text);
            if (formError) setFormError(null);
          }}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={colors.textTertiary}
          style={styles.input}
          editable={!submitting}
        />

        <Text style={styles.fieldLabel}>Payment method</Text>
        <View style={styles.methodRow}>
          {PAYMENT_METHODS.map((item) => {
            const active = method === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => setMethod(item)}
                style={[styles.methodChip, active && styles.methodChipActive]}
              >
                <Text style={[styles.methodText, active && styles.methodTextActive]}>
                  {paymentMethodLabel(item)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>Date (YYYY-MM-DD)</Text>
        <TextInput
          value={dateInput}
          onChangeText={(text) => {
            setDateInput(text);
            if (formError) setFormError(null);
          }}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.textTertiary}
          maxLength={10}
          style={styles.input}
          editable={!submitting}
        />

        <Text style={styles.fieldLabel}>Note (optional)</Text>
        <TextInput
          value={noteInput}
          onChangeText={setNoteInput}
          placeholder="e.g. Paid via GPay"
          placeholderTextColor={colors.textTertiary}
          maxLength={300}
          style={styles.input}
          editable={!submitting}
        />

        {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

        <View style={styles.sheetSubmit}>
          <PrimaryButton
            title={submitting ? 'Recording...' : 'Record settlement'}
            variant="primary"
            loading={submitting}
            disabled={submitting}
            onPress={() => void handleSettleSubmit()}
          />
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenMargin,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    backgroundColor: colors.surface,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.xs,
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    ...typography.title,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  topSpacer: {
    width: 40,
  },
  listContent: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: spacing.md,
  },
  loadingWrap: {
    padding: layout.screenMargin,
    gap: spacing.md,
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    padding: layout.screenMargin,
  },
  headerSection: {
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  profileText: {
    flex: 1,
    gap: spacing.xs,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  friendName: {
    ...typography.title,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  balancePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  balanceLabel: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
  },
  balanceAmount: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
  },
  noticeText: {
    flex: 1,
    ...typography.caption,
    color: colors.textSecondary,
  },
  actionRow: {
    marginTop: spacing.xs,
  },
  breakdownCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  breakdownLabel: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    marginRight: spacing.sm,
  },
  breakdownValue: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
  },
  sectionTitle: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  historyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  historyIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.iconBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyMeta: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    ...typography.body,
    fontFamily: fontFamilies.semibold,
    color: colors.textPrimary,
  },
  historySub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  sharesText: {
    ...typography.caption,
    color: colors.textTertiary,
    marginTop: 2,
  },
  historyRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  historyTotal: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  historyImpact: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
  },
  struckText: {
    textDecorationLine: 'line-through',
    color: colors.textTertiary,
  },
  undoRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: spacing.xs,
    marginTop: spacing.xs,
    alignItems: 'flex-end',
  },
  undoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: spacing.xs,
  },
  undoText: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    color: colors.expense,
  },
  footerWrap: {
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  loadMoreBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  loadMoreText: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    color: colors.accent,
  },
  sheetTitle: {
    ...typography.title,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  sheetSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  fieldLabel: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: spacing.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.controlBorder,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  methodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  methodChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  methodChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  methodText: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    color: colors.textSecondary,
  },
  methodTextActive: {
    color: colors.accentDark,
  },
  errorText: {
    ...typography.caption,
    color: colors.expense,
    marginTop: spacing.sm,
  },
  sheetSubmit: {
    marginTop: spacing.md,
  },
});
