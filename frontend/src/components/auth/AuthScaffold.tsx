import React, { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  KEYBOARD_HAS_ROUNDED_CORNERS,
  KeyboardAwareScrollView,
  KeyboardEffects,
  KeyboardStickyView,
  useKeyboardHandler,
  useKeyboardState,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  authColors,
  authLayout,
  authMotion,
  authSpacing,
} from '../../auth/tokens';
import { ScreenStatusBar } from '../ScreenStatusBar';
import { AuthHero } from './AuthHero';
import { AuthTopBar } from './AuthTopBar';
import { SheetIntro } from './SheetIntro';

interface RightAction {
  label: string;
  onPress: () => void;
  a11yLabel?: string;
}

interface AuthScaffoldProps {
  onBack?: () => void;
  backA11yLabel?: string;
  /** @deprecated Prefer backA11yLabel */
  backAccessibilityLabel?: string;
  step?: number;
  totalSteps?: number;
  rightAction?: RightAction;
  titleLine1: string;
  titleAccent?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** @deprecated Prefer footer */
  stickyFooter?: React.ReactNode;
  sheetExtra?: React.ReactNode;
  /** @deprecated Prefer sheetExtra */
  belowCard?: React.ReactNode;
  topSlot?: React.ReactNode;
  /** Large centered AuthLottieIcon (or other decorative hero content). */
  heroExtra?: React.ReactNode;
  /**
   * compact — slim green top bar; title in cream sheet.
   * hero (default) — taller green AuthHero + centered Lottie.
   */
  density?: 'compact' | 'hero';
  /**
   * full — collapse entire hero (legacy).
   * extra (default) — keep title/subtitle; only collapse heroExtra.
   */
  heroCollapse?: 'full' | 'extra';
  /**
   * fill — cream sheet expands to fill leftover height.
   * content (default) — sheet hugs form height; green hero absorbs remaining space.
   */
  sheetFit?: 'fill' | 'content';
  /**
   * dock — CTA pinned to sheet bottom (good for multi-field).
   * attach (default) — CTA sits directly under the form; still sticky above keyboard.
   */
  footerMode?: 'dock' | 'attach';
  /**
   * When true (API in flight), block back press, swipe-back, and top-bar actions
   * until the request finishes and navigation completes.
   */
  busy?: boolean;
}

/**
 * iOS 26 rounded keyboards leave a visual gap above the frame; pull sticky
 * content into that band so the cream sheet meets the keyboard edge.
 */
const STICKY_OPENED_OFFSET = KEYBOARD_HAS_ROUNDED_CORNERS ? -11 : 0;
const STICKY_OFFSET = { closed: 0, opened: STICKY_OPENED_OFFSET } as const;

/**
 * Auth keyboard system — ONE avoidance path:
 * KeyboardAwareScrollView + KeyboardStickyView (never KeyboardAvoidingView).
 * Cream always continues under the translucent keyboard (no green wedges).
 */
