import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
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
import { EmptyState } from '../../components/EmptyState';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { useApp } from '../../context/AppContext';
import type { SplitStackParamList } from '../../navigation/SplitStack';
import { splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, radius, shadows, spacing, textInputTypography, typography } from '../../theme';
import type { SplitBalancesSummary, SplitGroupRecord } from '../../types/splits';
import { SplitsListSkeleton } from './SplitExpenseRowCard';
import { SplitGroupSheet } from './SplitGroupSheet';
import { formatMinorToInr } from './splitFormat';

type Props = NativeStackScreenProps<SplitStackParamList, 'SplitGroups'>;

const contentIn = FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

export function SplitGroupsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { profile, friends, prefetchFriends, refreshSplitBalances, showToast } = useApp();
  const currentUserId = profile?.id ?? null;

  const [groups, setGroups] = useState<SplitGroupRecord[]>([]);
  const [balances, setBalances] = useState<SplitBalancesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const hasLoadedRef = useRef(false);

  const loadGroups = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial' && !hasLoadedRef.current) setLoading(true);
    try {
      const [groupList, balanceRes] = await Promise.all([
        splitsApi.listGroups(),
        splitsApi.getBalances(),
      ]);
      setGroups(groupList);
      setBalances(balanceRes);
      setError('');
      hasLoadedRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load groups.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadRef = useRef(loadGroups);
  loadRef.current = loadGroups;

  useFocusEffect(
    useCallback(() => {
      prefetchFriends();
      void loadRef.current(hasLoadedRef.current ? 'silent' : 'initial');
    }, [prefetchFriends]),
  );

  const groupBalanceById = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of balances?.groups ?? []) map.set(g.groupId, g.netMinor);
    return map;
  }, [balances?.groups]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, query]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}>
      <ScreenStatusBar surface="light" />

      <View style={styles.headerWrap}>
        <ScreenHeader
          tone="light"
          title="Groups"
          onBack={() => navigation.goBack()}
          backAccessibilityLabel="Back to Splits"
          rightElement={(
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create group"
              onPress={() => setCreateOpen(true)}
              style={styles.headerAddBtn}
            >
              <Ionicons name="add" size={22} color={colors.white} />
            </Pressable>
          )}
        />
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search groups"
            placeholderTextColor={colors.textTertiary}
            keyboardType="ascii-capable"
            style={styles.searchInput}
          />
          {query ? (
            <Pressable accessibilityRole="button" onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadGroups('refresh')}
            tintColor={colors.accent}
          />
        )}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 20) + spacing.lg }]}
      >
        {loading && groups.length === 0 ? (
          <SplitsListSkeleton />
        ) : error && groups.length === 0 ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="Couldn't load groups"
            description={error}
            ctaLabel="Try again"
            onCtaPress={() => void loadGroups('initial')}
          />
        ) : filteredGroups.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={query ? 'No matching groups' : 'No groups yet'}
            description={
              query
                ? 'Try searching a different group name.'
                : 'Bundle friends for trips, flatmates, or recurring expenses.'
            }
            ctaLabel={query ? 'Clear search' : 'Add Group'}
            onCtaPress={() => {
              if (query) setQuery('');
              else setCreateOpen(true);
            }}
          />
        ) : (
          <Animated.View entering={contentIn} style={styles.cardWrap}>
            <View style={styles.groupedCard}>
              {filteredGroups.map((group, idx) => {
                const netMinor = groupBalanceById.get(group.id) ?? 0;
                const isOwed = netMinor > 0;
                const isOwe = netMinor < 0;
                return (
                  <View key={group.id}>
                    {idx > 0 ? <View style={styles.rowRule} /> : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('GroupDetail', { groupId: group.id, initialGroup: group })}
                      style={({ pressed }) => [styles.groupRow, pressed && styles.pressed]}
                    >
                      <View style={styles.groupIconBox}>
                        <Ionicons name="people-outline" size={20} color={colors.accentDark} />
                      </View>
                      <View style={styles.groupBody}>
                        <Text style={styles.groupTitle} numberOfLines={1}>{group.name}</Text>
                        <Text style={styles.groupSub}>
                          {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
                        </Text>
                      </View>
                      <View style={[
                        styles.balancePill,
                        isOwed && styles.pillOwed,
                        isOwe && styles.pillOwe,
                      ]}>
                        <Text style={[
                          styles.balancePillText,
                          isOwed && styles.pillTextOwed,
                          isOwe && styles.pillTextOwe,
                        ]}>
                          {netMinor === 0
                            ? 'Settled'
                            : isOwed
                              ? `+${formatMinorToInr(netMinor)}`
                              : `-${formatMinorToInr(Math.abs(netMinor))}`}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setCreateOpen(true)}
              style={({ pressed }) => [styles.addGroupPillBtn, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={18} color={colors.accentDark} />
              <Text style={styles.addGroupPillText}>Add Group</Text>
            </Pressable>
          </Animated.View>
        )}
      </ScrollView>

      <SplitGroupSheet
        visible={createOpen}
        group={null}
        currentUserId={currentUserId}
        friends={friends}
        onClose={() => setCreateOpen(false)}
        onSaved={async (message, savedGroup) => {
          setCreateOpen(false);
          showToast('success', message);
          await Promise.all([loadGroups('silent'), refreshSplitBalances()]);
          if (savedGroup) {
            navigation.navigate('GroupDetail', { groupId: savedGroup.id, initialGroup: savedGroup });
          }
        }}
        onSplitInGroup={(groupId) => navigation.navigate('CreateSplit', { groupId })}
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
  headerAddBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.button,
  },
  searchWrap: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    height: 46,
  },
  searchInput: {
    flex: 1,
    ...textInputTypography(typography.body),
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.md,
  },
  cardWrap: {
    gap: spacing.lg,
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
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  pressed: {
    opacity: 0.88,
  },
  groupIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  groupTitle: {
    ...typography.rowTitle,
    color: colors.textPrimary,
  },
  groupSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  balancePill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.toneNeutralBg,
  },
  pillOwed: {
    backgroundColor: colors.toneEmeraldBg,
  },
  pillOwe: {
    backgroundColor: colors.toneRoseBg,
  },
  balancePillText: {
    ...typography.micro,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
    color: colors.toneNeutralFg,
  },
  pillTextOwed: {
    color: colors.toneEmeraldFg,
  },
  pillTextOwe: {
    color: colors.toneRoseFg,
  },
  addGroupPillBtn: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.xl,
    minHeight: 46,
    ...shadows.soft,
  },
  addGroupPillText: {
    ...typography.bodySemibold,
    color: colors.accentDark,
  },
});
