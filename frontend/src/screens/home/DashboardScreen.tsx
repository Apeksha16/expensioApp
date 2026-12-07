import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { NotificationBell } from '../../components/NotificationBell';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { TransactionItem } from '../../components/TransactionItem';
import { FRIENDS_CONFIG } from '../../config/friendsConfig';
import { useApp } from '../../context/AppContext';
import type { MainTabParamList } from '../../navigation/MainTabs';
import { fontFamilies, colors, layout, radius, shadows, spacing, typography } from '../../theme';
import { formatINR, getGreeting } from '../../utils/format';

type Props = BottomTabScreenProps<MainTabParamList, 'Home'>;

export function DashboardScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { profileState, profile, transactions, friendCounts } = useApp();
  const displayName = [profileState.firstName, profileState.lastName].filter(Boolean).join(' ').trim();
  const firstName = profileState.firstName.trim() || displayName.split(/\s+/)[0] || 'there';

  const openFriends = () => {
    if (!FRIENDS_CONFIG.FRIENDS_ENABLED) return;
    navigation.navigate('Friends');
  };

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const now = new Date();
  const monthTransactions = transactions.filter((transaction) => {
    if (typeof transaction.occurredAt === 'number') {
      const date = new Date(transaction.occurredAt);
      return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    }
    if (transaction.date === 'Today' || transaction.date === 'Yesterday') return true;
    const date = new Date(`${transaction.date} ${now.getFullYear()}`);
    return !Number.isNaN(date.getTime()) && date.getMonth() === now.getMonth();
  });
  const monthIncome = monthTransactions
    .filter((transaction) => transaction.type === 'income')
    .reduce((total, transaction) => total + transaction.amount, 0);
  const monthExpenses = monthTransactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((total, transaction) => total + transaction.amount, 0);
  const totalBalance = profile
    ? profile.cashInHand + profile.savings + transactions.reduce(
      (total, transaction) => total + (transaction.type === 'income' ? transaction.amount : -transaction.amount),
      0,
    )
    : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <ScreenStatusBar surface="light" focused={isFocused} />
      <ScrollView
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.topbar}>
          <View style={styles.greetingCopy}>
            <Text style={styles.greeting}>{getGreeting()}</Text>
            <Text style={styles.name} numberOfLines={1}>{firstName}<Text style={styles.wave}> 👋</Text></Text>
          </View>
          <View style={styles.topActions}>
          <NotificationBell onPress={() => navigation.navigate('Budgets', { screen: 'Notifications' })} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            onPress={() => navigation.navigate('Profile')}
            style={({ pressed }) => [styles.avatarButton, pressed && styles.pressed]}
          >
            <Avatar
              id={profile?.id || profileState.email || profileState.mobile}
              name={displayName || firstName || 'Expensio'}
              presetId={profileState.avatarId}
              size={44}
            />
            <View style={styles.avatarDot} />
          </Pressable>
          </View>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopline}>
            <View style={styles.heroMark}>
              <Ionicons name="leaf" size={14} color={colors.accentDark} />
            </View>
            <Text style={styles.heroEyebrow}>YOUR MONEY SPACE</Text>
            <View style={styles.todayPill}>
              <View style={styles.todayDot} />
              <Text style={styles.todayText}>{todayLabel}</Text>
            </View>
          </View>
          <Text style={styles.balanceLabel}>TOTAL BALANCE</Text>
          <Text style={styles.balanceValue}>{totalBalance === null ? 'Add your starting balance' : formatINR(totalBalance)}</Text>
          <View style={styles.balanceDivider} />
          <View style={styles.balanceStats}>
            <View style={styles.balanceStat}>
              <View style={styles.statHeading}>
                <Ionicons name="arrow-down" size={14} color={colors.surprise} />
                <Text style={styles.balanceStatLabel}>Income this month</Text>
              </View>
              <Text style={styles.balanceStatValue}>{formatINR(monthIncome)}</Text>
            </View>
            <View style={styles.balanceStatDivider} />
            <View style={styles.balanceStat}>
              <View style={styles.statHeading}>
                <Ionicons name="arrow-up" size={14} color={colors.heroErrorAccent} />
                <Text style={styles.balanceStatLabel}>Expenses</Text>
              </View>
              <Text style={styles.balanceStatValue}>{formatINR(monthExpenses)}</Text>
            </View>
          </View>
          <View style={styles.heroActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Add', { type: 'expense' })}
              style={({ pressed }) => [styles.primaryAction, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={19} color={colors.accentDark} />
              <Text style={styles.primaryActionText}>Add expense</Text>
              <Ionicons name="arrow-forward" size={15} color={colors.accentDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open budgets"
              onPress={() => navigation.navigate('Budgets')}
              style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed]}
            >
              <Ionicons name="pie-chart" size={19} color={colors.white} />
            </Pressable>
          </View>
          <View pointerEvents="none" style={styles.heroDecoration}>
            <View style={styles.heroOrbLarge} />
            <View style={styles.heroOrbSmall} />
          </View>
        </View>

        {FRIENDS_CONFIG.FRIENDS_ENABLED ? (
          <View style={styles.section}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                friendCounts.incoming > 0
                  ? `Friends, ${friendCounts.incoming} pending request${friendCounts.incoming === 1 ? '' : 's'}`
                  : 'Friends'
              }
              onPress={openFriends}
              style={({ pressed }) => [styles.friendsTab, pressed && styles.pressed]}
            >
              <View style={styles.friendsTabIcon}>
                <Ionicons name="person-add" size={21} color={colors.accentDark} />
              </View>
              <View style={styles.friendsTabCopy}>
                <Text style={styles.friendsTabTitle}>Friends</Text>
                <Text style={styles.friendsTabSubtitle}>
                  {friendCounts.incoming > 0
                    ? `${friendCounts.incoming} pending request${friendCounts.incoming === 1 ? '' : 's'}`
                    : 'Open your friends module'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.heroTextMuted} />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>Recent activity</Text>
              <Text style={styles.sectionSubtitle}>
                {transactions.length
                  ? `${transactions.length} transaction${transactions.length === 1 ? '' : 's'} saved on this device`
                  : 'Your latest transactions will show up here'}
              </Text>
            </View>
            {transactions.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('Activity')}
                style={styles.seeAllButton}
              >
                <Text style={styles.seeAllText}>See all</Text>
                <Ionicons name="arrow-forward" size={14} color={colors.accent} />
              </Pressable>
            ) : null}
          </View>
          {transactions.length ? (
            <View style={styles.activityCard}>
              {transactions.slice(0, 3).map((transaction, index) => (
                <View key={transaction.id}>
                  <TransactionItem item={transaction} />
                  {index < Math.min(transactions.length, 3) - 1 ? <View style={styles.divider} /> : null}
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyActivity}>
              <View style={styles.emptyIllustration}>
                <View style={styles.emptyReceipt}>
                  <Ionicons name="receipt-outline" size={21} color={colors.accent} />
                </View>
                <View style={styles.emptySpark}>
                  <Ionicons name="add" size={13} color={colors.accentDark} />
                </View>
              </View>
              <View style={styles.emptyCopy}>
                <Text style={styles.emptyTitle}>A clean slate</Text>
                <Text style={styles.emptyDescription}>Add an expense or income to start your personal money trail.</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add your first transaction"
                onPress={() => navigation.navigate('Add', { type: 'expense' })}
                style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}
              >
                <Ionicons name="arrow-forward" size={17} color={colors.white} />
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: spacing.sm,
    paddingBottom: 150,
    gap: spacing.xl,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  greetingCopy: { flex: 1, minWidth: 0, gap: 1 },
  greeting: { ...typography.captionMedium, color: colors.textSecondary },
  name: { ...typography.h2, color: colors.textPrimary },
  wave: { fontSize: typography.h3.fontSize },
  avatarButton: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surprise, borderWidth: 2, borderColor: colors.white },
  avatar: { fontSize: typography.h2.fontSize },
  avatarDot: { position: 'absolute', right: 0, bottom: 1, width: 11, height: 11, borderRadius: radius.full, backgroundColor: colors.income, borderWidth: 2, borderColor: colors.background },
  heroCard: { minHeight: 256, overflow: 'hidden', justifyContent: 'space-between', padding: spacing.lg, borderRadius: radius.xxl, backgroundColor: colors.accentDark, ...shadows.card },
  heroTopline: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, zIndex: 1 },
  heroMark: { width: 26, height: 26, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surprise },
  heroEyebrow: { ...typography.micro, color: colors.heroTextMuted, fontFamily: fontFamilies.bold, letterSpacing: 0.8, flex: 1 },
  todayPill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs, borderRadius: radius.full, backgroundColor: colors.heroGlass },
  todayDot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: colors.surprise },
  todayText: { ...typography.micro, color: colors.white },
  balanceLabel: { ...typography.micro, color: colors.heroTextMuted, fontFamily: fontFamilies.bold, letterSpacing: 0.9, marginTop: spacing.lg, zIndex: 1 },
  balanceValue: { ...typography.h1, color: colors.white, marginTop: 2, zIndex: 1 },
  balanceDivider: { height: 1, backgroundColor: colors.heroGlassBorder, marginVertical: spacing.sm, zIndex: 1 },
  balanceStats: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, zIndex: 1 },
  balanceStat: { flex: 1, gap: spacing.xxs },
  statHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  balanceStatLabel: { ...typography.micro, color: colors.heroTextMuted },
  balanceStatValue: { ...typography.bodySemibold, color: colors.white },
  balanceStatDivider: { width: 1, height: 38, backgroundColor: colors.heroGlassBorder },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md, zIndex: 1 },
  primaryAction: { minHeight: layout.headerButtonSize, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.full, backgroundColor: colors.surprise },
  primaryActionText: { ...typography.captionMedium, color: colors.accentDark },
  secondaryAction: { width: layout.headerButtonSize, height: layout.headerButtonSize, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.heroGlass, borderWidth: 1, borderColor: colors.heroGlassBorder },
  heroDecoration: { position: 'absolute', right: -25, bottom: -40, width: 185, height: 185 },
  heroOrbLarge: { position: 'absolute', right: 0, bottom: 0, width: 170, height: 170, borderRadius: radius.full, backgroundColor: colors.heroGlassSubtle },
  heroOrbSmall: { position: 'absolute', right: 28, bottom: 28, width: 110, height: 110, borderRadius: radius.full, borderWidth: 1, borderColor: colors.heroRingOuter },
  section: { gap: spacing.md },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sectionTitle: { ...typography.h3, color: colors.textPrimary },
  sectionSubtitle: { ...typography.caption, color: colors.textTertiary, marginTop: 3 },
  seeAllButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.xs },
  seeAllText: { ...typography.captionMedium, color: colors.accent },
  friendsTab: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
  },
  friendsTabIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surprise,
  },
  friendsTabCopy: { flex: 1, minWidth: 0, gap: 2 },
  friendsTabTitle: { ...typography.bodySemibold, color: colors.white },
  friendsTabSubtitle: { ...typography.caption, color: colors.heroTextMuted },
  activityCard: { paddingHorizontal: spacing.md, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 },
  emptyActivity: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyIllustration: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.accentSoft },
  emptyReceipt: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surface },
  emptySpark: { position: 'absolute', right: 1, top: 0, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.surprise },
  emptyCopy: { flex: 1, gap: 3 },
  emptyTitle: { ...typography.bodySemibold, color: colors.textPrimary },
  emptyDescription: { ...typography.caption, color: colors.textSecondary, lineHeight: 17 },
  emptyAction: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: colors.accent },
  pressed: { opacity: 0.78 },
});
