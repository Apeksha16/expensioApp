import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../theme';

interface AuthDividerProps {
  label?: string;
  tone?: 'light' | 'dark';
}

export function AuthDivider({ label = 'or', tone = 'dark' }: AuthDividerProps) {
  const isDark = tone === 'dark';
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={styles.row}
    >
      <View style={[styles.line, isDark ? styles.lineDark : styles.lineLight]} />
      <Text style={[styles.label, isDark ? styles.labelDark : styles.labelLight]}>{label}</Text>
      <View style={[styles.line, isDark ? styles.lineDark : styles.lineLight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  lineDark: {
    backgroundColor: colors.heroBorder,
  },
  lineLight: {
    backgroundColor: colors.border,
  },
  label: {
    ...typography.captionMedium,
    textTransform: 'lowercase',
  },
  labelDark: {
    color: colors.heroTextSubtle,
  },
  labelLight: {
    color: colors.textSecondary,
  },
});
