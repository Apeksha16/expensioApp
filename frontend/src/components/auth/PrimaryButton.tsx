import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { authColors, authLayout, authMotion, authSpacing, authType } from '../../auth/tokens';
import { triggerLightHaptic } from '../../utils/haptics';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  /** Prefer always-tappable; disable only when validation blocks submit. */
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Auth primary CTA: deep-green fill + lime label on cream sheets.
 * Locks on first press until `loading` clears (error) or the screen unmounts (success).
 */
export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  accessibilityLabel,
  accessibilityHint,
  style,
  textStyle,
}: PrimaryButtonProps) {
  const scale = useSharedValue(1);
  const loadingRef = useRef(Boolean(loading));
  const [pressLocked, setPressLocked] = useState(false);

  loadingRef.current = Boolean(loading);

  useEffect(() => {
    if (loading) {
      setPressLocked(true);
      return;
    }
    setPressLocked(false);
  }, [loading]);

  const interactionLocked = Boolean(disabled) || Boolean(loading) || pressLocked;
  // Keep primary chrome while in-flight; grey only for validation-disabled idle.
  const showDisabledChrome = Boolean(disabled) && !loading && !pressLocked;

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: interactionLocked, busy: Boolean(loading) || pressLocked }}
      disabled={interactionLocked}
      onPress={() => {
        if (interactionLocked) return;
        setPressLocked(true);
        triggerLightHaptic();
        onPress();
        // Sync validation bails never flip `loading` — unlock on next microtask.
        queueMicrotask(() => {
          if (!loadingRef.current) setPressLocked(false);
        });
      }}
      onPressIn={() => {
        if (interactionLocked) return;
        scale.value = withTiming(0.98, { duration: authMotion.press });
      }}
      onPressOut={() => {
        scale.value = withTiming(1, { duration: authMotion.press });
      }}
      style={[
        styles.button,
        showDisabledChrome && styles.disabled,
        animStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={authColors.lime}
          size="small"
          style={styles.spinner}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
      <Text
        maxFontSizeMultiplier={1.3}
        style={[styles.label, showDisabledChrome && styles.labelDisabled, textStyle]}
      >
        {title}
      </Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: authLayout.ctaHeight,
    width: '100%',
    borderRadius: authLayout.ctaHeight / 2,
    backgroundColor: authColors.deepGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: authSpacing.xs,
    paddingHorizontal: authSpacing.lg,
  },
  disabled: {
    backgroundColor: authColors.disabledBg,
  },
  spinner: {
    marginRight: 2,
  },
  label: {
    ...authType.button,
    color: authColors.lime,
  },
  labelDisabled: {
    color: authColors.disabledText,
  },
});
