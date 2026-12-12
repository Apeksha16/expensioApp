import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { colors, layout, motion, radius, typography } from '../theme';
import { triggerErrorHaptic } from '../utils/haptics';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  autoFocus?: boolean;
  hasError?: boolean;
  disabled?: boolean;
  inputRef?: React.RefObject<React.ElementRef<typeof TextInput> | null>;
  cellStyle?: ViewStyle;
}

/**
 * Pure helper for processing OTP input text edits, full-code paste,
 * and clean replacement when editing from a failed 6-digit error state.
 */
export function processOtpTextChange(
  currentValue: string,
  nextRawText: string,
  hasError: boolean,
  length = 6,
): string {
  const cleaned = nextRawText.replace(/\D/g, '');

  if (hasError && currentValue.length === length) {
    if (cleaned.length === 0) return '';
    if (cleaned.length < currentValue.length) return cleaned;
    if (cleaned.length > currentValue.length) {
      return cleaned.slice(currentValue.length, currentValue.length + length);
    }
    if (cleaned !== currentValue) return cleaned.slice(0, length);
  }

  return cleaned.slice(0, length);
}

function OtpDigitCell({
  digit,
  index,
  length,
  isActive,
  isFilled,
  hasError,
  reduceMotion,
  cellStyle,
}: {
  digit: string;
  index: number;
  length: number;
  isActive: boolean;
  isFilled: boolean;
  hasError: boolean;
  reduceMotion: boolean;
  cellStyle?: ViewStyle;
}) {
  const scaleAnim = useRef(new Animated.Value(digit ? 1 : 0.92)).current;
  const opacityAnim = useRef(new Animated.Value(digit ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      scaleAnim.setValue(digit ? 1 : 0.92);
      opacityAnim.setValue(digit ? 1 : 0);
      return;
    }
    if (digit) {
      scaleAnim.setValue(0.86);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          tension: 260,
          friction: 14,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: motion.fast,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.92);
      opacityAnim.setValue(0);
    }
  }, [digit, opacityAnim, reduceMotion, scaleAnim]);

  return (
    <View
      accessible={false}
      accessibilityLabel={`Digit ${index + 1} of ${length}${digit ? `, ${digit}` : ', empty'}`}
      style={[
        styles.box,
        isFilled && styles.boxFilled,
        isActive && styles.boxActive,
        hasError && styles.boxError,
        cellStyle,
      ]}
    >
      {digit ? (
        <Animated.Text
          style={[
            styles.digit,
            hasError && styles.digitError,
            {
              transform: [{ scale: scaleAnim }],
              opacity: opacityAnim,
            },
          ]}
        >
          {digit}
        </Animated.Text>
      ) : isActive ? (
        <View style={styles.caret} />
      ) : null}
    </View>
  );
}

/**
 * Shared 6-digit OTP input: large cream boxes, lime focus ring, paste + SMS autofill,
 * auto-advance, and shake on error.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  autoFocus = true,
  hasError = false,
  disabled = false,
  inputRef: externalRef,
  cellStyle,
}: Props) {
  const localRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const inputRef = externalRef || localRef;
  const [isFocused, setIsFocused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const prevError = useRef(false);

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
    if (hasError && !prevError.current) {
      triggerErrorHaptic();
      if (reduceMotion) {
        shakeAnim.setValue(0);
      } else {
        shakeAnim.setValue(0);
        Animated.sequence([
          Animated.timing(shakeAnim, { toValue: 1, duration: 40, useNativeDriver: true }),
          Animated.timing(shakeAnim, { toValue: -1, duration: 50, useNativeDriver: true }),
          Animated.timing(shakeAnim, { toValue: 1, duration: 50, useNativeDriver: true }),
          Animated.timing(shakeAnim, { toValue: -0.6, duration: 40, useNativeDriver: true }),
          Animated.timing(shakeAnim, {
            toValue: 0,
            duration: motion.fast,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
    prevError.current = hasError;
  }, [hasError, reduceMotion, shakeAnim]);

  const activeIndex = Math.min(value.length, length - 1);
  const activeDigitNumber = Math.min(value.length + 1, length);

  const focusInput = () => {
    if (disabled) return;
    if (hasError && value.length === length) {
      onChange('');
    }
    inputRef.current?.focus();
  };

  return (
    <Animated.View
      style={{
        transform: [{
          translateX: shakeAnim.interpolate({
            inputRange: [-1, 1],
            outputRange: [-8, 8],
          }),
        }],
      }}
    >
      <Pressable
        accessibilityLabel={`Enter ${length}-digit verification code, digit ${activeDigitNumber} of ${length}`}
        accessibilityValue={{ text: `${value.length} of ${length} digits entered` }}
        onPress={focusInput}
        style={[styles.slotsRow, disabled && styles.slotsDisabled]}
      >
        {Array.from({ length }, (_, index) => {
          const digit = value[index] ?? '';
          const isActive = isFocused && !disabled && index === activeIndex && value.length < length;
          return (
            <OtpDigitCell
              key={index}
              digit={digit}
              index={index}
              length={length}
              isActive={isActive}
              isFilled={Boolean(digit)}
              hasError={hasError}
              reduceMotion={reduceMotion}
              cellStyle={cellStyle}
            />
          );
        })}

        <TextInput
          ref={inputRef}
          autoFocus={autoFocus}
          editable={!disabled}
          accessibilityLabel={`Digit ${activeDigitNumber} of ${length}, verification code`}
          accessibilityHint={`Enter or paste your ${length}-digit verification code`}
          value={value}
          onChangeText={(text) => {
            const cleaned = processOtpTextChange(value, text, hasError, length);
            onChange(cleaned);
            if (cleaned.length === length && !(hasError && value.length === length && cleaned === value)) {
              onComplete?.(cleaned);
            }
          }}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          keyboardType="number-pad"
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          textContentType="oneTimeCode"
          maxLength={hasError && value.length === length ? length + 1 : length}
          caretHidden
          style={styles.hiddenInput}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slotsRow: {
    position: 'relative',
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: layout.otpBoxGap,
    minHeight: layout.otpBoxHeight,
  },
  slotsDisabled: {
    opacity: 0.55,
  },
  box: {
    // Equal widths: flexBasis 0 + grow, no minWidth that overflows the cream card.
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    height: layout.otpBoxHeight,
    borderRadius: radius.md,
    borderWidth: layout.focusRingWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: {
    borderColor: colors.accentMuted,
    backgroundColor: colors.heroCardBg,
  },
  boxActive: {
    borderColor: colors.focusRingOnCream,
    backgroundColor: colors.surface,
  },
  boxError: {
    borderColor: colors.error,
    backgroundColor: colors.dangerSoft,
  },
  digit: {
    ...typography.otpDigit,
    color: colors.accentDark,
    textAlign: 'center',
  },
  digitError: {
    color: colors.error,
  },
  caret: {
    width: 2,
    height: 22,
    borderRadius: radius.xxs,
    backgroundColor: colors.focusRingOnCream,
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: colors.transparent,
  },
});
