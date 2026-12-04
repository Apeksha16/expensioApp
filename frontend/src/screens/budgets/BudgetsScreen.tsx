import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolate,
  LinearTransition,
  ReduceMotion,
  runOnJS,
  runOnUI,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from '../../components/BottomSheet';
import { EmptyState } from '../../components/EmptyState';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { InputField } from '../../components/InputField';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { useApp } from '../../context/AppContext';
import { budgetsApi } from '../../services/api/budgetsApi';
import { BudgetsApiError } from '../../services/api/budgetsErrors';
import { subscribeBudgetMonths } from '../../services/budgetsRealtime';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import type { BudgetDraft, BudgetItem, BudgetMetadata, BudgetSource, BudgetsMonth } from '../../types/budgets';
import { formatINR, formatINRInput, parseINRInput } from '../../utils/format';
import { budgetIconName } from './budgetIcons';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shimmerIn = FadeIn.duration(220).reduceMotion(ReduceMotion.System);
const shimmerOut = FadeOut.duration(200).reduceMotion(ReduceMotion.System);
const pageIn = FadeInDown.duration(340).reduceMotion(ReduceMotion.System);
const SCROLL_FADE = 36;
const pageShift = LinearTransition.duration(320).reduceMotion(ReduceMotion.System);

function shiftMonth(month: number, year: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

function statusLabel(status: BudgetItem['status']) {
  switch (status) {
    case 'NEAR_LIMIT': return 'Near limit';
    case 'EXHAUSTED': return 'Used up';
    case 'OVERSPENT': return 'Overspent';
    default: return 'On track';
  }
}

function sourceLabel(source: BudgetSource) {
  return source === 'CASH' ? 'Cash' : 'Income';
}

function adjustSource(summary: BudgetsMonth['incomeSummary'], allocatedDelta: number) {
  return {
    ...summary,
    allocated: summary.allocated + allocatedDelta,
    unallocatedAmount: summary.unallocatedAmount - allocatedDelta,
  };
}

function withSummaries(month: BudgetsMonth, income: BudgetsMonth['incomeSummary'], cash: BudgetsMonth['cashSummary']): BudgetsMonth {
  return {
    ...month,
    incomeSummary: income,
    cashSummary: cash,
    combinedOverview: {
      ...month.combinedOverview,
      totalAllocated: income.allocated + cash.allocated,
      totalUnallocatedAmount: income.unallocatedAmount + cash.unallocatedAmount,
    },
  };
}

function applyRemovedBudget(month: BudgetsMonth, item: BudgetItem): BudgetsMonth {
  const budgets = month.budgets.filter((row) => row.id !== item.id);
  const income = item.source === 'INCOME' ? adjustSource(month.incomeSummary, -item.allocated) : month.incomeSummary;
  const cash = item.source === 'CASH' ? adjustSource(month.cashSummary, -item.allocated) : month.cashSummary;
  return withSummaries({ ...month, budgets }, income, cash);
}

export function BudgetsScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useApp();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [data, setData] = useState<BudgetsMonth | null>(null);
  const [metadata, setMetadata] = useState<BudgetMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<BudgetItem | 'new' | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BudgetItem | null>(null);

  const loadGenerationRef = useRef(0);

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
    const generation = ++loadGenerationRef.current;
    const requestedMonth = month;
    const requestedYear = year;
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial' && !data) setLoading(true);
    try {
      const [monthData, meta] = await Promise.all([
        budgetsApi.getMonth(requestedMonth, requestedYear),
        metadata ? Promise.resolve(metadata) : budgetsApi.getMetadata(),
      ]);
      if (generation !== loadGenerationRef.current) return;
      if (monthRef.current !== requestedMonth || yearRef.current !== requestedYear) return;
      setData(monthData);
      setMetadata(meta);
      if (mode !== 'silent') setError('');
    } catch (err) {
      if (generation !== loadGenerationRef.current) return;
      if (mode !== 'silent') setError(err instanceof Error ? err.message : 'Unable to load budgets.');
    } finally {
      if (generation !== loadGenerationRef.current) return;
      setLoading(false);
      setRefreshing(false);
    }
  }, [data, metadata, month, year]);

  useEffect(() => {
    void load('initial');
  }, [month, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadRef = useRef(load);
  loadRef.current = load;
  const suppressRealtimeRef = useRef(false);
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writeGenerationRef = useRef(0);

  const reloadOpenMonth = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    const requestedMonth = month;
    const requestedYear = year;
    const [monthData, meta] = await Promise.all([
      budgetsApi.getMonth(requestedMonth, requestedYear),
      metadata ? Promise.resolve(metadata) : budgetsApi.getMetadata(),
    ]);
    if (generation !== loadGenerationRef.current) return;
    if (monthRef.current !== requestedMonth || yearRef.current !== requestedYear) return;
    setData(monthData);
    setMetadata(meta);
    setError('');
  }, [metadata, month, year]);

  useEffect(() => {
    const stop = subscribeBudgetMonths((event) => {
      if (suppressRealtimeRef.current) return;
      const openMonth = monthRef.current;
      const openYear = yearRef.current;
      if (event.month && event.year && (event.month !== openMonth || event.year !== openYear)) return;
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = setTimeout(() => {
        if (suppressRealtimeRef.current) return;
        void loadRef.current('silent');
      }, 300);
    });
    return () => {
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
      stop();
    };
  }, []);

  const budgets = data?.budgets ?? [];

  const featured = useMemo(() => {
    const rank = (status: BudgetItem['status']) => status === 'OVERSPENT' ? 0 : status === 'NEAR_LIMIT' ? 1 : 2;
    return [...budgets].filter((item) => item.status === 'OVERSPENT' || item.status === 'NEAR_LIMIT')
      .sort((a, b) => rank(a.status) - rank(b.status))
      .slice(0, 2);
  }, [budgets]);

  const monthRef = useRef(month);
  const yearRef = useRef(year);
  monthRef.current = month;
  yearRef.current = year;
  const pageWidth = useSharedValue(0);
  const translateX = useSharedValue(0);
  const sliding = useSharedValue(false);
  const prevScale = useSharedValue(1);
  const nextScale = useSharedValue(1);

  const enterDirectionRef = useRef<1 | -1 | 0>(0);

  const applyMonth = useCallback((delta: number) => {
    const next = shiftMonth(monthRef.current, yearRef.current, delta);
    monthRef.current = next.month;
    yearRef.current = next.year;
    loadGenerationRef.current += 1;
    enterDirectionRef.current = delta > 0 ? 1 : -1;
    setLoading(true);
    setData(null);
    setError('');
    setMonth(next.month);
    setYear(next.year);
  }, []);

  const beginEnter = useCallback((direction: 1 | -1) => {
    'worklet';
    const width = Math.max(pageWidth.value, 1);
    translateX.value = direction === 1 ? width : -width;
    translateX.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }, () => {
      sliding.value = false;
    });
  }, [pageWidth, sliding, translateX]);

  useLayoutEffect(() => {
    const direction = enterDirectionRef.current;
    if (direction !== 1 && direction !== -1) return;
    enterDirectionRef.current = 0;
    runOnUI(beginEnter)(direction);
  }, [beginEnter, month, year]);

  const finishSlide = useCallback((direction: 1 | -1) => {
    'worklet';
    if (sliding.value) return;
    sliding.value = true;
    const width = Math.max(pageWidth.value, 1);
    const scale = direction === 1 ? nextScale : prevScale;
    scale.value = withSequence(withTiming(0.86, { duration: 90 }), withTiming(1, { duration: 180 }));
    translateX.value = withTiming(
      direction === 1 ? -width : width,
      { duration: 280, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (!finished) {
          sliding.value = false;
          translateX.value = 0;
          return;
        }
        runOnJS(applyMonth)(direction);
      },
    );
  }, [applyMonth, nextScale, pageWidth, prevScale, sliding, translateX]);

  const monthGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-18, 18])
      .failOffsetY([-14, 14])
      .onUpdate((event) => {
        if (sliding.value) return;
        const width = Math.max(pageWidth.value, 1);
        let next = event.translationX;
        if (next > width) next = width + (next - width) * 0.18;
        if (next < -width) next = -width + (next + width) * 0.18;
        translateX.value = next;
      })
      .onEnd((event) => {
        if (sliding.value) return;
        const width = Math.max(pageWidth.value, 1);
        const goNext = event.translationX < -width * 0.22 || event.velocityX < -700;
        const goPrev = event.translationX > width * 0.22 || event.velocityX > 700;
        if (goNext) finishSlide(1);
        else if (goPrev) finishSlide(-1);
        else translateX.value = withSpring(0, { damping: 22, stiffness: 240, mass: 0.7 });
      });
    return pan;
  }, [finishSlide, pageWidth, sliding, translateX]);

  const pageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const labelStyle = useAnimatedStyle(() => {
    const width = Math.max(pageWidth.value, 1);
    const progress = translateX.value / width;
    return {
      opacity: 1 - Math.min(Math.abs(progress), 1) * 0.55,
      transform: [{ translateX: progress * 48 }],
    };
  });
  const prevBtnStyle = useAnimatedStyle(() => ({ transform: [{ scale: prevScale.value }] }));
  const nextBtnStyle = useAnimatedStyle(() => ({ transform: [{ scale: nextScale.value }] }));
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
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Budgets</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Add budget" onPress={() => setEditor('new')} style={styles.addBtn}>
            <Ionicons name="add" size={26} color={colors.textInverse} />
          </Pressable>
        </View>
      </View>

      <GestureDetector gesture={monthGesture}>
        <View style={styles.pager} onLayout={(event) => { pageWidth.value = event.nativeEvent.layout.width; }}>
          <View style={styles.monthBar}>
            <Animated.View style={prevBtnStyle}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => runOnUI(finishSlide)(-1)} style={styles.monthBtn}>
                <Ionicons name="chevron-back" size={20} color={colors.accentDark} />
              </Pressable>
            </Animated.View>
            <View style={styles.monthLabelWrap}>
              <Animated.Text style={[styles.monthLabel, labelStyle]}>{MONTHS[month - 1]} {year}</Animated.Text>
            </View>
            <Animated.View style={nextBtnStyle}>
              <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => runOnUI(finishSlide)(1)} style={styles.monthBtn}>
                <Ionicons name="chevron-forward" size={20} color={colors.accentDark} />
              </Pressable>
            </Animated.View>
          </View>

          <Animated.View style={[styles.page, pageStyle]}>
      <Animated.ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load('refresh')} tintColor={colors.accent} />}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onPageScroll}
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Animated.View layout={pageShift}>
          {loading && !data ? (
            <Animated.View
              key="budgets-shimmer"
              entering={shimmerIn}
              exiting={shimmerOut}
            >
              <BudgetsMonthSkeleton />
            </Animated.View>
          ) : (
            <Animated.View
              key={`budgets-${month}-${year}`}
              entering={pageIn}
              style={styles.stack}
            >
              {data ? <SummaryStrip data={data} /> : null}

              {featured.length > 0 ? (
                <>
                  <Section title="Needs attention" icon="pin-outline" />
                  <View style={styles.featuredRow}>
                    {featured.map((item) => (
                      <FeaturedCard key={item.id} item={item} onPress={() => setEditor(item)} />
                    ))}
                  </View>
                </>
              ) : null}

              <Section title="All budgets" icon="albums-outline" />
              {budgets.length === 0 ? (
                <EmptyState
                  icon="pie-chart-outline"
                  title="No budgets this month"
                  description="Add a budget for income or cash."
                />
              ) : budgets.map((item) => (
                <BudgetRow key={item.id} item={item} onPress={() => setEditor(item)} onDelete={() => setPendingDelete(item)} />
              ))}
            </Animated.View>
          )}
        </Animated.View>
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[styles.scrollFade, styles.scrollFadeTop, topFadeStyle]}>
        <LinearGradient colors={[colors.background, colors.backgroundTransparent]} style={styles.scrollFadeFill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.scrollFade, styles.scrollFadeBottom, bottomFadeStyle]}>
        <LinearGradient colors={[colors.backgroundTransparent, colors.background]} style={styles.scrollFadeFill} />
      </Animated.View>
          </Animated.View>
        </View>
      </GestureDetector>

      <BudgetEditorSheet
        visible={editor !== null}
        budget={editor && editor !== 'new' ? editor : null}
        month={month}
        year={year}
        data={data}
        metadata={metadata}
        onClose={() => setEditor(null)}
        onWriteStart={() => {
          writeGenerationRef.current += 1;
          suppressRealtimeRef.current = true;
          if (realtimeTimerRef.current) {
            clearTimeout(realtimeTimerRef.current);
            realtimeTimerRef.current = null;
          }
        }}
        onWriteFailed={() => { suppressRealtimeRef.current = false; }}
        onSaved={async (message) => {
          const generation = writeGenerationRef.current;
          try {
            await reloadOpenMonth();
            setEditor(null);
            showToast('success', message);
          } catch (err) {
            suppressRealtimeRef.current = false;
            throw err;
          }
          setTimeout(() => {
            if (writeGenerationRef.current === generation) suppressRealtimeRef.current = false;
          }, 1600);
        }}
      />

      <DeleteBudgetSheet
        budget={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={async () => {
          const removed = pendingDelete;
          if (removed) setData((current) => (current ? applyRemovedBudget(current, removed) : current));
          setPendingDelete(null);
          showToast('success', 'Budget deleted. Its expenses moved to Others.');
          void load('silent');
        }}
      />

    </View>
  );
}

