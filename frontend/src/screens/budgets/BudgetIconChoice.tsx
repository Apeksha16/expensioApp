import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { budgetIconName } from './budgetIcons';
import { triggerLightHaptic } from '../../utils/haptics';
import { colors, radius, typography } from '../../theme';

/**
 * The tile never scales. A tap fades the green fill in and lets the glyph
 * rise into place, so the square itself stays still.
 */
export function BudgetIconChoice({
  id,
  label,
  selected,
  onPress,
}: {
  id: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const fill = useSharedValue(selected ? 1 : 0);
  const glyph = useSharedValue(1);
  const reduceMotion = useSharedValue(0);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) reduceMotion.value = enabled ? 1 : 0;
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      reduceMotion.value = enabled ? 1 : 0;
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, [reduceMotion]);

  useEffect(() => {
    fill.value = withTiming(selected ? 1 : 0, {
      duration: reduceMotion.value ? 0 : 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [fill, reduceMotion, selected]);

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fill.value,
  }));

  const glyphStyle = useAnimatedStyle(() => ({
    opacity: glyph.value,
    transform: [
      { translateY: (1 - glyph.value) * 10 },
      { rotate: `${(1 - glyph.value) * -8}deg` },
    ],
  }));

  const choose = () => {
    onPress();
    triggerLightHaptic();
    if (reduceMotion.value) return;
    glyph.value = withSequence(
      withTiming(0, { duration: 0 }),
      withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }),
    );
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={choose}
      style={styles.choice}
    >
      <View style={[styles.face, selected && styles.faceOn]}>
        <Animated.View pointerEvents="none" style={[styles.fill, fillStyle]} />
        <Animated.View style={glyphStyle}>
          <Ionicons
            name={budgetIconName(id)}
            size={22}
            color={selected ? colors.surprise : colors.accentDark}
          />
        </Animated.View>
      </View>
      <Text style={[styles.label, selected && styles.labelOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: { width: 56, alignItems: 'center', gap: 6 },
  face: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  faceOn: { borderColor: colors.accentDark },
  fill: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.accentDark,
  },
  label: { ...typography.micro, color: colors.textSecondary, textAlign: 'center' },
  labelOn: { color: colors.accentDark, fontFamily: typography.h3.fontFamily },
});
