import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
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
import { EmptyState } from '../../components/EmptyState';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { useApp } from '../../context/AppContext';
import type { MainTabParamList } from '../../navigation/MainTabs';
import { expensesApi } from '../../services/api/expensesApi';
import { colors, radius, shadows, spacing, typography } from '../../theme';
import type { ExpenseItem, ExpenseSummary } from '../../types/expenses';
import { triggerLightHaptic } from '../../utils/haptics';
import { DeleteExpenseSheet } from './DeleteExpenseSheet';
import { ExpenseEditorSheet } from './ExpenseEditorSheet';
import { ExpenseRowCard, ExpenseRowSkeleton, ExpensesListSkeleton } from './ExpenseRowCard';
import { ExpenseSummaryCard } from './ExpenseSummaryCard';
import { type ExpenseSeed, groupExpensesByDate, MONTHS, shiftMonth } from './expenseFormat';

const SCROLL_FADE = 36;
const shimmerIn = FadeIn.duration(180).reduceMotion(ReduceMotion.System);
const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const listShift = LinearTransition.duration(240).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

type Props = BottomTabScreenProps<MainTabParamList, 'Add'>;

export function ExpensesScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { showToast } = useApp();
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

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial', minDelayMs = 0) => {
    const generation = ++loadGenerationRef.current;
    const requestedMonth = monthRef.current;
    const requestedYear = yearRef.current;
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial') setLoading(true);
    try {
      const delayPromise = minDelayMs > 0
        ? new Promise<void>((resolve) => setTimeout(resolve, minDelayMs))
        : Promise.resolve();
      const [[nextSummary, page]] = await Promise.all([
        Promise.all([
          expensesApi.summary(requestedMonth, requestedYear),
          expensesApi.list(requestedMonth, requestedYear),
        ]),
        delayPromise,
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
  const openRowId = useSharedValue<string | null>(null);
  const enterDirectionRef = useRef<1 | -1 | 0>(0);

  const applyMonth = useCallback((delta: number) => {
    const next = shiftMonth(monthRef.current, yearRef.current, delta);
    monthRef.current = next.month;
    yearRef.current = next.year;
    loadGenerationRef.current += 1;
    enterDirectionRef.current = delta > 0 ? 1 : -1;
    openRowId.value = null;
    setItems([]);
    setSummary(null);
    setCursor(null);
    setHasMore(false);
    setError('');
    setLoading(true);
    setMonth(next.month);
    setYear(next.year);
  }, [openRowId]);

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

  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));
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
  const fabScale = useSharedValue(1);
  const fabStyle = useAnimatedStyle(() => ({ transform: [{ scale: fabScale.value }] }));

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
  const topFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 20], [0, 1], Extrapolation.CLAMP),
  }));
  const bottomFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollSpan.value - scrollY.value, [0, 20], [0, 1], Extrapolation.CLAMP),
  }));

  const dateGroups = useMemo(() => groupExpensesByDate(items), [items]);
  const showSkeleton = loading && !summary;
  const topCardWidth = Math.max(120, Math.floor((windowWidth - spacing.lg * 2 - spacing.sm) / 2));
  const topCardSize = { width: topCardWidth, height: 106 };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.sm }]}>
      <ScreenStatusBar surface="light" />
      <View style={styles.header}>
        <Text style={styles.title}>Expenses</Text>
      </View>

      <View style={styles.pager} onLayout={(event) => { pageWidth.value = event.nativeEvent.layout.width; }}>
          <View style={styles.topRow}>
            {showSkeleton || summary ? (
              <View style={[styles.summaryHalf, topCardSize]}>
                <ExpenseSummaryCard summary={summary} />
              </View>
            ) : null}

            <View style={[styles.monthBar, topCardSize]}>
              <View style={styles.monthLabelWrap}>
                <Animated.Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  style={[styles.monthLabel, labelStyle]}
                >
                  {MONTHS[month - 1]} {year}
                </Animated.Text>
              </View>
              <View style={styles.monthArrowsRow}>
                <Animated.View style={prevBtnStyle}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                    hitSlop={6}
                    onPress={() => runOnUI(finishSlide)(-1)}
                    style={styles.monthBtn}
                  >
                    <Ionicons name="chevron-back" size={18} color={colors.accentDark} />
                  </Pressable>
                </Animated.View>
                <Animated.View style={nextBtnStyle}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                    hitSlop={6}
                    onPress={() => runOnUI(finishSlide)(1)}
                    style={styles.monthBtn}
                  >
                    <Ionicons name="chevron-forward" size={18} color={colors.accentDark} />
                  </Pressable>
                </Animated.View>
              </View>
            </View>
          </View>

          <Animated.View style={[styles.page, pageStyle]}>
            <Animated.ScrollView
              contentContainerStyle={[styles.content, styles.contentWithFab]}
              keyboardShouldPersistTaps="handled"
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load('refresh')} tintColor={colors.accent} />}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={onPageScroll}
            >
              {!loading && !summary && error ? (
                <Animated.View entering={contentIn}>
                  <EmptyState
                    icon="cloud-offline-outline"
                    title="Couldn't load expenses"
                    description={error}
                    ctaLabel="Try again"
                    onCtaPress={() => void load('initial')}
                  />
                </Animated.View>
              ) : showSkeleton || summary ? (
                <View style={styles.stack}>
                  {loading && items.length === 0 ? (
                    <Animated.View key="expenses-shimmer" entering={shimmerIn}>
                      <ExpensesListSkeleton />
                    </Animated.View>
                  ) : (
                    <Animated.View
                      key={`expenses-${month}-${year}`}
                      entering={contentIn}
                      layout={listShift}
                      style={styles.stack}
                    >
                      {error && items.length > 0 ? (
                        <Pressable accessibilityRole="button" onPress={() => void load('initial')}>
                          <Text style={styles.error}>{error} Tap to try again.</Text>
                        </Pressable>
                      ) : null}

                      {items.length === 0 ? (
                        <EmptyState
                          icon="receipt-outline"
                          title="No expenses this month"
                          description="Add one and it will use the icon from your budget."
                        />
                      ) : (
                        dateGroups.map((group) => (
                          <View key={group.date} style={styles.dateGroup}>
                            <Text style={styles.dateHeading}>{group.label}</Text>
                            <View style={styles.groupRows}>
                              {group.items.map((item, idx) => (
                                <ExpenseRowCard
                                  key={item.id}
                                  item={item}
                                  index={idx}
                                  openRowId={openRowId}
                                  onOpen={() => setEditor(item)}
                                  onEdit={() => setEditor(item)}
                                  onDelete={() => {
                                    if (item.canDelete) setPendingDelete(item);
                                  }}
                                />
                              ))}
                            </View>
                          </View>
                        ))
                      )}

                      {loadingMore ? <ExpenseRowSkeleton /> : null}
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

      <Animated.View style={[styles.fabWrap, fabStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add expense"
          onPressIn={() => {
            fabScale.value = withSpring(0.92, { damping: 18, stiffness: 320, reduceMotion: ReduceMotion.System });
          }}
          onPressOut={() => {
            fabScale.value = withSpring(1, { damping: 16, stiffness: 280, reduceMotion: ReduceMotion.System });
          }}
          onPress={() => {
            triggerLightHaptic();
            openRowId.value = null;
            setResume(null);
            setEditor('new');
          }}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        >
          <Ionicons name="add" size={28} color={colors.textInverse} />
        </Pressable>
      </Animated.View>

      <ExpenseEditorSheet
        visible={editor !== null}
        expense={editor && editor !== 'new' ? editor : null}
        month={month}
        year={year}
        resume={editor === 'new' ? resume : null}
        onClose={() => {
          setEditor(null);
          setResume(null);
        }}
        onOpenBudgets={() => {
          setEditor(null);
          navigation.navigate('Budgets');
        }}
        onLeaveForBudgets={(seed) => {
          setResume(seed);
          setEditor(null);
          navigation.navigate('Budgets');
        }}
        onSaved={async (saved, message) => {
          const [savedYear, savedMonth] = saved.expenseDate.split('-').map(Number);
          const moved = savedYear !== year || savedMonth !== month;
          setEditor(null);
          setResume(null);
          showToast('success', moved ? `${message} It is in ${MONTHS[savedMonth - 1]} ${savedYear}.` : message);
          void load('silent', 260);
        }}
      />

      <DeleteExpenseSheet
        expense={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={() => {
          const removed = pendingDelete;
          if (removed) {
            setItems((current) => current.filter((item) => item.id !== removed.id));
            setSummary((current) => (current ? {
              ...current,
              total: Math.max(0, current.total - removed.userShare),
              count: Math.max(0, current.count - 1),
            } : current));
          }
          setPendingDelete(null);
          showToast('success', removed?.isSplit ? 'Expense deleted for everyone in the split.' : 'Expense deleted.');
          void load('silent');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg },
  title: { ...typography.display, color: colors.accentDark },
  fabWrap: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.md,
    zIndex: 5,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.button,
  },
  fabPressed: { opacity: 0.9 },
  pager: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  monthBar: {
    flexDirection: 'column',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  summaryHalf: {
    overflow: 'visible',
  },
  monthArrowsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  monthBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  monthLabelWrap: { width: '100%', alignItems: 'center', overflow: 'hidden' },
  monthLabel: { ...typography.bodySemibold, color: colors.accentDark, textAlign: 'center' },
  page: { flex: 1 },
  scrollFade: { position: 'absolute', left: 0, right: 0, height: SCROLL_FADE, zIndex: 2 },
  scrollFadeTop: { top: 0 },
  scrollFadeBottom: { bottom: 0 },
  scrollFadeFill: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  contentWithFab: { paddingBottom: 92 },
  stack: { gap: spacing.md },
  dateGroup: { gap: spacing.xs },
  dateHeading: { ...typography.captionMedium, color: colors.textSecondary, paddingLeft: 2 },
  groupRows: { gap: spacing.sm },
  error: { ...typography.caption, color: colors.expense },
});
