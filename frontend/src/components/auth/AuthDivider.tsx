import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { authColors, authSpacing, authType } from '../../auth/tokens';

interface AuthDividerProps {
  label?: string;
  /** @deprecated Cream sheets always use the light divider. Kept for existing callers. */
  tone?: 'light' | 'dark';
}

/**
 * Simple "or" divider for cream auth sheets.
 */
export function AuthDivider({ label = 'or', tone = 'light' }: AuthDividerProps) {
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
    gap: authSpacing.sm,
    paddingVertical: authSpacing.xxs,
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  lineLight: {
    backgroundColor: authColors.border,
  },
  lineDark: {
    backgroundColor: authColors.heroBorder,
  },
  label: {
    ...authType.label,
    textTransform: 'lowercase',
  },
  labelLight: {
    color: authColors.textSecondary,
  },
  labelDark: {
    color: authColors.heroTextSubtle,
  },
});
