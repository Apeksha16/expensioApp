import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Picker } from '@react-native-picker/picker';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Animated as RNAnimated,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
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
  SlideInDown,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authColors, authType, fontFamilies } from '../../auth/tokens';
import { BottomSheet } from '../../components/BottomSheet';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import { budgetsApi } from '../../services/api/budgetsApi';
import { expensesApi } from '../../services/api/expensesApi';
import { ExpensesApiError } from '../../services/api/expensesErrors';
import { refreshBudgetAlerts } from '../../services/budgetAlertRefresh';
import { colors, radius, shadows, spacing, textInputTypography, typography } from '../../theme';
import type { BudgetItem } from '../../types/budgets';
import type { ExpenseCategory, ExpenseDraft, ExpenseItem, PaymentMode } from '../../types/expenses';
import { formatINR, formatINRInput, parseINRInput } from '../../utils/format';
import { triggerLightHaptic } from '../../utils/haptics';
import { budgetIconName } from '../budgets/budgetIcons';
import {
  clampDate,
  defaultDate,
  type ExpenseSeed,
  formatDay,
  isoDate,
  modeIcon,
  modeLabel,
  newIdempotencyKey,
  parseIsoDate,
  PAYMENT_MODES,
  todayIso,
} from './expenseFormat';

const ICON_FADE = 28;
const PAYMENT_MENU_WIDTH = 212;
const PAYMENT_MENU_HEIGHT = 142;
const amountShift = LinearTransition.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const amountErrorIn = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);
const amountErrorOut = FadeOut.duration(160).reduceMotion(ReduceMotion.System);
const cursorIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const cursorOut = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const digitIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const digitOut = FadeOut.duration(120).reduceMotion(ReduceMotion.System);
const overlayIn = FadeIn.duration(180).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const drawerIn = SlideInDown.duration(240).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const menuIn = FadeIn.duration(140).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

