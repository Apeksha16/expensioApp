import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors } from '../theme';

interface RollingCurrencyProps {
  /** Final amount in rupees when the reel stops. A sample amount is used when omitted. */
  finalAmount?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  /** Color, family, and size only. The reel measures itself from this style. */
  style?: StyleProp<TextStyle>;
  /** Card fill behind the number, so the edge fade matches. */
  fadeColor?: string;
}

/** Shared reel length used by the login balance and the Budgets summary. */
export const AMOUNT_REEL_DURATION_MS = 2600;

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
    for (const digit of DIGITS) reel.push(digit);
  }
  return reel;
}

const REEL = buildReel();

type Box = { width: number; height: number };

function splitStyle(style?: StyleProp<TextStyle>): { box: ViewStyle; text: TextStyle } {
  const flat = StyleSheet.flatten(style) ?? {};
  const {
    margin,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    marginHorizontal,
    marginVertical,
    alignSelf,
    flex,
    flexGrow,
    flexShrink,
    lineHeight: _lineHeight,
    height: _height,
    width: _width,
    ...text
  } = flat;
  return {
    box: {
      margin,
      marginTop,
      marginBottom,
      marginLeft,
      marginRight,
      marginHorizontal,
      marginVertical,
      alignSelf,
      flex,
      flexGrow,
      flexShrink,
    },
    text,
  };
}

function glyphStyle(text: TextStyle, fontSize: number): TextStyle {
  return {
    fontFamily: text.fontFamily,
    fontSize,
    color: text.color,
    letterSpacing: text.letterSpacing,
    includeFontPadding: false,
  };
}

