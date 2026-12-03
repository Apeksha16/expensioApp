import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { useApp } from '../../context/AppContext';
import { authenticateEmail } from '../../services/authApi';
import { normalizeAuthError } from '../../utils/errorNormalization';
import {
  normalizeEmail,
  validateEmailField,
  validateEmailOnBlur,
  validateLoginPassword,
} from '../logic/validators';

type FieldRef = React.ElementRef<typeof TextInput>;

export function useLoginController() {
  const {
    setAuthPhase,
    applyAuthSession,
    setPasswordResetEmail,
    setEmailAuthMode,
  } = useApp();

  // Always start blank — never reuse interrupted verification / draft values.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);

  const trimmedEmail = normalizeEmail(email);

  useFocusEffect(
    useCallback(() => {
      setLoading(false);
      isSubmittingRef.current = false;
    }, []),
  );

  const fail = (
    message: string,
    focus?: React.RefObject<FieldRef | null>,
    field?: keyof typeof fieldErrors,
  ) => {
    setError(message);
    if (field) setFieldErrors((prev) => ({ ...prev, [field]: message }));
    requestAnimationFrame(() => focus?.current?.focus());
  };

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    setFieldErrors({});

    const emailError = validateEmailField(email);
    if (emailError) {
      fail(emailError, emailRef, 'email');
      return;
    }
    const passwordError = validateLoginPassword(password);
    if (passwordError) {
      fail(passwordError, passwordRef, 'password');
      return;
    }

    isSubmittingRef.current = true;
    setError('');
    setLoading(true);
    let succeeded = false;
    try {
      const result = await authenticateEmail(trimmedEmail, password, 'login');
      await applyAuthSession({ ...result, verifiedChannel: 'email' });
      succeeded = true;
      // Keep locked until auth phase leaves this screen.
    } catch (requestError) {
      setError(normalizeAuthError(requestError, 'login').message);
    } finally {
      if (!succeeded) {
        setLoading(false);
        isSubmittingRef.current = false;
      }
    }
  };

  const onEmailBlur = () => {
    const blurError = validateEmailOnBlur(email);
    if (blurError) {
      setFieldErrors((prev) => ({ ...prev, email: blurError }));
    }
  };

  const goForgot = () => {
    if (loading) return;
    setPasswordResetEmail(trimmedEmail);
    setAuthPhase('forgot_password');
  };

  const goPhone = () => {
    if (loading) return;
    setAuthPhase('mobile');
  };
  const goBack = () => {
    if (loading) return;
    setAuthPhase('login');
  };
  const switchToRegister = () => {
    if (loading) return;
    setEmailAuthMode('register');
    setError('');
    setFieldErrors({});
    setPassword('');
  };

  return {
    email,
    password,
    error,
    fieldErrors,
    loading,
    emailRef,
    passwordRef,
    trimmedEmail,
    setEmail: (value: string) => {
      setEmail(value.slice(0, 254));
      setError('');
      setFieldErrors((prev) => ({ ...prev, email: undefined }));
    },
    setPassword: (value: string) => {
      setPassword(value.slice(0, 128));
      setError('');
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    },
    submit,
    onEmailBlur,
    goForgot,
    goPhone,
    goBack,
    switchToRegister,
    showServerBanner: Boolean(
      error && !fieldErrors.email && !fieldErrors.password,
    ),
  };
}
