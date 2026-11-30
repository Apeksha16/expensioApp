import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { countryCodes } from '../../data/mock';
import type { CountryCode } from '../../types';
import { colors, layout, radius, spacing, textInputTypography, typography } from '../../theme';
import { BottomSheet } from '../BottomSheet';

interface CountrySheetProps {
  visible: boolean;
  selectedDial: string;
  onClose: () => void;
  onSelect: (country: CountryCode) => void;
}

export function CountrySheet({
  visible,
  selectedDial,
  onClose,
  onSelect,
}: CountrySheetProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countryCodes;
    return countryCodes.filter(
      (item) =>
        item.name.toLowerCase().includes(q)
        || item.dial.includes(q)
        || item.code.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <BottomSheet
      visible={visible}
      onClose={() => {
        setQuery('');
        onClose();
      }}
      accessibilityLabel="Select country"
      maxHeightRatio={0.72}
    >
      <View style={styles.sheet}>
        <Text style={styles.title}>Select country</Text>

        <View style={styles.searchField}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country or code"
            placeholderTextColor={colors.textTertiary}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search countries"
            style={styles.searchInput}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        {filtered.length === 0 ? (
          <Text style={styles.empty}>No countries match “{query.trim()}”.</Text>
        ) : (
          filtered.map((item) => {
            const active = item.dial === selectedDial;
            return (
              <Pressable
                key={item.code}
                accessibilityRole="button"
                accessibilityLabel={`${item.name} ${item.dial}`}
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.row,
                  active && styles.rowActive,
                  pressed && styles.rowPressed,
                ]}
                onPress={() => {
                  setQuery('');
                  onSelect(item);
                }}
              >
                <Text style={styles.flag}>{item.flag}</Text>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.dial}>{item.dial}</Text>
                {active ? (
                  <Ionicons name="checkmark" size={18} color={colors.accent} />
                ) : (
                  <View style={styles.checkSpacer} />
                )}
              </Pressable>
            );
          })
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.xs,
  },
  title: {
    ...typography.title,
    color: colors.accentDark,
    marginBottom: spacing.xs,
  },
  searchField: {
    height: layout.inputHeight - 4,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    color: colors.textPrimary,
    ...textInputTypography(typography.body),
    paddingVertical: 0,
  },
  empty: {
    ...typography.caption,
    color: colors.textSecondary,
    paddingVertical: spacing.md,
  },
  row: {
    minHeight: layout.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.input,
  },
  rowActive: {
    backgroundColor: colors.accentSoft,
  },
  rowPressed: {
    opacity: 0.88,
  },
  flag: {
    fontSize: 18,
    lineHeight: 22,
  },
  name: {
    flex: 1,
    ...typography.body,
    color: colors.accentDark,
  },
  dial: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  checkSpacer: {
    width: 18,
  },
});
