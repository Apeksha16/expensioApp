import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { authColors, authMotion, authSpacing, authType } from '../../auth/tokens';

interface AuthProgressProps {
  step: number;
  totalSteps: number;
  tone?: 'dark' | 'light';
  /** When false, only the segmented bar is shown (a11y label remains). */
  showLabel?: boolean;
}

function Segment({
  filled,
  reduceMotion,
  isDark,
}: {
  filled: boolean;
  reduceMotion: boolean;
  isDark: boolean;
}) {
  const progress = useSharedValue(filled ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = filled ? 1 : 0;
      return;
    }
    progress.value = withTiming(filled ? 1 : 0, {
      duration: authMotion.collapse,
      easing: Easing.out(Easing.cubic),
    });
  }, [filled, progress, reduceMotion]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  return (
    <View style={[styles.track, isDark ? styles.trackDark : styles.trackLight]}>
      <Animated.View
        style={[styles.fill, isDark ? styles.fillDark : styles.fillLight, fillStyle]}
      />
    </View>
  );
}

/**
 * Segmented auth progress bar + accessible "Step n of N".
 * AuthScaffold only mounts this when totalSteps >= 2.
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

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${safeStep} of ${safeTotal}`}
      accessibilityValue={{ min: 1, max: safeTotal, now: safeStep }}
      style={styles.wrap}
    >
      <View style={styles.barRow}>
        {Array.from({ length: safeTotal }, (_, index) => (
          <Segment
            key={index}
            filled={index + 1 <= safeStep}
            reduceMotion={reduceMotion}
            isDark={isDark}
          />
        ))}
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
    gap: authSpacing.xxs,
    minWidth: 96,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
  },
  track: {
    width: 28,
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  trackDark: {
    backgroundColor: authColors.heroTrackIdle,
  },
  trackLight: {
    backgroundColor: authColors.border,
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  fillDark: {
    backgroundColor: authColors.lime,
  },
  fillLight: {
    backgroundColor: authColors.accent,
  },
  label: {
    ...authType.caption,
    letterSpacing: 0.4,
    fontFamily: authType.label.fontFamily,
  },
  labelDark: {
    color: authColors.heroTextSubtle,
  },
  labelLight: {
    color: authColors.textSecondary,
  },
});
