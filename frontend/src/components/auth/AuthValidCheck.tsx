import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import LottieView from 'lottie-react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { authColors, authMotion } from '../../auth/tokens';

const CHECK_LOTTIE = require('../../../assets/lottie/auth/auth-check.json');

interface AuthValidCheckProps {
  /** When true, badge scales in and plays the check once. */
  visible: boolean;
  accessibilityLabel?: string;
}

/**
 * Animated green validation check for auth inputs (phone / email).
 * Plays once on appear; freezes on Reduce Motion.
 */
export function AuthValidCheck({
  visible,
  accessibilityLabel = 'Valid',
}: AuthValidCheckProps) {
  const animationRef = useRef<LottieView>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const progress = useSharedValue(0);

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
    progress.value = withTiming(visible ? 1 : 0, {
      duration: reduceMotion ? 0 : authMotion.press,
      easing: Easing.out(Easing.cubic),
    });
    if (visible) {
      if (reduceMotion) {
        animationRef.current?.reset();
        return;
      }
      animationRef.current?.reset();
      animationRef.current?.play();
    } else {
      animationRef.current?.reset();
    }
  }, [visible, reduceMotion, progress]);

  const wrapStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.7 + progress.value * 0.3 }],
  }));

  if (!visible) return null;

  return (
    <Animated.View
      style={[styles.badge, wrapStyle]}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={false}
      importantForAccessibility="yes"
    >
      <View style={styles.lottieClip}>
        <LottieView
          ref={animationRef}
          source={CHECK_LOTTIE}
          autoPlay={!reduceMotion}
          loop={false}
          style={styles.lottie}
          resizeMode="contain"
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: authColors.deepGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lottieClip: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lottie: {
    width: 22,
    height: 22,
  },
});
