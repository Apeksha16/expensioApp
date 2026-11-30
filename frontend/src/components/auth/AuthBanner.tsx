import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontFamilies, radius, spacing, typography } from '../../theme';

interface AuthBannerProps {
  kind?: 'error' | 'success' | 'info';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Inline banner for network/server errors with optional Retry action.
 */
export function AuthBanner({
  kind = 'error',
  message,
  actionLabel,
  onAction,
}: AuthBannerProps) {
  if (!message.trim()) return null;

  const isError = kind === 'error';
  const isSuccess = kind === 'success';

  return (
    <View
      accessibilityRole={isError ? 'alert' : 'status'}
      style={[
        styles.banner,
        isError && styles.bannerError,
        isSuccess && styles.bannerSuccess,
        !isError && !isSuccess && styles.bannerInfo,
      ]}
    >
      <Ionicons
        name={isError ? 'alert-circle' : isSuccess ? 'checkmark-circle' : 'information-circle'}
        size={18}
        color={isError ? colors.error : isSuccess ? colors.success : colors.accent}
      />
      <Text style={styles.message} maxFontSizeMultiplier={1.35}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          hitSlop={8}
          style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  bannerError: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  bannerSuccess: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentMuted,
  },
  bannerInfo: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
  message: {
    flex: 1,
    ...typography.captionMedium,
    color: colors.textPrimary,
  },
  action: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  actionPressed: {
    opacity: 0.7,
  },
  actionText: {
    ...typography.captionMedium,
    color: colors.accent,
    fontFamily: fontFamilies.bold,
  },
});
