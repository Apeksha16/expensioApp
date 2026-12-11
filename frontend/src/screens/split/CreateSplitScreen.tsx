import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated as RNAnimated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  LinearTransition,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { Badge } from '../../components/Badge';
import { BottomSheet } from '../../components/BottomSheet';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useApp } from '../../context/AppContext';
import type { SplitStackParamList } from '../../navigation/SplitStack';
import { createIdempotencyKey, splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, radius, shadows, spacing, textInputTypography, typography } from '../../theme';
import type { SplitGroupRecord, SplitMethodWire } from '../../types/splits';
import { formatINRInput, parseINRInput } from '../../utils/format';
import { triggerLightHaptic } from '../../utils/haptics';
import { BudgetIconChoice } from '../budgets/BudgetIconChoice';
import {
  buildSplitShareInputs,
  clampSplitDate,
  computeEqualSharesMinor,
  computePercentageSharesMinor,
  computeWeightedSharesMinor,
  formatMinorToInr,
  formatSplitDay,
  parseSplitIsoDate,
  SPLIT_CATEGORIES,
  SPLIT_METHODS,
  splitIsoDate,
  todaySplitIso,
} from './splitFormat';

type Props = NativeStackScreenProps<SplitStackParamList, 'CreateSplit'>;

const ICON_FADE = 24;
const amountShift = LinearTransition.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
const cursorIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const cursorOut = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const digitIn = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const digitOut = FadeOut.duration(120).reduceMotion(ReduceMotion.System);

