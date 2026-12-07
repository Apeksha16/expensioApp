import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { PrimaryButton } from '../../components/PrimaryButton';
import { AMOUNT_REEL_DURATION_MS, RollingCurrency } from '../../components/RollingCurrency';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { FRIENDS_CONFIG } from '../../config/friendsConfig';
import { useApp } from '../../context/AppContext';
import type { MainTabParamList } from '../../navigation/MainTabs';
import { expensesApi } from '../../services/api/expensesApi';
import { refreshBudgetAlerts } from '../../services/budgetAlertRefresh';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import type { ExpenseCategory, ExpenseDraft, ExpenseItem, ExpenseSummary, PaymentMode, SplitType } from '../../types/expenses';
import { formatINR, formatINRInput, parseINRInput } from '../../utils/format';
import { BudgetIconChoice } from '../budgets/BudgetIconChoice';
import { budgetIconName } from '../budgets/budgetIcons';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MODES: { id: PaymentMode; label: string }[] = [
  { id: 'CASH', label: 'Cash' },
  { id: 'DEBIT_CARD', label: 'Debit card' },
  { id: 'CREDIT_CARD', label: 'Credit card' },
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ICON_FADE = 28;
const SCROLL_FADE = 36;
const amountShift = LinearTransition.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const amountErrorIn = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);
const amountErrorOut = FadeOut.duration(160).reduceMotion(ReduceMotion.System);
const cursorIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const cursorOut = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const digitIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const digitOut = FadeOut.duration(120).reduceMotion(ReduceMotion.System);
const shimmerIn = FadeIn.duration(220).reduceMotion(ReduceMotion.System);
const shimmerOut = FadeOut.duration(200).reduceMotion(ReduceMotion.System);
const pageIn = FadeInDown.duration(340).reduceMotion(ReduceMotion.System);
const pageShift = LinearTransition.duration(320).reduceMotion(ReduceMotion.System);

type Props = BottomTabScreenProps<MainTabParamList, 'Add'>;

interface ExpenseSeed {
  name: string;
  amountText: string;
  paymentMode: PaymentMode;
  categoryId: string;
  date: string;
  splitOn: boolean;
  splitType: SplitType;
  friendIds: string[];
  shares: Record<string, string>;
}

function shiftMonth(month: number, year: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function todayIso() {
  return isoDate(new Date());
}

function shiftDay(value: string, delta: number) {
  const [year, month, day] = value.split('-').map(Number);
  return isoDate(new Date(year, month - 1, day + delta));
}

function clampDate(value: string) {
  const today = todayIso();
  return value > today ? today : value;
}

function defaultDate(month: number, year: number) {
  const today = new Date();
  if (today.getFullYear() === year && today.getMonth() + 1 === month) return todayIso();
  const last = new Date(year, month, 0);
  return clampDate(isoDate(last));
}

function formatDay(value: string) {
  const today = todayIso();
  if (value === today) return 'Today';
  if (value === shiftDay(today, -1)) return 'Yesterday';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function modeLabel(mode: PaymentMode) {
  return MODES.find((item) => item.id === mode)?.label ?? 'Cash';
}

function newKey() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function equalShare(amount: number, index: number, count: number) {
  if (count <= 0) return 0;
  const minor = Math.round(amount * 100);
  const base = Math.floor(minor / count);
  const extra = index < (minor % count) ? 1 : 0;
  return (base + extra) / 100;
}

function ExpenseAmountField({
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
      <Pressable accessibilityRole="button" accessibilityLabel="Amount input field" onPress={() => inputRef.current?.focus()} style={styles.amountStage}>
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
        <Animated.Text entering={amountErrorIn} exiting={amountErrorOut} style={styles.amountError}>{error}</Animated.Text>
      ) : null}
    </Animated.View>
  );
}

