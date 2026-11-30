import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fontFamilies, motion, radius, spacing, typography } from '../../theme';

interface AuthProgressProps {
  step: number;
  totalSteps: number;
  tone?: 'dark' | 'light';
  /** When true, shows the "Step n of N" caption under the bar. */
  showLabel?: boolean;
}

/**
 * Segmented auth progress with an animated fill and accessible "Step n of N" label.
 */
export function AuthProgress({
  step,
  totalSteps,
  tone = 'dark',
  showLabel = true,
}: AuthProgressProps) {
  const safeTotal = Math.max(1, totalSteps);
  const safeStep = Math.min(Math.max(1, step), safeTotal);
  const isDark = tone === 'dark';
  const [reduceMotion, setReduceMotion] = useState(false);
  const fillsRef = useRef<Animated.Value[]>([]);
  if (fillsRef.current.length !== safeTotal) {
    fillsRef.current = Array.from(
      { length: safeTotal },
      (_, i) => fillsRef.current[i] ?? new Animated.Value(i + 1 <= safeStep ? 1 : 0),
    );
  }
  const fills = fillsRef.current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (mounted) setReduceMotion(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    fills.forEach((anim, index) => {
      const target = index + 1 <= safeStep ? 1 : 0;
      if (reduceMotion) {
        anim.setValue(target);
        return;
      }
      Animated.timing(anim, {
        toValue: target,
        duration: motion.base,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    });
  }, [fills, reduceMotion, safeStep]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${safeStep} of ${safeTotal}`}
      accessibilityValue={{ min: 1, max: safeTotal, now: safeStep }}
      style={styles.wrap}
    >
      <View style={styles.barRow}>
        {Array.from({ length: safeTotal }, (_, index) => {
          const fill = fills[index] ?? new Animated.Value(0);
          return (
            <View
              key={index}
              style={[
                styles.track,
                isDark ? styles.trackDark : styles.trackLight,
              ]}
            >
              <Animated.View
                style={[
                  styles.fill,
                  isDark ? styles.fillDark : styles.fillLight,
                  {
                    width: fill.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
      {showLabel ? (
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.label, isDark ? styles.labelDark : styles.labelLight]}
        >
          Step {safeStep} of {safeTotal}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: spacing.xxs,
    minWidth: 96,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  track: {
    width: 28,
    height: 4,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  trackDark: {
    backgroundColor: colors.heroTrackIdle,
  },
  trackLight: {
    backgroundColor: colors.border,
  },
  fill: {
    height: '100%',
    borderRadius: radius.full,
  },
  fillDark: {
    backgroundColor: colors.surprise,
  },
  fillLight: {
    backgroundColor: colors.accent,
  },
  label: {
    ...typography.label,
    letterSpacing: 0.4,
    fontFamily: fontFamilies.semibold,
  },
  labelDark: {
    color: colors.heroTextSubtle,
  },
  labelLight: {
    color: colors.textSecondary,
  },
});
