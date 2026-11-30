import Ionicons from '@expo/vector-icons/Ionicons';
import React, { forwardRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { fontFamilies, colors, layout, radius, spacing, textInputTypography, typography } from '../theme';
import { FieldError } from './FieldError';

interface Props extends TextInputProps {
  label?: string;
  error?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  fieldStyle?: object;
  showPasswordToggle?: boolean;
}

export const InputField = forwardRef<React.ElementRef<typeof TextInput>, Props>(function InputField(
  {
    label,
    error,
    leftElement,
    rightElement,
    fieldStyle,
    style,
    secureTextEntry,
    showPasswordToggle = Boolean(secureTextEntry),
    onFocus,
    onBlur,
    ...rest
  },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const effectiveSecureTextEntry = Boolean(secureTextEntry) && !revealed;

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.field,
          fieldStyle,
          focused && styles.fieldFocused,
          error ? styles.fieldError : null,
        ]}
      >
        {leftElement}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textTertiary}
          secureTextEntry={effectiveSecureTextEntry}
          style={[styles.input, style]}
          // Prevent Android from adding extra font padding that clips glyphs.
          {...(Platform.OS === 'android' ? { includeFontPadding: false, textAlignVertical: 'center' as const } : {})}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...rest}
        />
        {showPasswordToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            accessibilityState={{ checked: revealed }}
            onPress={() => setRevealed((prev) => !prev)}
            hitSlop={4}
            style={({ pressed }) => [styles.eyeButton, pressed && styles.eyePressed]}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.textSecondary}
            />
          </Pressable>
        ) : null}
        {rightElement}
      </View>
      <FieldError message={error} />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xxs,
  },
  label: {
    ...typography.captionMedium,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
  },
  field: {
    height: layout.inputHeight,
    borderRadius: radius.input,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  fieldFocused: {
    borderColor: colors.focusRingOnCream,
    borderWidth: layout.focusRingWidth,
  },
  fieldError: {
    borderColor: colors.error,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    ...textInputTypography(typography.body),
    color: colors.textPrimary,
    // Vertical padding + lineHeight clips text inside fixed-height fields on iOS.
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  eyeButton: {
    width: layout.headerButtonSize,
    height: layout.headerButtonSize,
    marginRight: -spacing.xs,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyePressed: {
    backgroundColor: colors.surfaceMuted,
  },
});