function isBeforeCurrentMonth(month: number, year: number): boolean {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year < currentYear || (year === currentYear && month < currentMonth);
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
    <Animated.View layout={amountShift} style={styles.amountField}>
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

function QuickCategoryTile({
  id,
  label,
  selected,
  compactRow,
  onPress,
}: {
  id: string;
  label: string;
  selected: boolean;
  compactRow: boolean;
  onPress: () => void;
}) {
  const fill = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    fill.value = withTiming(selected ? 1 : 0, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    });
  }, [fill, selected]);

  const highlightStyle = useAnimatedStyle(() => ({
    opacity: fill.value,
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={() => {
        triggerLightHaptic();
        onPress();
      }}
      style={[styles.categoryItem, compactRow && styles.categoryItemFlex]}
    >
      <View style={styles.categoryTile}>
        <Animated.View pointerEvents="none" style={[styles.categoryTileFill, highlightStyle]} />
        <Ionicons
          name={budgetIconName(id)}
          size={24}
          color={selected ? colors.accentDark : colors.accent}
        />
      </View>
      <Text style={[styles.categoryLabel, selected && styles.categoryLabelOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function CategoryRowSkeleton() {
  return (
    <ShimmerGroup style={styles.categorySkeletonRow}>
      {[0, 1, 2, 3].map((slot) => (
        <View key={slot} style={styles.categorySkeletonItem}>
          <ShimmerBone width={56} height={56} borderRadius={18} />
          <ShimmerBone width={44} height={11} borderRadius={radius.xs} />
        </View>
      ))}
    </ShimmerGroup>
  );
}

export function ExpenseEditorSheet({
  visible,
  expense,
  month,
  year,
  resume,
  onClose,
  onLeaveForBudgets,
  onOpenBudgets,
  onSaved,
}: {
  visible: boolean;
  expense: ExpenseItem | null;
  month: number;
  year: number;
  resume: ExpenseSeed | null;
  onClose: () => void;
  onLeaveForBudgets: (seed: ExpenseSeed) => void;
  onOpenBudgets: () => void;
  onSaved: (saved: ExpenseItem, message: string) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardState((state) => state.height > 0);
  const nameInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const paymentRowRef = useRef<React.ElementRef<typeof View>>(null);
  const androidPickerRef = useRef<Picker<PaymentMode>>(null);
  const [name, setName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [categoryId, setCategoryId] = useState('others');
  const [date, setDate] = useState(todayIso());
  const [pendingDate, setPendingDate] = useState(todayIso());
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [categoryError, setCategoryError] = useState('');
  const [iosDatePickerOpen, setIosDatePickerOpen] = useState(false);
  const [paymentMenuAnchor, setPaymentMenuAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const idempotencyKey = useRef(newIdempotencyKey());
  const recurringTemplatesRef = useRef<Record<string, BudgetItem>>({});

  useEffect(() => {
    if (!visible) return;
    idempotencyKey.current = newIdempotencyKey();
    setIosDatePickerOpen(false);
    setPaymentMenuAnchor(null);
    if (expense) {
      const nextDate = clampDate(expense.expenseDate || todayIso());
      setName(expense.name);
      setAmountText(formatINRInput(String(Math.round(expense.amount))));
      setPaymentMode(expense.paymentMode);
      setCategoryId(expense.categoryId);
      setDate(nextDate);
      setPendingDate(nextDate);
    } else if (resume) {
      const nextDate = clampDate(resume.date);
      setName(resume.name);
      setAmountText(resume.amountText);
      setPaymentMode(resume.paymentMode);
      setCategoryId(resume.categoryId);
      setDate(nextDate);
      setPendingDate(nextDate);
    } else {
      const nextDate = defaultDate(month, year);
      setName('');
      setAmountText('');
      setPaymentMode('CASH');
      setCategoryId('others');
      setDate(nextDate);
      setPendingDate(nextDate);
    }
    setError('');
  }, [expense, month, resume, visible, year]);

  const dateMonth = Number(date.slice(5, 7));
  const dateYear = Number(date.slice(0, 4));
  const isPrevMonth = Boolean(dateYear && dateMonth && isBeforeCurrentMonth(dateMonth, dateYear));

  useEffect(() => {
    if (!visible || !dateYear || !dateMonth) return;
    let cancelled = false;
    setCategoryError('');

    const loadCategories = async () => {
      if (!isPrevMonth) {
        const rows = await expensesApi.categories(dateMonth, dateYear);
        if (cancelled) return;
        const next = rows.length > 0
          ? rows
          : [{ categoryId: 'others', name: 'Others', iconId: 'others', systemManaged: true }];
        setCategories(next);
        setCategoriesLoaded(true);
        setCategoryId((current) => (
          next.some((item) => item.categoryId === current)
            ? current
            : (next.find((item) => !item.systemManaged)?.categoryId ?? next[0].categoryId)
        ));
        return;
      }

      const now = new Date();
      const nowMonth = now.getMonth() + 1;
      const nowYear = now.getFullYear();

      const [backendCats, currentMonthBudgets, targetMonthBudgets] = await Promise.all([
        expensesApi.categories(dateMonth, dateYear),
        budgetsApi.getMonth(nowMonth, nowYear).catch(() => null),
        budgetsApi.getMonth(dateMonth, dateYear).catch(() => null),
      ]);
      if (cancelled) return;

      const templateByCategory: Record<string, BudgetItem> = {};
      const recurringCategories: ExpenseCategory[] = [];
      const seen = new Set<string>();

      const addBudgetAsRecurring = (b: BudgetItem) => {
        if (!b.carryForward) return;
        const key = b.categoryId.toLowerCase();
        if (!templateByCategory[key]) {
          templateByCategory[key] = b;
        }
        if (seen.has(key)) return;
        seen.add(key);
        recurringCategories.push({
          categoryId: b.categoryId,
          name: b.name,
          iconId: b.iconId,
          systemManaged: false,
        });
      };

      targetMonthBudgets?.budgets.forEach(addBudgetAsRecurring);
      currentMonthBudgets?.budgets.forEach(addBudgetAsRecurring);

      // If updated backend returned recurring categories directly without client-fetched templates, honor them.
      for (const cat of backendCats) {
        if (cat.systemManaged) continue;
        const key = cat.categoryId.toLowerCase();
        if (seen.has(key)) continue;
        if (targetMonthBudgets && targetMonthBudgets.budgets.some((b) => b.categoryId.toLowerCase() === key && !b.carryForward)) {
          continue;
        }
        seen.add(key);
        recurringCategories.push(cat);
      }

      recurringTemplatesRef.current = templateByCategory;
      setCategories(recurringCategories);
      setCategoriesLoaded(true);
      setCategoryId((current) => (
        recurringCategories.some((item) => item.categoryId === current)
          ? current
          : (recurringCategories[0]?.categoryId ?? '')
      ));
    };

    void loadCategories().catch((err: unknown) => {
      if (cancelled) return;
      setCategoriesLoaded(true);
      setCategoryError(err instanceof Error ? err.message : 'Unable to load categories.');
    });

    return () => { cancelled = true; };
  }, [dateMonth, dateYear, isPrevMonth, visible]);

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

  const today = todayIso();
  const amount = parseINRInput(amountText);
  const cleanName = name.trim().replace(/\s+/g, ' ');
  const onlyOthers = !isPrevMonth && categories.length > 0 && categories.every((item) => item.systemManaged);
  const noPrevRecurring = isPrevMonth && categoriesLoaded && categories.length === 0;
  const readOnly = expense != null && !expense.canEdit;
  const blocked = readOnly || cleanName.length === 0 || cleanName.length > 120 || amount <= 0 || !categoryId || date > today;
  const unchanged = expense != null
    && cleanName === expense.name.trim().replace(/\s+/g, ' ')
    && amount === Math.round(expense.amount)
    && paymentMode === expense.paymentMode
    && categoryId === expense.categoryId
    && date === expense.expenseDate;

  const openNativeDatePicker = () => {
    Keyboard.dismiss();
    setPaymentMenuAnchor(null);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: parseIsoDate(date),
        mode: 'date',
        maximumDate: new Date(),
        onValueChange: (_event, selected) => {
          if (selected) {
            setDate(clampDate(isoDate(selected)));
          }
        },
      });
      return;
    }
    setPendingDate(date);
    setIosDatePickerOpen(true);
  };

  const openNativePaymentDropdown = () => {
    Keyboard.dismiss();
    setIosDatePickerOpen(false);
    if (Platform.OS === 'ios') {
      const options = [
        ...PAYMENT_MODES.map((item) => (item.key === paymentMode ? `✓ ${item.label}` : item.label)),
        'Cancel',
      ];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: 'Payment mode',
          options,
          cancelButtonIndex: PAYMENT_MODES.length,
          tintColor: colors.accentDark,
          userInterfaceStyle: 'light',
        },
        (buttonIndex) => {
          const picked = PAYMENT_MODES[buttonIndex];
          if (picked) {
            triggerLightHaptic();
            setPaymentMode(picked.key);
          }
        },
      );
      return;
    }
    if (Platform.OS === 'android') {
      androidPickerRef.current?.focus();
      return;
    }
    if (paymentRowRef.current?.measureInWindow) {
      paymentRowRef.current.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          setPaymentMenuAnchor({ x, y, width, height });
        } else {
          setPaymentMenuAnchor({
            x: spacing.lg,
            y: Math.round(windowHeight * 0.56),
            width: windowWidth - spacing.lg * 2,
            height: 50,
          });
        }
      });
      return;
    }
    setPaymentMenuAnchor({
      x: spacing.lg,
      y: Math.round(windowHeight * 0.56),
      width: windowWidth - spacing.lg * 2,
      height: 50,
    });
  };

  const save = async () => {
    if (saving || blocked || unchanged) return;
    const draft: ExpenseDraft = {
      name: cleanName,
      amount,
      paymentMode,
      categoryId,
      expenseDate: date,
      version: expense?.version,
      split: expense?.isSplit
        ? {
            splitType: 'EXACT_AMOUNT',
            participants: expense.participants.map((person) => ({
              userId: person.userId,
              share: person.share,
            })),
          }
        : null,
    };
    setSaving(true);
    setError('');
    try {
      const submitExpense = () => (
        expense
          ? expensesApi.update(expense.id, draft)
          : expensesApi.create(draft, idempotencyKey.current)
      );

      let saved: ExpenseItem;
      try {
        saved = await submitExpense();
      } catch (firstErr) {
        const template = isPrevMonth
          ? recurringTemplatesRef.current[categoryId.toLowerCase()]
          : undefined;
        if (
          firstErr instanceof ExpensesApiError
          && firstErr.code === 'INVALID_CATEGORY'
          && template
        ) {
          await budgetsApi.create({
            name: template.name,
            categoryId: template.categoryId,
            iconId: template.iconId,
            amount: template.allocated,
            source: template.source,
            month: dateMonth,
            year: dateYear,
            carryForward: true,
          });
          saved = await submitExpense();
        } else {
          throw firstErr;
        }
      }

      refreshBudgetAlerts();
      await onSaved(saved, expense ? 'Expense updated.' : 'Expense added.');
    } catch (err) {
      idempotencyKey.current = newIdempotencyKey();
      setError(err instanceof Error ? err.message : 'Unable to save this expense.');
    } finally {
      setSaving(false);
    }
  };

  const seed = (): ExpenseSeed => ({
    name,
    amountText,
    paymentMode,
    categoryId,
    date,
  });

  const compactCategories = categories.length <= 4;

  const paymentMenuPosition = paymentMenuAnchor
    ? (() => {
        const spaceBelow = windowHeight - insets.bottom - (paymentMenuAnchor.y + paymentMenuAnchor.height);
        const top = spaceBelow >= PAYMENT_MENU_HEIGHT + 16
          ? paymentMenuAnchor.y + paymentMenuAnchor.height + 6
          : Math.max(insets.top + spacing.sm, paymentMenuAnchor.y - PAYMENT_MENU_HEIGHT - 6);
        const left = Math.max(
          spacing.md,
          Math.min(
            paymentMenuAnchor.x + paymentMenuAnchor.width - PAYMENT_MENU_WIDTH,
            windowWidth - PAYMENT_MENU_WIDTH - spacing.md,
          ),
        );
        return { top, left };
      })()
    : null;

  const modalOverlay = (
    <>
      {iosDatePickerOpen && Platform.OS === 'ios' ? (
        <View style={styles.dateDrawerWrap}>
          <Animated.View entering={overlayIn} style={styles.dateDrawerBackdrop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel date selection"
              onPress={() => setIosDatePickerOpen(false)}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <Animated.View
            entering={drawerIn}
            style={[styles.dateDrawerCard, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
          >
            <View style={styles.dateDrawerHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                onPress={() => setIosDatePickerOpen(false)}
                style={({ pressed }) => [styles.dateHeaderBtn, pressed && styles.pressed]}
              >
                <Text style={styles.dateCancelText}>Cancel</Text>
              </Pressable>
              <Text style={styles.dateDrawerTitle}>Select date</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Done"
                onPress={() => {
                  triggerLightHaptic();
                  setDate(pendingDate);
                  setIosDatePickerOpen(false);
                }}
                style={({ pressed }) => [styles.dateDoneBtn, pressed && styles.pressed]}
              >
                <Text style={styles.dateDoneText}>Done</Text>
              </Pressable>
            </View>
            <View style={styles.dateDrawerDivider} />
            <View style={styles.iosWheelWrap}>
              <DateTimePicker
                value={parseIsoDate(pendingDate)}
                mode="date"
                display="spinner"
                maximumDate={new Date()}
                textColor={colors.accentDark}
                accentColor={colors.accent}
                themeVariant="light"
                style={styles.iosWheelPicker}
                onValueChange={(_event, selected) => {
                  if (selected) {
                    setPendingDate(clampDate(isoDate(selected)));
                  }
                }}
              />
            </View>
          </Animated.View>
        </View>
      ) : null}

      {paymentMenuPosition && Platform.OS === 'web' ? (
        <View style={styles.menuOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close payment menu"
            onPress={() => setPaymentMenuAnchor(null)}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            entering={menuIn}
            style={[styles.paymentMenuCard, paymentMenuPosition]}
          >
            {PAYMENT_MODES.map((item, idx) => {
              const active = item.key === paymentMode;
              return (
                <React.Fragment key={item.key}>
                  {idx > 0 ? <View style={styles.paymentMenuDivider} /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      triggerLightHaptic();
                      setPaymentMode(item.key);
                      setPaymentMenuAnchor(null);
                    }}
                    style={({ pressed }) => [
                      styles.paymentMenuItem,
                      active && styles.paymentMenuItemActive,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <Ionicons
                      name={modeIcon(item.key)}
                      size={18}
                      color={active ? colors.accent : colors.textSecondary}
                    />
                    <Text style={[styles.paymentMenuLabel, active && styles.paymentMenuLabelActive]}>
                      {item.label}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
                  </Pressable>
                </React.Fragment>
              );
            })}
          </Animated.View>
        </View>
      ) : null}
    </>
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={saving ? () => {} : onClose}
      accessibilityLabel={readOnly ? 'Expense details' : 'Expense form'}
      overlay={modalOverlay}
    >
      <View style={[styles.sheetContainer, keyboardOpen && styles.sheetContainerOpen]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={keyboardOpen ? styles.sheetScrollOpen : { maxHeight: windowHeight * 0.78 }}
          contentContainerStyle={[styles.sheet, keyboardOpen && styles.sheetOpen]}
        >
          <View style={styles.formTop}>
            <Text style={styles.formTitle}>
              {readOnly ? 'Expense details' : expense ? 'Edit expense' : 'Add expense'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              disabled={saving}
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={colors.surprise} />
            </Pressable>
          </View>

          {readOnly ? (
            <View style={[styles.form, keyboardOpen && styles.formOpen]}>
              <View style={styles.readOnlyCard}>
                <Text style={styles.readOnlyTitle}>{expense.name}</Text>
                <Text style={styles.readOnlyAmount}>
                  {formatINR(expense.isSplit ? expense.userShare : expense.amount)}
                </Text>
                {expense.isSplit ? (
                  <Text style={styles.readOnlySub}>
                    Your share of {formatINR(expense.amount)} total
                  </Text>
                ) : null}
                <Text style={styles.readOnlyMeta}>
                  {modeLabel(expense.paymentMode)} · {formatDay(expense.expenseDate)} · {expense.categoryName}
                </Text>
              </View>
              <Text style={styles.sheetSubtitle}>
                {expense.creatorName
                  ? `Only ${expense.creatorName} can edit or delete this split expense.`
                  : 'Only the person who added this split expense can edit it.'}
              </Text>
              <PrimaryButton title="Open budgets" variant="secondary" onPress={onOpenBudgets} />
            </View>
          ) : (
            <View style={[styles.form, keyboardOpen && styles.formOpen]}>
              <ExpenseAmountField
                value={amount}
                onChangeValue={(next) => setAmountText(next > 0 ? formatINRInput(String(next)) : '')}
              />

              <View style={styles.categoryWrap}>
                {!categoriesLoaded && categories.length === 0 ? (
                  <CategoryRowSkeleton />
                ) : noPrevRecurring ? (
                  <View style={styles.emptyPrevCategories}>
                    <Text style={styles.emptyPrevTitle}>No recurring budgets for past months</Text>
                    <Pressable accessibilityRole="button" onPress={() => onLeaveForBudgets(seed())}>
                      <Text style={styles.link}>Set up a recurring budget</Text>
                    </Pressable>
                  </View>
                ) : compactCategories ? (
                  <View style={styles.categoryRowSpread}>
                    {categories.map((item) => (
                      <QuickCategoryTile
                        key={item.categoryId}
                        id={item.iconId || item.categoryId}
                        label={item.name}
                        selected={categoryId === item.categoryId}
                        compactRow
                        onPress={() => setCategoryId(item.categoryId)}
                      />
                    ))}
                  </View>
                ) : (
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
                        <QuickCategoryTile
                          key={item.categoryId}
                          id={item.iconId || item.categoryId}
                          label={item.name}
                          selected={categoryId === item.categoryId}
                          compactRow={false}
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
                )}
                {categoryError ? <Text style={styles.warn}>{categoryError}</Text> : null}
                {onlyOthers ? (
                  <Pressable accessibilityRole="button" onPress={() => onLeaveForBudgets(seed())} style={styles.linkBtn}>
                    <Ionicons name="add-circle-outline" size={16} color={colors.accent} />
                    <Text style={styles.link}>Create a budget category</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.rowsCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Date: ${formatDay(date)}`}
                  onPress={openNativeDatePicker}
                  style={({ pressed }) => [styles.listRow, pressed && styles.rowPressed]}
                >
                  <Ionicons name="calendar-outline" size={20} color={colors.accentDark} />
                  <Text style={styles.rowLabel}>Date</Text>
                  <View style={styles.rowRight}>
                    <Text style={styles.rowValueAccent}>{formatDay(date)}</Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                  </View>
                </Pressable>

                <View style={styles.rowDivider} />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Expense note or name"
                  onPress={() => nameInputRef.current?.focus()}
                  style={styles.listRow}
                >
                  <Ionicons name="document-text-outline" size={20} color={colors.accentDark} />
                  <Text style={styles.rowLabel}>Note</Text>
                  <TextInput
                    ref={nameInputRef}
                    value={name}
                    onChangeText={setName}
                    maxLength={120}
                    placeholder="Coffee, groceries..."
                    placeholderTextColor={colors.textSecondary}
                    keyboardType={Platform.OS === 'ios' ? 'ascii-capable' : 'default'}
                    autoCorrect={false}
                    autoCapitalize="sentences"
                    returnKeyType="done"
                    textAlign="right"
                    style={styles.noteInput}
                  />
                </Pressable>

                <View style={styles.rowDivider} />

                <View ref={paymentRowRef} collapsable={false}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Payment: ${modeLabel(paymentMode)}`}
                    onPress={openNativePaymentDropdown}
                    style={({ pressed }) => [styles.listRow, pressed && styles.rowPressed]}
                  >
                    <Ionicons name="card-outline" size={20} color={colors.accentDark} />
                    <Text style={styles.rowLabel}>Payment</Text>
                    <View style={styles.rowRight}>
                      <Text style={styles.rowValueAccent}>{modeLabel(paymentMode)}</Text>
                      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                    </View>
                    {Platform.OS === 'android' ? (
                      <View style={styles.hiddenPickerWrap}>
                        <Picker
                          ref={androidPickerRef}
                          mode="dropdown"
                          selectedValue={paymentMode}
                          style={styles.androidHiddenPicker}
                          onFocus={() => Keyboard.dismiss()}
                          onValueChange={(nextValue) => {
                            triggerLightHaptic();
                            setPaymentMode(nextValue);
                          }}
                        >
                          {PAYMENT_MODES.map((item) => (
                            <Picker.Item key={item.key} label={item.label} value={item.key} />
                          ))}
                        </Picker>
                      </View>
                    ) : null}
                  </Pressable>
                </View>
              </View>

              {error ? <Text style={styles.warn}>{error}</Text> : null}

              <PrimaryButton
                title={expense ? 'Save changes' : 'Add Expense'}
                variant="primary"
                loading={saving}
                disabled={blocked || saving || unchanged}
                onPress={() => void save()}
              />
            </View>
          )}
        </ScrollView>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetContainer: { position: 'relative', flexShrink: 1, minHeight: 0 },
  sheetContainerOpen: { flex: 1 },
  sheet: { gap: spacing.md, paddingBottom: spacing.sm },
  sheetOpen: { gap: spacing.sm },
  sheetScrollOpen: { flex: 1 },
  formTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  formTitle: { ...typography.h1, color: colors.accentDark, flex: 1 },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.78 },
  form: { gap: spacing.md },
  formOpen: { gap: spacing.sm },
  amountField: { alignItems: 'center' },
  amountStage: { position: 'relative', minHeight: 52, width: '100%', justifyContent: 'center', alignItems: 'center' },
  amountCluster: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 52 },
  amountCurrency: { fontSize: 40, lineHeight: 48, letterSpacing: -1.1, fontFamily: fontFamilies.extrabold, color: authColors.deepGreen },
  amountFigure: { fontSize: 40, lineHeight: 48, letterSpacing: -1.1, fontFamily: fontFamilies.extrabold },
  amountFigureValue: { color: authColors.deepGreen },
  amountFigurePlaceholder: { color: '#B7B2A6' },
  amountCursor: { width: 2.5, height: 34, borderRadius: 1, backgroundColor: authColors.deepGreen, marginLeft: 2 },
  amountHiddenInput: { ...StyleSheet.absoluteFill, color: 'transparent', fontSize: 40, fontFamily: fontFamilies.extrabold, paddingVertical: 0, textAlign: 'center' },
  amountError: { ...authType.caption, color: authColors.error },
  categoryWrap: { minHeight: 82, justifyContent: 'center', gap: spacing.xs },
  categoryRowSpread: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.xs },
  categoryItem: { width: 68, alignItems: 'center', gap: 6 },
  categoryItemFlex: { flex: 1, maxWidth: 82 },
  categoryTile: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  categoryTileFill: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.toneLimeBg,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.accentMuted,
  },
  categoryLabel: { ...typography.micro, color: colors.textSecondary, textAlign: 'center' },
  categoryLabelOn: { color: colors.accentDark, fontFamily: fontFamilies.bold },
  categorySkeletonRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xs },
  categorySkeletonItem: { flex: 1, alignItems: 'center', gap: 6 },
  emptyPrevCategories: {
    minHeight: 78,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
  },
  emptyPrevTitle: { ...typography.captionMedium, color: colors.textSecondary, textAlign: 'center' },
  iconScroller: { position: 'relative' },
  iconRow: { gap: 12, paddingRight: spacing.sm },
  iconFade: { position: 'absolute', top: 0, bottom: 0, width: ICON_FADE, zIndex: 2 },
  iconFadeLeft: { left: 0 },
  iconFadeRight: { right: 0 },
  iconFadeFill: { flex: 1 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 2 },
  link: { ...typography.captionMedium, color: colors.accent },
  rowsCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    paddingHorizontal: spacing.md,
  },
  listRow: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowPressed: { opacity: 0.72 },
  rowLabel: { ...typography.bodyMedium, color: colors.textPrimary },
  rowRight: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  rowValueAccent: { ...typography.bodyMedium, color: colors.accent, fontFamily: fontFamilies.semibold },
  noteInput: {
    flex: 1,
    ...textInputTypography(typography.bodyMedium),
    color: colors.textPrimary,
    paddingVertical: 6,
  },
  rowDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  hiddenPickerWrap: {
    ...StyleSheet.absoluteFill,
    opacity: 0.01,
  },
  androidHiddenPicker: {
    width: '100%',
    height: '100%',
  },
  dateDrawerWrap: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    zIndex: 30,
  },
  dateDrawerBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(12, 61, 44, 0.32)',
  },
  dateDrawerCard: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: spacing.xs,
    ...shadows.card,
  },
  dateDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  dateHeaderBtn: {
    minHeight: 36,
    paddingHorizontal: spacing.xs,
    justifyContent: 'center',
  },
  dateCancelText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  dateDrawerTitle: {
    ...typography.bodyMedium,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
  },
  dateDoneBtn: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDoneText: {
    ...typography.captionMedium,
    color: colors.accent,
    fontFamily: fontFamilies.bold,
  },
  dateDrawerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  iosWheelWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  iosWheelPicker: {
    alignSelf: 'center',
    height: 216,
  },
  menuOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 30,
  },
  paymentMenuCard: {
    position: 'absolute',
    width: PAYMENT_MENU_WIDTH,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.card,
  },
  paymentMenuItem: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  paymentMenuItemActive: {
    backgroundColor: colors.accentSoft,
  },
  paymentMenuLabel: {
    flex: 1,
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  paymentMenuLabelActive: {
    color: colors.accentDark,
    fontFamily: fontFamilies.semibold,
  },
  paymentMenuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  warn: { ...typography.caption, color: colors.expense },
  readOnlyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  readOnlyTitle: { ...typography.h3, color: colors.textPrimary },
  readOnlyAmount: { ...typography.title, color: colors.accentDark, fontVariant: ['tabular-nums'] },
  readOnlySub: { ...typography.captionMedium, color: colors.accent },
  readOnlyMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  sheetSubtitle: { ...typography.body, color: colors.textSecondary },
});
