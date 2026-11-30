import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { colors, fontFamilies, radius, typography } from '../theme';
import { getPasswordRequirementChecks } from '../utils/validation';

const SLOT_HEIGHT = 28;

interface Props {
  password: string;
  visible: boolean;
}

/**
 * Compact password feedback that expands in place:
 * full-width progress bar + one next-fix hint.
 */
export function PasswordRequirements({ password, visible }: Props) {
  const checks = getPasswordRequirementChecks(password);
  const metCount = checks.filter((item) => item.met).length;
  const total = checks.length;
  const progress = total === 0 ? 0 : metCount / total;
  const allMet = metCount === total && password.length > 0;
  const nextHint = checks.find((item) => !item.met)?.label ?? 'Looks strong';

  const openAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const progressAnim = useRef(new Animated.Value(progress)).current;

  useEffect(() => {
    Animated.timing(openAnim, {
      toValue: visible ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [openAnim, visible]);

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: progress,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progress, progressAnim]);

  const meterColor = allMet
    ? colors.income
    : progress >= 0.5
      ? colors.unexpected
      : colors.expense;

  const height = openAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, SLOT_HEIGHT],
  });
  const opacity = openAnim.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0, 0, 1],
  });
  const width = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View
      style={[styles.slot, { height, opacity }]}
      pointerEvents={visible ? 'none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      accessibilityLabel={
        allMet
          ? 'Password looks strong'
          : `Password strength ${metCount} of ${total}. Next: ${nextHint}`
      }
    >
      <View style={styles.inner}>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, { width, backgroundColor: meterColor }]} />
        </View>
        <Text style={[styles.hint, allMet && styles.hintMet]} numberOfLines={1}>
          {allMet ? 'Looks strong' : nextHint}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: {
    overflow: 'hidden',
  },
  inner: {
    height: SLOT_HEIGHT,
    justifyContent: 'center',
    gap: 4,
  },
  track: {
    height: 3,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.full,
  },
  hint: {
    ...typography.label,
    letterSpacing: 0,
    color: colors.textSecondary,
  },
  hintMet: {
    color: colors.income,
    fontFamily: fontFamilies.semibold,
  },
});