function BudgetsMonthSkeleton() {
  return (
    <ShimmerGroup style={styles.skeleton}>
      <View accessibilityLabel="Loading budgets" style={styles.summary}>
        <View style={styles.summaryCell}>
          <ShimmerBone tone="dark" width="70%" height={10} />
          <ShimmerBone tone="dark" width="84%" height={16} style={styles.skeletonGap} />
        </View>
        <View style={styles.summaryRule} />
        <View style={styles.summaryCell}>
          <ShimmerBone tone="dark" width="62%" height={10} />
          <ShimmerBone tone="dark" width="80%" height={16} style={styles.skeletonGap} />
        </View>
        <View style={styles.summaryRule} />
        <View style={styles.summaryCell}>
          <ShimmerBone tone="dark" width="50%" height={10} />
          <ShimmerBone tone="dark" width="46%" height={16} style={styles.skeletonGap} />
        </View>
      </View>
      <ShimmerBone width={120} height={16} borderRadius={radius.xs} />
      <BudgetRowSkeleton />
      <BudgetRowSkeleton />
      <BudgetRowSkeleton />
    </ShimmerGroup>
  );
}

function BudgetRowSkeleton() {
  return (
    <View style={styles.row}>
      <ShimmerBone width={46} height={46} borderRadius={16} />
      <View style={styles.rowBody}>
        <ShimmerBone width="58%" height={14} />
        <ShimmerBone width="42%" height={11} style={styles.skeletonGap} />
        <ShimmerBone width="100%" height={4} borderRadius={2} style={styles.skeletonGap} />
      </View>
      <ShimmerBone width={52} height={12} />
    </View>
  );
}

