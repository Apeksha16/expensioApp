import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated as RNAnimated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useKeyboardState } from 'react-native-keyboard-controller';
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
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authColors, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import { Field } from '../../components/auth/Field';
import { PrimaryButton as AuthPrimaryButton } from '../../components/auth/PrimaryButton';
import { BottomSheet } from '../../components/BottomSheet';
import { EmptyState } from '../../components/EmptyState';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { useApp } from '../../context/AppContext';
import type { BudgetsStackParamList } from '../../navigation/BudgetsStack';
import { budgetsApi } from '../../services/api/budgetsApi';
import { NotificationBell } from '../../components/NotificationBell';
import { refreshBudgetAlerts } from '../../services/budgetAlertRefresh';
import { BudgetsApiError } from '../../services/api/budgetsErrors';
import { subscribeBudgetMonths } from '../../services/budgetsRealtime';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import type { BudgetDraft, BudgetItem, BudgetMetadata, BudgetSource, BudgetsMonth } from '../../types/budgets';
import { formatINR, formatINRInput, parseINRInput } from '../../utils/format';
import { BudgetIconChoice } from './BudgetIconChoice';
import { BUDGET_ICON_IDS, budgetIconName } from './budgetIcons';
import { budgetStatusLabel, paceLine } from './budgetPace';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ICON_FADE = 28;
const amountShift = LinearTransition.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const amountErrorIn = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);
const amountErrorOut = FadeOut.duration(160).reduceMotion(ReduceMotion.System);
const cursorIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const cursorOut = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const digitIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const digitOut = FadeOut.duration(120).reduceMotion(ReduceMotion.System);
const shimmerIn = FadeIn.duration(180).reduceMotion(ReduceMotion.System);
const pageIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const SCROLL_FADE = 36;
const ACTION_WIDTH = 64;
const ACTION_GAP = 8;
const REVEAL_WIDTH = ACTION_WIDTH * 2 + ACTION_GAP;
const swipeSpring = { damping: 24, stiffness: 280, mass: 0.55, reduceMotion: ReduceMotion.System };
const pageShift = LinearTransition.duration(260).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

