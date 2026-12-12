import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  authColors,
  authLayout,
  authSpacing,
  authType,
  fontFamilies,
} from '../../auth/tokens';
import type { CountryCode } from '../../types';
import { textInputTypography, typography } from '../../theme';
import { AuthValidCheck } from './AuthValidCheck';
import { CountrySheet } from './CountrySheet';

function IndiaFlag() {
  return (
    <View style={styles.flag}>
      <View style={styles.flagSaffron} />
      <View style={styles.flagWhite}><View style={styles.flagWheel} /></View>
      <View style={styles.flagGreen} />
    </View>
  );
}

function formatPhoneDisplay(dial: string, digits: string): string {
  if (dial !== '+91') return digits;
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

interface PhoneFieldProps {
  label?: string;
  dial: string;
  phone: string;
  selected?: CountryCode;
  error?: string;
  helper?: string;
  loading?: boolean;
  /** Show trailing check when the number is ready to submit. */
  showValidCheck?: boolean;
  onDialChange: (dial: string, country: CountryCode) => void;
  onPhoneChange: (value: string) => void;
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<React.ElementRef<typeof TextInput> | null>;
}

/**
 * ONE fused phone container: flag + dial + chevron + number (no nested borders).
 * Uses the native number pad only — never a custom keypad.
 */
export function PhoneField({
  label = 'Mobile number',
  dial,
  phone,
  selected,
  error,
  helper,
  loading,
  showValidCheck,
  onDialChange,
  onPhoneChange,
  onSubmitEditing,
  inputRef,
}: PhoneFieldProps) {
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const country = selected;

  const showError = Boolean(error && touched && !focused);
  const displayValue = formatPhoneDisplay(dial, phone);

  const handleBlur = useCallback(() => {
    setFocused(false);
    setTouched(true);
  }, []);

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text nativeID="phone-field-label" style={styles.label}>
          {label}
        </Text>
      ) : null}

      <View
        style={[
          styles.field,
          focused && styles.fieldFocused,
          showError && styles.fieldError,
        ]}
      >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Country code ${dial}${country ? `, ${country.name}` : ''}`}
            accessibilityHint="Opens searchable country list"
            disabled={loading}
            onPress={() => setPickerOpen(true)}
            style={({ pressed }) => [styles.countryBtn, pressed && styles.countryBtnPressed]}
          >
            {dial === '+91' ? <IndiaFlag /> : <Text style={styles.countryEmoji}>{country?.flag ?? '🌐'}</Text>}
            <Text style={styles.dial}>{dial}</Text>
            <Ionicons name="chevron-down" size={14} color={authColors.deepGreen} />
          </Pressable>

          <View style={styles.divider} />

          <TextInput
            ref={inputRef}
            accessibilityLabel="Mobile number"
            accessibilityLabelledBy="phone-field-label"
            value={displayValue}
            onChangeText={onPhoneChange}
            onFocus={() => setFocused(true)}
            onBlur={handleBlur}
            onSubmitEditing={onSubmitEditing}
            editable={!loading}
            keyboardType="number-pad"
            keyboardAppearance="light"
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={dial === '+91' ? 11 : 15}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Enter mobile number"
            placeholderTextColor={authColors.textSecondary}
            textAlignVertical="center"
            style={styles.input}
            {...(Platform.OS === 'android' ? { includeFontPadding: false } : {})}
          />

          <AuthValidCheck
            visible={Boolean(showValidCheck) && !showError}
            accessibilityLabel="Valid mobile number"
          />
      </View>

      {showError ? (
        <View style={styles.errorRow} accessibilityRole="alert">
          <Ionicons name="alert-circle" size={14} color={authColors.error} />
          <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.errorText}>
            {error}
          </Text>
        </View>
      ) : helper ? (
        <Text style={styles.helper} numberOfLines={2}>
          {helper}
        </Text>
      ) : null}

      <CountrySheet
        visible={pickerOpen}
        selectedDial={dial}
        onClose={() => setPickerOpen(false)}
        onSelect={(next) => {
          onDialChange(next.dial, next);
          setPickerOpen(false);
        }}
      />
    </View>
  );
}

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
    borderWidth: 1,
    borderColor: authColors.border,
    backgroundColor: authColors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: authSpacing.sm,
  },
  fieldFocused: {
    borderColor: authColors.focusBorder,
  },
  fieldError: {
    borderColor: authColors.error,
  },
  countryBtn: {
    height: '100%',
    minWidth: authLayout.hit,
    paddingHorizontal: authSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xxs,
  },
  countryBtnPressed: {
    opacity: 0.75,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginVertical: authSpacing.sm,
    backgroundColor: authColors.border,
  },
  flag: {
    width: 20,
    height: 20,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: authColors.border,
  },
  flagSaffron: { flex: 1, backgroundColor: '#F4A261' },
  flagWhite: { flex: 1, backgroundColor: authColors.white, alignItems: 'center', justifyContent: 'center' },
  flagGreen: { flex: 1, backgroundColor: '#1D6A42' },
  flagWheel: { width: 6, height: 6, borderRadius: 999, borderWidth: 1, borderColor: '#2C4257' },
  countryEmoji: { fontSize: 18, lineHeight: 22 },
  dial: {
    ...authType.label,
    color: authColors.deepGreen,
    fontFamily: fontFamilies.bold,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    paddingHorizontal: authSpacing.md,
    paddingVertical: 0,
    color: authColors.textPrimary,
    ...textInputTypography(typography.body),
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
