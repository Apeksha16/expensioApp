import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { getPasswordStrength, type StrengthLevel } from '../../auth/logic/passwordStrength';
import { authColors, authMotion, authSpacing, authType } from '../../auth/tokens';

interface StrengthBarProps {
  password: string;
}

const LEVEL_COLOR: Record<StrengthLevel, string> = {
  empty: authColors.border,
  weak: authColors.error,
  fair: '#C9842A',
  good: authColors.accent,
  strong: authColors.deepGreen,
};

const COLLAPSED = 0;
const EXPANDED = 28; // track (4) + gap (4) + hint (~18) + breathing room
const EASE = Easing.out(Easing.cubic);

/**
 * Compact password strength meter. Appears / hides with a smooth height +
 * opacity shift (no abrupt layout jump). Fill width also eases with score.
 */
export function StrengthBar({ password }: StrengthBarProps) {
  const result = useMemo(() => getPasswordStrength(password), [password]);
  const visible = password.length > 0;
  const targetPct = result.level === 'empty' ? 0 : Math.max(12, Math.round(result.score * 100));

  const open = useSharedValue(visible ? 1 : 0);
  const fill = useSharedValue(targetPct);

  useEffect(() => {
    open.value = withTiming(visible ? 1 : 0, {
      duration: authMotion.collapse + 40,
      easing: EASE,
    });
  }, [open, visible]);

  useEffect(() => {
    fill.value = withTiming(targetPct, {
      duration: authMotion.press + 80,
      easing: EASE,
    });
  }, [fill, targetPct]);

  const wrapStyle = useAnimatedStyle(() => {
    const progress = open.value;
    return {
      height: interpolate(progress, [0, 1], [COLLAPSED, EXPANDED], Extrapolation.CLAMP),
      opacity: interpolate(progress, [0, 0.35, 1], [0, 0.2, 1], Extrapolation.CLAMP),
      marginTop: interpolate(progress, [0, 1], [0, 0], Extrapolation.CLAMP),
      marginBottom: interpolate(progress, [0, 1], [0, 0], Extrapolation.CLAMP),
      overflow: 'hidden' as const,
    };
  });

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fill.value}%`,
    backgroundColor: LEVEL_COLOR[result.level],
  }));

  return (
    <Animated.View
      style={[styles.wrap, wrapStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      accessibilityRole="text"
      accessibilityLabel={visible ? result.hint : undefined}
    >
      <Animated.View style={styles.track}>
        <Animated.View style={[styles.fill, fillStyle]} />
      </Animated.View>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.hint}>
        {result.hint || ' '}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: authSpacing.xxs,
  },
  track: {
    height: 4,
    borderRadius: 999,
    backgroundColor: authColors.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  hint: {
    ...authType.caption,
    color: authColors.textSecondary,
  },
});
