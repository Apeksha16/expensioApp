import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, typography } from '../theme';
import { useUnreadNotifications } from '../services/budgetAlertRefresh';
import { formatUnreadBadge } from '../services/unreadBadge';

export function NotificationBell({
  onPress,
  tone = 'soft',
}: {
  onPress: () => void;
  tone?: 'soft' | 'hero';
}) {
  const unreadCount = useUnreadNotifications();
  const badge = formatUnreadBadge(unreadCount);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
      onPress={onPress}
      style={[styles.button, tone === 'hero' && styles.hero]}
    >
      <Ionicons name="notifications-outline" size={20} color={tone === 'hero' ? colors.white : colors.accentDark} />
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  hero: { backgroundColor: colors.heroGlass },
  badge: {
    position: 'absolute',
    top: 6,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.expense,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...typography.micro, color: colors.white, fontSize: 9 },
});
