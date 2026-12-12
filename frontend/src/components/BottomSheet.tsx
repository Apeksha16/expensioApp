import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  findNodeHandle,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import {
  KEYBOARD_BORDER_RADIUS,
  KeyboardStickyView,
  useKeyboardState,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, spacing } from '../theme';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxHeightRatio?: number;
  fixedHeightRatio?: number;
  accessibilityLabel?: string;
  returnFocusRef?: React.RefObject<any>;
  contentStyle?: ViewStyle;
  overlay?: React.ReactNode;
}

const DISMISS_THRESHOLD = 90;
/** How far the keypad's rounded top corners cut into the sheet. */
const KEYBOARD_EDGE = Math.max(KEYBOARD_BORDER_RADIUS, 36);

export function BottomSheet({
  visible,
  onClose,
  children,
  maxHeightRatio = 0.9,
  fixedHeightRatio,
  accessibilityLabel = 'Dialog',
  returnFocusRef,
  contentStyle,
  overlay,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [rendered, setRendered] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);
  const keyboardHeight = useKeyboardState((state) => state.height);

  const translateY = useRef(new Animated.Value(windowHeight)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const sheetRef = useRef<React.ComponentRef<typeof View>>(null);
  const dismissingRef = useRef(false);
  const visibleRef = useRef(visible);
  const closeSeqRef = useRef(0);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  visibleRef.current = visible;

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

  const restoreFocus = useCallback(() => {
    if (returnFocusRef?.current) {
      const node = findNodeHandle(returnFocusRef.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }
  }, [returnFocusRef]);

  useEffect(() => () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const animateClose = useCallback(
    (notifyClose: boolean) => {
      if (dismissingRef.current) return;
      dismissingRef.current = true;
      const seq = ++closeSeqRef.current;
      const duration = reduceMotion ? 0 : 210;
      let finishedOnce = false;

      const finalize = () => {
        if (finishedOnce) return;
        finishedOnce = true;
        if (closeTimerRef.current) {
          clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        if (seq !== closeSeqRef.current) return;
        dismissingRef.current = false;
        if (notifyClose) {
          setRendered(false);
          restoreFocus();
          onClose();
        } else if (!visibleRef.current) {
          setRendered(false);
          restoreFocus();
        }
      };

      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(finalize, duration + 80);

      Animated.parallel([
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: windowHeight,
          duration,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(finalize);
    },
    [onClose, overlayOpacity, reduceMotion, restoreFocus, translateY, windowHeight],
  );

  useEffect(() => {
    if (visible) {
      closeSeqRef.current += 1;
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      dismissingRef.current = false;
      setRendered(true);
      translateY.setValue(reduceMotion ? 0 : windowHeight);
      overlayOpacity.setValue(reduceMotion ? 1 : 0);

      if (!reduceMotion) {
        Animated.parallel([
          Animated.timing(overlayOpacity, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      }

      const focusTimer = setTimeout(() => {
        const node = findNodeHandle(sheetRef.current);
        if (node) AccessibilityInfo.setAccessibilityFocus(node);
      }, 150);

      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        animateClose(true);
        return true;
      });

      return () => {
        clearTimeout(focusTimer);
        backHandler.remove();
      };
    } else if (rendered) {
      animateClose(false);
    }
  }, [visible, reduceMotion, windowHeight]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          gestureState.dy > 6 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dy > DISMISS_THRESHOLD || gestureState.vy > 0.9) {
            animateClose(true);
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 4,
            }).start();
          }
        },
      }),
    [animateClose, translateY],
  );

  if (!rendered) return null;

  const availableHeight = Math.max(260, windowHeight - insets.top - spacing.sm - keyboardHeight);
  const resolvedFixedHeight = fixedHeightRatio
    ? Math.min(windowHeight * fixedHeightRatio, 640, availableHeight)
    : undefined;
  const resolvedMaxHeight = Math.min(windowHeight * maxHeightRatio, availableHeight);
  const keyboardOpen = keyboardHeight > 0;

  return (
    <Modal
      transparent
      visible={rendered}
      animationType="none"
      onRequestClose={() => animateClose(true)}
      statusBarTranslucent
    >
      <View style={[styles.keyboardWrap, { paddingTop: insets.top + spacing.sm }]}>
        <Animated.View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.backdrop, { opacity: overlayOpacity }]}
        >
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            style={StyleSheet.absoluteFill}
            onPress={() => animateClose(true)}
          />
        </Animated.View>

        {keyboardOpen ? (
          <KeyboardStickyView
            pointerEvents="none"
            offset={{ closed: 0, opened: KEYBOARD_EDGE }}
            style={styles.keyboardEdgeWrap}
          >
            <View style={styles.keyboardEdge} />
          </KeyboardStickyView>
        ) : null}

        <KeyboardStickyView style={styles.stickySheet}>
          <Animated.View
            ref={sheetRef}
            accessibilityViewIsModal
            accessibilityLabel={accessibilityLabel}
            style={[
              styles.sheet,
              {
                maxHeight: resolvedMaxHeight,
                ...(resolvedFixedHeight ? { height: resolvedFixedHeight } : {}),
                ...(keyboardOpen && !resolvedFixedHeight ? { height: resolvedMaxHeight } : {}),
                paddingBottom: keyboardOpen ? spacing.sm : Math.max(insets.bottom, spacing.md),
                transform: [{ translateY }],
              },
              contentStyle,
            ]}
          >
            <View {...panResponder.panHandlers} style={styles.handleZone}>
              <View style={styles.handle} />
            </View>
            <View style={keyboardOpen ? styles.bodyOpen : styles.body}>
              {children}
            </View>
          </Animated.View>
        </KeyboardStickyView>
        {overlay}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  stickySheet: {
    zIndex: 1,
    width: '100%',
  },
  keyboardEdgeWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  keyboardEdge: {
    height: KEYBOARD_EDGE,
    backgroundColor: colors.background,
  },
  body: {
    flexShrink: 1,
    minHeight: 0,
  },
  bodyOpen: {
    flex: 1,
    minHeight: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    ...shadows.card,
  },
  handleZone: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.border,
  },
});
