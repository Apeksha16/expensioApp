import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { authColors, authLayout, authMotion, authSpacing, authType } from '../../auth/tokens';
import { triggerLightHaptic } from '../../utils/haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

interface SecondaryButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Outlined secondary CTA for auth cream sheets.
 * Locks on first press until `loading` clears or the screen unmounts.
 */
export function SecondaryButton({
  title,
  onPress,
  disabled,
  loading,
  accessibilityLabel,
  style,
  textStyle,
}: SecondaryButtonProps) {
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
  const showDisabledChrome = Boolean(disabled) && !loading && !pressLocked;

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: interactionLocked, busy: Boolean(loading) || pressLocked }}
      disabled={interactionLocked}
      onPress={() => {
        if (interactionLocked) return;
        setPressLocked(true);
        triggerLightHaptic();
        onPress();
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
      style={[styles.button, showDisabledChrome && styles.disabled, animStyle, style]}
    >
      {loading ? (
        <ActivityIndicator
          color={authColors.deepGreen}
          size="small"
          style={styles.spinner}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
      <Text maxFontSizeMultiplier={1.3} style={[styles.label, textStyle]}>
        {title}
      </Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: authLayout.ctaHeight,
    borderRadius: authLayout.ctaHeight / 2,
    borderWidth: 1.5,
    borderColor: authColors.deepGreen,
    backgroundColor: authColors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: authSpacing.xs,
    paddingHorizontal: authSpacing.lg,
  },
  disabled: {
    opacity: 0.45,
  },
  spinner: {
    marginRight: 2,
  },
  label: {
    ...authType.button,
    color: authColors.deepGreen,
  },
});
