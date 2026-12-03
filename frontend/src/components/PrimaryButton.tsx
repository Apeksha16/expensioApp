import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AccessibilityState,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { fontFamilies, colors, layout, motion, radius, shadows, spacing, typography } from '../theme';
import { triggerLightHaptic, triggerSuccessHaptic } from '../utils/haptics';

interface Props {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** Briefly shows a checkmark after a successful action. */
  success?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'lime' | 'danger';
  surface?: 'light' | 'dark';
  size?: 'md' | 'lg';
  icon?: keyof typeof Ionicons.glyphMap;
  labelColor?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
}

export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  success,
  variant = 'primary',
  surface = 'light',
  size = 'lg',
  icon,
  labelColor,
  style,
  textStyle,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
}: Props) {
  const isPrimary = variant === 'primary';
  const isSecondary = variant === 'secondary';
  const isLime = variant === 'lime';
  const isDanger = variant === 'danger';
  const isGhost = variant === 'ghost';
  const isDarkSurface = surface === 'dark';
  const [showSuccess, setShowSuccess] = useState(false);
  const [pressLocked, setPressLocked] = useState(false);
  const loadingRef = useRef(Boolean(loading));
  const successScale = useRef(new Animated.Value(1)).current;

  loadingRef.current = Boolean(loading);

  useEffect(() => {
    if (loading) {
      setPressLocked(true);
      return;
    }
    setPressLocked(false);
  }, [loading]);

  useEffect(() => {
    if (!success) {
      setShowSuccess(false);
      return;
    }
    setShowSuccess(true);
    triggerSuccessHaptic();
    Animated.sequence([
      Animated.timing(successScale, {
        toValue: 1.06,
        duration: motion.fast,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(successScale, {
        toValue: 1,
        duration: motion.fast,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
    const timer = setTimeout(() => setShowSuccess(false), 900);
    return () => clearTimeout(timer);
  }, [success, successScale]);

  const resolvedTextColor = labelColor
    ?? (isPrimary || isDanger
      ? colors.textInverse
      : isLime
        ? colors.accentDark
        : isSecondary
          ? (isDarkSurface ? colors.heroText : colors.textPrimary)
          : colors.textSecondary);

  const spinnerColor = isPrimary || isDanger
    ? colors.textInverse
    : isLime
      ? colors.accentDark
      : isDarkSurface
        ? colors.heroText
        : colors.accent;

  const disabledTextColor = isDarkSurface ? colors.heroButtonDisabledText : colors.disabledText;
  const isDisabled = Boolean(disabled || loading || showSuccess || pressLocked);

  return (
    <Animated.View style={{ transform: [{ scale: successScale }] }}>
      <Pressable
        onPress={() => {
          if (isDisabled) return;
          setPressLocked(true);
          triggerLightHaptic();
          onPress();
          queueMicrotask(() => {
            if (!loadingRef.current) setPressLocked(false);
          });
        }}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{
          disabled: Boolean(disabled || loading || pressLocked),
          busy: Boolean(loading || pressLocked),
          ...accessibilityState,
        }}
        style={({ pressed }) => [
          styles.base,
          size === 'md' && styles.sizeMd,
          isPrimary && styles.primary,
          isLime && styles.lime,
          isDanger && styles.danger,
          isSecondary && (isDarkSurface ? styles.secondaryDark : styles.secondary),
          isGhost && styles.ghost,
          disabled && !loading && !showSuccess && (isDarkSurface ? styles.disabledDark : styles.disabled),
          pressed && !isDisabled && styles.pressed,
          style,
        ]}
      >
        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator
              size="small"
              color={spinnerColor}
              accessibilityLabel="Loading"
            />
            <Text
              maxFontSizeMultiplier={1.3}
              style={[
                styles.label,
                size === 'md' && styles.labelMd,
                isPrimary && styles.labelPrimary,
                isLime && styles.labelLime,
                isDanger && styles.labelDanger,
                isSecondary && (isDarkSurface ? styles.labelSecondaryDark : styles.labelSecondary),
                isGhost && styles.labelGhost,
                labelColor ? { color: labelColor } : null,
                textStyle,
              ]}
            >
              {title}
            </Text>
          </View>
        ) : showSuccess ? (
          <View style={styles.loadingRow}>
            <Ionicons name="checkmark-circle" size={20} color={resolvedTextColor} />
            <Text
              maxFontSizeMultiplier={1.3}
              style={[
                styles.label,
                size === 'md' && styles.labelMd,
                { color: resolvedTextColor, fontFamily: fontFamilies.bold },
                textStyle,
              ]}
            >
              {title}
            </Text>
          </View>
        ) : (
          <>
            {icon ? (
              <Ionicons
                name={icon}
                size={size === 'md' ? 16 : 18}
                color={disabled ? disabledTextColor : resolvedTextColor}
              />
            ) : null}
            <Text
              maxFontSizeMultiplier={1.3}
              style={[
                styles.label,
                size === 'md' && styles.labelMd,
                isPrimary && styles.labelPrimary,
                isLime && styles.labelLime,
                isDanger && styles.labelDanger,
                isSecondary && (isDarkSurface ? styles.labelSecondaryDark : styles.labelSecondary),
                isGhost && styles.labelGhost,
                labelColor ? { color: labelColor } : null,
                disabled && (isDarkSurface ? styles.labelDisabledDark : styles.labelDisabled),
                textStyle,
              ]}
            >
              {title}
            </Text>
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: layout.buttonHeight,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
  },
  sizeMd: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
  },
  primary: {
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  lime: {
    backgroundColor: colors.surprise,
    ...shadows.soft,
  },
  danger: {
    backgroundColor: colors.expense,
    ...shadows.soft,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryDark: {
    backgroundColor: colors.transparent,
    borderWidth: 1.5,
    borderColor: colors.heroSecondaryBorder,
  },
  ghost: {
    backgroundColor: colors.transparent,
  },
  disabled: {
    backgroundColor: colors.disabledBg,
    borderWidth: 1.5,
    borderColor: colors.disabledBorder,
    shadowOpacity: 0,
    elevation: 0,
  },
  disabledDark: {
    backgroundColor: colors.heroButtonDisabledBg,
    borderWidth: 1.5,
    borderColor: colors.heroButtonDisabledBorder,
    shadowOpacity: 0,
    elevation: 0,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.98 }],
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  label: {
    ...typography.bodySemibold,
  },
  labelMd: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.bold,
  },
  labelPrimary: {
    color: colors.textInverse,
    letterSpacing: -0.2,
  },
  labelLime: {
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
  },
  labelDanger: {
    color: colors.textInverse,
    fontFamily: fontFamilies.bold,
  },
  labelSecondary: {
    color: colors.textPrimary,
  },
  labelSecondaryDark: {
    color: colors.heroText,
  },
  labelGhost: {
    color: colors.textSecondary,
  },
  labelDisabled: {
    color: colors.disabledText,
  },
  labelDisabledDark: {
    color: colors.heroButtonDisabledText,
  },
});
