import Ionicons from '@expo/vector-icons/Ionicons';
import React, { forwardRef, memo, useCallback, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import {
  authColors,
  authLayout,
  authSpacing,
  authType,
  fontFamilies,
} from '../../auth/tokens';
import { textInputTypography, typography } from '../../theme';
import { AuthValidCheck } from './AuthValidCheck';

export interface FieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string;
  helper?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerStyle?: ViewStyle;
  inputStyle?: TextInputProps['style'];
  /** Force showing error even if focused (rare). */
  forceShowError?: boolean;
  /** Show animated green check when the value has passed validation. */
  showValidCheck?: boolean;
}

const FieldLabel = memo(function FieldLabel({
  label,
  nativeID,
}: {
  label: string;
  nativeID?: string;
}) {
  return (
    <Text nativeID={nativeID} style={styles.label}>
      {label}
    </Text>
  );
});

const FieldErrorRow = memo(function FieldErrorRow({ message }: { message: string }) {
  return (
    <View style={styles.errorRow} accessibilityRole="alert">
      <Ionicons name="alert-circle" size={14} color={authColors.error} />
      <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.errorText}>
        {message}
      </Text>
    </View>
  );
});

/**
 * Auth text field: 52pt, radius 16, white fill, 1px border.
 * Focus = deep-green border (no lime outer ring). Error never shown while focused+untouched.
 */
export const Field = forwardRef<React.ElementRef<typeof TextInput>, FieldProps>(
  function Field(
    {
      label,
      error,
      helper,
      leftElement,
      rightElement,
      containerStyle,
      inputStyle,
      forceShowError,
      showValidCheck,
      onFocus,
      onBlur,
      onChangeText,
      editable = true,
      ...rest
    },
    ref,
  ) {
    const [focused, setFocused] = useState(false);
    const [touched, setTouched] = useState(false);
    const [submitPinned, setSubmitPinned] = useState(false);
    const labelId = label ? `auth-field-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined;

    // Pin errors from failed submit so they remain visible on the focused field.
    // Untouched + focused + no submit pin ⇒ never show (per validation timing).
    React.useEffect(() => {
      if (error) {
        if (forceShowError || !touched) setSubmitPinned(true);
      } else {
        setSubmitPinned(false);
      }
    }, [error, forceShowError, touched]);

    const showError = Boolean(
      error
      && (forceShowError || submitPinned || (touched && !focused)),
    );

    const handleFocus = useCallback(
      (event: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => {
        setFocused(true);
        onFocus?.(event);
      },
      [onFocus],
    );

    const handleBlur = useCallback(
      (event: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => {
        setFocused(false);
        setTouched(true);
        onBlur?.(event);
      },
      [onBlur],
    );

    const handleChangeText = useCallback(
      (text: string) => {
        onChangeText?.(text);
      },
      [onChangeText],
    );

    return (
      <View style={[styles.wrap, containerStyle]}>
        {label ? <FieldLabel label={label} nativeID={labelId} /> : null}

        <View
          style={[
            styles.field,
            focused && editable && styles.fieldFocused,
            showError && styles.fieldError,
            !editable && styles.fieldDisabled,
          ]}
        >
          {leftElement}
          <TextInput
            ref={ref}
            editable={editable}
            placeholderTextColor={authColors.textSecondary}
            accessibilityLabelledBy={labelId}
            style={[styles.input, !editable && styles.inputDisabled, inputStyle]}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChangeText={handleChangeText}
            {...(Platform.OS === 'android'
              ? { includeFontPadding: false, textAlignVertical: 'center' as const }
              : {})}
            {...rest}
            keyboardAppearance="light"
          />
          {rightElement}
          <AuthValidCheck
            visible={Boolean(showValidCheck) && !showError && editable}
            accessibilityLabel="Valid input"
          />
        </View>

        {showError ? (
          <FieldErrorRow message={error!} />
        ) : helper ? (
          <Text style={styles.helper} numberOfLines={2}>
            {helper}
          </Text>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrap: {
    gap: authSpacing.xxs,
  },
  label: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
  },
  field: {
    height: authLayout.fieldHeight,
    borderRadius: authLayout.fieldRadius,
    backgroundColor: authColors.white,
    borderWidth: 1,
    borderColor: authColors.border,
    paddingHorizontal: authSpacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
  },
  fieldFocused: {
    borderColor: authColors.focusBorder,
  },
  fieldError: {
    borderColor: authColors.error,
  },
  fieldDisabled: {
    backgroundColor: authColors.disabledBg,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    paddingVertical: 0,
    color: authColors.textPrimary,
    ...textInputTypography(typography.body),
  },
  inputDisabled: {
    color: authColors.disabledText,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: authSpacing.xxs,
  },
  errorText: {
    flex: 1,
    ...authType.caption,
    lineHeight: 18,
    color: authColors.error,
  },
  helper: {
    ...authType.caption,
    color: authColors.textSecondary,
  },
});
