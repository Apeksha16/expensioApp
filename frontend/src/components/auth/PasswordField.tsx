import Ionicons from '@expo/vector-icons/Ionicons';
import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput } from 'react-native';
import { authColors, authLayout } from '../../auth/tokens';
import { Field, type FieldProps } from './Field';

type PasswordFieldProps = Omit<FieldProps, 'secureTextEntry' | 'rightElement'> & {
  showToggle?: boolean;
};

/**
 * Auth password field with show/hide toggle.
 */
export const PasswordField = forwardRef<React.ElementRef<typeof TextInput>, PasswordFieldProps>(
  function PasswordField({ showToggle = true, ...rest }, ref) {
    const [revealed, setRevealed] = useState(false);

    return (
      <Field
        ref={ref}
        secureTextEntry={!revealed}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType={rest.textContentType ?? 'password'}
        autoComplete={rest.autoComplete ?? 'password'}
        rightElement={
          showToggle ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
              accessibilityState={{ checked: revealed }}
              onPress={() => setRevealed((prev) => !prev)}
              hitSlop={4}
              style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}
            >
              <Ionicons
                name={revealed ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={authColors.textSecondary}
              />
            </Pressable>
          ) : undefined
        }
        {...rest}
      />
    );
  },
);

const styles = StyleSheet.create({
  toggle: {
    width: authLayout.hit - 16,
    height: authLayout.hit - 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togglePressed: {
    opacity: 0.7,
  },
});
