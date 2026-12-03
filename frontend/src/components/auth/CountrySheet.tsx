import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { authColors, authLayout, authSpacing, authType } from '../../auth/tokens';
import { countryCodes } from '../../data/mock';
import type { CountryCode } from '../../types';
import { textInputTypography, typography } from '../../theme';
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
          <Ionicons name="search" size={18} color={authColors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country or code"
            placeholderTextColor={authColors.textSecondary}
            autoCorrect={false}
            autoCapitalize="none"
            keyboardAppearance="light"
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
                  <Ionicons name="checkmark" size={18} color={authColors.accent} />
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
    paddingHorizontal: authSpacing.lg,
    paddingBottom: authSpacing.md,
    gap: authSpacing.xs,
  },
  title: {
    ...authType.titleCompact,
    fontSize: 22,
    lineHeight: 28,
    color: authColors.deepGreen,
    marginBottom: authSpacing.xs,
  },
  searchField: {
    height: authLayout.fieldHeight,
    borderRadius: authLayout.fieldRadius,
    borderWidth: 1,
    borderColor: authColors.border,
    backgroundColor: authColors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.xs,
    paddingHorizontal: authSpacing.md,
    marginBottom: authSpacing.sm,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    color: authColors.textPrimary,
    ...textInputTypography(typography.body),
    paddingVertical: 0,
  },
  empty: {
    ...authType.caption,
    color: authColors.textSecondary,
    paddingVertical: authSpacing.md,
  },
  row: {
    minHeight: authLayout.hit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: authSpacing.sm,
    paddingVertical: authSpacing.xs,
    paddingHorizontal: authSpacing.sm,
    borderRadius: authLayout.fieldRadius,
  },
  rowActive: {
    backgroundColor: authColors.accentSoft,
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
    ...authType.body,
    color: authColors.deepGreen,
  },
  dial: {
    ...authType.label,
    color: authColors.textSecondary,
  },
  checkSpacer: {
    width: 18,
  },
});
