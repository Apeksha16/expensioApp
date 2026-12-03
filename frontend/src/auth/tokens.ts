/**
 * Auth-only design tokens. Screens and auth components should import from here
 * instead of hardcoding sizes/colors. Re-exports useful theme refs for convenience.
 */
import {
  colors as themeColors,
  fontFamilies,
  motion as themeMotion,
  spacing as themeSpacing,
} from '../theme';

export { fontFamilies };

export const authColors = {
  deepGreen: themeColors.heroBg, // #0C3D2C
  lime: themeColors.surprise, // #C6F36B
  cream: themeColors.background, // #F6F4EE
  white: themeColors.white,
  textPrimary: themeColors.textPrimary,
  textSecondary: themeColors.textSecondary,
  error: themeColors.error,
  border: themeColors.controlBorder,
  focusBorder: themeColors.accentDark,
  focusRing: themeColors.focusRing, // lime outer ring
  sheetBg: themeColors.background,
  accent: themeColors.accent, // #146B45
  heroText: themeColors.heroText,
  heroTextMuted: themeColors.heroTextMuted,
  heroTextSubtle: themeColors.heroTextSubtle,
  heroBorder: themeColors.heroBorder,
  heroIconBg: themeColors.heroIconBg,
  heroTrackIdle: themeColors.heroTrackIdle,
  dangerSoft: themeColors.dangerSoft,
  dangerBorder: themeColors.dangerBorder,
  accentSoft: themeColors.accentSoft,
  accentMuted: themeColors.accentMuted,
  surfaceMuted: themeColors.surfaceMuted,
  disabledBg: themeColors.disabledBg,
  disabledText: themeColors.disabledText,
  glowLime: 'rgba(198, 243, 107, 0.08)',
} as const;

export const authType = {
  display: {
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -1.1,
    fontFamily: fontFamilies.extrabold,
  },
  titleCompact: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
    fontFamily: fontFamilies.bold,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.1,
    fontFamily: fontFamilies.medium,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilies.semibold,
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: -0.1,
    fontFamily: fontFamilies.regular,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilies.regular,
  },
  button: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.15,
    fontFamily: fontFamilies.bold,
  },
} as const;

/** 4/8 spacing grid from theme.spacing */
export const authSpacing = {
  xxs: themeSpacing.xxs, // 4
  xs: themeSpacing.xs, // 8
  sm: themeSpacing.sm, // 12
  md: themeSpacing.md, // 16
  lg: themeSpacing.lg, // 24
  xl: themeSpacing.xl, // 32
  xxl: themeSpacing.xxl, // 40
  xxxl: themeSpacing.xxxl, // 48
  screenMargin: 24,
  fieldGap: themeSpacing.sm,
  sheetPadding: themeSpacing.md,
} as const;

export const authLayout = {
  topBarHeight: 56,
  hit: 48,
  heroHeight: 96,
  fieldHeight: 52,
  ctaHeight: 56,
  iconTile: 64,
  /** Large centered useAnimations Lottie in auth heroes. */
  heroLottie: 280,
  sheetRadius: 32,
  fieldRadius: 16,
  otpBoxWidth: 48,
  otpBoxHeight: 56,
  otpGap: 10,
  focusRingWidth: 2,
  maxContentWidth: 520,
  iconSize: 24,
} as const;

export const authMotion = {
  collapse: 200,
  press: 150,
  easingOut: themeMotion.easingOut,
} as const;

export const authTokens = {
  colors: authColors,
  type: authType,
  spacing: authSpacing,
  layout: authLayout,
  motion: authMotion,
  fontFamilies,
} as const;

export type AuthTokens = typeof authTokens;
