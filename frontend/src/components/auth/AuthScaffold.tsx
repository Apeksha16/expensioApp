import type { ComponentProps } from 'react';
import React, { useEffect, useState } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, radius, shadows, spacing } from '../../theme';
import { ScreenStatusBar } from '../ScreenStatusBar';
import { AuthHeader } from './AuthHeader';
import { AuthHero } from './AuthHero';

type IconName = ComponentProps<typeof Ionicons>['name'];

interface AuthScaffoldProps {
  onBack?: () => void;
  backAccessibilityLabel?: string;
  step?: number;
  totalSteps?: number;
  showProgressLabel?: boolean;
  icon?: IconName;
  titleLine1: string;
  titleAccent?: string;
  subtitle?: string;
  heroExtra?: React.ReactNode;
  /** Content pinned above the cream card on the dark background (e.g. Log in | Sign up). */
  topSlot?: React.ReactNode;
  children: React.ReactNode;
  /** Content below the cream card (terms, secondary links) — scrolls with the form. */
  belowCard?: React.ReactNode;
  /** Sticky primary CTA bar pinned above the keyboard. */
  stickyFooter?: React.ReactNode;
  /** Soften card chrome when the form is very short. */
  cardStyle?: object;
}

/**
 * Auth layout: safe areas, keyboard-aware scroll, collapsing hero, and a sticky
 * CTA bar that stays visible above the keyboard on every device size.
 */
export function AuthScaffold({
  onBack,
  backAccessibilityLabel,
  step,
  totalSteps,
  showProgressLabel = true,
  icon,
  titleLine1,
  titleAccent,
  subtitle,
  heroExtra,
  topSlot,
  children,
  belowCard,
  stickyFooter,
  cardStyle,
}: AuthScaffoldProps) {
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [stickyHeight, setStickyHeight] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height ?? 0);
      setKeyboardOpen(true);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      setKeyboardOpen(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const onStickyLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.height);
    if (next > 0 && next !== stickyHeight) setStickyHeight(next);
  };

  const stickyBottom = keyboardHeight > 0
    ? keyboardHeight
    : Math.max(insets.bottom, spacing.sm);
  const scrollBottomPad = (stickyFooter ? stickyHeight + spacing.md : spacing.lg)
    + (keyboardHeight > 0 ? 0 : Math.max(insets.bottom - spacing.sm, 0));

  const handleScrollBeginDrag = (_event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Interactive dismiss is handled by keyboardDismissMode; this keeps Android consistent.
    if (Platform.OS === 'android' && keyboardOpen) {
      Keyboard.dismiss();
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenStatusBar surface="dark" />
      <View pointerEvents="none" style={styles.decoration}>
        <View style={styles.glow} />
        <View style={styles.outerRing} />
        <View style={styles.middleRing} />
        <View style={styles.innerDisc} />
      </View>

      <View
        style={[
          styles.frame,
          {
            paddingTop: insets.top + spacing.xs,
            paddingHorizontal: layout.screenMargin,
          },
        ]}
      >
        <AuthHeader
          onBack={onBack}
          backAccessibilityLabel={backAccessibilityLabel}
          step={step}
          totalSteps={totalSteps}
          showProgressLabel={showProgressLabel}
        />

        <ScrollView
          bounces
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
          onScrollBeginDrag={handleScrollBeginDrag}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: scrollBottomPad },
          ]}
        >
          <AuthHero
            icon={icon}
            titleLine1={titleLine1}
            titleAccent={titleAccent}
            subtitle={subtitle}
            extra={heroExtra}
            compact={keyboardOpen}
          />

          {topSlot ? <View style={styles.topSlot}>{topSlot}</View> : null}

          <View
            style={[styles.card, cardStyle]}
            accessibilityLabel={titleAccent ? `${titleLine1} ${titleAccent}` : titleLine1}
          >
            {children}
          </View>

          {belowCard ? <View style={styles.belowCard}>{belowCard}</View> : null}
        </ScrollView>
      </View>

      {stickyFooter ? (
        <View
          onLayout={onStickyLayout}
          style={[
            styles.stickyBar,
            {
              bottom: stickyBottom,
              paddingBottom: keyboardHeight > 0 ? spacing.sm : Math.max(insets.bottom, spacing.sm),
            },
          ]}
        >
          <View style={styles.stickyInner}>{stickyFooter}</View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.heroBg,
  },
  decoration: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: radius.full,
    backgroundColor: colors.heroRingInner,
    top: -40,
    left: -60,
  },
  outerRing: {
    position: 'absolute',
    width: 416,
    height: 416,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.heroRingOuter,
    top: 130,
    right: -208,
  },
  middleRing: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.heroRingMiddle,
    top: 188,
    right: -150,
  },
  innerDisc: {
    position: 'absolute',
    width: 184,
    height: 184,
    borderRadius: radius.full,
    backgroundColor: colors.heroRingInner,
    top: 246,
    right: -92,
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    minHeight: 0,
  },
  scrollContent: {
    flexGrow: 1,
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  topSlot: {
    marginTop: spacing.xxs,
  },
  card: {
    backgroundColor: colors.heroCardBg,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.surfaceInnerBorder,
    // Tighter than screenMargin so dense controls (e.g. 6 OTP boxes) fit evenly.
    paddingHorizontal: layout.cardPadding,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  belowCard: {
    gap: spacing.sm,
    marginTop: spacing.xxs,
  },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    backgroundColor: colors.stickyBarBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stickyBarBorder,
    paddingTop: spacing.sm,
  },
  stickyInner: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.screenMargin,
    gap: spacing.xs,
  },
});
