import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, fontFamilies, layout, radius, spacing, textInputTypography, typography } from '../../theme';
import { FieldError } from '../FieldError';
import { CountrySheet } from './CountrySheet';
import type { CountryCode } from '../../types';

function IndiaFlag() {
  return (
    <View style={styles.flag}>
      <View style={styles.flagSaffron} />
      <View style={styles.flagWhite}><View style={styles.flagWheel} /></View>
      <View style={styles.flagGreen} />
    </View>
  );
}

interface PhoneFieldProps {
  label?: string;
  dial: string;
  phone: string;
  selected?: CountryCode;
  error?: string;
  helper?: string;
  loading?: boolean;
  onDialChange: (dial: string, country: CountryCode) => void;
  onPhoneChange: (value: string) => void;
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<React.ElementRef<typeof TextInput> | null>;
}

/**
 * Fused country selector + phone input in a single container (no nested borders).
 */
export function PhoneField({
  label = 'Mobile number',
  dial,
  phone,
  selected,
  error,
  helper,
  loading,
  onDialChange,
  onPhoneChange,
  onSubmitEditing,
  inputRef,
}: PhoneFieldProps) {
  const [focused, setFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const country = selected;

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
          error ? styles.fieldError : null,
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
          <Ionicons name="chevron-down" size={14} color={colors.accentDark} />
        </Pressable>

        <View style={styles.divider} />

        <TextInput
          ref={inputRef}
          accessibilityLabel="Mobile number"
          accessibilityLabelledBy="phone-field-label"
          value={phone}
          onChangeText={onPhoneChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmitEditing}
          editable={!loading}
          keyboardType="number-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={dial === '+91' ? 10 : 15}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          placeholder={dial === '+91' ? '9876543210' : 'Phone number'}
          placeholderTextColor={colors.textTertiary}
          textAlignVertical="center"
          style={styles.input}
          {...(Platform.OS === 'android' ? { includeFontPadding: false } : {})}
        />
      </View>

      {error ? (
        <FieldError message={error} />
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
    gap: spacing.xxs,
  },
  label: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
  },
  field: {
    height: layout.inputHeight,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  fieldFocused: {
    borderColor: colors.focusRingOnCream,
    borderWidth: layout.focusRingWidth,
  },
  fieldError: {
    borderColor: colors.error,
  },
  countryBtn: {
    height: '100%',
    minWidth: layout.touchTarget,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  countryBtnPressed: {
    opacity: 0.75,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginVertical: spacing.sm,
    backgroundColor: colors.border,
  },
  flag: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  flagSaffron: { flex: 1, backgroundColor: colors.unexpected },
  flagWhite: { flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  flagGreen: { flex: 1, backgroundColor: colors.income },
  flagWheel: { width: 6, height: 6, borderRadius: radius.full, borderWidth: 1, borderColor: colors.toneSlateFg },
  countryEmoji: { fontSize: 18, lineHeight: 22 },
  dial: {
    ...typography.captionMedium,
    color: colors.accentDark,
    fontFamily: fontFamilies.bold,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    paddingHorizontal: spacing.md,
    paddingVertical: 0,
    color: colors.accentDark,
    ...textInputTypography(typography.h3),
  },
  helper: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