function Section({ title, icon }: { title: string; icon: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={styles.section}>
      <Ionicons name={icon} size={16} color={colors.accentDark} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function SummaryStrip({ data }: { data: BudgetsMonth }) {
  const incomeShort = data.incomeSummary.unallocatedAmount < 0;
  const cashShort = data.cashSummary.unallocatedAmount < 0;
  return (
    <View style={styles.summary}>
      <SummaryCell label="Income left" value={Math.max(0, data.incomeSummary.unallocatedAmount)} warn={!data.incomeSummary.configured || incomeShort} />
      <View style={styles.summaryRule} />
      <SummaryCell label="Cash left" value={Math.max(0, data.cashSummary.unallocatedAmount)} warn={!data.cashSummary.configured || cashShort} />
      <View style={styles.summaryRule} />
      <SummaryCell label="Spent" value={data.combinedOverview.totalSpentOnBudgets} />
    </View>
  );
}

function SummaryCell({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <View style={styles.summaryCell}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <RollingCurrency
        key={value}
        finalAmount={value}
        durationMs={AMOUNT_REEL_DURATION_MS}
        fadeColor={colors.accentDark}
        style={[styles.summaryAmount, warn && styles.summaryWarn]}
      />
    </View>
  );
}

function FeaturedCard({ item, onPress }: { item: BudgetItem; onPress: () => void }) {
  const overspent = item.status === 'OVERSPENT';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.featured, overspent ? styles.featuredOver : styles.featuredPrimary]}>
      <View style={styles.featuredTop}>
        <Ionicons name={budgetIconName(item.iconId)} size={28} color={overspent ? colors.accentDark : colors.surprise} />
        <View style={[styles.percentBadge, overspent && styles.percentBadgeOver]}>
          <Text style={[styles.percentText, overspent && styles.percentTextOver]}>{Math.round(item.progressPercent)}</Text>
        </View>
      </View>
      <Text style={[styles.featuredName, !overspent && styles.featuredNameOn]} numberOfLines={1}>{item.name}</Text>
      <Text style={[styles.featuredMeta, !overspent && styles.featuredMetaOn]} numberOfLines={1}>
        {formatINR(item.spent)} of {formatINR(item.allocated)}
      </Text>
    </Pressable>
  );
}

