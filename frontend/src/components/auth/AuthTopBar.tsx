import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { authColors, authLayout, authSpacing, authType } from '../../auth/tokens';
import { AuthProgress } from './AuthProgress';
import { TextButton } from './TextButton';

interface RightAction {
  label: string;
  onPress: () => void;
  a11yLabel?: string;
}

interface AuthTopBarProps {
  onBack?: () => void;
  backA11yLabel?: string;
  /** Disable back while an auth API request is in flight. */
  backDisabled?: boolean;
  step?: number;
  totalSteps?: number;
  rightAction?: RightAction;
  /** Compact title shown when hero is collapsed (keyboard open). */
  compactTitle?: string;
  compactAccent?: string;
  collapseProgress?: SharedValue<number>;
}

/**
 * 56pt auth top bar — three full-width slots: back | progress/title | contextual action.
 */
export function AuthTopBar({
  onBack,
  backA11yLabel = 'Go back',
  backDisabled = false,
  step,
  totalSteps,
  rightAction,
  compactTitle,
  compactAccent,
  collapseProgress,
}: AuthTopBarProps) {
  const showProgress =
    typeof step === 'number'
    && typeof totalSteps === 'number'
    && totalSteps >= 2;

  const swapToCompact = Boolean(compactTitle) && Boolean(collapseProgress);

  const progressOpacity = useAnimatedStyle(() => {
    if (!swapToCompact || !collapseProgress) return { opacity: 1 };
    return {
      opacity: interpolate(collapseProgress.value, [0, 0.45, 1], [1, 0.2, 0], Extrapolation.CLAMP),
    };
  });

  const compactOpacity = useAnimatedStyle(() => {
    if (!swapToCompact || !collapseProgress) return { opacity: 0 };
    return {
      opacity: interpolate(collapseProgress.value, [0, 0.55, 1], [0, 0, 1], Extrapolation.CLAMP),
    };
  });

  return (
    <View style={styles.bar}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backA11yLabel}
          accessibilityState={{ disabled: backDisabled }}
          disabled={backDisabled}
          onPress={backDisabled ? undefined : onBack}
          hitSlop={4}
          style={({ pressed }) => [
            styles.backBtn,
            backDisabled && styles.backDisabled,
            pressed && !backDisabled && styles.backPressed,
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={authColors.heroText} />
        </Pressable>
      ) : (
        <View style={styles.slot} />
      )}

      <View style={styles.center}>
        {showProgress ? (
          <Animated.View style={[styles.centerLayer, progressOpacity]} pointerEvents="box-none">
            <AuthProgress step={step!} totalSteps={totalSteps!} showLabel={false} />
          </Animated.View>
        ) : null}

        {compactTitle ? (
          <Animated.View
            style={[styles.centerLayer, styles.compactWrap, compactOpacity]}
            pointerEvents="none"
          >
            <Text maxFontSizeMultiplier={1.25} numberOfLines={1} style={styles.compactTitle}>
              {compactTitle}
              {compactAccent ? (
                <Text style={styles.compactAccent}>{` ${compactAccent}`}</Text>
              ) : null}
            </Text>
          </Animated.View>
        ) : null}
      </View>

      {rightAction ? (
        <TextButton
          label={rightAction.label}
          onPress={rightAction.onPress}
          accessibilityLabel={rightAction.a11yLabel ?? rightAction.label}
          tone="lime"
          disabled={backDisabled}
          style={styles.rightAction}
        />
      ) : (
        <View style={styles.slot} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: authLayout.topBarHeight,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: authLayout.hit,
    height: authLayout.hit,
    borderRadius: authLayout.hit / 2,
    borderWidth: 1,
    borderColor: authColors.heroBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPressed: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  backDisabled: {
    opacity: 0.35,
  },
  slot: {
    width: authLayout.hit,
    height: authLayout.hit,
  },
  center: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: authSpacing.xs,
  },
  centerLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactWrap: {
    paddingHorizontal: authSpacing.xs,
  },
  compactTitle: {
    ...authType.titleCompact,
    color: authColors.heroText,
    textAlign: 'center',
  },
  compactAccent: {
    color: authColors.lime,
  },
  rightAction: {
    minWidth: authLayout.hit,
    alignItems: 'flex-end',
  },
});
