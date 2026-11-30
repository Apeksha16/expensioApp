import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

interface CollapsibleSectionProps {
  open: boolean;
  children: React.ReactNode;
  /** Fallback height before the first onLayout measure. */
  estimatedHeight?: number;
  style?: ViewStyle;
}

/**
 * Smooth expand/collapse. Uses an animated height matched to measured content
 * so closed sections leave no phantom gap and open sections don't clip.
 */
export function CollapsibleSection({
  open,
  children,
  estimatedHeight = 88,
  style,
}: CollapsibleSectionProps) {
  const [contentHeight, setContentHeight] = useState(estimatedHeight);
  const progress = useRef(new Animated.Value(open ? 1 : 0)).current;
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? 240 : 200,
      easing: open ? Easing.out(Easing.cubic) : Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [open, progress]);

  const height = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, contentHeight],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0, 1],
  });

  return (
    <Animated.View
      style={[styles.slot, { height, opacity }, style]}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'yes' : 'no-hide-descendants'}
    >
      <View
        style={styles.measure}
        onLayout={(event) => {
          const next = Math.ceil(event.nativeEvent.layout.height);
          if (next > 0 && next !== contentHeight) {
            setContentHeight(next);
          }
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: {
    overflow: 'hidden',
  },
  measure: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
});