function BudgetRow({ item, onPress, onDelete }: { item: BudgetItem; onPress: () => void; onDelete: () => void }) {
  const preview = item.overspent > 0
    ? `Over by ${formatINR(item.overspent)}`
    : `${formatINR(item.remaining)} left`;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} onLongPress={onDelete} style={styles.row}>
      <View style={styles.rowIcon}>
        <Ionicons name={budgetIconName(item.iconId)} size={20} color={colors.accent} />
        {(item.status === 'OVERSPENT' || item.status === 'NEAR_LIMIT') ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>{sourceLabel(item.source)} · {preview}</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${item.visualFillPercent}%` }, item.status === 'OVERSPENT' && styles.fillOver]} /></View>
      </View>
      <View style={styles.rowEnd}>
        <Text style={styles.rowStatus}>{statusLabel(item.status)}</Text>
        {item.carryForward ? <Ionicons name="repeat-outline" size={14} color={colors.accent} /> : null}
      </View>
    </Pressable>
  );
}

function availableFor(data: BudgetsMonth | null, source: BudgetSource, editing: BudgetItem | null) {
  if (!data) return 0;
  const summary = source === 'CASH' ? data.cashSummary : data.incomeSummary;
  const base = summary.unallocatedAmount + (editing && editing.source === source ? editing.allocated : 0);
  return base;
}

function BudgetEditorSheet({
  visible, budget, month, year, data, metadata, onClose, onWriteStart, onWriteFailed, onSaved,
}: {
  visible: boolean;
  budget: BudgetItem | null;
  month: number;
  year: number;
  data: BudgetsMonth | null;
  metadata: BudgetMetadata | null;
  onClose: () => void;
  onWriteStart: () => void;
  onWriteFailed: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [iconId, setIconId] = useState('food');
  const [amountText, setAmountText] = useState('');
  const [source, setSource] = useState<BudgetSource>('INCOME');
  const [carryForward, setCarryForward] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(budget?.name ?? '');
    setCategoryId(budget?.categoryId ?? metadata?.categories[0]?.id ?? 'food');
    setIconId(budget?.iconId ?? metadata?.categories[0]?.iconId ?? 'food');
    setAmountText(budget ? formatINRInput(String(Math.round(budget.allocated))) : '');
    setSource(budget?.source ?? 'INCOME');
    setCarryForward(budget?.carryForward ?? false);
    setError('');
  }, [visible, budget, metadata]);

  const amount = parseINRInput(amountText);
  const available = availableFor(data, source, budget);
  const summary = source === 'CASH' ? data?.cashSummary : data?.incomeSummary;
  const blocked = !summary?.configured || available < 0 || amount <= 0 || amount > Math.max(0, available) || name.trim().length === 0 || name.trim().toLowerCase() === 'others';

  const save = async () => {
    if (saving || blocked) return;
    const draft: BudgetDraft = {
      name: name.trim().replace(/\s+/g, ' '),
      categoryId,
      iconId,
      amount,
      source,
      month,
      year,
      carryForward,
    };
    onWriteStart();
    setSaving(true);
    setError('');
    try {
      if (budget) await budgetsApi.update(budget.id, draft);
      else await budgetsApi.create(draft);
      await onSaved(budget ? 'Budget updated.' : 'Budget created.');
    } catch (err) {
      onWriteFailed();
      const normalized = err instanceof BudgetsApiError ? err : null;
      setError(normalized?.message || (err instanceof Error ? err.message : 'Unable to save this budget.'));
    } finally {
      setSaving(false);
    }
  };

  const icons = metadata?.iconAllowlist?.length ? metadata.iconAllowlist : ['food', 'groceries', 'shopping', 'travel', 'transport', 'entertainment', 'healthcare', 'education', 'bills', 'rent', 'personal_care'];

  const availableLabel = available < 0 ? formatINR(0) : formatINR(Math.max(0, available));

  return (
    <BottomSheet visible={visible} onClose={saving ? () => {} : onClose} accessibilityLabel="Budget form">
      <View style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>{budget ? 'Edit budget' : 'Add budget'}</Text>
          <Text style={styles.sheetSubtitle}>{MONTHS[month - 1]} {year}</Text>
        </View>

        <View style={styles.availableCard}>
          <Text style={styles.availableLabel}>Available in {sourceLabel(source)}</Text>
          <Text style={styles.availableValue}>{availableLabel}</Text>
        </View>

        <InputField label="Name" value={name} onChangeText={setName} maxLength={100} placeholder="Food" />

        <View style={styles.sheetSection}>
          <Text style={styles.sheetLabel}>Money source</Text>
          <View style={styles.sourceRow}>
            {(['INCOME', 'CASH'] as BudgetSource[]).map((item) => {
              const selected = source === item;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setSource(item)}
                  style={[styles.sourceOption, selected && styles.sourceOptionOn]}
                >
                  <Text style={[styles.sourceText, selected && styles.sourceTextOn]}>{sourceLabel(item)}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <InputField label="Amount" value={amountText} onChangeText={(value) => setAmountText(formatINRInput(value))} keyboardType="number-pad" placeholder="0" />

        <View style={styles.sheetSection}>
          <Text style={styles.sheetLabel}>Icon</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconRow}>
            {icons.filter((id) => id !== 'others').map((id) => {
              const selected = iconId === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={id.replace(/_/g, ' ')}
                  accessibilityState={{ selected }}
                  onPress={() => { setIconId(id); setCategoryId(id); }}
                  style={[styles.iconPick, selected && styles.iconPickOn]}
                >
                  <Ionicons name={budgetIconName(id)} size={22} color={selected ? colors.textInverse : colors.accent} />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: carryForward }}
          onPress={() => setCarryForward((value) => !value)}
          style={[styles.carry, carryForward && styles.carryOn]}
        >
          <Ionicons name={carryForward ? 'checkbox' : 'square-outline'} size={22} color={carryForward ? colors.accent : colors.textSecondary} />
          <Text style={styles.carryText}>Carry the same budget into next month</Text>
        </Pressable>

        {available < 0 ? <Text style={styles.warn}>Nothing is free to allocate until expenses are assigned or other budgets are reduced.</Text> : null}
        {amount > Math.max(0, available) && amount > 0 ? <Text style={styles.warn}>Only {availableLabel} is available.</Text> : null}
        {error ? <Text style={styles.warn}>{error}</Text> : null}

        <PrimaryButton title={budget ? 'Save changes' : 'Save budget'} loading={saving} disabled={blocked || saving} onPress={() => void save()} />
      </View>
    </BottomSheet>
  );
}

function DeleteBudgetSheet({
  budget, onClose, onDeleted,
}: {
  budget: BudgetItem | null;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <BottomSheet visible={budget !== null} onClose={onClose} accessibilityLabel="Delete budget">
      <View style={styles.sheet}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Delete {budget?.name}?</Text>
        <Text style={styles.sheetSubtitle}>Expenses stay in your history and move back to Others for this month and source.</Text>
      </View>
      {error ? <Text style={styles.warn}>{error}</Text> : null}
      <View style={styles.choiceRow}>
        <PrimaryButton title="Cancel" variant="secondary" onPress={onClose} style={styles.flex} />
        <PrimaryButton
          title="Delete"
          variant="danger"
          loading={busy}
          disabled={busy}
          style={styles.flex}
          onPress={() => {
            if (!budget) return;
            setBusy(true);
            void budgetsApi.remove(budget.id)
              .then(() => onDeleted())
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to delete.'))
              .finally(() => setBusy(false));
          }}
        />
      </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...typography.display, color: colors.accentDark },
  pager: { flex: 1 },
  monthBar: { flexDirection: 'row', alignItems: 'center', width: '100%', paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  monthBtn: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  monthLabelWrap: { flex: 1, alignItems: 'center', overflow: 'hidden', marginHorizontal: spacing.sm },
  monthLabel: { ...typography.h3, color: colors.accentDark, textAlign: 'center' },
  page: { flex: 1 },
  scrollFade: { position: 'absolute', left: 0, right: 0, height: SCROLL_FADE, zIndex: 2 },
  scrollFadeTop: { top: 0 },
  scrollFadeBottom: { bottom: 0 },
  scrollFadeFill: { flex: 1 },
  addBtn: { width: 48, height: 48, borderRadius: radius.full, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', ...shadows.button },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  skeleton: { gap: spacing.md },
  stack: { gap: spacing.md },
  skeletonGap: { marginTop: spacing.xs },
  dot: { position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  summary: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.accentDark, borderRadius: radius.xxl, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, ...shadows.card },
  summaryCell: { flex: 1, paddingHorizontal: spacing.xs, justifyContent: 'center', overflow: 'hidden' },
  summaryRule: { width: 1, backgroundColor: colors.heroBorder, marginVertical: spacing.xxs },
  summaryLabel: { ...typography.micro, color: colors.heroTextMuted },
  summaryAmount: { ...typography.captionMedium, fontSize: 15, lineHeight: 20, color: colors.surprise, marginTop: 4 },
  summaryWarn: { color: colors.errorOnDark },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  sectionTitle: { ...typography.h3, color: colors.accentDark },
  featuredRow: { flexDirection: 'row', gap: spacing.md },
  featured: { flex: 1, minHeight: 168, borderRadius: 28, padding: spacing.md, justifyContent: 'flex-end', gap: 4 },
  featuredPrimary: { backgroundColor: colors.accent },
  featuredOver: { backgroundColor: colors.toneRoseBg },
  featuredTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.lg },
  featuredName: { ...typography.h3, color: colors.textPrimary },
  featuredNameOn: { color: colors.textInverse },
  featuredMeta: { ...typography.caption, color: colors.textSecondary },
  featuredMetaOn: { color: colors.heroText },
  percentBadge: { minWidth: 28, height: 28, borderRadius: 14, backgroundColor: colors.surprise, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  percentBadgeOver: { backgroundColor: colors.accentDark },
  percentText: { ...typography.micro, color: colors.accentDark },
  percentTextOver: { color: colors.textInverse },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md },
  rowIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  rowName: { ...typography.rowTitle, color: colors.textPrimary },
  rowMeta: { ...typography.caption, color: colors.textSecondary },
  rowEnd: { alignItems: 'flex-end', gap: 4 },
  rowStatus: { ...typography.micro, color: colors.accentDark },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.borderLight, marginTop: 4, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.accent },
  fillOver: { backgroundColor: colors.expense },
  error: { ...typography.caption, color: colors.expense },
  warn: { ...typography.caption, color: colors.expense },
  sheet: { gap: spacing.lg },
  sheetHeader: { gap: spacing.xxs },
  sheetTitle: { ...typography.h2, color: colors.accentDark },
  sheetSubtitle: { ...typography.body, color: colors.textSecondary },
  sheetSection: { gap: spacing.sm },
  sheetLabel: { ...typography.captionMedium, color: colors.textSecondary },
  availableCard: { backgroundColor: colors.accentSoft, borderRadius: radius.xl, paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: spacing.xxs },
  availableLabel: { ...typography.caption, color: colors.textSecondary },
  availableValue: { ...typography.h3, color: colors.accentDark },
  sourceRow: { flexDirection: 'row', gap: spacing.sm },
  sourceOption: { flex: 1, minHeight: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  sourceOptionOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  sourceText: { ...typography.bodySemibold, color: colors.textPrimary },
  sourceTextOn: { color: colors.textInverse },
  choiceRow: { flexDirection: 'row', gap: spacing.sm },
  iconRow: { gap: spacing.sm, paddingRight: spacing.lg },
  iconPick: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  iconPickOn: { backgroundColor: colors.accent },
  carry: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  carryOn: { backgroundColor: colors.accentSoft, borderColor: colors.accentMuted },
  carryText: { ...typography.body, color: colors.textPrimary, flex: 1 },
  flex: { flex: 1 },
});
