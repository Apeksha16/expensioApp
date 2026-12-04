import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, layout, radius, spacing } from '../theme';

const ShimmerProgress = createContext<Animated.Value | null>(null);

/** One sweep shared by every bone inside, so the module shimmers in step. */
export function ShimmerGroup({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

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
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, reduceMotion]);

  return (
    <ShimmerProgress.Provider value={reduceMotion ? null : progress}>
      <View style={style}>{children}</View>
    </ShimmerProgress.Provider>
  );
}

export function ShimmerBone({
  width,
  height,
  borderRadius = radius.sm,
  tone = 'light',
  style,
}: {
  width: number | `${number}%`;
  height: number;
  borderRadius?: number;
  tone?: 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useContext(ShimmerProgress);
  const [boneWidth, setBoneWidth] = useState(0);
  const travel = boneWidth > 0 && progress
    ? progress.interpolate({ inputRange: [0, 1], outputRange: [-boneWidth, boneWidth] })
    : 0;
  const highlight = tone === 'dark'
    ? ['rgba(255,255,255,0)', 'rgba(255,255,255,0.28)', 'rgba(255,255,255,0)'] as const
    : ['rgba(255,255,255,0)', 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)'] as const;

  return (
    <View
      onLayout={(event) => setBoneWidth(event.nativeEvent.layout.width)}
      style={[
        styles.bone,
        tone === 'dark' ? styles.boneDark : styles.boneLight,
        { width, height, borderRadius },
        style,
      ]}
    >
      {progress && boneWidth > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.sheen, { width: boneWidth * 0.7, transform: [{ translateX: travel }] }]}>
          <LinearGradient colors={highlight} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.sheenFill} />
        </Animated.View>
      ) : null}
    </View>
  );
}

interface SkeletonBoxProps {
  width: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export function SkeletonBox({
  width,
  height,
  borderRadius = radius.sm,
  style,
}: SkeletonBoxProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const opacity = useRef(new Animated.Value(0.55)).current;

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
      opacity.setValue(0.65);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduceMotion]);

  return (
    <Animated.View
      style={[
        styles.box,
        { width, height, borderRadius, opacity },
        style,
      ]}
    />
  );
}

export function FriendRowSkeleton({ showDivider = false }: { showDivider?: boolean }) {
  return (
    <View>
      <View
        accessible
        accessibilityLabel="Loading participant"
        style={styles.row}
      >
        <SkeletonBox width={44} height={44} borderRadius={radius.full} />
        <View style={styles.meta}>
          <SkeletonBox width="52%" height={14} borderRadius={radius.xs} />
          <SkeletonBox width="36%" height={11} borderRadius={radius.xs} />
        </View>
        <SkeletonBox width={16} height={16} borderRadius={radius.xs} />
      </View>
      {showDivider ? <View style={styles.divider} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surfaceMuted,
  },
  bone: {
    overflow: 'hidden',
  },
  boneLight: {
    backgroundColor: colors.surfaceMuted,
  },
  boneDark: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  sheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  sheenFill: {
    flex: 1,
  },
  row: {
    minHeight: layout.rowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: layout.cardPadding,
    backgroundColor: colors.surface,
  },
  meta: {
    flex: 1,
    gap: spacing.xs,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: layout.rowDividerInset,
  },
});
