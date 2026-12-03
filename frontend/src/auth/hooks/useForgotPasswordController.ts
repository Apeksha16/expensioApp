import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { requestPasswordReset } from '../../services/authApi';
import { normalizeAuthError } from '../../utils/errorNormalization';
import {
  AUTH_MESSAGES,
  isEmailFormatValid,
  normalizeEmail,
  validateEmailOnBlur,
} from '../logic/validators';

export function useForgotPasswordController() {
  const {
    passwordResetEmail,
    setPasswordResetEmail,
    setAuthPhase,
  } = useApp();

  const [email, setEmail] = useState(passwordResetEmail || '');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);

  const normalizedEmail = normalizeEmail(email);
  const isValidEmail = isEmailFormatValid(email);

  useFocusEffect(
    useCallback(() => {
      setLoading(false);
      isSubmittingRef.current = false;
    }, []),
  );

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    if (!isValidEmail) {
      setFieldError(AUTH_MESSAGES.emailInvalid);
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError('');
    setFieldError('');
    let succeeded = false;
    try {
      await requestPasswordReset(normalizedEmail);
      setPasswordResetEmail(normalizedEmail);
      setConfirmation(AUTH_MESSAGES.forgotConfirmation);
      succeeded = true;
      setAuthPhase('reset_password');
      // Keep locked until reset screen mounts.
    } catch (requestError) {
      setError(normalizeAuthError(requestError, 'recovery').message);
    } finally {
      if (!succeeded) {
        setLoading(false);
        isSubmittingRef.current = false;
      }
    }
  };

  return {
    email,
    error,
    fieldError,
    confirmation,
    loading,
    isValidEmail,
    setEmail: (value: string) => {
      setEmail(value.slice(0, 254));
      setError('');
      setFieldError('');
      setConfirmation('');
    },
    onEmailBlur: () => {
      if (email.trim() && !isValidEmail) {
        setFieldError(AUTH_MESSAGES.emailInvalid);
      } else {
        const blurError = validateEmailOnBlur(email);
        if (blurError) setFieldError(blurError);
      }
    },
    submit,
    goBack: () => {
      if (loading) return;
      setAuthPhase('email');
    },
  };
}
