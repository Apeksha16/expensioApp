import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../../components/EmptyState';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { ShimmerBone, ShimmerGroup } from '../../components/Skeleton';
import type { BudgetsStackParamList } from '../../navigation/BudgetsStack';
import { mergeNotificationItems } from '../../services/api/notificationList';
import { notificationsApi, type AppNotification } from '../../services/api/notificationsApi';
import { readBudgetAlert } from '../budgets/budgetMissing';
import { refreshBudgetAlerts } from '../../services/budgetAlertRefresh';
import { colors, radius, spacing, typography } from '../../theme';

type Props = NativeStackScreenProps<BudgetsStackParamList, 'Notifications'>;

function whenLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function NotificationsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const cursorRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const generationRef = useRef(0);
  const markingRef = useRef(false);

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'more') => {
    const generation = ++generationRef.current;
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'more') setLoadingMore(true);
    else setLoading(true);
    try {
      const page = await notificationsApi.list(mode === 'more' ? cursorRef.current : null);
      if (generation !== generationRef.current) return;
      cursorRef.current = page.nextCursor;
      setItems((current) => mode === 'more' ? mergeNotificationItems(current, page.items) : page.items);
      setHasMore(page.hasMore);
      setError('');
    } catch (err) {
      if (generation !== generationRef.current) return;
      if (mode !== 'more') setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load('initial');
  }, [load]));

  const openItem = (item: AppNotification) => {
    if (!item.readAt) void markOne(item);
    const target = readBudgetAlert(item.data);
    if (!target) return;
    navigation.navigate('BudgetDetail', target);
  };

  const markOne = async (item: AppNotification) => {
    if (item.readAt) return;
    setItems((current) => current.map((row) => row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row));
    try {
      await notificationsApi.markRead(item.id);
      refreshBudgetAlerts();
    } catch (err) {
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, readAt: null } : row));
      setError(err instanceof Error ? err.message : 'Unable to mark that notification read.');
    }
  };

  const markAll = async () => {
    if (markingRef.current) return;
    markingRef.current = true;
    const generation = ++generationRef.current;
    const previous = items;
    setMarkingAll(true);
    setItems((current) => current.map((row) => row.readAt ? row : { ...row, readAt: new Date().toISOString() }));
    try {
      await notificationsApi.markAllRead();
      refreshBudgetAlerts();
      if (generation !== generationRef.current) return;
      setError('');
    } catch (err) {
      if (generation !== generationRef.current) return;
      setItems(previous);
      setError(err instanceof Error ? err.message : 'Unable to mark notifications read.');
    } finally {
      markingRef.current = false;
      setMarkingAll(false);
    }
  };

  const unread = items.some((item) => !item.readAt);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}>
      <ScreenStatusBar surface="light" />
      <View style={styles.header}>
        <ScreenHeader
          tone="light"
          title="Notifications"
          onBack={() => navigation.goBack()}
          backAccessibilityLabel="Back to budgets"
        />
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load('refresh')} tintColor={colors.accent} />}
        showsVerticalScrollIndicator={false}
      >
        {loading && items.length === 0 ? (
          <ShimmerGroup style={styles.stack}>
            <ShimmerBone width="100%" height={72} borderRadius={radius.xxl} />
            <ShimmerBone width="100%" height={72} borderRadius={radius.xxl} />
          </ShimmerGroup>
        ) : null}
        {error && items.length === 0 ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="Couldn't load notifications"
            description={error}
            ctaLabel="Try again"
            onCtaPress={() => void load('initial')}
          />
        ) : null}
        {error && items.length > 0 ? <Text style={styles.inlineError}>{error}</Text> : null}
        {!loading && !error && items.length === 0 ? (
          <EmptyState
            icon="notifications-outline"
            title="No notifications"
            description="Budget alerts show up here when a threshold is crossed."
          />
        ) : null}
        {items.length > 0 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications read"
              disabled={!unread || markingAll}
              onPress={() => void markAll()}
              style={[styles.markAll, (!unread || markingAll) && styles.markAllOff]}
            >
              <Text style={styles.markAllText}>{markingAll ? 'Marking…' : 'Mark all read'}</Text>
            </Pressable>
            {items.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${item.readAt ? 'Read' : 'Unread'} notification ${item.title}`}
                onPress={() => openItem(item)}
                style={[styles.row, !item.readAt && styles.rowUnread]}
              >
                <View style={styles.copy}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.body}>{item.body}</Text>
                  <Text style={styles.time}>{whenLabel(item.createdAt)} · {item.readAt ? 'Read' : 'Unread'}</Text>
                </View>
                {!item.readAt ? <View style={styles.dot} /> : null}
              </Pressable>
            ))}
            {hasMore ? (
              <Pressable accessibilityRole="button" onPress={() => void load('more')} style={styles.more}>
                {loadingMore ? <ActivityIndicator color={colors.accent} /> : <Text style={styles.moreText}>Load more</Text>}
              </Pressable>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  stack: { gap: spacing.md },
  markAll: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  markAllOff: { opacity: 0.45 },
  markAllText: { ...typography.captionMedium, color: colors.accentDark },
  inlineError: { ...typography.caption, color: colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.xxl, padding: spacing.md },
  rowUnread: { backgroundColor: colors.accentSoft },
  copy: { flex: 1, gap: 2 },
  title: { ...typography.rowTitle, color: colors.textPrimary },
  body: { ...typography.caption, color: colors.textSecondary },
  time: { ...typography.micro, color: colors.textTertiary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  moreText: { ...typography.captionMedium, color: colors.accentDark },
});