function shiftMonth(month: number, year: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

function sourceLabel(source: BudgetSource) {
  return source === 'CASH' ? 'Cash' : 'Income';
}

function iconLabel(iconId: string) {
  return iconId.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function BudgetAmountField({
  value,
  error,
  onChangeValue,
}: {
  value: number;
  error?: string;
  onChangeValue: (value: number) => void;
}) {
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const cursorOpacity = useRef(new RNAnimated.Value(0)).current;
  const display = value > 0 ? formatINRInput(String(value)) : '';

  useEffect(() => {
    if (!focused) {
      cursorOpacity.setValue(0);
      return;
    }
    cursorOpacity.setValue(1);
    const animation = RNAnimated.loop(
      RNAnimated.sequence([
        RNAnimated.delay(450),
        RNAnimated.timing(cursorOpacity, { toValue: 0, duration: 350, useNativeDriver: true }),
        RNAnimated.timing(cursorOpacity, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [cursorOpacity, focused]);

  return (
    <Animated.View layout={amountShift} style={styles.formField}>
      <Text style={styles.formLabel}>Amount</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Amount input field"
        onPress={() => inputRef.current?.focus()}
        style={styles.amountStage}
      >
        <Animated.View layout={amountShift} style={styles.amountCluster}>
          <Text style={styles.amountCurrency}>₹</Text>
          {(display || '0').split('').map((char, index) => (
            <Animated.Text
              key={`${index}-${char}`}
              entering={digitIn}
              exiting={digitOut}
              style={[styles.amountFigure, display ? styles.amountFigureValue : styles.amountFigurePlaceholder]}
            >
              {char}
            </Animated.Text>
          ))}
          {focused ? (
            <Animated.View entering={cursorIn} exiting={cursorOut}>
              <RNAnimated.View style={[styles.amountCursor, { opacity: cursorOpacity }]} />
            </Animated.View>
          ) : null}
        </Animated.View>
        <TextInput
          ref={inputRef}
          value={display}
          onChangeText={(text) => onChangeValue(parseINRInput(text))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          caretHidden
          selectTextOnFocus={false}
          autoCorrect={false}
          spellCheck={false}
          style={styles.amountHiddenInput}
          textAlign="center"
        />
      </Pressable>
      {error ? (
        <Animated.Text entering={amountErrorIn} exiting={amountErrorOut} style={styles.amountError}>
          {error}
        </Animated.Text>
      ) : null}
    </Animated.View>
  );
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
  const navigation = useNavigation<NativeStackNavigationProp<BudgetsStackParamList>>();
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
  const openBudget = useCallback((item: BudgetItem) => {
    navigation.navigate('BudgetDetail', { budgetId: item.id, month, year, budget: item });
  }, [month, navigation, year]);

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
  useFocusEffect(useCallback(() => {
    void loadRef.current('silent');
    refreshBudgetAlerts();
  }, []));
  const suppressRealtimeRef = useRef(false);
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writeGenerationRef = useRef(0);

  const reloadOpenMonth = useCallback(async (minDelayMs = 0) => {
    const generation = ++loadGenerationRef.current;
    const requestedMonth = month;
    const requestedYear = year;
    const delayMs = typeof minDelayMs === 'number' && minDelayMs > 0 ? minDelayMs : 0;
    const delayPromise = delayMs > 0
      ? new Promise<void>((resolve) => setTimeout(resolve, delayMs))
      : Promise.resolve();
    const [monthData, meta] = await Promise.all([
      budgetsApi.getMonth(requestedMonth, requestedYear),
      metadata ? Promise.resolve(metadata) : budgetsApi.getMetadata(),
      delayPromise,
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
  const openRowId = useSharedValue<string | null>(null);

  const applyMonth = useCallback((delta: number) => {
    const next = shiftMonth(monthRef.current, yearRef.current, delta);
    monthRef.current = next.month;
    yearRef.current = next.year;
    loadGenerationRef.current += 1;
    enterDirectionRef.current = delta > 0 ? 1 : -1;
    openRowId.value = null;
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
          <View style={styles.headerActions}>
            <NotificationBell onPress={() => navigation.navigate('Notifications')} />
            <Pressable accessibilityRole="button" accessibilityLabel="Add budget" onPress={() => setEditor('new')} style={styles.addBtn}>
              <Ionicons name="add" size={26} color={colors.textInverse} />
            </Pressable>
          </View>
        </View>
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
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load('refresh')} tintColor={colors.accent} />}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onPageScroll}
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {(loading && !data) || data ? (
          <View style={styles.stack}>
            <SummaryStrip data={data} />
            {loading && !data ? (
              <Animated.View key="budgets-shimmer" entering={shimmerIn}>
                <BudgetsListSkeleton />
              </Animated.View>
            ) : (
              <Animated.View
                key={`budgets-${month}-${year}`}
                entering={pageIn}
                layout={pageShift}
                style={styles.stack}
              >
                {featured.length > 0 ? (
                  <>
                    <Section title="Needs attention" icon="pin-outline" />
                    <View style={styles.featuredRow}>
                      {featured.map((item) => (
                        <FeaturedCard key={item.id} item={item} onPress={() => openBudget(item)} />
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
                  <BudgetRow
                    key={item.id}
                    item={item}
                    openRowId={openRowId}
                    onOpen={() => openBudget(item)}
                    onEdit={() => setEditor(item)}
                    onDelete={() => setPendingDelete(item)}
                  />
                ))}
              </Animated.View>
            )}
          </View>
        ) : null}
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[styles.scrollFade, styles.scrollFadeTop, topFadeStyle]}>
        <LinearGradient colors={[colors.background, colors.backgroundTransparent]} style={styles.scrollFadeFill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.scrollFade, styles.scrollFadeBottom, bottomFadeStyle]}>
        <LinearGradient colors={[colors.backgroundTransparent, colors.background]} style={styles.scrollFadeFill} />
      </Animated.View>
          </Animated.View>
        </View>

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
          setEditor(null);
          showToast('success', message);
          void reloadOpenMonth(260)
            .catch((err) => {
              suppressRealtimeRef.current = false;
              setError(err instanceof Error ? err.message : 'Unable to load budgets.');
            })
            .finally(() => {
              setTimeout(() => {
                if (writeGenerationRef.current === generation) suppressRealtimeRef.current = false;
              }, 1600);
            });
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

function BudgetsListSkeleton() {
  return (
    <ShimmerGroup style={styles.skeleton}>
      <View style={styles.section}>
        <ShimmerBone width={16} height={16} borderRadius={radius.xs} />
        <ShimmerBone width={104} height={16} borderRadius={radius.xs} style={styles.skeletonSectionLabel} />
      </View>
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
        <ShimmerBone width="58%" height={15} style={styles.skeletonRowLine} />
        <ShimmerBone width="42%" height={12} style={styles.skeletonRowLine} />
        <ShimmerBone width="100%" height={4} borderRadius={2} style={styles.skeletonTrack} />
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

function SummaryStrip({ data }: { data: BudgetsMonth | null }) {
  if (!data) {
    return (
      <View accessibilityLabel="Loading budgets" style={styles.summary}>
        <ShimmerGroup style={styles.summaryRow}>
          <View style={styles.summaryCell}>
            <ShimmerBone tone="dark" width="70%" height={11} style={styles.skeletonSummaryLabel} />
            <View style={styles.summaryAmountWrap}>
              <ShimmerBone tone="dark" width="84%" height={16} />
            </View>
          </View>
          <View style={styles.summaryRule} />
          <View style={styles.summaryCell}>
            <ShimmerBone tone="dark" width="62%" height={11} style={styles.skeletonSummaryLabel} />
            <View style={styles.summaryAmountWrap}>
              <ShimmerBone tone="dark" width="80%" height={16} />
            </View>
          </View>
          <View style={styles.summaryRule} />
          <View style={styles.summaryCell}>
            <ShimmerBone tone="dark" width="50%" height={11} style={styles.skeletonSummaryLabel} />
            <View style={styles.summaryAmountWrap}>
              <ShimmerBone tone="dark" width="46%" height={16} />
            </View>
          </View>
        </ShimmerGroup>
      </View>
    );
  }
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
    <Animated.View entering={pageIn} style={styles.summaryCell}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <View style={styles.summaryAmountWrap}>
        <RollingCurrency
          finalAmount={value}
          durationMs={AMOUNT_REEL_DURATION_MS}
          fadeColor={colors.accentDark}
          style={[styles.summaryAmount, warn && styles.summaryWarn]}
        />
      </View>
    </Animated.View>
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

function BudgetRow({
  item, onOpen, onEdit, onDelete, openRowId,
}: {
  item: BudgetItem;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  openRowId: { value: string | null };
}) {
  const preview = item.overspent > 0
    ? `Over by ${formatINR(item.overspent)}`
    : `${formatINR(item.remaining)} left`;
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
      } else if (dx >= 16) state.fail();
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
      const limit = -REVEAL_WIDTH;
      drag.value = next < limit ? limit + (next - limit) * 0.18 : next;
    })
    .onEnd((event) => {
      const shouldOpen = drag.value < -REVEAL_WIDTH * 0.42 || event.velocityX < -650;
      drag.value = withSpring(shouldOpen ? -REVEAL_WIDTH : 0, { ...swipeSpring, velocity: event.velocityX });
      tracking.value = false;
      if (shouldOpen) openRowId.value = item.id;
      else if (openRowId.value === item.id) openRowId.value = null;
      runOnJS(setOpen)(shouldOpen);
    }), [drag, item.id, openRowId, start, touchX, touchY, tracking]);

  const cardStyle = useAnimatedStyle(() => ({
    marginRight: interpolate(drag.value, [-REVEAL_WIDTH, 0], [REVEAL_WIDTH + ACTION_GAP, 0], Extrapolation.CLAMP),
  }));
  const revealStyle = useAnimatedStyle(() => ({
    opacity: interpolate(drag.value, [-REVEAL_WIDTH, -24, 0], [1, 0.4, 0], Extrapolation.CLAMP),
  }));

  const close = () => {
    drag.value = withSpring(0, swipeSpring);
    if (openRowId.value === item.id) openRowId.value = null;
    setOpen(false);
  };

  return (
    <View style={styles.swipeWrap}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[styles.actionTray, revealStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit ${item.name}`}
          onPress={() => {
            close();
            onEdit();
          }}
          style={styles.editBtn}
        >
          <Ionicons name="pencil" size={18} color={colors.accentDark} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${item.name}`}
          onPress={() => {
            close();
            onDelete();
          }}
          style={styles.deleteBtn}
        >
          <Ionicons name="trash" size={18} color={colors.white} />
        </Pressable>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.cardSlot, cardStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Opens this budget"
            onPress={() => {
              if (open) close();
              else onOpen();
            }}
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Ionicons name={budgetIconName(item.iconId)} size={20} color={colors.accent} />
              {(item.status === 'OVERSPENT' || item.status === 'NEAR_LIMIT') ? <View style={styles.dot} /> : null}
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.rowMeta} numberOfLines={1}>{sourceLabel(item.source)} · {preview}</Text>
              {paceLine(item) ? (
                <Text
                  style={[
                    styles.rowPace,
                    item.paceStatus === 'WARNING' && styles.rowPaceWarn,
                    item.paceStatus === 'EXCEEDED' && styles.rowPaceOver,
                  ]}
                  numberOfLines={2}
                >
                  {paceLine(item)}
                </Text>
              ) : null}
              <View style={styles.track}><View style={[styles.fill, { width: `${item.visualFillPercent}%` }, item.status === 'OVERSPENT' && styles.fillOver]} /></View>
            </View>
            <View style={styles.rowEnd}>
              <Text style={styles.rowStatus}>{budgetStatusLabel(item)}</Text>
              {item.carryForward ? <Ionicons name="repeat-outline" size={14} color={colors.accent} /> : null}
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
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

  const takenIconIds = useMemo(() => {
    const taken = new Set<string>();
    for (const item of data?.budgets ?? []) {
      if (budget && item.id === budget.id) continue;
      if (item.iconId) taken.add(item.iconId);
      if (item.categoryId) taken.add(item.categoryId);
    }
    return taken;
  }, [budget, data]);

  useEffect(() => {
    if (!visible) return;
    const taken = new Set<string>();
    for (const item of data?.budgets ?? []) {
      if (budget && item.id === budget.id) continue;
      if (item.iconId) taken.add(item.iconId);
      if (item.categoryId) taken.add(item.categoryId);
    }
    const freeIcon = BUDGET_ICON_IDS.find((id) => id !== 'others' && !taken.has(id)) ?? 'food';
    setName(budget?.name ?? '');
    setCategoryId(budget?.categoryId ?? freeIcon);
    setIconId(budget?.iconId ?? freeIcon);
    setAmountText(budget ? formatINRInput(String(Math.round(budget.allocated))) : '');
    setSource(budget?.source ?? 'INCOME');
    setCarryForward(budget?.carryForward ?? false);
    setError('');
    // Form opens against the month already on screen. Later refreshes must not wipe edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, budget]);

  const amount = parseINRInput(amountText);
  const available = availableFor(data, source, budget);
  const summary = source === 'CASH' ? data?.cashSummary : data?.incomeSummary;
  const cleanName = name.trim().replace(/\s+/g, ' ');
  const icons = BUDGET_ICON_IDS.filter((id) => id !== 'others' && (!takenIconIds.has(id) || id === budget?.iconId));
  const iconUnavailable = budget == null && icons.length === 0;
  const blocked = !summary?.configured || available < 0 || amount <= 0 || amount > Math.max(0, available) || cleanName.length === 0 || cleanName.toLowerCase() === 'others' || iconUnavailable || (takenIconIds.has(iconId) && iconId !== budget?.iconId);
  const unchanged = budget != null && cleanName === budget.name.trim().replace(/\s+/g, ' ')
    && amount === Math.round(budget.allocated)
    && categoryId === budget.categoryId
    && iconId === budget.iconId
    && source === budget.source
    && carryForward === budget.carryForward;

  const save = async () => {
    if (saving || blocked || unchanged) return;
    const draft: BudgetDraft = {
      name: cleanName,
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

  const { height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const iconScrollX = useSharedValue(0);
  const iconViewW = useSharedValue(0);
  const iconContentW = useSharedValue(0);
  const onIconScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      iconScrollX.value = event.contentOffset.x;
    },
  });
  const iconFadeLeft = useAnimatedStyle(() => {
    const overflow = iconContentW.value - iconViewW.value;
    return {
      opacity: overflow > 8 ? interpolate(iconScrollX.value, [0, 20], [0, 1], Extrapolation.CLAMP) : 0,
    };
  });
  const iconFadeRight = useAnimatedStyle(() => {
    const overflow = iconContentW.value - iconViewW.value;
    const remain = overflow - iconScrollX.value;
    return {
      opacity: overflow > 8 ? interpolate(remain, [0, 20], [0, 1], Extrapolation.CLAMP) : 0,
    };
  });
  const pool = Math.max(0, available);
  const availableLabel = formatINR(pool);
  const amountError = amount > pool && amount > 0 ? `Only ${availableLabel} is available.` : undefined;
  const nameError = name.trim().toLowerCase() === 'others' ? 'Others is reserved.' : undefined;

  return (
    <BottomSheet visible={visible} onClose={saving ? () => {} : onClose} accessibilityLabel="Budget form">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={keyboardOpen ? styles.sheetScrollOpen : { maxHeight: windowHeight * 0.75 }}
        contentContainerStyle={styles.sheet}
      >
        <View style={styles.formTop}>
          <View style={styles.formTitleBlock}>
            <Text style={styles.formTitle}>{budget ? 'Edit budget' : 'Add budget'}</Text>
            <View style={styles.monthPill}>
              <Ionicons name="calendar-outline" size={14} color={colors.accent} />
              <Text style={styles.monthPillText}>{MONTHS[month - 1]} {year}</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            disabled={saving}
            onPress={onClose}
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={20} color={colors.surprise} />
          </Pressable>
        </View>

        <View style={styles.form}>
          <BudgetAmountField
            value={amount}
            error={amountError}
            onChangeValue={(next) => setAmountText(next > 0 ? formatINRInput(String(next)) : '')}
          />
          <Field
            label="Budget name"
            value={name}
            onChangeText={setName}
            maxLength={100}
            placeholder="e.g. Food"
            autoCorrect={false}
            autoCapitalize="words"
            error={nameError}
          />
          <View style={styles.formField}>
            <Text style={styles.formLabel}>Category icon</Text>
          <View style={styles.iconScroller}>
            <Animated.ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              onScroll={onIconScroll}
              scrollEventThrottle={16}
              onLayout={(event) => { iconViewW.value = event.nativeEvent.layout.width; }}
              onContentSizeChange={(width) => { iconContentW.value = width; }}
              contentContainerStyle={styles.iconRow}
            >
              {icons.filter((id) => id !== 'others').map((id) => (
                <BudgetIconChoice
                  key={id}
                  id={id}
                  label={iconLabel(id)}
                  selected={iconId === id}
                  onPress={() => { setIconId(id); setCategoryId(id); }}
                />
              ))}
            </Animated.ScrollView>
            <Animated.View pointerEvents="none" style={[styles.iconFade, styles.iconFadeLeft, iconFadeLeft]}>
              <LinearGradient colors={[colors.background, colors.backgroundTransparent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.iconFadeFill} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.iconFade, styles.iconFadeRight, iconFadeRight]}>
              <LinearGradient colors={[colors.backgroundTransparent, colors.background]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.iconFadeFill} />
            </Animated.View>
          </View>
          {icons.length === 0 ? <Text style={styles.warn}>Every category icon is already used this month.</Text> : null}
          </View>
          <View style={styles.formField}>
            <Text style={styles.formLabel}>Every month</Text>
            <View style={[styles.repeatCard, carryForward && styles.repeatCardOn]}>
            <View style={styles.repeatIcon}>
              <Ionicons name="infinite" size={22} color={colors.surprise} />
            </View>
            <Text style={styles.repeatBody}>Keep this same budget going every month</Text>
            <Switch
              accessibilityLabel="Every month"
              value={carryForward}
              onValueChange={setCarryForward}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.white}
              ios_backgroundColor={colors.border}
            />
          </View>
          </View>
        </View>

        {!summary?.configured ? <Text style={styles.warn}>This source is not available for {MONTHS[month - 1]}.</Text> : null}
        {available < 0 ? <Text style={styles.warn}>Nothing is free to allocate until expenses are assigned or other budgets are reduced.</Text> : null}
        {error ? <Text style={styles.warn}>{error}</Text> : null}

        <AuthPrimaryButton
          title={budget ? 'Save changes' : 'Save budget'}
          loading={saving}
          disabled={blocked || saving || unchanged}
          onPress={() => void save()}
        />
      </ScrollView>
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bellBtn: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  badge: { position: 'absolute', top: 6, right: 4, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: colors.expense, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...typography.microTag, color: colors.white, fontSize: 9, lineHeight: 12 },
  addBtn: { width: 48, height: 48, borderRadius: radius.full, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', ...shadows.button },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  skeleton: { gap: spacing.md },
  stack: { gap: spacing.md },
  skeletonSummaryLabel: { marginVertical: 2 },
  skeletonSectionLabel: { marginVertical: 3 },
  skeletonRowLine: { marginVertical: 3 },
  skeletonTrack: { marginTop: 4 },
  dot: { position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  summary: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.accentDark, borderRadius: radius.xxl, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, ...shadows.card },
  summaryRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  summaryCell: { flex: 1, paddingHorizontal: spacing.xs, justifyContent: 'center', overflow: 'hidden' },
  summaryRule: { width: 1, backgroundColor: colors.heroBorder, marginVertical: spacing.xxs },
  summaryLabel: { ...typography.micro, color: colors.heroTextMuted },
  summaryAmountWrap: { minHeight: 20, marginTop: 4, justifyContent: 'center' },
  summaryAmount: { ...typography.captionMedium, fontSize: 15, color: colors.surprise },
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
  swipeWrap: { position: 'relative' },
  cardSlot: { zIndex: 1 },
  actionTray: { position: 'absolute', right: 0, top: 0, bottom: 0, width: REVEAL_WIDTH, flexDirection: 'row', alignItems: 'stretch', gap: ACTION_GAP },
  editBtn: { width: ACTION_WIDTH, borderRadius: ACTION_WIDTH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  deleteBtn: { width: ACTION_WIDTH, borderRadius: ACTION_WIDTH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.expense },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md },
  rowIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  rowName: { ...typography.rowTitle, color: colors.textPrimary },
  rowMeta: { ...typography.caption, color: colors.textSecondary },
  rowPace: { ...typography.micro, color: colors.accentDark },
  rowPaceWarn: { color: colors.warning },
  rowPaceOver: { color: colors.expense },
  rowEnd: { alignItems: 'flex-end', gap: 4 },
  rowStatus: { ...typography.micro, color: colors.accentDark },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.borderLight, marginTop: 4, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.accent },
  fillOver: { backgroundColor: colors.expense },
  error: { ...typography.caption, color: colors.expense },
  warn: { ...typography.caption, color: colors.expense },
  sheet: { gap: spacing.lg, paddingBottom: spacing.sm },
  sheetScrollOpen: { flex: 1 },
  sheetHeader: { gap: spacing.xxs },
  sheetTitle: { ...typography.h2, color: colors.accentDark },
  sheetSubtitle: { ...typography.body, color: colors.textSecondary },
  formTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  formTitleBlock: { flex: 1, gap: spacing.sm },
  formTitle: { ...typography.h1, color: colors.accentDark },
  monthPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.accentSoft },
  monthPillText: { ...typography.captionMedium, color: colors.accentDark },
  closeBtn: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.accentDark, alignItems: 'center', justifyContent: 'center' },
  form: { gap: authSpacing.fieldGap },
  formField: { gap: authSpacing.xxs },
  formLabel: { ...authType.label, color: authColors.deepGreen, fontFamily: fontFamilies.bold },
  amountStage: { position: 'relative', minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  amountCluster: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 44 },
  amountCurrency: { fontSize: 36, lineHeight: 44, letterSpacing: -1, fontFamily: fontFamilies.extrabold, color: authColors.deepGreen },
  amountFigure: { fontSize: 36, lineHeight: 44, letterSpacing: -1, fontFamily: fontFamilies.extrabold },
  amountFigureValue: { color: authColors.deepGreen },
  amountFigurePlaceholder: { color: '#B7B2A6' },
  amountCursor: { width: 2.5, height: 30, borderRadius: 1, backgroundColor: authColors.deepGreen, marginLeft: 2 },
  amountHiddenInput: { ...StyleSheet.absoluteFill, color: 'transparent', fontSize: 36, fontFamily: fontFamilies.extrabold, paddingVertical: 0, textAlign: 'center' },
  amountError: { ...authType.caption, color: authColors.error },
  iconScroller: { position: 'relative' },
  iconRow: { gap: 12, paddingRight: spacing.sm, paddingVertical: spacing.xxs },
  iconFade: { position: 'absolute', top: 0, bottom: 0, width: ICON_FADE, zIndex: 2 },
  iconFadeLeft: { left: 0 },
  iconFadeRight: { right: 0 },
  iconFadeFill: { flex: 1 },
  repeatCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  repeatCardOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  repeatIcon: { width: 48, height: 48, borderRadius: radius.lg, backgroundColor: colors.accentDark, alignItems: 'center', justifyContent: 'center' },
  repeatBody: { ...authType.caption, color: authColors.textSecondary, flex: 1 },
  choiceRow: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
