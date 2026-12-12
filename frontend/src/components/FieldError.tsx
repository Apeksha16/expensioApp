import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { colors, motion, spacing, typography } from '../theme';

/** Max height for a 2-line caption error (used for smooth expand/collapse). */
export const FIELD_ERROR_SLOT_HEIGHT = 44;

interface FieldErrorProps {
  message?: string | null;
  style?: ViewStyle;
}

/**
 * Inline field error used across auth and form screens.
 * Icon + color (never color alone). Animates height so layout never hard-jumps.
 */
export function FieldError({ message, style }: FieldErrorProps) {
  const text = (message || '').trim();
  const progress = useRef(new Animated.Value(text ? 1 : 0)).current;
  const [visibleText, setVisibleText] = useState(text);

  useEffect(() => {
    if (text) {
      setVisibleText(text);
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.base,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
      return;
    }

    Animated.timing(progress, {
      toValue: 0,
      duration: motion.fast,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) setVisibleText('');
    });
  }, [progress, text]);

  const maxHeight = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, FIELD_ERROR_SLOT_HEIGHT],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0, 1],
  });
  const marginTop = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, spacing.xxs],
  });

  return (
    <Animated.View
      style={[styles.slot, { maxHeight, opacity, marginTop }, style]}
      accessibilityElementsHidden={!visibleText}
      importantForAccessibility={visibleText ? 'yes' : 'no-hide-descendants'}
      pointerEvents={visibleText ? 'auto' : 'none'}
    >
      {visibleText ? (
        <View style={styles.row}>
          <Ionicons name="alert-circle" size={14} color={colors.error} />
          <Text
            accessibilityRole="alert"
            numberOfLines={2}
            maxFontSizeMultiplier={1.3}
            style={styles.text}
          >
            {visibleText}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: {
    overflow: 'hidden',
    justifyContent: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xxs,
  },
  text: {
    flex: 1,
    ...typography.caption,
    color: colors.error,
    lineHeight: 18,
  },
});
