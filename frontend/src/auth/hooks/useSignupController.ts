import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { useApp } from '../../context/AppContext';
import { authenticateEmail } from '../../services/authApi';
import { normalizeAuthError } from '../../utils/errorNormalization';
import {
  AUTH_MESSAGES,
  normalizeEmail,
  validateConfirmPassword,
  validateEmailField,
  validateEmailOnBlur,
  validateNameField,
  validateNameOnBlur,
  validatePasswordPolicy,
} from '../logic/validators';

type FieldRef = React.ElementRef<typeof TextInput>;
type SignupStep = 1 | 2;

export function useSignupController() {
  const {
    setAuthPhase,
    beginVerification,
    setEmailAuthMode,
    emailAuthMode,
  } = useApp();

  const [step, setStep] = useState<SignupStep>(1);
  // Always start blank — never reuse interrupted verification / draft values.
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    confirm?: string;
  }>({});
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const nameRef = useRef<FieldRef>(null);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const confirmRef = useRef<FieldRef>(null);

  useEffect(() => {
    if (emailAuthMode === 'login') {
      setStep(1);
    }
  }, [emailAuthMode]);

  useFocusEffect(
    useCallback(() => {
      setLoading(false);
      isSubmittingRef.current = false;
    }, []),
  );

  const trimmedEmail = normalizeEmail(email);
  const confirmMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  const fail = (
    message: string,
    focus?: React.RefObject<FieldRef | null>,
    field?: keyof typeof fieldErrors,
  ) => {
    setError(message);
    if (field) setFieldErrors((prev) => ({ ...prev, [field]: message }));
    requestAnimationFrame(() => focus?.current?.focus());
  };

  const goNext = () => {
    if (loading) return;
    setFieldErrors({});
    const nameError = validateNameField(name);
    if (nameError) {
      fail(nameError, nameRef, 'name');
      return;
    }
    const emailError = validateEmailField(email);
    if (emailError) {
      fail(emailError, emailRef, 'email');
      return;
    }
    setError('');
    setStep(2);
    requestAnimationFrame(() => passwordRef.current?.focus());
  };

  const goBackStep = () => {
    if (loading) return;
    if (step === 2) {
      setStep(1);
      setError('');
      setFieldErrors((prev) => ({ ...prev, password: undefined, confirm: undefined }));
      return;
    }
    setAuthPhase('login');
  };

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    setFieldErrors({});

    const nameError = validateNameField(name);
    if (nameError) {
      fail(nameError, nameRef, 'name');
      setStep(1);
      return;
    }
    const emailError = validateEmailField(email);
    if (emailError) {
      fail(emailError, emailRef, 'email');
      setStep(1);
      return;
    }
    const passwordPolicyError = validatePasswordPolicy(password);
    if (passwordPolicyError) {
      fail(passwordPolicyError, passwordRef, 'password');
      return;
    }
    const confirmError = validateConfirmPassword(password, confirmPassword);
    if (confirmError) {
      fail(confirmError, confirmRef, 'confirm');
      return;
    }

    isSubmittingRef.current = true;
    setError('');
    setLoading(true);
    let succeeded = false;
    try {
      const result = await authenticateEmail(trimmedEmail, password, 'register', name.trim());
      await beginVerification(result, 'email', trimmedEmail);
      succeeded = true;
      // Keep locked until OTP screen mounts.
    } catch (requestError) {
      setError(normalizeAuthError(requestError, 'signup').message);
    } finally {
      if (!succeeded) {
        setLoading(false);
        isSubmittingRef.current = false;
      }
    }
  };

  const switchToLogin = () => {
    if (loading) return;
    setEmailAuthMode('login');
    setStep(1);
    setError('');
    setFieldErrors({});
    setPassword('');
    setConfirmPassword('');
  };

  return {
    step,
    name,
    email,
    password,
    confirmPassword,
    error,
    fieldErrors,
    loading,
    confirmMismatch,
    nameRef,
    emailRef,
    passwordRef,
    confirmRef,
    setName: (value: string) => {
      setName(value.slice(0, 100));
      setError('');
      setFieldErrors((prev) => ({ ...prev, name: undefined }));
    },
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
    setConfirmPassword: (value: string) => {
      setConfirmPassword(value.slice(0, 128));
      setError('');
      setFieldErrors((prev) => ({ ...prev, confirm: undefined }));
    },
    onNameBlur: () => {
      const blurError = validateNameOnBlur(name);
      if (blurError) {
        setFieldErrors((prev) => ({ ...prev, name: blurError }));
      }
    },
    onEmailBlur: () => {
      const blurError = validateEmailOnBlur(email);
      if (blurError) {
        setFieldErrors((prev) => ({ ...prev, email: blurError }));
      }
    },
    goNext,
    goBackStep,
    submit,
    switchToLogin,
    goPhone: () => setAuthPhase('mobile'),
    confirmMismatchMessage: confirmMismatch ? AUTH_MESSAGES.passwordMismatch : undefined,
    showServerBanner: Boolean(
      error
      && !fieldErrors.name
      && !fieldErrors.email
      && !fieldErrors.password
      && !fieldErrors.confirm,
    ),
  };
}