export function ExpensesScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { showToast, profile, friends } = useApp();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<ExpenseItem | 'new' | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ExpenseItem | null>(null);
  const [resume, setResume] = useState<ExpenseSeed | null>(null);

  const loadGenerationRef = useRef(0);
  const monthRef = useRef(month);
  const yearRef = useRef(year);
  const cursorRef = useRef(cursor);
  const hasMoreRef = useRef(hasMore);
  const loadingMoreRef = useRef(false);
  const resumeRef = useRef(resume);
  monthRef.current = month;
  yearRef.current = year;
  cursorRef.current = cursor;
  hasMoreRef.current = hasMore;
  resumeRef.current = resume;

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
    const generation = ++loadGenerationRef.current;
    const requestedMonth = monthRef.current;
    const requestedYear = yearRef.current;
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial') setLoading(true);
    try {
      const [nextSummary, page] = await Promise.all([
        expensesApi.summary(requestedMonth, requestedYear),
        expensesApi.list(requestedMonth, requestedYear),
      ]);
      if (generation !== loadGenerationRef.current) return;
      if (monthRef.current !== requestedMonth || yearRef.current !== requestedYear) return;
      setSummary(nextSummary);
      setItems(page.items);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setError('');
    } catch (err) {
      if (generation !== loadGenerationRef.current) return;
      if (mode !== 'silent') {
        setSummary(null);
        setItems([]);
        setCursor(null);
        setHasMore(false);
        setError(err instanceof Error ? err.message : 'Unable to load expenses.');
      }
    } finally {
      if (generation !== loadGenerationRef.current) return;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current || !cursorRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const generation = loadGenerationRef.current;
    const requestedMonth = monthRef.current;
    const requestedYear = yearRef.current;
    const requestedCursor = cursorRef.current;
    try {
      const page = await expensesApi.list(requestedMonth, requestedYear, requestedCursor);
      if (generation !== loadGenerationRef.current) return;
      if (monthRef.current !== requestedMonth || yearRef.current !== requestedYear) return;
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => item.id && !seen.has(item.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      if (generation !== loadGenerationRef.current) return;
      hasMoreRef.current = false;
      setHasMore(false);
      setError(err instanceof Error ? err.message : 'Unable to load more expenses.');
    } finally {
      loadingMoreRef.current = false;
      if (generation === loadGenerationRef.current) setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void load('initial');
  }, [load, month, year]);

  useFocusEffect(useCallback(() => {
    if (resumeRef.current) {
      setEditor('new');
      return;
    }
    if (route.params?.type === 'expense' || route.params?.open === 'new') {
      setEditor('new');
      navigation.setParams({ type: undefined, open: undefined });
    }
  }, [navigation, route.params?.open, route.params?.type]));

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
    setItems([]);
    setSummary(null);
    setCursor(null);
    setHasMore(false);
    setError('');
    setLoading(true);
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

  const monthGesture = useMemo(() => Gesture.Pan()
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
    }), [finishSlide, pageWidth, sliding, translateX]);

  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));
  const labelStyle = useAnimatedStyle(() => {
    const width = Math.max(pageWidth.value, 1);
    const progress = translateX.value / width;
    return { opacity: 1 - Math.min(Math.abs(progress), 1) * 0.55, transform: [{ translateX: progress * 48 }] };
  });
  const prevBtnStyle = useAnimatedStyle(() => ({ transform: [{ scale: prevScale.value }] }));
  const nextBtnStyle = useAnimatedStyle(() => ({ transform: [{ scale: nextScale.value }] }));
  const scrollY = useSharedValue(0);
  const scrollSpan = useSharedValue(0);
  const onPageScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
      scrollSpan.value = event.contentSize.height - event.layoutMeasurement.height;
      const distance = event.contentSize.height - (event.contentOffset.y + event.layoutMeasurement.height);
      if (distance < 320) runOnJS(loadMore)();
    },
  });
  const topFadeStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [0, 20], [0, 1], Extrapolation.CLAMP) }));
  const bottomFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollSpan.value - scrollY.value, [0, 20], [0, 1], Extrapolation.CLAMP),
  }));

  const average = summary && summary.count > 0 ? summary.total / summary.count : 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Expenses</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Add expense" onPress={() => { setResume(null); setEditor('new'); }} style={styles.addBtn}>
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
              {error ? (
                <Pressable accessibilityRole="button" onPress={() => void load('initial')}>
                  <Text style={styles.error}>{error} Tap to try again.</Text>
                </Pressable>
              ) : null}
              <Animated.View layout={pageShift}>
                {loading && items.length === 0 ? (
                  <Animated.View key="expenses-shimmer" entering={shimmerIn} exiting={shimmerOut}>
                    <ExpensesMonthSkeleton />
                  </Animated.View>
                ) : (
                  <Animated.View key={`expenses-${month}-${year}`} entering={pageIn} style={styles.stack}>
                    {summary ? (
                      <View style={styles.summary}>
                        <SummaryCell label="Spent" value={summary.total} />
                        <View style={styles.summaryRule} />
                        <View style={styles.summaryCell}>
                          <Text style={styles.summaryLabel}>Entries</Text>
                          <Text style={styles.summaryCount}>{summary.count}</Text>
                        </View>
                        <View style={styles.summaryRule} />
                        <SummaryCell label="Average" value={average} />
                      </View>
                    ) : null}

                    <Section title="This month" icon="receipt-outline" />
                    {items.length === 0 ? (
                      <EmptyState
                        icon="receipt-outline"
                        title="No expenses this month"
                        description="Add one and it will use the icon from your budget."
                      />
                    ) : items.map((item) => (
                      <ExpenseRow
                        key={item.id}
                        item={item}
                        onPress={() => setEditor(item)}
                        onDelete={() => { if (item.canDelete) setPendingDelete(item); }}
                      />
                    ))}
                    {loadingMore ? <ActivityIndicator color={colors.accent} /> : null}
                    {!hasMore && items.length > 0 ? <Text style={styles.endNote}>That's everything this month.</Text> : null}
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

      <ExpenseEditorSheet
        visible={editor !== null}
        expense={editor && editor !== 'new' ? editor : null}
        month={month}
        year={year}
        resume={editor === 'new' ? resume : null}
        selfId={profile?.id && UUID_RE.test(profile.id) ? profile.id : ''}
        friends={friends.filter((friend) => !friend.isGuest && UUID_RE.test(friend.id))}
        onClose={() => { setEditor(null); setResume(null); }}
        onOpenBudgets={() => { setEditor(null); navigation.navigate('Budgets'); }}
        onLeaveForBudgets={(seed) => {
          setResume(seed);
          setEditor(null);
          navigation.navigate('Budgets');
        }}
        onOpenFriends={FRIENDS_CONFIG.FRIENDS_ENABLED ? () => navigation.navigate('Friends') : undefined}
        onSaved={async (saved, message) => {
          const [savedYear, savedMonth] = saved.expenseDate.split('-').map(Number);
          await load('silent');
          setEditor(null);
          setResume(null);
          const moved = savedYear !== year || savedMonth !== month;
          showToast('success', moved ? `${message} It is in ${MONTHS[savedMonth - 1]} ${savedYear}.` : message);
        }}
      />

      <DeleteExpenseSheet
        expense={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={async () => {
          const removed = pendingDelete;
          if (removed) {
            setItems((current) => current.filter((item) => item.id !== removed.id));
            setSummary((current) => current ? {
              ...current,
              total: Math.max(0, current.total - removed.userShare),
              count: Math.max(0, current.count - 1),
            } : current);
          }
          setPendingDelete(null);
          showToast('success', removed?.isSplit ? 'Expense deleted for everyone in the split.' : 'Expense deleted.');
          void load('silent');
        }}
      />
    </View>
  );
}

function ExpensesMonthSkeleton() {
  return (
    <ShimmerGroup style={styles.skeleton}>
      <View accessibilityLabel="Loading expenses" style={styles.summary}>
        <View style={styles.summaryCell}><ShimmerBone tone="dark" width="70%" height={10} /><ShimmerBone tone="dark" width="84%" height={16} style={styles.skeletonGap} /></View>
        <View style={styles.summaryRule} />
        <View style={styles.summaryCell}><ShimmerBone tone="dark" width="62%" height={10} /><ShimmerBone tone="dark" width="46%" height={16} style={styles.skeletonGap} /></View>
        <View style={styles.summaryRule} />
        <View style={styles.summaryCell}><ShimmerBone tone="dark" width="50%" height={10} /><ShimmerBone tone="dark" width="80%" height={16} style={styles.skeletonGap} /></View>
      </View>
      <ShimmerBone width={120} height={16} borderRadius={radius.xs} />
      <ExpenseRowSkeleton />
      <ExpenseRowSkeleton />
      <ExpenseRowSkeleton />
    </ShimmerGroup>
  );
}

function ExpenseRowSkeleton() {
  return (
    <View style={styles.row}>
      <ShimmerBone width={46} height={46} borderRadius={16} />
      <View style={styles.rowBody}>
        <ShimmerBone width="58%" height={14} />
        <ShimmerBone width="72%" height={11} style={styles.skeletonGap} />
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

function SummaryCell({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.summaryCell}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <RollingCurrency key={value} finalAmount={value} durationMs={AMOUNT_REEL_DURATION_MS} fadeColor={colors.accentDark} style={styles.summaryAmount} />
    </View>
  );
}

function ExpenseRow({ item, onPress, onDelete }: { item: ExpenseItem; onPress: () => void; onDelete: () => void }) {
  const meta = [
    modeLabel(item.paymentMode),
    formatDay(item.expenseDate),
    item.isSplit ? `Your share ${formatINR(item.userShare)}` : '',
    item.isSplit && !item.canEdit && item.creatorName ? `From ${item.creatorName}` : '',
  ].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" onPress={onPress} onLongPress={onDelete} style={styles.row}>
      <View style={styles.rowIcon}>
        <Ionicons name={budgetIconName(item.categoryId || item.iconId)} size={20} color={colors.accent} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>{meta}</Text>
      </View>
      <View style={styles.rowEnd}>
        <Text style={styles.rowAmount}>{formatINR(item.isSplit ? item.userShare : item.amount)}</Text>
        {item.isSplit ? <Text style={styles.splitBadge}>Split</Text> : null}
      </View>
    </Pressable>
  );
}

function ExpenseEditorSheet({
  visible, expense, month, year, resume, selfId, friends, onClose, onLeaveForBudgets, onOpenBudgets, onOpenFriends, onSaved,
}: {
  visible: boolean;
  expense: ExpenseItem | null;
  month: number;
  year: number;
  resume: ExpenseSeed | null;
  selfId: string;
  friends: { id: string; name: string }[];
  onClose: () => void;
  onLeaveForBudgets: (seed: ExpenseSeed) => void;
  onOpenBudgets: () => void;
  onOpenFriends?: () => void;
  onSaved: (saved: ExpenseItem, message: string) => Promise<void>;
}) {
  const { height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const [name, setName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [categoryId, setCategoryId] = useState('others');
  const [date, setDate] = useState(todayIso());
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [categoryError, setCategoryError] = useState('');
  const [splitOn, setSplitOn] = useState(false);
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [shares, setShares] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const idempotencyKey = useRef(newKey());

  useEffect(() => {
    if (!visible) return;
    idempotencyKey.current = newKey();
    if (expense) {
      setName(expense.name);
      setAmountText(formatINRInput(String(Math.round(expense.amount))));
      setPaymentMode(expense.paymentMode);
      setCategoryId(expense.categoryId);
      setDate(clampDate(expense.expenseDate || todayIso()));
      setSplitOn(expense.isSplit);
      setSplitType('EQUAL');
      const others = expense.participants.filter((person) => person.userId !== selfId).map((person) => person.userId);
      setFriendIds(others);
      const nextShares: Record<string, string> = {};
      for (const person of expense.participants) {
        nextShares[person.userId] = String(Math.round(person.share));
      }
      setShares(nextShares);
    } else if (resume) {
      setName(resume.name);
      setAmountText(resume.amountText);
      setPaymentMode(resume.paymentMode);
      setCategoryId(resume.categoryId);
      setDate(clampDate(resume.date));
      setSplitOn(resume.splitOn);
      setSplitType(resume.splitType);
      setFriendIds(resume.friendIds);
      setShares(resume.shares);
    } else {
      setName('');
      setAmountText('');
      setPaymentMode('CASH');
      setCategoryId('others');
      setDate(defaultDate(month, year));
      setSplitOn(false);
      setSplitType('EQUAL');
      setFriendIds([]);
      setShares({});
    }
    setError('');
  }, [expense, month, resume, selfId, visible, year]);

  const dateMonth = Number(date.slice(5, 7));
  const dateYear = Number(date.slice(0, 4));
  useEffect(() => {
    if (!visible || !dateYear || !dateMonth) return;
    let cancelled = false;
    setCategoryError('');
    expensesApi.categories(dateMonth, dateYear)
      .then((rows) => {
        if (cancelled) return;
        const next = rows.length > 0 ? rows : [{ categoryId: 'others', name: 'Others', iconId: 'others', systemManaged: true }];
        setCategories(next);
        setCategoryId((current) => next.some((item) => item.categoryId === current) ? current : (next.find((item) => !item.systemManaged)?.categoryId ?? next[0].categoryId));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCategoryError(err instanceof Error ? err.message : 'Unable to load categories.');
      });
    return () => { cancelled = true; };
  }, [dateMonth, dateYear, visible]);

  const iconScrollX = useSharedValue(0);
  const iconViewW = useSharedValue(0);
  const iconContentW = useSharedValue(0);
  const onIconScroll = useAnimatedScrollHandler({
    onScroll: (event) => { iconScrollX.value = event.contentOffset.x; },
  });
  const iconFadeLeft = useAnimatedStyle(() => {
    const overflow = iconContentW.value - iconViewW.value;
    return { opacity: overflow > 8 ? interpolate(iconScrollX.value, [0, 20], [0, 1], Extrapolation.CLAMP) : 0 };
  });
  const iconFadeRight = useAnimatedStyle(() => {
    const overflow = iconContentW.value - iconViewW.value;
    const remain = overflow - iconScrollX.value;
    return { opacity: overflow > 8 ? interpolate(remain, [0, 20], [0, 1], Extrapolation.CLAMP) : 0 };
  });

  const amount = parseINRInput(amountText);
  const cleanName = name.trim().replace(/\s+/g, ' ');
  const people = splitOn && selfId ? [selfId, ...friendIds.filter((id) => id !== selfId)] : [];
  const exactTotal = people.reduce((sum, id) => sum + parseINRInput(shares[id] ?? ''), 0);
  const splitReady = !splitOn || (people.length >= 2 && (splitType === 'EQUAL' || exactTotal === amount));
  const onlyOthers = categories.length > 0 && categories.every((item) => item.systemManaged);
  const readOnly = expense != null && !expense.canEdit;
  const blocked = readOnly || cleanName.length === 0 || cleanName.length > 120 || amount <= 0 || !categoryId || !splitReady || date > todayIso();
  const originalFriends = expense?.participants.filter((person) => person.userId !== selfId).map((person) => person.userId) ?? [];
  const unchanged = expense != null
    && cleanName === expense.name.trim().replace(/\s+/g, ' ')
    && amount === Math.round(expense.amount)
    && paymentMode === expense.paymentMode
    && categoryId === expense.categoryId
    && date === expense.expenseDate
    && splitOn === expense.isSplit
    && splitType === 'EQUAL'
    && friendIds.slice().sort().join() === originalFriends.slice().sort().join();

  const save = async () => {
    if (saving || blocked || unchanged) return;
    const draft: ExpenseDraft = {
      name: cleanName,
      amount,
      paymentMode,
      categoryId,
      expenseDate: date,
      version: expense?.version,
      split: splitOn ? {
        splitType,
        participants: people.map((userId) => ({ userId, share: parseINRInput(shares[userId] ?? '') })),
      } : null,
    };
    setSaving(true);
    setError('');
    try {
      const saved = expense
        ? await expensesApi.update(expense.id, draft)
        : await expensesApi.create(draft, idempotencyKey.current);
      refreshBudgetAlerts();
      await onSaved(saved, expense ? 'Expense updated.' : 'Expense added.');
    } catch (err) {
      idempotencyKey.current = newKey();
      setError(err instanceof Error ? err.message : 'Unable to save this expense.');
    } finally {
      setSaving(false);
    }
  };

  const seed = (): ExpenseSeed => ({ name, amountText, paymentMode, categoryId, date, splitOn, splitType, friendIds, shares });

  return (
    <BottomSheet visible={visible} onClose={saving ? () => {} : onClose} accessibilityLabel={readOnly ? 'Expense details' : 'Expense form'}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={keyboardOpen ? styles.sheetScrollOpen : { maxHeight: windowHeight * 0.75 }}
        contentContainerStyle={styles.sheet}
      >
        <View style={styles.formTop}>
          <View style={styles.formTitleBlock}>
            <Text style={styles.formTitle}>{readOnly ? 'Expense' : expense ? 'Edit expense' : 'Add expense'}</Text>
            <View style={styles.monthPill}>
              <Ionicons name="calendar-outline" size={14} color={colors.accent} />
              <Text style={styles.monthPillText}>{formatDay(date)}</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={saving} onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={colors.surprise} />
          </Pressable>
        </View>

        {readOnly ? (
          <View style={styles.form}>
            <Text style={styles.sheetSubtitle}>
              {expense.creatorName ? `Only ${expense.creatorName} can change this.` : 'Only the person who added this can change it.'}
              {expense.isSplit ? ` Your share is ${formatINR(expense.userShare)}.` : ''}
            </Text>
            <Text style={styles.rowName}>{expense.name}</Text>
            <Text style={styles.rowMeta}>{modeLabel(expense.paymentMode)} · {formatDay(expense.expenseDate)} · {expense.categoryName}</Text>
            <PrimaryButton title="Open budgets" variant="secondary" onPress={onOpenBudgets} />
          </View>
        ) : (
          <View style={styles.form}>
            <ExpenseAmountField value={amount} onChangeValue={(next) => setAmountText(next > 0 ? formatINRInput(String(next)) : '')} />
            <Field label="Expense name" value={name} onChangeText={setName} maxLength={120} placeholder="Coffee, groceries..." autoCorrect={false} autoCapitalize="sentences" />

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Payment</Text>
              <View style={styles.choiceRow}>
                {MODES.map((mode) => {
                  const selected = paymentMode === mode.id;
                  return (
                    <Pressable key={mode.id} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setPaymentMode(mode.id)} style={[styles.modeChip, selected && styles.modeChipOn]}>
                      <Text style={[styles.modeText, selected && styles.modeTextOn]}>{mode.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Category</Text>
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
                  {categories.map((item) => (
                    <BudgetIconChoice
                      key={item.categoryId}
                      id={item.categoryId}
                      label={item.name}
                      selected={categoryId === item.categoryId}
                      onPress={() => setCategoryId(item.categoryId)}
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
              {categoryError ? <Text style={styles.warn}>{categoryError}</Text> : null}
              {onlyOthers ? (
                <Pressable accessibilityRole="button" onPress={() => onLeaveForBudgets(seed())}>
                  <Text style={styles.link}>Create a budget category</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Date</Text>
              <View style={styles.dateRow}>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => setDate((current) => shiftDay(current, -1))} style={styles.monthBtn}>
                  <Ionicons name="chevron-back" size={18} color={colors.accentDark} />
                </Pressable>
                <Text style={styles.dateLabel}>{formatDay(date)}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next day"
                  disabled={date >= todayIso()}
                  onPress={() => setDate((current) => clampDate(shiftDay(current, 1)))}
                  style={[styles.monthBtn, date >= todayIso() && styles.monthBtnOff]}
                >
                  <Ionicons name="chevron-forward" size={18} color={colors.accentDark} />
                </Pressable>
              </View>
            </View>

            <View style={[styles.repeatCard, splitOn && styles.repeatCardOn]}>
              <View style={styles.repeatIcon}><Ionicons name="people" size={20} color={colors.surprise} /></View>
              <Text style={styles.repeatBody}>Split this expense with friends</Text>
              <Switch
                accessibilityLabel="Split this expense"
                value={splitOn}
                onValueChange={setSplitOn}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={colors.white}
                ios_backgroundColor={colors.border}
              />
            </View>

            {splitOn ? (
              <View style={styles.formField}>
                <View style={styles.choiceRow}>
                  {(['EQUAL', 'EXACT_AMOUNT'] as const).map((type) => {
                    const selected = splitType === type;
                    return (
                      <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setSplitType(type)} style={[styles.modeChip, selected && styles.modeChipOn]}>
                        <Text style={[styles.modeText, selected && styles.modeTextOn]}>{type === 'EQUAL' ? 'Equal' : 'Exact'}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {friends.length === 0 ? (
                  <Text style={styles.rowMeta}>
                    Add an accepted friend before splitting.
                    {onOpenFriends ? ' ' : ''}
                    {onOpenFriends ? <Text style={styles.link} onPress={onOpenFriends}>Open friends</Text> : null}
                  </Text>
                ) : (
                  <View style={styles.friendWrap}>
                    {friends.map((friend) => {
                      const selected = friendIds.includes(friend.id);
                      return (
                        <Pressable
                          key={friend.id}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: selected }}
                          onPress={() => setFriendIds((current) => selected ? current.filter((id) => id !== friend.id) : [...current, friend.id])}
                          style={[styles.friendChip, selected && styles.friendChipOn]}
                        >
                          <Text style={[styles.friendText, selected && styles.friendTextOn]}>{friend.name}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {splitType === 'EQUAL' && people.length >= 2 ? (
                  <Text style={styles.rowMeta}>Your share {formatINR(equalShare(amount, 0, people.length))}</Text>
                ) : null}
                {splitType === 'EXACT_AMOUNT' && people.length >= 2 ? (
                  <View style={styles.form}>
                    {people.map((userId) => {
                      const label = userId === selfId ? 'You' : friends.find((friend) => friend.id === userId)?.name ?? 'Friend';
                      return (
                        <Field
                          key={userId}
                          label={label}
                          value={shares[userId] ?? ''}
                          onChangeText={(text) => setShares((current) => ({ ...current, [userId]: formatINRInput(text) }))}
                          keyboardType="number-pad"
                          placeholder="0"
                        />
                      );
                    })}
                    <Text style={styles.rowMeta}>
                      {exactTotal === amount ? 'Shares match the expense.' : `${formatINR(Math.abs(amount - exactTotal))} ${exactTotal > amount ? 'over' : 'left'}.`}
                    </Text>
                  </View>
                ) : null}
                {splitOn && people.length < 2 ? <Text style={styles.warn}>Choose at least one friend.</Text> : null}
              </View>
            ) : null}

            {error ? <Text style={styles.warn}>{error}</Text> : null}
            <AuthPrimaryButton
              title={expense ? 'Save changes' : 'Save expense'}
              loading={saving}
              disabled={blocked || saving || unchanged}
              onPress={() => void save()}
            />
          </View>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

function DeleteExpenseSheet({
  expense, onClose, onDeleted,
}: {
  expense: ExpenseItem | null;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <BottomSheet visible={expense !== null} onClose={onClose} accessibilityLabel="Delete expense">
      <View style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>Delete {expense?.name}?</Text>
          <Text style={styles.sheetSubtitle}>
            {expense?.isSplit
              ? 'This also removes it for everyone in the split.'
              : 'This removes it from the month and from the matching budget.'}
          </Text>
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
              if (!expense) return;
              setBusy(true);
              void expensesApi.remove(expense.id)
                .then(() => { refreshBudgetAlerts(); onDeleted(); })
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
  monthBtnOff: { opacity: 0.35 },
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
  summary: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.accentDark, borderRadius: radius.xxl, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, ...shadows.card },
  summaryCell: { flex: 1, paddingHorizontal: spacing.xs, justifyContent: 'center', overflow: 'hidden' },
  summaryRule: { width: 1, backgroundColor: colors.heroBorder, marginVertical: spacing.xxs },
  summaryLabel: { ...typography.micro, color: colors.heroTextMuted },
  summaryAmount: { ...typography.captionMedium, fontSize: 15, lineHeight: 20, color: colors.surprise, marginTop: 4 },
  summaryCount: { ...typography.captionMedium, fontSize: 15, lineHeight: 20, color: colors.surprise, marginTop: 4 },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  sectionTitle: { ...typography.h3, color: colors.accentDark },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md },
  rowIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  rowName: { ...typography.rowTitle, color: colors.textPrimary },
  rowMeta: { ...typography.caption, color: colors.textSecondary },
  rowEnd: { alignItems: 'flex-end', gap: 4 },
  rowAmount: { ...typography.captionMedium, color: colors.accentDark },
  splitBadge: { ...typography.micro, color: colors.accentDark, backgroundColor: colors.accentSoft, overflow: 'hidden', borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  endNote: { ...typography.caption, color: colors.textTertiary, textAlign: 'center' },
  error: { ...typography.caption, color: colors.expense },
  warn: { ...typography.caption, color: colors.expense },
  link: { ...typography.captionMedium, color: colors.accentDark },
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
  choiceRow: { flexDirection: 'row', gap: spacing.sm },
  modeChip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.xs },
  modeChipOn: { backgroundColor: colors.accentDark, borderColor: colors.accentDark },
  modeText: { ...typography.micro, color: colors.textSecondary, textAlign: 'center' },
  modeTextOn: { color: colors.white, fontFamily: fontFamilies.bold },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateLabel: { ...typography.h3, color: colors.accentDark },
  repeatCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  repeatCardOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  repeatIcon: { width: 48, height: 48, borderRadius: radius.lg, backgroundColor: colors.accentDark, alignItems: 'center', justifyContent: 'center' },
  repeatBody: { ...authType.caption, color: authColors.textSecondary, flex: 1 },
  friendWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  friendChip: { minHeight: 34, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  friendChipOn: { backgroundColor: colors.accentDark, borderColor: colors.accentDark },
  friendText: { ...typography.micro, color: colors.textSecondary },
  friendTextOn: { color: colors.white, fontFamily: fontFamilies.bold },
  flex: { flex: 1 },
});