export function AuthScaffold({
  onBack,
  backA11yLabel,
  backAccessibilityLabel,
  step,
  totalSteps,
  rightAction,
  titleLine1,
  titleAccent,
  subtitle,
  children,
  footer,
  stickyFooter,
  sheetExtra,
  belowCard,
  topSlot,
  heroExtra,
  density = 'hero',
  heroCollapse = 'extra',
  sheetFit = 'content',
  footerMode = 'attach',
  busy = false,
}: AuthScaffoldProps) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardState((state) => state.isVisible);
  const { height: keyboardHeight } = useReanimatedKeyboardAnimation();
  const collapseProgress = useSharedValue(0);
  const reduceMotion = useSharedValue(0);

  const resolvedBackLabel = backA11yLabel ?? backAccessibilityLabel ?? 'Go back';

  // Lock swipe-back / interactive pop while an auth API request is in flight.
  useEffect(() => {
    navigation.setOptions({
      gestureEnabled: !busy,
      fullScreenGestureEnabled: !busy,
    });
  }, [busy, navigation]);

  // Block hardware back / swipe GO_BACK while busy. Allow PUSH/REPLACE/POP
  // from auth-phase sync so successful API navigations still complete.
  useEffect(() => {
    if (!busy) return undefined;
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      const actionType = event.data.action.type;
      if (actionType === 'GO_BACK' || actionType === 'POP_TO_TOP') {
        event.preventDefault();
      }
    });
    return unsubscribe;
  }, [busy, navigation]);
  const resolvedFooter = footer ?? stickyFooter;
  const resolvedSheetExtra = sheetExtra ?? belowCard;
  const isCompact = density === 'compact';
  const keepHeroTitle = !isCompact && heroCollapse === 'extra';
  const sheetHugsContent = sheetFit === 'content';
  const attachFooter = footerMode === 'attach' && Boolean(resolvedFooter);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) reduceMotion.value = enabled ? 1 : 0;
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      reduceMotion.value = enabled ? 1 : 0;
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, [reduceMotion]);

  useKeyboardHandler(
    {
      onStart: (e) => {
        'worklet';
        const open = e.height > 0;
        if (reduceMotion.value) {
          collapseProgress.value = open ? 1 : 0;
          return;
        }
        collapseProgress.value = withTiming(open ? 1 : 0, {
          duration: authMotion.collapse,
          easing: Easing.out(Easing.cubic),
        });
      },
      onEnd: (e) => {
        'worklet';
        const open = e.height > 0;
        if (reduceMotion.value) {
          collapseProgress.value = open ? 1 : 0;
          return;
        }
        collapseProgress.value = withTiming(open ? 1 : 0, {
          duration: authMotion.collapse,
          easing: Easing.out(Easing.cubic),
        });
      },
    },
    [],
  );

  /**
   * Fixed cream band pinned to the screen bottom. Height tracks keyboard on the
   * UI thread so when the sticky sheet lifts, green never peeks through.
   */
  const underKeyboardCreamStyle = useAnimatedStyle(() => ({
    height: Math.max(-keyboardHeight.value, 0),
  }));

  const showProgress =
    typeof step === 'number'
    && typeof totalSteps === 'number'
    && totalSteps >= 2;

  const footerPadding = {
    paddingBottom: keyboardVisible
      ? authSpacing.sm
      : Math.max(insets.bottom, authSpacing.sm),
  };

  const tightAttach = attachFooter && sheetHugsContent;

  const footerNode = resolvedFooter ? (
    <View
      style={[
        styles.footer,
        attachFooter ? styles.footerInFlow : styles.footerDocked,
        tightAttach && styles.footerTight,
        attachFooter
          ? {
              paddingBottom: keyboardVisible
                ? 0
                : Math.max(insets.bottom, authSpacing.sm),
            }
          : footerPadding,
      ]}
    >
      {resolvedFooter}
    </View>
  ) : null;

  const sheetBody = (
    <View
      style={[
        styles.sheet,
        sheetHugsContent ? styles.sheetContentFit : styles.sheetFill,
      ]}
    >
      <KeyboardAwareScrollView
        style={sheetHugsContent ? styles.scrollHug : styles.scrollDock}
        contentContainerStyle={[
          attachFooter ? styles.scrollContentAttach : styles.scrollContent,
          sheetHugsContent && styles.scrollContentHug,
          sheetHugsContent && keyboardVisible && styles.scrollContentHugKeyboard,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false}
        // Content-fit sheets already lift with KeyboardStickyView — aware insets
        // would double-count keyboard height and leave a huge empty cream band.
        enabled={!sheetHugsContent}
        bottomOffset={
          sheetHugsContent
            ? 0
            : resolvedFooter
              ? (attachFooter ? authSpacing.lg : authLayout.ctaHeight + authSpacing.xl)
              : authSpacing.lg
        }
        extraKeyboardSpace={0}
        bounces={false}
        scrollEnabled={!sheetHugsContent || keyboardVisible}
      >
        {isCompact ? (
          <SheetIntro
            titleLine1={titleLine1}
            titleAccent={titleAccent}
            subtitle={subtitle}
            extra={heroExtra}
            collapseProgress={collapseProgress}
          />
        ) : null}
        {topSlot ? <View style={styles.topSlot}>{topSlot}</View> : null}
        {children}
        {resolvedSheetExtra ? (
          <View style={styles.sheetExtra}>{resolvedSheetExtra}</View>
        ) : null}
        {attachFooter ? (
          <View style={[styles.attachFooter, tightAttach && styles.attachFooterTight]}>
            {footerNode}
          </View>
        ) : !sheetHugsContent ? (
          <View style={styles.flexPad} />
        ) : null}
      </KeyboardAwareScrollView>

      {!attachFooter && footerNode ? (
        <KeyboardStickyView offset={STICKY_OFFSET}>
          {footerNode}
        </KeyboardStickyView>
      ) : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <ScreenStatusBar surface="dark" />

      <View
        style={[
          styles.headerZone,
          isCompact && styles.headerZoneCompact,
          sheetHugsContent && styles.headerZoneGrow,
          { paddingTop: insets.top },
        ]}
      >
        {!isCompact ? (
          <View pointerEvents="none" style={styles.glowWrap}>
            <LinearGradient
              colors={[authColors.glowLime, 'transparent']}
              start={{ x: 0.15, y: 0 }}
              end={{ x: 0.85, y: 1 }}
              style={styles.glow}
            />
          </View>
        ) : null}

        <View style={[styles.headerInner, sheetHugsContent && styles.headerInnerGrow]}>
          <AuthTopBar
            onBack={onBack}
            backA11yLabel={resolvedBackLabel}
            backDisabled={busy}
            step={showProgress ? step : undefined}
            totalSteps={showProgress ? totalSteps : undefined}
            rightAction={rightAction}
            compactTitle={keepHeroTitle ? undefined : titleLine1}
            compactAccent={keepHeroTitle ? undefined : titleAccent}
            collapseProgress={collapseProgress}
          />
          {!isCompact ? (
            <AuthHero
              titleLine1={titleLine1}
              titleAccent={titleAccent}
              subtitle={subtitle}
              extra={heroExtra}
              collapseMode={heroCollapse}
              collapseProgress={collapseProgress}
            />
          ) : null}
        </View>
      </View>

      {/* Cream underlay behind the keyboard — must sit under the sheet in z-order. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.underKeyboardCream, underKeyboardCreamStyle]}
      />

      {sheetHugsContent ? (
        <KeyboardStickyView offset={STICKY_OFFSET} style={styles.stickySheet}>
          {sheetBody}
        </KeyboardStickyView>
      ) : (
        sheetBody
      )}

      {/*
        Official iOS 26 backdrop. rounded=false so cream covers the full keyboard
        bounds (including corner wedges) instead of matching the rounded mask.
      */}
      <KeyboardEffects rounded={false} offset={STICKY_OFFSET}>
        <View style={styles.keyboardCream} />
      </KeyboardEffects>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: authColors.deepGreen,
  },
  headerZone: {
    backgroundColor: authColors.deepGreen,
    paddingHorizontal: authSpacing.screenMargin,
    paddingBottom: authSpacing.sm,
    overflow: 'hidden',
  },
  headerZoneCompact: {
    paddingBottom: authSpacing.xs,
  },
  headerZoneGrow: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  glowWrap: {
    ...StyleSheet.absoluteFill,
  },
  glow: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    top: -80,
    left: -40,
  },
  headerInner: {
    width: '100%',
    maxWidth: authLayout.maxContentWidth,
    alignSelf: 'center',
  },
  headerInnerGrow: {
    flex: 1,
    paddingBottom: authSpacing.md,
  },
  underKeyboardCream: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: authColors.sheetBg,
    zIndex: 0,
  },
  stickySheet: {
    zIndex: 1,
    flexGrow: 0,
    flexShrink: 0,
    width: '100%',
  },
  sheet: {
    backgroundColor: authColors.sheetBg,
    borderTopLeftRadius: authLayout.sheetRadius,
    borderTopRightRadius: authLayout.sheetRadius,
    overflow: 'hidden',
  },
  sheetFill: {
    flex: 1,
    zIndex: 1,
  },
  sheetContentFit: {
    flex: 0,
    flexGrow: 0,
    flexShrink: 0,
  },
  scrollDock: {
    flex: 1,
  },
  scrollHug: {
    flexGrow: 0,
    flexShrink: 0,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: authSpacing.screenMargin,
    paddingTop: authSpacing.lg,
    paddingBottom: authSpacing.sm,
    gap: authSpacing.md,
    width: '100%',
    maxWidth: authLayout.maxContentWidth,
    alignSelf: 'center',
  },
  scrollContentAttach: {
    flexGrow: 1,
    paddingHorizontal: authSpacing.screenMargin,
    paddingTop: authSpacing.lg,
    paddingBottom: Math.max(authSpacing.lg, 24),
    gap: authSpacing.md,
    width: '100%',
    maxWidth: authLayout.maxContentWidth,
    alignSelf: 'center',
  },
  scrollContentHug: {
    flexGrow: 0,
    flexShrink: 0,
    paddingTop: authSpacing.md,
    paddingBottom: authSpacing.xs,
    gap: authSpacing.xs,
  },
  scrollContentHugKeyboard: {
    paddingBottom: 0,
  },
  attachFooter: {
    marginTop: authSpacing.sm,
  },
  attachFooterTight: {
    marginTop: 0,
  },
  flexPad: {
    flexGrow: 1,
    minHeight: authSpacing.sm,
  },
  topSlot: {
    marginBottom: authSpacing.xxs,
  },
  sheetExtra: {
    gap: authSpacing.sm,
  },
  footer: {
    backgroundColor: authColors.sheetBg,
    paddingTop: authSpacing.sm,
    gap: authSpacing.xs,
    width: '100%',
    maxWidth: authLayout.maxContentWidth,
    alignSelf: 'center',
  },
  footerTight: {
    paddingTop: 0,
  },
  footerInFlow: {
    paddingHorizontal: 0,
  },
  footerDocked: {
    paddingHorizontal: authSpacing.screenMargin,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(18, 22, 20, 0.06)',
  },
  keyboardCream: {
    flex: 1,
    backgroundColor: authColors.sheetBg,
  },
});
