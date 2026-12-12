import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { authColors, authLayout, authSpacing, authType } from '../../auth/tokens';

interface AuthHeroProps {
  titleLine1: string;
  titleAccent?: string;
  subtitle?: string;
  /** Large centered Lottie (collapses with keyboard when collapseMode="extra"). */
  extra?: React.ReactNode;
  /**
   * full — collapse title + extra (legacy).
   * extra — keep title/subtitle; only collapse decorative extra.
   */
  collapseMode?: 'full' | 'extra';
  /** Shared collapse progress 0 (expanded) → 1 (collapsed). */
  collapseProgress: SharedValue<number>;
}

/**
 * Auth hero: headline + large centered Lottie in `extra`.
 * Mobile and all form auth screens use collapseMode="extra" so the title
 * stays when the native keypad opens.
 */
export function AuthHero({
  titleLine1,
  titleAccent,
  subtitle,
  extra,
  collapseMode = 'full',
  collapseProgress,
}: AuthHeroProps) {
  const collapseExtraOnly = collapseMode === 'extra';
  /** Room for composed heroes (e.g. mobile phone + SVG accents). */
  const lottieCollapseMax = authLayout.heroLottie + authSpacing.xxxl + 40;

  const expandedHeight =
    72
    + (subtitle ? authSpacing.xs + 20 : 0)
    + (extra ? authSpacing.xs + 32 : 0);

  const wrapStyle = useAnimatedStyle(() => {
    if (collapseExtraOnly) {
      return {
        opacity: 1,
        overflow: 'visible' as const,
        flex: 1,
      };
    }
    const height = interpolate(
      collapseProgress.value,
      [0, 1],
      [expandedHeight, 0],
      Extrapolation.CLAMP,
    );
    const opacity = interpolate(collapseProgress.value, [0, 0.55, 1], [1, 0.15, 0], Extrapolation.CLAMP);
    const marginBottom = interpolate(collapseProgress.value, [0, 1], [authSpacing.xs, 0], Extrapolation.CLAMP);
    return {
      height,
      opacity,
      marginBottom,
      overflow: 'hidden' as const,
    };
  });

  const extraStyle = useAnimatedStyle(() => {
    if (!collapseExtraOnly) {
      return { opacity: 1 };
    }
    const open = collapseProgress.value;
    return {
      flex: interpolate(open, [0, 1], [1, 0.0001], Extrapolation.CLAMP),
      maxHeight: interpolate(open, [0, 1], [lottieCollapseMax, 0], Extrapolation.CLAMP),
      opacity: interpolate(open, [0, 0.45, 1], [1, 0.2, 0], Extrapolation.CLAMP),
      marginTop: interpolate(open, [0, 1], [authSpacing.sm, 0], Extrapolation.CLAMP),
      marginBottom: interpolate(open, [0, 1], [authSpacing.sm, 0], Extrapolation.CLAMP),
      overflow: 'hidden' as const,
    };
  });

  const a11yTitle = titleAccent ? `${titleLine1} ${titleAccent}` : titleLine1;
  const a11yLabel = subtitle ? `${a11yTitle}. ${subtitle}` : a11yTitle;

  return (
    <Animated.View style={[styles.root, collapseExtraOnly && styles.rootGrow, wrapStyle]}>
      <View
        style={styles.copy}
        accessible
        accessibilityRole="header"
        accessibilityLabel={a11yLabel}
      >
        <Text
          maxFontSizeMultiplier={1.35}
          style={styles.title}
          numberOfLines={2}
          accessibilityElementsHidden
        >
          {titleLine1}
          {titleAccent ? (
            <>
              {'\n'}
              <Text maxFontSizeMultiplier={1.35} style={styles.titleAccent}>
                {titleAccent}
              </Text>
            </>
          ) : null}
        </Text>
        {subtitle ? (
          <Text
            maxFontSizeMultiplier={1.4}
            style={styles.subtitle}
            numberOfLines={2}
            accessibilityElementsHidden
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      {extra ? (
        <Animated.View style={[styles.extra, collapseExtraOnly && styles.extraGrow, extraStyle]}>
          {extra}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
  },
  rootGrow: {
    flex: 1,
  },
  copy: {
    width: '100%',
    minWidth: 0,
    gap: 4,
    justifyContent: 'center',
    minHeight: 72,
  },
  title: {
    ...authType.display,
    fontSize: 32,
    lineHeight: 36,
    color: authColors.heroText,
  },
  titleAccent: {
    color: authColors.lime,
  },
  subtitle: {
    ...authType.subtitle,
    fontSize: 15,
    lineHeight: 22,
    color: authColors.heroTextMuted,
  },
  extra: {
    width: '100%',
  },
  extraGrow: {
    flex: 1,
    justifyContent: 'center',
  },
});
