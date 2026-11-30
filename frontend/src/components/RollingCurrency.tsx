import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { colors } from '../theme';

interface RollingCurrencyProps {
  /** Final amount in rupees when rolling ends. Random if omitted. */
  finalAmount?: number;
  prefix?: string;
  durationMs?: number;
  style?: StyleProp<TextStyle>;
  /** Match the card fill so edge fades blend (login hero card is lime). */
  fadeColor?: string;
}

const REEL_LOOPS = 8;
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function formatAmount(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('en-IN');
}

function pickRandomAmount(): number {
  return 18000 + Math.floor(Math.random() * 22000);
}

function buildReel(): number[] {
  const reel: number[] = [];
  for (let loop = 0; loop < REEL_LOOPS; loop += 1) {
    for (const d of DIGITS) reel.push(d);
  }
  return reel;
}

const REEL = buildReel();

function RollingDigitColumn({
  digit,
  height,
  width,
  durationMs,
  delayMs,
  style,
  fadeColor,
}: {
  digit: string;
  height: number;
  width: number;
  durationMs: number;
  delayMs: number;
  style?: StyleProp<TextStyle>;
  fadeColor: string;
}) {
  const target = Number(digit);
  const startLoop = 1;
  const endLoop = REEL_LOOPS - 1;
  const startOffset = -((startLoop * 10) + ((target + 3) % 10)) * height;
  const endOffset = -((endLoop * 10) + target) * height;
  const translateY = useRef(new Animated.Value(startOffset)).current;

  useEffect(() => {
    translateY.setValue(startOffset);
    const animation = Animated.sequence([
      Animated.delay(delayMs),
      Animated.timing(translateY, {
        toValue: endOffset,
        duration: durationMs,
        // Smooth continuous reel that decelerates into the final digit.
        easing: Easing.bezier(0.12, 0.7, 0.16, 1),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [delayMs, durationMs, endOffset, startOffset, translateY]);

  const fadeEdge = Math.max(6, Math.round(height * 0.28));

  return (
    <View style={[styles.digitClip, { height, width }]}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {REEL.map((n, index) => (
          <Text
            key={`${n}-${index}`}
            numberOfLines={1}
            maxFontSizeMultiplier={1.05}
            style={[styles.digit, { height, lineHeight: height, width }, style]}
          >
            {n}
          </Text>
        ))}
      </Animated.View>

      {/* Soft masks so the reel feels infinite instead of hard-clipped. */}
      <LinearGradient
        pointerEvents="none"
        colors={[fadeColor, `${fadeColor}00`]}
        style={[styles.fade, styles.fadeTop, { height: fadeEdge }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[`${fadeColor}00`, fadeColor]}
        style={[styles.fade, styles.fadeBottom, { height: fadeEdge }]}
      />
    </View>
  );
}

/**
 * Demo balance with an infinite odometer-style reel on mount.
 * Digits scroll continuously for a few seconds, then ease onto a random amount.
 */
export function RollingCurrency({
  finalAmount,
  prefix = '₹',
  durationMs = 2800,
  style,
  fadeColor = colors.surprise,
}: RollingCurrencyProps) {
  const target = useMemo(
    () => (typeof finalAmount === 'number' ? Math.round(finalAmount) : pickRandomAmount()),
    [finalAmount],
  );
  const formatted = formatAmount(target);

  const flat = StyleSheet.flatten(style) || {};
  const digitHeight = typeof flat.lineHeight === 'number'
    ? flat.lineHeight
    : typeof flat.fontSize === 'number'
      ? Math.round(Number(flat.fontSize) * 1.15)
      : 36;
  const digitWidth = Math.ceil(digitHeight * 0.58);

  // Left digits finish earlier; ones column keeps spinning longest.
  const digitIndexes = formatted
    .split('')
    .map((ch, index) => (ch >= '0' && ch <= '9' ? index : -1))
    .filter((index) => index >= 0);
  const digitCount = digitIndexes.length;

  return (
    <View style={styles.row} accessibilityLabel={`${prefix}${formatted}`}>
      <Text style={[styles.static, style]} maxFontSizeMultiplier={1.05}>{prefix}</Text>
      {formatted.split('').map((ch, index) => {
        if (ch < '0' || ch > '9') {
          return (
            <Text key={`s-${index}`} style={[styles.static, style]} maxFontSizeMultiplier={1.05}>
              {ch}
            </Text>
          );
        }
        const order = digitIndexes.indexOf(index);
        const delayMs = order * 45;
        const spinMs = durationMs + (digitCount - 1 - order) * 220;
        return (
          <RollingDigitColumn
            key={`d-${index}-${ch}`}
            digit={ch}
            height={digitHeight}
            width={digitWidth}
            durationMs={spinMs}
            delayMs={delayMs}
            style={style}
            fadeColor={fadeColor}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  static: {
    color: colors.accentDark,
  },
  digitClip: {
    overflow: 'hidden',
    position: 'relative',
  },
  digit: {
    textAlign: 'center',
    color: colors.accentDark,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2,
  },
  fadeTop: {
    top: 0,
  },
  fadeBottom: {
    bottom: 0,
  },
});
