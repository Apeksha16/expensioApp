import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, type TextStyle, type ViewStyle } from 'react-native';
import { authColors, authLayout, authType } from '../../auth/tokens';

interface TextButtonProps {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  tone?: 'lime' | 'deepGreen' | 'secondary' | 'onCream';
  style?: ViewStyle;
  textStyle?: TextStyle;
}

/**
 * Compact textual action for auth top bars and inline links.
 * Sync press-lock blocks rapid double taps; parent `disabled` covers longer waits.
 */
export function TextButton({
  label,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  disabled,
  tone = 'lime',
  style,
  textStyle,
}: TextButtonProps) {
  const inFlightRef = useRef(false);
  const color =
    tone === 'deepGreen' || tone === 'onCream'
      ? authColors.deepGreen
      : tone === 'secondary'
        ? authColors.textSecondary
        : authColors.lime;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        if (disabled || inFlightRef.current) return;
        inFlightRef.current = true;
        try {
          onPress();
        } finally {
          queueMicrotask(() => {
            inFlightRef.current = false;
          });
        }
      }}
      style={({ pressed }) => [
        styles.hit,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color }, textStyle]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: {
    minHeight: authLayout.hit,
    minWidth: authLayout.hit,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  pressed: {
    opacity: 0.72,
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    ...authType.label,
    fontFamily: authType.button.fontFamily,
  },
});