function SplitAmountStage({
  rupeesValue,
  onChangeRupees,
}: {
  rupeesValue: number;
  onChangeRupees: (next: number) => void;
}) {
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const cursorOpacity = useRef(new RNAnimated.Value(0)).current;
  const display = rupeesValue > 0 ? formatINRInput(String(rupeesValue)) : '';

  useEffect(() => {
    if (!focused) {
      cursorOpacity.setValue(0);
      return;
    }
    cursorOpacity.setValue(1);
    const anim = RNAnimated.loop(
      RNAnimated.sequence([
        RNAnimated.delay(450),
        RNAnimated.timing(cursorOpacity, { toValue: 0, duration: 350, useNativeDriver: true }),
        RNAnimated.timing(cursorOpacity, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [cursorOpacity, focused]);

  return (
    <Animated.View layout={amountShift} style={styles.amountField}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Total bill amount"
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
          onChangeText={(text) => onChangeRupees(parseINRInput(text))}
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
    </Animated.View>
  );
}

export function CreateSplitScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { profile, profileState, friends, prefetchFriends, refreshSplitBalances, showToast } = useApp();
  const myUserId = profile?.id ?? null;
  const editingExpenseId = route.params?.expenseId ?? null;
  const initialGroupId = route.params?.groupId ?? null;

  const [initializing, setInitializing] = useState(Boolean(editingExpenseId));
  const [groups, setGroups] = useState<SplitGroupRecord[]>([]);
  const [groupId, setGroupId] = useState<string | null>(initialGroupId);
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);

  const [amountRupees, setAmountRupees] = useState(0);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [expenseDate, setExpenseDate] = useState(() => todaySplitIso());
  const [note, setNote] = useState('');
  const [payerId, setPayerId] = useState<string | null>(myUserId);
  const [method, setMethod] = useState<SplitMethodWire>('EQUAL');
  const [version, setVersion] = useState<number | null>(null);

  const [exactTexts, setExactTexts] = useState<Record<string, string>>({});
  const [percentTexts, setPercentTexts] = useState<Record<string, string>>({});
  const [weights, setWeights] = useState<Record<string, number>>({});

  const [pickerSheet, setPickerSheet] = useState<'none' | 'friends' | 'payer' | 'group' | 'date'>('none');
  const [draftDate, setDraftDate] = useState(() => new Date());
  const [friendSearch, setFriendSearch] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);
  const idempotencyKeyRef = useRef(createIdempotencyKey('split_exp'));

  useEffect(() => {
    prefetchFriends();
    let cancelled = false;
    void splitsApi.listGroups()
      .then((list) => {
        if (!cancelled) {
          setGroups(list);
          if (initialGroupId && !editingExpenseId) {
            const matched = list.find((g) => g.id === initialGroupId);
            if (matched && myUserId) {
              setSelectedFriendIds(
                matched.members.map((m) => m.participantId).filter((id) => id !== myUserId),
              );
            }
          }
        }
      })
      .catch(() => {});

    if (editingExpenseId) {
      setInitializing(true);
      void splitsApi.getExpense(editingExpenseId)
        .then((exp) => {
          if (cancelled) return;
          setTitle(exp.title);
          setAmountRupees(Math.round(exp.totalMinor / 100));
          setCategoryId((exp.category || 'others').toLowerCase());
          setExpenseDate(exp.expenseDate || todaySplitIso());
          setNote(exp.note || '');
          setGroupId(exp.groupId);
          setPayerId(exp.payerParticipantId);
          setMethod(exp.splitMethod);
          setVersion(exp.version);
          const selfId = myUserId ?? exp.creatorUserId;
          setSelectedFriendIds(
            exp.shares.map((s) => s.participantId).filter((id) => id !== selfId),
          );
          const nextExact: Record<string, string> = {};
          const nextPct: Record<string, string> = {};
          const nextWeights: Record<string, number> = {};
          for (const share of exp.shares) {
            nextExact[share.participantId] = String(share.shareMinor / 100);
            if (share.percentageBps != null) nextPct[share.participantId] = String(share.percentageBps / 100);
            if (share.weight != null) nextWeights[share.participantId] = share.weight;
          }
          setExactTexts(nextExact);
          setPercentTexts(nextPct);
          setWeights(nextWeights);
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load split.');
        })
        .finally(() => {
          if (!cancelled) setInitializing(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [editingExpenseId, initialGroupId, myUserId, prefetchFriends]);

  useEffect(() => {
    if (!payerId && myUserId) setPayerId(myUserId);
  }, [myUserId, payerId]);

  const iconScrollX = useSharedValue(0);
  const iconScrollSpan = useSharedValue(0);
  const onIconScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      iconScrollX.value = event.contentOffset.x;
      iconScrollSpan.value = event.contentSize.width - event.layoutMeasurement.width;
    },
  });
  const iconFadeLeftStyle = useAnimatedStyle(() => ({
    opacity: interpolate(iconScrollX.value, [0, 12], [0, 1], Extrapolation.CLAMP),
  }));
  const iconFadeRightStyle = useAnimatedStyle(() => ({
    opacity: interpolate(iconScrollSpan.value - iconScrollX.value, [0, 12], [0, 1], Extrapolation.CLAMP),
  }));

  const participantIds = useMemo(() => {
    const base = myUserId ? [myUserId] : [];
    const seen = new Set(base);
    for (const id of selectedFriendIds) {
      if (!seen.has(id)) {
        seen.add(id);
        base.push(id);
      }
    }
    return base;
  }, [myUserId, selectedFriendIds]);

  const activeGroup = useMemo(
    () => (groupId ? groups.find((g) => g.id === groupId) ?? null : null),
    [groupId, groups],
  );

  const participantMeta = useMemo(() => {
    const map = new Map<string, { name: string; avatarId: string | null; isGuest: boolean }>();
    if (myUserId) map.set(myUserId, { name: 'You', avatarId: profileState.avatarId ?? null, isGuest: false });
    for (const f of friends) {
      map.set(f.id, { name: f.name, avatarId: f.avatarId ?? null, isGuest: Boolean(f.isGuest) });
    }
    if (activeGroup) {
      for (const m of activeGroup.members) {
        if (!map.has(m.participantId)) {
          map.set(m.participantId, { name: m.displayName, avatarId: null, isGuest: m.isGuest });
        }
      }
    }
    return map;
  }, [activeGroup, friends, myUserId, profileState.avatarId]);

  const filteredFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    const base = activeGroup
      ? friends.filter((f) => activeGroup.members.some((m) => m.participantId === f.id))
      : friends;
    if (!q) return base;
    return base.filter((f) => f.name.toLowerCase().includes(q));
  }, [activeGroup, friendSearch, friends]);

  const totalMinor = Math.round(amountRupees * 100);

  const previewSharesMinor = useMemo(() => {
    if (method === 'EQUAL') {
      return computeEqualSharesMinor(participantIds, totalMinor);
    }
    if (method === 'EXACT_AMOUNT') {
      return participantIds.map((id) => {
        const parsed = Number.parseFloat(exactTexts[id] || '0');
        return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
      });
    }
    if (method === 'PERCENTAGE') {
      const bpsList = participantIds.map((id) => {
        const parsed = Number.parseFloat(percentTexts[id] || '0');
        return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
      });
      return computePercentageSharesMinor(bpsList, totalMinor).sharesMinor;
    }
    const weightList = participantIds.map((id) => Math.max(1, weights[id] ?? 1));
    return computeWeightedSharesMinor(weightList, totalMinor);
  }, [exactTexts, method, participantIds, percentTexts, totalMinor, weights]);

  const exactSumMinor = useMemo(
    () => participantIds.reduce((sum, id) => {
      const parsed = Number.parseFloat(exactTexts[id] || '0');
      return sum + (Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0);
    }, 0),
    [exactTexts, participantIds],
  );

  const percentTotal = useMemo(
    () => participantIds.reduce((sum, id) => {
      const parsed = Number.parseFloat(percentTexts[id] || '0');
      return sum + (Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0);
    }, 0),
    [participantIds, percentTexts],
  );

  const openDatePicker = () => {
    const current = parseSplitIsoDate(expenseDate);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        maximumDate: new Date(),
        onChange: (_event, picked) => {
          if (picked) setExpenseDate(clampSplitDate(splitIsoDate(picked)));
        },
      });
      return;
    }
    setDraftDate(current);
    setPickerSheet('date');
  };

  const toggleFriend = (id: string) => {
    triggerLightHaptic();
    setSelectedFriendIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      if (exists && payerId === id) setPayerId(myUserId);
      return next;
    });
    if (error) setError('');
  };

  const handleMethodChange = (nextMethod: SplitMethodWire) => {
    triggerLightHaptic();
    if (nextMethod === 'EXACT_AMOUNT' && participantIds.length > 0 && Object.keys(exactTexts).length === 0) {
      const eq = computeEqualSharesMinor(participantIds, totalMinor);
      const init: Record<string, string> = {};
      participantIds.forEach((id, idx) => {
        init[id] = eq[idx] > 0 ? String(eq[idx] / 100) : '';
      });
      setExactTexts(init);
    }
    if (nextMethod === 'PERCENTAGE' && participantIds.length > 0 && Object.keys(percentTexts).length === 0) {
      const n = participantIds.length;
      const base = Math.floor(100 / n);
      let rem = 100 - base * n;
      const init: Record<string, string> = {};
      participantIds.forEach((id) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        init[id] = String(base + extra);
      });
      setPercentTexts(init);
    }
    setMethod(nextMethod);
    if (error) setError('');
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    if (totalMinor <= 0) {
      setError('Enter an amount greater than ₹0.');
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Enter a title for this split.');
      return;
    }
    if (selectedFriendIds.length === 0) {
      setError('Choose at least one friend or guest to split with.');
      return;
    }
    if (method === 'EXACT_AMOUNT' && exactSumMinor !== totalMinor) {
      setError(`Exact shares (${formatMinorToInr(exactSumMinor)}) must equal ${formatMinorToInr(totalMinor)}.`);
      return;
    }
    if (method === 'PERCENTAGE' && percentTotal !== 10_000) {
      setError(`Percentages (${(percentTotal / 100).toFixed(0)}%) must add up to 100%.`);
      return;
    }

    const exactMinorById: Record<string, number> = {};
    const percentById: Record<string, number> = {};
    for (const id of participantIds) {
      const e = Number.parseFloat(exactTexts[id] || '0');
      exactMinorById[id] = Number.isFinite(e) && e >= 0 ? Math.round(e * 100) : 0;
      const p = Number.parseFloat(percentTexts[id] || '0');
      percentById[id] = Number.isFinite(p) && p >= 0 ? p : 0;
    }

    const shares = buildSplitShareInputs(method, participantIds, totalMinor, {
      exactMinorById,
      percentById,
      weightById: weights,
    });

    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const saved = editingExpenseId
        ? await splitsApi.updateExpense(editingExpenseId, {
            payerParticipantId: payerId ?? myUserId,
            title: trimmedTitle,
            totalMinor,
            splitMethod: method,
            expenseDate,
            category: categoryId,
            note: note.trim() || null,
            shares,
            version,
          })
        : await splitsApi.createExpense(
            {
              groupId,
              payerParticipantId: payerId ?? myUserId,
              title: trimmedTitle,
              totalMinor,
              splitMethod: method,
              expenseDate,
              category: categoryId,
              note: note.trim() || null,
              shares,
            },
            idempotencyKeyRef.current,
          );
      await refreshSplitBalances();
      showToast('success', editingExpenseId ? 'Split updated.' : 'Split saved.');
      navigation.replace('SplitDetail', { splitId: saved.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save split.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const todayDisplay = formatSplitDay(expenseDate);
  const resolvedPayerId = payerId ?? myUserId;
  const payerName = resolvedPayerId && resolvedPayerId === myUserId
    ? 'You'
    : (resolvedPayerId ? participantMeta.get(resolvedPayerId)?.name : null) ?? 'You';

  const splitWithSummary = selectedFriendIds.length === 0
    ? 'Select friends'
    : activeGroup && selectedFriendIds.length === Math.max(0, activeGroup.members.length - 1)
      ? `All ${activeGroup.members.length} members`
      : `You + ${selectedFriendIds.length} ${selectedFriendIds.length === 1 ? 'person' : 'people'}`;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenStatusBar surface="light" />
      <View style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}>
        <View style={styles.headerWrap}>
          <ScreenHeader
            tone="light"
            title={editingExpenseId ? 'Edit split' : activeGroup ? 'Add Group Expense' : 'New split'}
            onBack={() => navigation.goBack()}
            backAccessibilityLabel="Back"
          />
          {activeGroup ? (
            <View style={styles.groupContextPill}>
              <Ionicons name="people-outline" size={13} color={colors.accentDark} />
              <Text style={styles.groupContextText}>{activeGroup.name}</Text>
            </View>
          ) : null}
        </View>

        {initializing ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scroll}
          >
            <SplitAmountStage
              rupeesValue={amountRupees}
              onChangeRupees={(next) => {
                setAmountRupees(next);
                if (error) setError('');
              }}
            />

            <View style={styles.card}>
              <View style={styles.rowField}>
                <View style={styles.rowIconLabel}>
                  <Ionicons name="create-outline" size={18} color={colors.textSecondary} />
                  <Text style={styles.rowLabel}>Title</Text>
                </View>
                <TextInput
                  value={title}
                  onChangeText={(text) => {
                    setTitle(text);
                    if (error) setError('');
                  }}
                  placeholder="Dinner, hotel, cab"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="ascii-capable"
                  maxLength={120}
                  style={styles.rowTextInput}
                />
              </View>

              <View style={styles.rowRule} />

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (participantIds.length <= 1) {
                    setFriendSearch('');
                    setPickerSheet('friends');
                    return;
                  }
                  setPickerSheet('payer');
                }}
                style={styles.rowField}
              >
                <View style={styles.rowIconLabel}>
                  <Ionicons name="person-outline" size={18} color={colors.textSecondary} />
                  <Text style={styles.rowLabel}>Paid by</Text>
                </View>
                <View style={styles.rowValueRight}>
                  <Text style={styles.rowValueLink} numberOfLines={1}>{payerName}</Text>
                  <Ionicons name="chevron-down" size={16} color={colors.textTertiary} />
                </View>
              </Pressable>

              <View style={styles.rowRule} />

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setFriendSearch('');
                  setPickerSheet('friends');
                }}
                style={styles.rowField}
              >
                <View style={styles.rowIconLabel}>
                  <Ionicons name="people-outline" size={18} color={colors.textSecondary} />
                  <Text style={styles.rowLabel}>Split with</Text>
                </View>
                <View style={styles.rowValueRight}>
                  <Text
                    style={[
                      styles.rowValueLink,
                      selectedFriendIds.length === 0 && styles.placeholderLink,
                    ]}
                    numberOfLines={1}
                  >
                    {splitWithSummary}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.textTertiary} />
                </View>
              </Pressable>

              <View style={styles.rowRule} />

              <Pressable accessibilityRole="button" onPress={openDatePicker} style={styles.rowField}>
                <View style={styles.rowIconLabel}>
                  <Ionicons name="calendar-outline" size={18} color={colors.textSecondary} />
                  <Text style={styles.rowLabel}>Date</Text>
                </View>
                <View style={styles.rowValueRight}>
                  <Text style={styles.rowValueLink}>{todayDisplay}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </View>
              </Pressable>

              {!editingExpenseId && groups.length > 0 && !initialGroupId ? (
                <>
                  <View style={styles.rowRule} />
                  <Pressable accessibilityRole="button" onPress={() => setPickerSheet('group')} style={styles.rowField}>
                    <View style={styles.rowIconLabel}>
                      <Ionicons name="albums-outline" size={18} color={colors.textSecondary} />
                      <Text style={styles.rowLabel}>Group</Text>
                    </View>
                    <View style={styles.rowValueRight}>
                      <Text style={styles.rowValueLink} numberOfLines={1}>
                        {activeGroup ? activeGroup.name : 'Direct split'}
                      </Text>
                      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                    </View>
                  </Pressable>
                </>
              ) : null}
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>Category</Text>
              <View style={styles.iconScroller}>
                <Animated.ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  scrollEventThrottle={16}
                  onScroll={onIconScroll}
                  contentContainerStyle={styles.iconRow}
                >
                  {SPLIT_CATEGORIES.map((cat) => (
                    <BudgetIconChoice
                      key={cat.id}
                      id={cat.id}
                      label={cat.label}
                      selected={categoryId === cat.id}
                      onPress={() => setCategoryId(cat.id)}
                    />
                  ))}
                </Animated.ScrollView>
                <Animated.View pointerEvents="none" style={[styles.iconFade, styles.iconFadeLeft, iconFadeLeftStyle]}>
                  <LinearGradient colors={[colors.background, colors.backgroundTransparent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.flex} />
                </Animated.View>
                <Animated.View pointerEvents="none" style={[styles.iconFade, styles.iconFadeRight, iconFadeRightStyle]}>
                  <LinearGradient colors={[colors.backgroundTransparent, colors.background]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.flex} />
                </Animated.View>
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardTopRow}>
                <Text style={styles.cardTitle}>Split type</Text>
                {method === 'EXACT_AMOUNT' ? (
                  <Text style={[styles.balanceHint, exactSumMinor === totalMinor ? styles.hintGood : styles.hintWarn]}>
                    {exactSumMinor === totalMinor
                      ? 'Matched'
                      : exactSumMinor < totalMinor
                        ? `${formatMinorToInr(totalMinor - exactSumMinor)} left`
                        : `${formatMinorToInr(exactSumMinor - totalMinor)} over`}
                  </Text>
                ) : method === 'PERCENTAGE' ? (
                  <Text style={[styles.balanceHint, percentTotal === 10_000 ? styles.hintGood : styles.hintWarn]}>
                    {percentTotal === 10_000 ? '100%' : `${(percentTotal / 100).toFixed(0)}% / 100%`}
                  </Text>
                ) : null}
              </View>

              <SegmentedControl
                options={SPLIT_METHODS}
                value={method}
                onChange={handleMethodChange}
              />

              <View style={styles.sharesList}>
                {participantIds.map((id, idx) => {
                  const meta = participantMeta.get(id);
                  const displayName = id === myUserId ? 'You' : meta?.name ?? 'Friend';
                  const computedMinor = previewSharesMinor[idx] ?? 0;
                  const weight = weights[id] ?? 1;

                  return (
                    <View key={id}>
                      {idx > 0 ? <View style={styles.rowRule} /> : null}
                      <View style={styles.shareRow}>
                        <Avatar
                          id={id}
                          name={displayName}
                          presetId={meta?.avatarId ?? null}
                          size={34}
                          isGuest={meta?.isGuest}
                        />
                        <View style={styles.shareNameCol}>
                          <Text style={styles.shareName} numberOfLines={1}>{displayName}</Text>
                          {method === 'PERCENTAGE' || method === 'SHARES' ? (
                            <Text style={styles.shareSub}>{formatMinorToInr(computedMinor)}</Text>
                          ) : null}
                        </View>

                        {method === 'EQUAL' ? (
                          <Text style={styles.shareAmount}>{formatMinorToInr(computedMinor)}</Text>
                        ) : null}

                        {method === 'EXACT_AMOUNT' ? (
                          <View style={styles.inlineInputBox}>
                            <Text style={styles.inlinePrefix}>₹</Text>
                            <TextInput
                              value={exactTexts[id] ?? ''}
                              onChangeText={(text) => {
                                setExactTexts((prev) => ({ ...prev, [id]: text.replace(/[^0-9.]/g, '') }));
                                if (error) setError('');
                              }}
                              placeholder="0"
                              placeholderTextColor={colors.textTertiary}
                              keyboardType="decimal-pad"
                              style={styles.inlineInput}
                            />
                          </View>
                        ) : null}

                        {method === 'PERCENTAGE' ? (
                          <View style={styles.inlineInputBox}>
                            <TextInput
                              value={percentTexts[id] ?? ''}
                              onChangeText={(text) => {
                                setPercentTexts((prev) => ({ ...prev, [id]: text.replace(/[^0-9.]/g, '') }));
                                if (error) setError('');
                              }}
                              placeholder="0"
                              placeholderTextColor={colors.textTertiary}
                              keyboardType="decimal-pad"
                              style={styles.inlineInput}
                            />
                            <Text style={styles.inlineSuffix}>%</Text>
                          </View>
                        ) : null}

                        {method === 'SHARES' ? (
                          <View style={styles.stepperRow}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Decrease shares for ${displayName}`}
                              onPress={() => setWeights((prev) => ({ ...prev, [id]: Math.max(1, (prev[id] ?? 1) - 1) }))}
                              style={styles.stepBtn}
                            >
                              <Ionicons name="remove" size={16} color={colors.accentDark} />
                            </Pressable>
                            <Text style={styles.stepText}>{weight}x</Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Increase shares for ${displayName}`}
                              onPress={() => setWeights((prev) => ({ ...prev, [id]: (prev[id] ?? 1) + 1 }))}
                              style={styles.stepBtn}
                            >
                              <Ionicons name="add" size={16} color={colors.accentDark} />
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.noteHeader}>
                <Text style={styles.rowLabel}>Note (optional)</Text>
                <Text style={styles.charCounter}>{note.length}/500</Text>
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Hotel stay, cab fare, or bill details"
                placeholderTextColor={colors.textTertiary}
                keyboardType="ascii-capable"
                multiline
                maxLength={500}
                style={styles.noteInput}
              />
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </ScrollView>
        )}

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <PrimaryButton
            title={saving ? 'Saving...' : editingExpenseId ? 'Save changes' : 'Add Expense'}
            loading={saving}
            disabled={saving || initializing}
            onPress={() => void handleSave()}
          />
        </View>
      </View>

      <BottomSheet
        visible={pickerSheet === 'payer'}
        onClose={() => setPickerSheet('none')}
        overlay
        accessibilityLabel="Select who paid"
      >
        <View style={styles.sheet}>
          <View style={styles.sheetTop}>
            <Text style={styles.sheetTitle}>Paid by</Text>
            <Pressable accessibilityRole="button" onPress={() => setPickerSheet('none')} style={styles.sheetClose}>
              <Ionicons name="close" size={19} color={colors.white} />
            </Pressable>
          </View>
          <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false}>
            {participantIds.map((id) => {
              const meta = participantMeta.get(id);
              const label = id === myUserId ? 'You' : meta?.name ?? 'Friend';
              const selected = resolvedPayerId === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    triggerLightHaptic();
                    setPayerId(id);
                    setPickerSheet('none');
                  }}
                  style={[styles.pickerRow, selected && styles.pickerRowActive]}
                >
                  <Avatar
                    id={id}
                    name={label}
                    presetId={meta?.avatarId ?? null}
                    size={36}
                    isGuest={meta?.isGuest}
                  />
                  <Text style={styles.pickerName} numberOfLines={1}>{label}</Text>
                  {selected ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </BottomSheet>

      <BottomSheet
        visible={pickerSheet === 'friends'}
        onClose={() => setPickerSheet('none')}
        overlay
        accessibilityLabel="Select friends to split with"
      >
        <View style={styles.sheet}>
          <View style={styles.sheetTop}>
            <Text style={styles.sheetTitle}>Split with</Text>
            <Pressable accessibilityRole="button" onPress={() => setPickerSheet('none')} style={styles.sheetClose}>
              <Ionicons name="checkmark" size={19} color={colors.white} />
            </Pressable>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={17} color={colors.textTertiary} />
            <TextInput
              value={friendSearch}
              onChangeText={setFriendSearch}
              placeholder="Search friends or guests"
              placeholderTextColor={colors.textTertiary}
              keyboardType="ascii-capable"
              style={styles.searchInput}
            />
          </View>

          <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {filteredFriends.length === 0 ? (
              <View style={styles.emptyFriends}>
                <Text style={styles.emptyFriendsText}>
                  {friends.length === 0
                    ? 'Add a friend or guest in Friends first.'
                    : 'No matching friends.'}
                </Text>
                {friends.length === 0 ? (
                  <PrimaryButton
                    title="Open Friends"
                    variant="secondary"
                    onPress={() => {
                      setPickerSheet('none');
                      navigation.navigate('Friends');
                    }}
                  />
                ) : null}
              </View>
            ) : (
              filteredFriends.map((friend) => {
                const checked = selectedFriendIds.includes(friend.id);
                return (
                  <Pressable
                    key={friend.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    onPress={() => toggleFriend(friend.id)}
                    style={[styles.pickerRow, checked && styles.pickerRowActive]}
                  >
                    <Avatar
                      id={friend.id}
                      name={friend.name}
                      presetId={friend.avatarId}
                      size={36}
                      isGuest={friend.isGuest}
                    />
                    <Text style={styles.pickerName} numberOfLines={1}>{friend.name}</Text>
                    {friend.isGuest ? <Badge label="Guest" variant="neutral" /> : null}
                    <View style={[styles.checkBox, checked && styles.checkBoxActive]}>
                      {checked ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </BottomSheet>

      <BottomSheet
        visible={pickerSheet === 'group'}
        onClose={() => setPickerSheet('none')}
        overlay
        accessibilityLabel="Select group"
      >
        <View style={styles.sheet}>
          <View style={styles.sheetTop}>
            <Text style={styles.sheetTitle}>Choose group</Text>
            <Pressable accessibilityRole="button" onPress={() => setPickerSheet('none')} style={styles.sheetClose}>
              <Ionicons name="close" size={19} color={colors.white} />
            </Pressable>
          </View>
          <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setGroupId(null);
                setPickerSheet('none');
              }}
              style={[styles.pickerRow, groupId === null && styles.pickerRowActive]}
            >
              <Text style={styles.pickerName}>Direct split (no group)</Text>
              {groupId === null ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
            </Pressable>
            {groups.map((grp) => {
              const selected = grp.id === groupId;
              return (
                <Pressable
                  key={grp.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setGroupId(grp.id);
                    if (myUserId) {
                      setSelectedFriendIds(
                        grp.members.map((m) => m.participantId).filter((id) => id !== myUserId),
                      );
                    }
                    setPickerSheet('none');
                  }}
                  style={[styles.pickerRow, selected && styles.pickerRowActive]}
                >
                  <View style={styles.groupPickerCopy}>
                    <Text style={styles.pickerName}>{grp.name}</Text>
                    <Text style={styles.groupPickerSub}>{grp.members.length} members</Text>
                  </View>
                  {selected ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </BottomSheet>

      <BottomSheet
        visible={pickerSheet === 'date'}
        onClose={() => setPickerSheet('none')}
        overlay
        accessibilityLabel="Select split date"
      >
        <View style={styles.dateDrawer}>
          <View style={styles.dateDrawerHeader}>
            <Pressable accessibilityRole="button" onPress={() => setPickerSheet('none')} style={styles.dateBtn}>
              <Text style={styles.dateCancelText}>Cancel</Text>
            </Pressable>
            <Text style={styles.dateTitle}>Select date</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setExpenseDate(clampSplitDate(splitIsoDate(draftDate)));
                setPickerSheet('none');
              }}
              style={[styles.dateBtn, styles.dateDoneBtn]}
            >
              <Text style={styles.dateDoneText}>Done</Text>
            </Pressable>
          </View>
          <View style={styles.dateWheelWrap}>
            <DateTimePicker
              value={draftDate}
              mode="date"
              display="spinner"
              maximumDate={new Date()}
              themeVariant="light"
              onChange={(_event, picked) => {
                if (picked) setDraftDate(picked);
              }}
            />
          </View>
        </View>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerWrap: {
    paddingHorizontal: spacing.lg,
    gap: 4,
  },
  groupContextPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
  },
  groupContextText: {
    ...typography.micro,
    fontFamily: fontFamilies.semibold,
    color: colors.accentDark,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  amountField: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  amountStage: {
    position: 'relative',
    minHeight: 48,
    minWidth: 160,
    justifyContent: 'center',
    alignItems: 'center',
  },
  amountCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 46,
  },
  amountCurrency: {
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -1,
    fontFamily: fontFamilies.extrabold,
    color: colors.accentDark,
  },
  amountFigure: {
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -1,
    fontFamily: fontFamilies.extrabold,
  },
  amountFigureValue: { color: colors.accentDark },
  amountFigurePlaceholder: { color: '#B7B2A6' },
  amountCursor: {
    width: 2.5,
    height: 30,
    borderRadius: 1,
    backgroundColor: colors.accentDark,
    marginLeft: 2,
  },
  amountHiddenInput: {
    ...StyleSheet.absoluteFill,
    color: 'transparent',
    fontSize: 36,
    fontFamily: fontFamilies.extrabold,
    paddingVertical: 0,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadows.soft,
  },
  rowField: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
    gap: spacing.sm,
  },
  rowIconLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    width: 96,
  },
  rowLabel: {
    ...typography.captionMedium,
    color: colors.textSecondary,
  },
  rowTextInput: {
    flex: 1,
    ...textInputTypography(typography.bodyMedium),
    color: colors.textPrimary,
    textAlign: 'right',
    paddingVertical: 4,
  },
  rowValueRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  rowValueLink: {
    ...typography.bodyMedium,
    color: colors.accentDark,
  },
  placeholderLink: {
    color: colors.textTertiary,
  },
  rowRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderLight,
  },
  sectionBlock: {
    gap: spacing.xs,
  },
  sectionLabel: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
    paddingLeft: 2,
  },
  iconScroller: { position: 'relative' },
  iconRow: { gap: 12, paddingRight: spacing.sm, paddingVertical: spacing.xxs },
  iconFade: { position: 'absolute', top: 0, bottom: 0, width: ICON_FADE, zIndex: 2 },
  iconFadeLeft: { left: 0 },
  iconFadeRight: { right: 0 },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitle: {
    ...typography.rowTitle,
    color: colors.accentDark,
  },
  balanceHint: {
    ...typography.micro,
    fontFamily: fontFamilies.semibold,
  },
  hintGood: { color: colors.income },
  hintWarn: { color: colors.expense },
  sharesList: {
    marginTop: spacing.xs,
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: 48,
  },
  shareNameCol: {
    flex: 1,
    minWidth: 0,
  },
  shareName: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  shareSub: {
    ...typography.micro,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  shareAmount: {
    ...typography.bodySemibold,
    fontVariant: ['tabular-nums'],
    color: colors.accentDark,
  },
  inlineInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    height: 38,
    minWidth: 88,
  },
  inlinePrefix: {
    ...typography.captionMedium,
    color: colors.textSecondary,
    marginRight: 2,
  },
  inlineSuffix: {
    ...typography.captionMedium,
    color: colors.textSecondary,
    marginLeft: 2,
  },
  inlineInput: {
    flex: 1,
    ...textInputTypography(typography.bodyMedium),
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
    textAlign: 'right',
    paddingVertical: 0,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    ...typography.bodySemibold,
    fontVariant: ['tabular-nums'],
    color: colors.accentDark,
    minWidth: 28,
    textAlign: 'center',
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  charCounter: {
    ...typography.micro,
    color: colors.textTertiary,
  },
  noteInput: {
    ...textInputTypography(typography.body),
    color: colors.textPrimary,
    minHeight: 44,
    paddingVertical: 2,
  },
  errorText: {
    ...typography.caption,
    color: colors.expense,
    paddingHorizontal: 4,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderLight,
  },
  sheet: {
    gap: spacing.md,
    maxHeight: 460,
  },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    ...typography.h2,
    color: colors.accentDark,
  },
  sheetClose: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    height: 44,
  },
  searchInput: {
    flex: 1,
    ...textInputTypography(typography.body),
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  sheetList: {
    maxHeight: 320,
  },
  emptyFriends: {
    paddingVertical: spacing.lg,
    gap: spacing.md,
    alignItems: 'center',
  },
  emptyFriendsText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    marginBottom: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pickerRowActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  pickerName: {
    flex: 1,
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  groupPickerCopy: {
    flex: 1,
    gap: 2,
  },
  groupPickerSub: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkBoxActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  dateDrawer: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  dateDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  dateWheelWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  dateTitle: { ...typography.rowTitle, color: colors.accentDark },
  dateBtn: { minHeight: 36, minWidth: 64, justifyContent: 'center', alignItems: 'center', borderRadius: radius.full },
  dateDoneBtn: { backgroundColor: colors.accentSoft, paddingHorizontal: spacing.md },
  dateCancelText: { ...typography.bodyMedium, color: colors.textSecondary },
  dateDoneText: { ...typography.captionMedium, fontFamily: fontFamilies.bold, color: colors.accentDark },
});
