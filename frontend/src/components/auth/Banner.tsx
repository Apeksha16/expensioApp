import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { authColors, authSpacing, authType, fontFamilies } from '../../auth/tokens';

interface BannerProps {
  kind?: 'error' | 'success' | 'info';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Network/server error banner with optional Retry action.
 */
export function Banner({
  kind = 'error',
  message,
  actionLabel,
  onAction,
}: BannerProps) {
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
        color={isError ? authColors.error : isSuccess ? authColors.accent : authColors.deepGreen}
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

/** @deprecated Prefer Banner — kept for existing screen imports. */
export const AuthBanner = Banner;

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
    paddingHorizontal: authSpacing.sm,
    paddingVertical: authSpacing.sm,
    borderRadius: 14,
    borderWidth: 1,
  },
  bannerError: {
    backgroundColor: authColors.dangerSoft,
    borderColor: authColors.dangerBorder,
  },
  bannerSuccess: {
    backgroundColor: authColors.accentSoft,
    borderColor: authColors.accentMuted,
  },
  bannerInfo: {
    backgroundColor: authColors.surfaceMuted,
    borderColor: authColors.border,
  },
  message: {
    flex: 1,
    ...authType.label,
    color: authColors.textPrimary,
  },
  action: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: authSpacing.xs,
  },
  actionPressed: {
    opacity: 0.7,
  },
  actionText: {
    ...authType.label,
    color: authColors.accent,
    fontFamily: fontFamilies.bold,
  },
});
