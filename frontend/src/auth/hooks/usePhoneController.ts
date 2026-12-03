import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useRef, useState } from 'react';
import { TextInput } from 'react-native';
import type { LegalDocKind } from '../../components/LegalDocumentSheet';
import { useApp } from '../../context/AppContext';
import { DEFAULT_COUNTRY_DIAL } from '../../data/config';
import { countryCodes } from '../../data/mock';
import { sendOtp } from '../../services/authApi';
import type { CountryCode } from '../../types';
import { normalizeAuthError } from '../../utils/errorNormalization';
import {
  isPhoneReady,
  sanitizePhoneDigits,
  validatePhoneSubmit,
} from '../logic/validators';

export function usePhoneController() {
  const {
    setAuthPhase,
    setPhoneCredentials,
    setVerification,
    verificationChannel,
    verificationTarget,
    phone: savedPhone,
    countryCode: savedCountryCode,
    onboardingDraft,
  } = useApp();

  const rawSavedPhone =
    savedPhone
    || (verificationChannel === 'phone' ? verificationTarget : '')
    || onboardingDraft.phone
    || '';
  const initialDial = savedCountryCode || DEFAULT_COUNTRY_DIAL;
  const dialDigits = initialDial.replace(/\D/g, '');
  const digitsOnly = rawSavedPhone.replace(/\D/g, '');
  const cleanPrefilledPhone =
    dialDigits && digitsOnly.startsWith(dialDigits) && digitsOnly.length > dialDigits.length
      ? digitsOnly.slice(dialDigits.length)
      : digitsOnly;

  const [dial, setDial] = useState(initialDial);
  const [phone, setPhone] = useState(cleanPrefilledPhone);
  const [error, setError] = useState('');
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  // Prefill only via useState initial value — never re-seed when the user clears digits.
  // (A sync effect on empty phone + saved credentials caused an endless refill loop.)

  // Mobile stays mounted under OTP — reset success lock when user comes back.
  useFocusEffect(
    useCallback(() => {
      setLoading(false);
      isSubmittingRef.current = false;
    }, []),
  );

  const selected = countryCodes.find((item) => item.dial === dial) ?? countryCodes[0];
  const phoneDigits = phone.replace(/\D/g, '');
  const isReady = isPhoneReady(dial, phoneDigits);

  const onPhoneChange = (value: string) => {
    setPhone(sanitizePhoneDigits(value, dial));
    if (error) setError('');
  };

  const onDialChange = (nextDial: string, _country?: CountryCode) => {
    setDial(nextDial);
    setPhone('');
    setError('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const submit = async () => {
    if (loading || isSubmittingRef.current) return;
    const validationError = validatePhoneSubmit(dial, phoneDigits);
    if (validationError) {
      setError(validationError);
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError('');
    let succeeded = false;
    try {
      const cleanPhone = phone.replace(/\D/g, '');
      const res = await sendOtp(cleanPhone, selected.code);
      setPhoneCredentials(dial, cleanPhone);
      setVerification('phone', cleanPhone, res.resendCooldownSeconds, res.challengeId);
      succeeded = true;
      setAuthPhase('otp');
      // Keep locked until OTP screen mounts — clearing here allows a second start OTP.
    } catch (requestError) {
      setError(normalizeAuthError(requestError, 'otp').message);
    } finally {
      if (!succeeded) {
        setLoading(false);
        isSubmittingRef.current = false;
      }
    }
  };

  return {
    dial,
    phone,
    error,
    loading,
    legalDoc,
    setLegalDoc,
    selected,
    isReady,
    inputRef,
    submit,
    onPhoneChange,
    onDialChange,
    goBack: () => {
      if (loading) return;
      setAuthPhase('login');
    },
    goEmail: () => {
      if (loading) return;
      setAuthPhase('email');
    },
  };
}
