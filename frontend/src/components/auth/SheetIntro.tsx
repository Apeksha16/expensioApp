import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { authColors, authSpacing, authType, fontFamilies } from '../../auth/tokens';

interface SheetIntroProps {
  titleLine1: string;
  titleAccent?: string;
  subtitle?: string;
  extra?: React.ReactNode;
  /** 0 expanded → 1 collapsed (keyboard open). */
  collapseProgress: SharedValue<number>;
}

/**
 * Title block inside the cream sheet — used only for compact density.
 * Form auth screens now use hero density; this remains for legacy compact paths.
 */
export function SheetIntro({
  titleLine1,
  titleAccent,
  subtitle,
  extra,
  collapseProgress,
}: SheetIntroProps) {
  const wrapStyle = useAnimatedStyle(() => {
    const open = collapseProgress.value;
    return {
      maxHeight: interpolate(open, [0, 1], [120, 0], Extrapolation.CLAMP),
      opacity: interpolate(open, [0, 0.55, 1], [1, 0.12, 0], Extrapolation.CLAMP),
      marginBottom: interpolate(open, [0, 1], [authSpacing.sm, 0], Extrapolation.CLAMP),
      overflow: 'hidden' as const,
    };
  });

  const a11yTitle = titleAccent ? `${titleLine1} ${titleAccent}` : titleLine1;

  return (
    <Animated.View style={wrapStyle}>
      <View
        style={styles.copy}
        accessible
        accessibilityRole="header"
        accessibilityLabel={subtitle ? `${a11yTitle}. ${subtitle}` : a11yTitle}
      >
        <Text maxFontSizeMultiplier={1.35} style={styles.title} numberOfLines={2} accessibilityElementsHidden>
          {titleLine1}
          {titleAccent ? (
            <Text style={styles.accent}>{` ${titleAccent}`}</Text>
          ) : null}
        </Text>
        {subtitle ? (
          <Text maxFontSizeMultiplier={1.4} style={styles.subtitle} numberOfLines={2} accessibilityElementsHidden>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {extra ? <View style={styles.extra}>{extra}</View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...authType.titleCompact,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.extrabold,
  },
  accent: {
    color: authColors.accent,
  },
  subtitle: {
    ...authType.caption,
    color: authColors.textSecondary,
  },
  extra: {
    marginTop: authSpacing.xs,
  },
});
