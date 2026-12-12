import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  runOnJS,
  runOnUI,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../../components/EmptyState';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { useApp } from '../../context/AppContext';
import type { BudgetsStackParamList } from '../../navigation/BudgetsStack';
import { budgetsApi } from '../../services/api/budgetsApi';
import { BudgetsApiError } from '../../services/api/budgetsErrors';
import { expensesApi } from '../../services/api/expensesApi';
import { colors, fontFamilies, radius, shadows, spacing, typography } from '../../theme';
import type { AllocatedExpense, BudgetItem, BudgetSource } from '../../types/budgets';
import type { ExpenseItem } from '../../types/expenses';
import { formatINR } from '../../utils/format';
import { budgetIconName } from './budgetIcons';
import { missingBudgetCopy } from './budgetMissing';

type Props = NativeStackScreenProps<BudgetsStackParamList, 'BudgetDetail'>;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const HERO_GRADIENT = [colors.accentDark, '#124D37'] as const;
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const contentShift = LinearTransition.duration(240).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

type BudgetAnchor = {
  id: string;
  originalBudgetId: string | null;
  categoryId: string;
  source: BudgetSource;
  name: string;
};

function shiftMonth(month: number, year: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

function findBudget(budgets: BudgetItem[], anchor: BudgetAnchor) {
  const byId = budgets.find((item) => item.id === anchor.id);
  if (byId) return byId;
  const linked = budgets.find((item) => (
    (anchor.originalBudgetId != null && (item.id === anchor.originalBudgetId || item.originalBudgetId === anchor.originalBudgetId))
    || item.originalBudgetId === anchor.id
  ));
  if (linked) return linked;
  if (!anchor.categoryId) return null;
  return budgets.find((item) => item.categoryId.toLowerCase() === anchor.categoryId.toLowerCase() && item.source === anchor.source) ?? null;
}

function sourceLabel(source: BudgetSource) {
  return source === 'CASH' ? 'Cash' : 'Income';
}

function formatDay(value: string | null) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function sourceOf(item: ExpenseItem): BudgetSource {
  return item.paymentMode === 'CASH' ? 'CASH' : 'INCOME';
}

function belongsToBudget(item: ExpenseItem, budget: BudgetItem, selfId?: string) {
  if (selfId && item.creatorUserId && item.creatorUserId !== selfId) return false;
  return item.categoryId.toLowerCase() === budget.categoryId.toLowerCase() && sourceOf(item) === budget.source;
}

async function allocatedFromMonth(budget: BudgetItem, selfId?: string): Promise<AllocatedExpense[]> {
  const rows: AllocatedExpense[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 25; page += 1) {
    const result = await expensesApi.list(budget.month, budget.year, cursor);
    for (const item of result.items) {
      if (!belongsToBudget(item, budget, selfId)) continue;
      const amount = item.isSplit ? item.userShare : item.amount;
      if (amount <= 0) continue;
      rows.push({
        expenseId: item.id,
        name: item.name,
        categoryId: item.categoryId,
        amount,
        source: sourceOf(item),
        expenseDate: item.expenseDate || null,
      });
    }
    if (!result.hasMore || !result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return rows;
}

function listErrorCopy(error: unknown) {
  const message = error instanceof Error ? error.message.trim() : '';
  if (!message || /unexpected server error/i.test(message)) {
    return 'The expense list could not be loaded. Your budget details are still here.';
  }
  return message;
}

async function loadAllocated(budget: BudgetItem, selfId?: string) {
  try {
    return await budgetsApi.listAllocated(budget.id);
  } catch (error) {
    const status = error instanceof BudgetsApiError ? error.status : 0;
    if (status === 404 || status === 405 || status === 0 || status >= 500) {
      return allocatedFromMonth(budget, selfId);
    }
    throw error;
  }
}

export function BudgetDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { profile } = useApp();
  const openedBudget = route.params.budget?.id === route.params.budgetId ? route.params.budget : null;
  const [month, setMonth] = useState(route.params.month);
  const [year, setYear] = useState(route.params.year);
  const [title, setTitle] = useState(openedBudget?.name ?? 'Budget');
  const [budget, setBudget] = useState<BudgetItem | null>(openedBudget);
  const budgetRef = useRef<BudgetItem | null>(openedBudget);
  const [expenses, setExpenses] = useState<AllocatedExpense[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(openedBudget == null);
  const [expensesLoading, setExpensesLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [missing, setMissing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [expensesError, setExpensesError] = useState('');
  const anchorRef = useRef<BudgetAnchor>({
    id: openedBudget?.id ?? route.params.budgetId,
    originalBudgetId: openedBudget?.originalBudgetId ?? null,
    categoryId: openedBudget?.categoryId ?? '',
    source: openedBudget?.source ?? 'INCOME',
    name: openedBudget?.name ?? 'Budget',
  });
  const monthRef = useRef(route.params.month);
  const yearRef = useRef(route.params.year);
  const loadGenerationRef = useRef(0);
  const enterDirectionRef = useRef<1 | -1 | 0>(0);
  const pageWidth = useSharedValue(0);
  const translateX = useSharedValue(0);
  const sliding = useSharedValue(false);
  const prevScale = useSharedValue(1);
  const nextScale = useSharedValue(1);
  monthRef.current = month;
  yearRef.current = year;

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    const generation = ++loadGenerationRef.current;
    const requestedMonth = monthRef.current;
    const requestedYear = yearRef.current;
    if (mode === 'refresh') setRefreshing(true);
    else setDetailsLoading(true);
    setExpensesLoading(true);
    setExpensesError('');
    try {
      const monthData = await budgetsApi.getMonth(requestedMonth, requestedYear);
      if (generation !== loadGenerationRef.current) return;
      const item = findBudget(monthData.budgets, anchorRef.current);
      if (!item) {
        budgetRef.current = null;
        setBudget(null);
        setExpenses([]);
        setMissing(true);
        setPageError('');
        setExpensesError('');
        setExpensesLoading(false);
        return;
      }
      anchorRef.current = {
        id: item.id,
        originalBudgetId: item.originalBudgetId,
        categoryId: item.categoryId,
        source: item.source,
        name: item.name,
      };
      setTitle(item.name);
      budgetRef.current = item;
      setBudget(item);
      setMissing(false);
      setPageError('');
      try {
        const rows = await loadAllocated(item, profile?.id);
        if (generation !== loadGenerationRef.current) return;
        setExpenses(rows);
        setExpensesError('');
      } catch (err) {
        if (generation !== loadGenerationRef.current) return;
        setExpenses([]);
        setExpensesError(listErrorCopy(err));
      }
    } catch (err) {
      if (generation !== loadGenerationRef.current) return;
      const known = budgetRef.current;
      const copy = listErrorCopy(err);
      setPageError(known ? '' : copy);
      if (!known) {
        setExpenses([]);
        setExpensesError('');
        return;
      }
      try {
        const rows = await loadAllocated(known, profile?.id);
        if (generation !== loadGenerationRef.current) return;
        setExpenses(rows);
        setExpensesError('');
      } catch (listError) {
        if (generation !== loadGenerationRef.current) return;
        setExpenses([]);
        setExpensesError(listErrorCopy(listError));
      }
    } finally {
      if (generation === loadGenerationRef.current) {
        setDetailsLoading(false);
        setExpensesLoading(false);
        setRefreshing(false);
      }
    }
  }, [profile?.id]);

  useFocusEffect(useCallback(() => {
    void load('initial');
  }, [load]));

  const applyMonth = useCallback((delta: number) => {
    const next = shiftMonth(monthRef.current, yearRef.current, delta);
    monthRef.current = next.month;
    yearRef.current = next.year;
    enterDirectionRef.current = delta > 0 ? 1 : -1;
    budgetRef.current = null;
    setBudget(null);
    setExpenses([]);
    setMissing(false);
    setPageError('');
    setExpensesError('');
    setDetailsLoading(true);
    setExpensesLoading(true);
    setMonth(next.month);
    setYear(next.year);
    void load('initial');
  }, [load]);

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

  const missingCopy = missingBudgetCopy(
    month === route.params.month && year === route.params.year,
    MONTHS[month - 1],
    year,
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}>
      <ScreenStatusBar surface="light" />
      <View style={styles.header}>
        <ScreenHeader
          tone="light"
          title={title}
          onBack={() => navigation.goBack()}
          backAccessibilityLabel="Back to budgets"
        />
      </View>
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
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load('refresh')} tintColor={colors.accent} />}
        showsVerticalScrollIndicator={false}
      >
        {!budget && pageError ? (
          <Animated.View entering={contentIn}>
            <EmptyState
              icon="cloud-offline-outline"
              title="Couldn't open this budget"
              description={pageError}
              ctaLabel="Try again"
              onCtaPress={() => void load('initial')}
            />
          </Animated.View>
        ) : missing ? (
          <Animated.View entering={contentIn}>
            <EmptyState
              icon="pie-chart-outline"
              title={missingCopy.title}
              description={missingCopy.description}
            />
          </Animated.View>
        ) : (detailsLoading && !budget) || budget ? (
          <>
            <BudgetHeroCard budget={budget} />

            <View style={styles.section}>
              <Ionicons name="receipt-outline" size={16} color={colors.accentDark} />
              <Text style={styles.sectionTitle}>Allocated expenses</Text>
            </View>
            <Animated.View layout={contentShift} style={styles.listStack}>
              {expensesLoading ? (
                <ExpenseListSkeleton />
              ) : expensesError ? (
                <Animated.View entering={contentIn}>
                  <EmptyState
                    compact
                    icon="cloud-offline-outline"
                    title="Expenses didn't load"
                    description={expensesError}
                    ctaLabel="Try again"
                    onCtaPress={() => void load('initial')}
                  />
                </Animated.View>
              ) : expenses.length === 0 ? (
                <Animated.View entering={contentIn}>
                  <EmptyState
                    icon="receipt-outline"
                    title="No expenses yet"
                    description="Expenses in this category and source for the month show up here."
                    compact
                  />
                </Animated.View>
              ) : expenses.map((item, index) => (
                <Animated.View
                  key={item.expenseId}
                  entering={FadeIn.duration(220).delay(Math.min(index, 6) * 28).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
                  style={styles.row}
                >
                  <View style={styles.rowIcon}>
                    <Ionicons name={budgetIconName(item.categoryId)} size={20} color={colors.accent} />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {[formatDay(item.expenseDate), sourceLabel(item.source)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text style={styles.rowAmount}>{formatINR(item.amount)}</Text>
                </Animated.View>
              ))}
            </Animated.View>
          </>
        ) : null}
      </Animated.ScrollView>
          </Animated.View>
        </View>
    </View>
  );
}

function AnimatedBudgetBar({ ratio, color }: { ratio: number; color: string }) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  const trackWidth = useSharedValue(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(clamped, {
      duration: 480,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    });
  }, [clamped, progress]);

  const fillStyle = useAnimatedStyle(() => {
    const width = trackWidth.value;
    if (width <= 0 || progress.value <= 0) {
      return {
        opacity: 0,
        transform: [{ translateX: -width }],
      };
    }
    return {
      opacity: 1,
      transform: [{ translateX: -(1 - progress.value) * width }],
    };
  });

  return (
    <View
      style={styles.track}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        if (nextWidth > 0) trackWidth.value = nextWidth;
      }}
    >
      <Animated.View style={[styles.fill, { backgroundColor: color }, fillStyle]} />
    </View>
  );
}

