import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  authColors,
  authLayout,
  authMotion,
  authType,
} from '../../auth/tokens';
import { processOtpTextChange } from '../OtpInput';
import { triggerErrorHaptic } from '../../utils/haptics';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  autoFocus?: boolean;
  hasError?: boolean;
  disabled?: boolean;
  inputRef?: React.RefObject<React.ElementRef<typeof TextInput> | null>;
}

/**
 * Auth OTP: 6 boxes ≥48×56, gap 10, filled style + active ring.
 * Hidden TextInput for paste/SMS autofill; backspace moves back; shake + error haptic.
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
}: OtpInputProps) {
  const localRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const inputRef = externalRef || localRef;
  const [isFocused, setIsFocused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const shake = useSharedValue(0);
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
      if (!reduceMotion) {
        shake.value = withSequence(
          withTiming(1, { duration: 40 }),
          withTiming(-1, { duration: 50 }),
          withTiming(1, { duration: 50 }),
          withTiming(-0.6, { duration: 40 }),
          withTiming(0, { duration: authMotion.press, easing: Easing.out(Easing.cubic) }),
        );
      }
    }
    prevError.current = hasError;
  }, [hasError, reduceMotion, shake]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.value * 8 }],
  }));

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
    <Animated.View style={shakeStyle}>
      <Pressable
        accessibilityLabel={`Enter ${length}-digit verification code, digit ${activeDigitNumber} of ${length}`}
        accessibilityValue={{ text: `${value.length} of ${length} digits entered` }}
        onPress={focusInput}
        style={[styles.slotsRow, disabled && styles.slotsDisabled]}
      >
        {Array.from({ length }, (_, index) => {
          const digit = value[index] ?? '';
          const isActive = isFocused && !disabled && index === activeIndex && value.length < length;
          const isFilled = Boolean(digit);
          return (
            <View
              key={index}
              accessible={false}
              accessibilityLabel={`Digit ${index + 1} of ${length}${digit ? `, ${digit}` : ', empty'}`}
              style={[
                styles.box,
                isFilled && styles.boxFilled,
                isActive && styles.boxActive,
                hasError && styles.boxError,
              ]}
            >
              {digit ? (
                <Text style={[styles.digit, hasError && styles.digitError]}>{digit}</Text>
              ) : isActive ? (
                <View style={styles.caret} />
              ) : null}
            </View>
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
          keyboardAppearance="light"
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
    justifyContent: 'space-between',
    gap: authLayout.otpGap,
    minHeight: authLayout.otpBoxHeight,
  },
  slotsDisabled: {
    opacity: 0.55,
  },
  box: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: authLayout.otpBoxWidth,
    height: authLayout.otpBoxHeight,
    borderRadius: 14,
    borderWidth: authLayout.focusRingWidth,
    borderColor: authColors.border,
    backgroundColor: authColors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: {
    borderColor: authColors.accentMuted,
    backgroundColor: authColors.cream,
  },
  boxActive: {
    borderColor: authColors.focusBorder,
    backgroundColor: authColors.white,
  },
  boxError: {
    borderColor: authColors.error,
    backgroundColor: authColors.dangerSoft,
  },
  digit: {
    ...authType.display,
    fontSize: 22,
    lineHeight: 28,
    color: authColors.deepGreen,
    textAlign: 'center',
  },
  digitError: {
    color: authColors.error,
  },
  caret: {
    width: 2,
    height: 22,
    borderRadius: 2,
    backgroundColor: authColors.focusBorder,
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: 'transparent',
  },
});