function fadeWithAlpha(color: string): [string, string] {
  if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    const hex = color.length === 4
      ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`
      : color;
    return [hex, `${hex}00`];
  }
  return [color, 'transparent'];
}

function sameBox(prev: Box | null, next: Box) {
  return prev?.width === next.width && prev?.height === next.height;
}

function Measure({
  sample,
  style,
  onSize,
}: {
  sample: string;
  style: TextStyle;
  onSize: (box: Box) => void;
}) {
  return (
    <Text
      style={[style, styles.measure]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) onSize({ width: Math.ceil(width), height: Math.ceil(height) });
      }}
    >
      {sample}
    </Text>
  );
}

function RollingDigitColumn({
  digit,
  direction,
  slot,
  durationMs,
  delayMs,
  textStyle,
  fadeColor,
}: {
  digit: string;
  direction: 1 | -1;
  slot: Box;
  durationMs: number;
  delayMs: number;
  textStyle: TextStyle;
  fadeColor: string;
}) {
  const target = Number(digit);
  const initialStartOffset = -((1 * 10) + ((target + 3) % 10)) * slot.height;
  const initialEndOffset = -(((REEL_LOOPS - 1) * 10) + target) * slot.height;
  const translateY = useRef(new Animated.Value(initialStartOffset)).current;
  const mountedDigitRef = useRef<number | null>(null);
  const slotHeightRef = useRef(slot.height);

  useEffect(() => {
    const prevDigit = mountedDigitRef.current;
    const prevHeight = slotHeightRef.current;
    slotHeightRef.current = slot.height;

    if (prevDigit === null) {
      mountedDigitRef.current = target;
      translateY.setValue(initialStartOffset);
      const animation = Animated.sequence([
        Animated.delay(delayMs),
        Animated.timing(translateY, {
          toValue: initialEndOffset,
          duration: durationMs,
          easing: Easing.bezier(0.12, 0.7, 0.16, 1),
          useNativeDriver: true,
        }),
      ]);
      animation.start();
      return () => animation.stop();
    }

    if (prevDigit === target) {
      if (prevHeight !== slot.height) {
        translateY.setValue(-(1 * 10 + target) * slot.height);
      }
      return;
    }

    mountedDigitRef.current = target;
    let startIndex: number;
    let endIndex: number;
    let steps: number;
    if (direction >= 0) {
      steps = (target - prevDigit + 10) % 10 || 10;
      startIndex = 1 * 10 + prevDigit;
      endIndex = startIndex + steps;
    } else {
      steps = (prevDigit - target + 10) % 10 || 10;
      startIndex = 2 * 10 + prevDigit;
      endIndex = startIndex - steps;
    }

    translateY.setValue(-startIndex * slot.height);
    const animation = Animated.timing(translateY, {
      toValue: -endIndex * slot.height,
      duration: 520 + steps * 75,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delayMs, direction, durationMs, initialEndOffset, initialStartOffset, slot.height, target, translateY]);

  const fadeEdge = slot.height >= 32 ? Math.round(slot.height * 0.16) : 0;
  const [solid, clear] = fadeWithAlpha(fadeColor);

  return (
    <View style={[styles.digitClip, { height: slot.height, width: slot.width }]}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {REEL.map((n, index) => (
          <Text
            key={`${n}-${index}`}
            numberOfLines={1}
            maxFontSizeMultiplier={1.05}
            style={[textStyle, styles.digit, { height: slot.height, lineHeight: slot.height, width: slot.width }]}
          >
            {n}
          </Text>
        ))}
      </Animated.View>
      {fadeEdge > 0 ? (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={[solid, clear]}
            style={[styles.fade, styles.fadeTop, { height: fadeEdge }]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={[clear, solid]}
            style={[styles.fade, styles.fadeBottom, { height: fadeEdge }]}
          />
        </>
      ) : null}
    </View>
  );
}

function StaticAmount({
  prefix,
  suffix,
  formatted,
  textStyle,
  slotHeight,
}: {
  prefix: string;
  suffix: string;
  formatted: string;
  textStyle: TextStyle;
  slotHeight: number;
}) {
  return (
    <Text
      style={[textStyle, { lineHeight: slotHeight }]}
      maxFontSizeMultiplier={1.05}
      numberOfLines={1}
    >
      {prefix}{formatted}{suffix}
    </Text>
  );
}

/**
 * Odometer amount. Pass any text style — size, family, and color — and the
 * reel measures that face so the same component fits a hero balance or a
 * compact summary.
 */
export function RollingCurrency({
  finalAmount,
  prefix = '₹',
  suffix = '',
  durationMs = AMOUNT_REEL_DURATION_MS,
  style,
  fadeColor = colors.surprise,
}: RollingCurrencyProps) {
  const target = useMemo(
    () => (typeof finalAmount === 'number' ? Math.round(finalAmount) : pickRandomAmount()),
    [finalAmount],
  );
  const prevTargetRef = useRef(target);
  const directionRef = useRef<1 | -1>(1);
  if (target !== prevTargetRef.current) {
    directionRef.current = target >= prevTargetRef.current ? 1 : -1;
    prevTargetRef.current = target;
  }
  const direction = directionRef.current;
  const formatted = formatAmount(target);
  const { box, text } = splitStyle(style);
  const fontSize = typeof text.fontSize === 'number' ? text.fontSize : 16;
  const face = glyphStyle(text, fontSize);

  const [digitBox, setDigitBox] = useState<Box | null>(null);
  const [prefixBox, setPrefixBox] = useState<Box | null>(null);
  const [commaBox, setCommaBox] = useState<Box | null>(null);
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

  const ready = Boolean(digitBox && prefixBox && commaBox);
  const slotHeight = Math.max(digitBox?.height ?? 0, prefixBox?.height ?? 0, commaBox?.height ?? 0);
  const digitSlot: Box | null = digitBox && slotHeight
    ? { width: digitBox.width + 1, height: slotHeight }
    : null;

  const digitIndexes = formatted
    .split('')
    .map((ch, index) => (ch >= '0' && ch <= '9' ? index : -1))
    .filter((index) => index >= 0);
  const digitCount = digitIndexes.length;

  return (
    <View style={[styles.row, box]} accessibilityLabel={`${prefix}${formatted}${suffix}`}>
      <Measure sample="8" style={face} onSize={(box) => setDigitBox((prev) => (sameBox(prev, box) ? prev : box))} />
      <Measure sample={prefix || suffix || '₹'} style={face} onSize={(box) => setPrefixBox((prev) => (sameBox(prev, box) ? prev : box))} />
      <Measure sample="," style={face} onSize={(box) => setCommaBox((prev) => (sameBox(prev, box) ? prev : box))} />
      {reduceMotion && slotHeight > 0 ? (
        <StaticAmount prefix={prefix} suffix={suffix} formatted={formatted} textStyle={face} slotHeight={slotHeight} />
      ) : null}
      {!reduceMotion && ready && digitSlot && prefixBox && commaBox ? (
        <>
          {prefix.length > 0 ? (
            <View style={{ height: slotHeight, justifyContent: 'center' }}>
              <Text style={face} maxFontSizeMultiplier={1.05}>{prefix}</Text>
            </View>
          ) : null}
          {formatted.split('').map((ch, index) => {
            const posFromRight = formatted.length - 1 - index;
            if (ch < '0' || ch > '9') {
              return (
                <View key={`s-${posFromRight}`} style={{ height: slotHeight, width: commaBox.width, justifyContent: 'center', alignItems: 'center' }}>
                  <Text style={face} maxFontSizeMultiplier={1.05}>{ch}</Text>
                </View>
              );
            }
            const order = digitIndexes.indexOf(index);
            return (
              <RollingDigitColumn
                key={`d-${posFromRight}`}
                digit={ch}
                direction={direction}
                slot={digitSlot}
                durationMs={durationMs + (digitCount - 1 - order) * 220}
                delayMs={order * 45}
                textStyle={face}
                fadeColor={fadeColor}
              />
            );
          })}
          {suffix.length > 0 ? (
            <View style={{ height: slotHeight, justifyContent: 'center' }}>
              <Text style={face} maxFontSizeMultiplier={1.05}>{suffix}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  measure: {
    position: 'absolute',
    opacity: 0,
  },
  digitClip: {
    overflow: 'hidden',
  },
  digit: {
    textAlign: 'center',
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  fadeTop: {
    top: 0,
  },
  fadeBottom: {
    bottom: 0,
  },
});
