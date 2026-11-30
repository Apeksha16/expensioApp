import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors, layout, radius, spacing } from '../../theme';
import { AuthProgress } from './AuthProgress';

interface AuthHeaderProps {
  onBack?: () => void;
  backAccessibilityLabel?: string;
  step?: number;
  totalSteps?: number;
  showProgressLabel?: boolean;
  rightElement?: React.ReactNode;
  style?: ViewStyle;
}

/**
 * Consistent auth top bar: 48px back hit target + AuthProgress centered.
 */
export function AuthHeader({
  onBack,
  backAccessibilityLabel = 'Go back',
  step,
  totalSteps,
  showProgressLabel = true,
  rightElement,
  style,
}: AuthHeaderProps) {
  return (
    <View style={[styles.header, style]}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backAccessibilityLabel}
          onPress={onBack}
          hitSlop={4}
          style={({ pressed }) => [
            styles.circleBtn,
            pressed && styles.circleBtnPressed,
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.heroText} />
        </Pressable>
      ) : (
        <View style={styles.spacer} />
      )}

      <View style={styles.center}>
        {typeof step === 'number' && typeof totalSteps === 'number' && totalSteps > 0 ? (
          <AuthProgress
            step={step}
            totalSteps={totalSteps}
            tone="dark"
            showLabel={showProgressLabel}
          />
        ) : null}
      </View>

      {rightElement ?? <View style={styles.spacer} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: layout.stickyBarHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  circleBtn: {
    width: layout.headerButtonSize,
    height: layout.headerButtonSize,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.heroBorder,
    backgroundColor: colors.transparent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnPressed: {
    backgroundColor: colors.heroGlassSubtle,
  },
  spacer: {
    width: layout.headerButtonSize,
    height: layout.headerButtonSize,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
});
