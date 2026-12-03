import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { OTP_RESEND_SECONDS } from '../../data/config';
import { requestPasswordReset, submitPasswordReset } from '../../services/authApi';
import { normalizeAuthError } from '../../utils/errorNormalization';
import { maskEmail } from '../../utils/format';
import {
  AUTH_MESSAGES,
  validatePasswordPolicy,
  validateResetCredentials,
} from '../logic/validators';

export type RecoveryCredentialMode = 'otp' | 'token';

export function useResetPasswordController() {
  const {
    passwordResetEmail,
    pendingResetToken,
    setPendingResetToken,
    setAuthPhase,
    showToast,
  } = useApp();

  const [credentialMode, setCredentialMode] = useState<RecoveryCredentialMode>('token');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState(pendingResetToken || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(OTP_RESEND_SECONDS);
  const [resending, setResending] = useState(false);
  const [resentNotice, setResentNotice] = useState(false);
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const isResendingRef = useRef(false);

  useEffect(() => {
    if (pendingResetToken) {
      setResetToken(pendingResetToken);
      setCredentialMode('token');
      setPendingResetToken('');
    }
  }, [pendingResetToken, setPendingResetToken]);

  useEffect(() => {
    return () => {
      setOtp('');
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
    };
  }, []);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const confirmMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const hasValidCodeOrToken = credentialMode === 'otp'
    ? otp.length === 6
    : resetToken.trim().length >= 8;
  const isReady = hasValidCodeOrToken
    && validatePasswordPolicy(newPassword) === null
    && newPassword === confirmPassword;

  useFocusEffect(
    useCallback(() => {
      setLoading(false);
      isSubmittingRef.current = false;
      isResendingRef.current = false;
      setResending(false);
    }, []),
  );

  const handleResend = async () => {
    if (isResendingRef.current || resending || seconds > 0 || !passwordResetEmail) return;
    isResendingRef.current = true;
    setResending(true);
    setError('');
    setResentNotice(false);
    try {
      await requestPasswordReset(passwordResetEmail);
      setSeconds(OTP_RESEND_SECONDS);
      setOtp('');
      setResentNotice(true);
      showToast('success', AUTH_MESSAGES.resetResendToast);
    } catch (err) {
      const normalized = normalizeAuthError(err, 'recovery');
      if (normalized.retryAfterSeconds) {
        setSeconds(normalized.retryAfterSeconds);
      }
      setError(normalized.message);
    } finally {
      isResendingRef.current = false;
      setResending(false);
    }
  };

  const handleReset = async () => {
    if (loading || isSubmittingRef.current) return;
    const credentialError = validateResetCredentials(credentialMode, otp, resetToken);
    if (credentialError) {
      setError(credentialError);
      return;
    }
    const pwdError = validatePasswordPolicy(newPassword);
    if (pwdError) {
      setError(pwdError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(AUTH_MESSAGES.passwordMismatch);
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError('');
    let succeeded = false;
    try {
      await submitPasswordReset(
        credentialMode === 'otp'
          ? { email: passwordResetEmail, otp, newPassword }
          : { token: resetToken.trim(), newPassword },
      );
      showToast('success', AUTH_MESSAGES.resetSuccessToast);
      succeeded = true;
      setAuthPhase('email');
      // Keep locked until email auth screen mounts.
    } catch (err) {
      setError(normalizeAuthError(err, 'recovery').message);
    } finally {
      if (!succeeded) {
        setLoading(false);
        isSubmittingRef.current = false;
      }
    }
  };

  const masked = passwordResetEmail ? maskEmail(passwordResetEmail) : 'your email';

  return {
    credentialMode,
    otp,
    resetToken,
    newPassword,
    confirmPassword,
    error,
    seconds,
    resending,
    resentNotice,
    loading,
    isReady,
    confirmMismatch,
    masked,
    setCredentialMode: (next: RecoveryCredentialMode) => {
      setCredentialMode(next);
      setError('');
    },
    setOtp: (value: string) => {
      setOtp(value);
      if (error) setError('');
    },
    setResetToken: (value: string) => {
      setResetToken(value.slice(0, 128));
      setError('');
    },
    setNewPassword: (value: string) => {
      setNewPassword(value.slice(0, 128));
      setError('');
    },
    setConfirmPassword: (value: string) => {
      setConfirmPassword(value.slice(0, 128));
      setError('');
    },
    handleResend,
    handleReset,
    goBack: () => {
      if (loading || resending) return;
      setAuthPhase('forgot_password');
    },
    confirmMismatchMessage: confirmMismatch ? AUTH_MESSAGES.passwordMismatch : undefined,
  };
}
