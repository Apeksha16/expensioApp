import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, layout, motion, radius, spacing, typography } from '../../theme';

interface AuthHeroProps {
  icon?: keyof typeof Ionicons.glyphMap;
  titleLine1: string;
  titleAccent?: string;
  subtitle?: string;
  /** Extra content under the subtitle (e.g. masked phone chip). */
  extra?: React.ReactNode;
  /** When true, collapses icon + two-line title into a compact one-line title. */
  compact?: boolean;
}

/**
 * Auth hero: icon tile + highlighted headline. Collapses when the keyboard opens
 * so the form and sticky CTA keep usable space on small devices.
 */
export function AuthHero({
  icon,
  titleLine1,
  titleAccent,
  subtitle,
  extra,
  compact = false,
}: AuthHeroProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const progress = useRef(new Animated.Value(compact ? 1 : 0)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(compact ? 1 : 0);
      return;
    }
    Animated.timing(progress, {
      toValue: compact ? 1 : 0,
      duration: motion.base,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [compact, progress, reduceMotion]);

  const iconHeight = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [layout.iconTileSize + spacing.sm, 0],
  });
  const iconOpacity = progress.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [1, 0, 0],
  });
  const expandedOpacity = progress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [1, 0, 0],
  });
  const compactOpacity = progress.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [0, 0, 1],
  });
  const expandedMaxHeight = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [120, 0],
  });
  const compactMaxHeight = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 40],
  });
  const subtitleMaxHeight = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [56, 0],
  });

  const compactTitle = titleAccent ? `${titleLine1} ${titleAccent}` : titleLine1;

  return (
    <View style={styles.wrap}>
      {icon ? (
        <Animated.View style={[styles.iconSlot, { height: iconHeight, opacity: iconOpacity }]}>
          <View style={styles.iconTile} accessibilityElementsHidden={compact}>
            <Ionicons name={icon} size={layout.iconSize} color={colors.surprise} />
          </View>
        </Animated.View>
      ) : null}

      <Animated.View
        style={[styles.expandedTitle, { maxHeight: expandedMaxHeight, opacity: expandedOpacity }]}
        accessibilityElementsHidden={compact}
        importantForAccessibility={compact ? 'no-hide-descendants' : 'yes'}
      >
        <Text maxFontSizeMultiplier={1.35} style={styles.title}>
          {titleLine1}
          {titleAccent ? (
            <>
              {'\n'}
              <Text maxFontSizeMultiplier={1.35} style={styles.titleAccent}>{titleAccent}</Text>
            </>
          ) : null}
        </Text>
      </Animated.View>

      <Animated.View
        style={[styles.compactTitleWrap, { maxHeight: compactMaxHeight, opacity: compactOpacity }]}
        accessibilityElementsHidden={!compact}
        importantForAccessibility={compact ? 'yes' : 'no-hide-descendants'}
      >
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.compactTitle}>
          {titleLine1}
          {titleAccent ? (
            <Text style={styles.titleAccent}>{` ${titleAccent}`}</Text>
          ) : null}
        </Text>
      </Animated.View>

      {subtitle ? (
        <Animated.View style={{ maxHeight: subtitleMaxHeight, opacity: expandedOpacity }}>
          <Text maxFontSizeMultiplier={1.4} style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        </Animated.View>
      ) : null}

      {extra ? <View style={styles.extra}>{extra}</View> : null}

      {/* Screen-reader always gets the full title regardless of compact state */}
      <Text style={styles.srOnly} accessibilityLabel={compactTitle}>
        {compactTitle}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
    paddingHorizontal: spacing.xxs,
  },
  iconSlot: {
    overflow: 'hidden',
    justifyContent: 'flex-start',
  },
  iconTile: {
    width: layout.iconTileSize,
    height: layout.iconTileSize,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.heroBorder,
    backgroundColor: colors.heroIconBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedTitle: {
    overflow: 'hidden',
  },
  title: {
    ...typography.display,
    color: colors.heroText,
  },
  titleAccent: {
    color: colors.surprise,
  },
  compactTitleWrap: {
    overflow: 'hidden',
    justifyContent: 'center',
  },
  compactTitle: {
    ...typography.title,
    color: colors.heroText,
  },
  subtitle: {
    ...typography.bodyMedium,
    color: colors.heroTextMuted,
    maxWidth: 340,
  },
  extra: {
    marginTop: spacing.xxs,
  },
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
});