function BudgetHeroCard({ budget }: { budget: BudgetItem | null }) {
  if (!budget) {
    return (
      <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <ShimmerGroup style={styles.heroInner}>
          <View style={styles.heroTop}>
            <View style={styles.heroHeadline}>
              <ShimmerBone tone="dark" width={76} height={14} style={styles.skeletonLabel} />
              <ShimmerBone tone="dark" width={132} height={32} style={styles.skeletonAmount} />
            </View>
            <ShimmerBone tone="dark" width={48} height={48} borderRadius={16} />
          </View>
          <ShimmerBone tone="dark" width="100%" height={6} borderRadius={radius.full} />
          <View style={styles.ledger}>
            <View style={styles.ledgerCellFirst}>
              <ShimmerBone tone="dark" width={40} height={11} style={styles.skeletonMicro} />
              <ShimmerBone tone="dark" width={68} height={16} style={styles.skeletonValue} />
            </View>
            <View style={styles.ledgerRule} />
            <View style={styles.ledgerCell}>
              <ShimmerBone tone="dark" width={46} height={11} style={styles.skeletonMicro} />
              <ShimmerBone tone="dark" width={72} height={16} style={styles.skeletonValue} />
            </View>
            <View style={styles.ledgerRule} />
            <View style={styles.ledgerCellEnd}>
              <ShimmerBone tone="dark" width={32} height={11} style={styles.skeletonMicro} />
              <ShimmerBone tone="dark" width={36} height={16} style={styles.skeletonValue} />
            </View>
          </View>
        </ShimmerGroup>
      </LinearGradient>
    );
  }

  const isOver = budget.overspent > 0 || budget.status === 'OVERSPENT';
  const isNear = !isOver && (
    budget.status === 'NEAR_LIMIT'
    || budget.status === 'EXHAUSTED'
    || budget.paceStatus === 'WARNING'
  );
  const accentColor = isOver
    ? colors.heroErrorAccent
    : isNear
      ? colors.unexpected
      : colors.surprise;

  const headlineLabel = isOver ? 'Over budget' : 'Remaining';
  const headlineAmount = isOver ? formatINR(budget.overspent) : formatINR(budget.remaining);
  const usedPct = Math.round(budget.progressPercent);
  const fillRatio = Math.min(1, Math.max(0, budget.visualFillPercent / 100));

  return (
    <LinearGradient colors={HERO_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <Animated.View entering={contentIn} style={styles.heroInner}>
        <View style={styles.heroTop}>
          <View style={styles.heroHeadline}>
            <Text style={[styles.heroLabel, isOver && styles.heroLabelOver]}>
              {headlineLabel}
            </Text>
            <Text
              style={[styles.heroAmount, isOver && styles.heroAmountOver]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {headlineAmount}
            </Text>
          </View>
          <View style={styles.heroIcon}>
            <Ionicons name={budgetIconName(budget.iconId)} size={22} color={accentColor} />
          </View>
        </View>

        <AnimatedBudgetBar ratio={fillRatio} color={accentColor} />

        <View style={styles.ledger}>
          <LedgerStatCell
            label="Spent"
            value={budget.spent}
            cellStyle={styles.ledgerCellFirst}
          />
          <View style={styles.ledgerRule} />
          <LedgerStatCell
            label="Budget"
            value={budget.allocated}
            cellStyle={styles.ledgerCell}
          />
          <View style={styles.ledgerRule} />
          <LedgerStatCell
            label="Used"
            value={usedPct}
            prefix=""
            suffix="%"
            valueColor={accentColor}
            cellStyle={styles.ledgerCellEnd}
          />
        </View>
      </Animated.View>
    </LinearGradient>
  );
}

function LedgerStatCell({
  label,
  value,
  prefix = '₹',
  suffix = '',
  valueColor = colors.heroText,
  cellStyle,
}: {
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  valueColor?: string;
  cellStyle: object;
}) {
  const rounded = Math.max(0, Math.round(value));
  return (
    <View style={cellStyle}>
      <Text style={styles.ledgerLabel}>{label}</Text>
      <View style={styles.ledgerValueWrap}>
        <RollingCurrency
          key={label}
          finalAmount={rounded}
          prefix={prefix}
          suffix={suffix}
          durationMs={AMOUNT_REEL_DURATION_MS}
          fadeColor={colors.accentDark}
          style={[styles.ledgerValue, { color: valueColor }]}
        />
      </View>
    </View>
  );
}

function ExpenseListSkeleton() {
  return (
    <ShimmerGroup style={styles.skeleton}>
      <ShimmerBone width="100%" height={68} borderRadius={radius.xxl} />
      <ShimmerBone width="100%" height={68} borderRadius={radius.xxl} />
    </ShimmerGroup>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg },
  pager: { flex: 1 },
  monthBar: { flexDirection: 'row', alignItems: 'center', width: '100%', paddingHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm },
  monthBtn: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  monthLabelWrap: { flex: 1, alignItems: 'center', overflow: 'hidden', marginHorizontal: spacing.sm },
  monthLabel: { ...typography.h3, color: colors.accentDark, textAlign: 'center' },
  page: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  listStack: { gap: spacing.md },
  skeleton: { gap: spacing.md },
  skeletonLabel: { marginVertical: 2 },
  skeletonAmount: { marginVertical: 3 },
  skeletonMicro: { marginVertical: 2 },
  skeletonValue: { marginVertical: 3 },
  hero: {
    borderRadius: radius.xxl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    ...shadows.card,
  },
  heroInner: { gap: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 58 },
  heroHeadline: { flex: 1, minWidth: 0, gap: 2 },
  heroLabel: { ...typography.captionMedium, color: colors.heroTextMuted },
  heroLabelOver: { color: colors.heroErrorAccent },
  heroAmount: {
    minHeight: 38,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.9,
    fontFamily: fontFamilies.extrabold,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  heroAmountOver: { color: colors.heroErrorAccent },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.heroSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: '100%',
    height: 6,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  fill: {
    width: '100%',
    height: 6,
    borderRadius: radius.full,
  },
  ledger: { flexDirection: 'row', alignItems: 'stretch', minHeight: 40 },
  ledgerCellFirst: { flex: 1.18, paddingRight: spacing.xs, gap: 3, justifyContent: 'center', overflow: 'hidden' },
  ledgerCell: { flex: 1.18, paddingHorizontal: spacing.sm, gap: 3, justifyContent: 'center', overflow: 'hidden' },
  ledgerCellEnd: { flex: 0.64, paddingLeft: spacing.sm, gap: 3, justifyContent: 'center', overflow: 'hidden' },
  ledgerRule: { width: 1, backgroundColor: colors.heroBorder, marginVertical: 3 },
  ledgerLabel: { ...typography.micro, color: colors.heroTextMuted },
  ledgerValueWrap: { height: 22, justifyContent: 'center' },
  ledgerValue: {
    fontSize: 16,
    letterSpacing: -0.15,
    fontFamily: fontFamilies.semibold,
    color: colors.heroText,
  },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  sectionTitle: { ...typography.h3, color: colors.accentDark },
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
  rowIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  rowName: { ...typography.rowTitle, color: colors.textPrimary },
  rowMeta: { ...typography.caption, color: colors.textSecondary },
  rowAmount: { ...typography.bodySemibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
});
