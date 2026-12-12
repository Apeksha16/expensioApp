# Auth Logic Contract

**Stack:** Expo 58 / React Native 0.88 / React Navigation 7 / AppContext phase sync  
**Invariant:** UI rewrite must preserve every rule, message, API call, payload, navigation target, timer, and error mapping below. Analytics: none today.

Navigation uses `setAuthPhase` + AppContext fields — **no React Navigation route params**.

---

## Shared

### Error mapping — `normalizeAuthError(err, context)`

| Condition | Message |
| --- | --- |
| timeout / 408 | `Request timed out. Check your connection and try again.` |
| offline / status 0 | `You appear to be offline. Connect to the internet and try again.` |
| 429 with seconds | `Too many attempts. Please wait ${formatCountdown(seconds)} before trying again.` |
| 429 without seconds | `Too many requests right now. Please wait a moment and try again.` |
| lockout + context `otp` | `Too many incorrect attempts. Request a new code to continue.` |
| lockout + other | `msg \|\| Account is temporarily locked. Please try again later.` |
| expired otp | `This code has expired. Request a new code to continue.` |
| invalid otp | `That code didn't match. Try again.` |
| 401 + `login` | `Email or password is incorrect.` (unless /locked/ → raw msg) |
| ≥500 | `Our servers are temporarily unavailable. Please try again shortly.` |
| 400/422 | `msg \|\| Please check your details and try again.` |
| unknown | `msg \|\| Something went wrong. Please try again.` / generic same |

`formatCountdown(n)` → `m:ss` (e.g. `0:42`).

### Password policy — `validatePasswordPolicy`

| Rule | Message |
| --- | --- |
| length < 8 | `Password must be at least 8 characters long` |
| length > 128 | `Password must not exceed 128 characters` |
| no uppercase | `Password must contain at least one uppercase letter (A-Z)` |
| no lowercase | `Password must contain at least one lowercase letter (a-z)` |
| no digit | `Password must contain at least one digit (0-9)` |
| no special | `Password must contain at least one special character (!@#$%...)` |
| common blocklist | `Password is too common or easily guessable` |

### Email pattern

`/^[^\s@]+@[^\s@]+\.[^\s@]+$/` on trimmed lowercased email.

### OTP

- Length 6 digits. Default resend cooldown: `OTP_RESEND_SECONDS = 60`.
- Auto-submit on 6th digit (existing behaviour — keep).

---

## AuthEntryScreen (`login` phase)

| Item | Contract |
| --- | --- |
| Fields | None |
| CTAs | Mobile → `setAuthPhase('mobile')`; Email → `setAuthPhase('email')`; Google if `ENV.GOOGLE_CLIENT_ID` non-empty |
| Google API | `authenticateGoogle(idToken)` → `POST /v1/auth/google` `{ idToken }` |
| Success | `applyAuthSession({ ...res, verifiedChannel: 'email' })` |
| Errors | `Google did not return an ID token. Please try again.`; `response.error?.message \|\| Google sign-in failed. Please try again.`; `normalizeAuthError(err, 'login')` |
| Terms | LegalDocumentSheet terms/privacy |
| Analytics | none |

---

## MobileLoginScreen (`mobile`)

| Item | Contract |
| --- | --- |
| Fields | `dial` (country), `phone` digits; max 10 if `+91` else 15 |
| Ready | `+91`: `/^[6-9]\d{9}$/`; else `/^\d{8,15}$/` |
| Submit invalid | `+91`: `Enter a valid 10-digit mobile number.`; else `Enter a valid mobile number.` |
| API | `sendOtp(cleanPhone, selected.code)` → `POST /v1/auth/mobile/otp/start` `{ phone, countryCode: ISO }` |
| Success | `setPhoneCredentials(dial, cleanPhone)`; `setVerification('phone', cleanPhone, resendCooldownSeconds, challengeId)`; `setAuthPhase('otp')` |
| Error | `normalizeAuthError(err, 'otp').message` |
| Nav | Back → `login`; Use email → `email` |
| Analytics | none |

---

## OtpScreen (`otp`)

| Item | Contract |
| --- | --- |
| Fields | `otp` 6 digits |
| Invalid length | `Enter the 6-digit code.` |
| Fallback catch | `normalized.message \|\| That code didn't match. Try again.` |
| Locked banner | `error \|\| Too many attempts. Request a new code.` |
| Resend toast | `New code sent.` / a11y `A new verification code has been sent.` |
| Setup name gate | `Add your first and last name on the basics page, then verify again.` |

### Verify APIs

1. **Setup phone** (`!isEmail && verificationReturnPhase === 'setup'`):  
   `verificationApi.verifyMobile({ phone, otp, countryCode: ISO, challengeId })` → then `onboardingApi.updateProfile({ firstName, lastName, email?, phone, countryCode })` → credentials/draft/phoneVerified/step 2 → `setAuthPhase('setup')`; clear pendingVerification.
2. **Email:** `verifyEmailOtp(verificationTarget, otp)` → `POST /v1/verification/email/verify` (+ pending signup login) → `applyAuthSession`.
3. **Phone login:** `verifyOtp(phone \|\| verificationTarget, otp, ISO)` → `POST /v1/auth/mobile/otp/verify` → `applyAuthSession`.

### Resend

- Guard: `isResendingRef`, `seconds > 0`, `loading`.
- Email: `sendEmailOtp` → update verification.
- Setup phone: `verificationApi.startMobileVerification` → restore challenge + setVerification `…, 'setup'`.
- Else: `sendOtp` → setVerification.
- Rate-limit: `setSeconds(normalized.retryAfterSeconds)`.
- UI: `Didn't get it? Resend in {formatCountdown}` → `Resend code` / `Sending…`.

### Nav edit

Setup → `setup`; else `navigation.goBack()` if possible; else `setAuthPhase(verificationReturnPhase === 'setup' ? 'setup' : verificationReturnPhase)`.

Auto-submit: **yes** on complete. Verify CTA remains.

---

## EmailAuthScreen (`email`) — login mode

| Item | Contract |
| --- | --- |
| Fields | email (max 254), password (max 128) |
| Validators | empty email `Enter your email address.`; invalid `Enter a valid email address.`; empty password `Password is required.` |
| Blur | email: if non-empty invalid → `Enter a valid email address.` |
| API | `authenticateEmail(email, password, 'login')` → `POST /v1/auth/email/login` `{ email, password }` |
| Success | `applyAuthSession({ ...result, verifiedChannel: 'email' })` |
| Error | `normalizeAuthError(err, 'login')` + Retry banner |
| Nav | Back → `login`; Forgot → `setPasswordResetEmail(trimmedEmail)` + `forgot_password`; Continue with phone → `mobile`; Sign up mode → `setEmailAuthMode('register')` |

---

## EmailAuthScreen (`email`) — register mode (UI may split into 2 steps)

**Final API unchanged** — still one call with full payload after last step.

| Item | Contract |
| --- | --- |
| Fields | name (max 100), email (254), password (128), confirmPassword (128) |
| Name | trim length < 2 → `Enter your full name (at least 2 characters).` (blur if touched & short) |
| Email | same as login |
| Password | `validatePasswordPolicy` messages |
| Confirm empty | `Confirm your password.` |
| Mismatch | `Passwords do not match.` |
| API | `authenticateEmail(email, password, 'register', name.trim())` → `POST /v1/auth/email/signup` `{ email, password, name }` |
| Success | `beginVerification(result, 'email', trimmedEmail)` → phase `otp` |
| Error | `normalizeAuthError(err, 'signup')` |
| Nav | Back → `login`; Log in mode → `setEmailAuthMode('login')`; phone → `mobile` |

Step split (UI only): (1) name + email; (2) password + confirm + strength; step 2 submits same API/payload.

---

## ForgotPasswordScreen (`forgot_password`)

| Item | Contract |
| --- | --- |
| Fields | email (254) |
| Invalid | `Enter a valid email address.` (submit + blur if non-empty) |
| API | `requestPasswordReset(email)` → `POST /v1/auth/password/forgot` `{ email }` |
| Success | `setPasswordResetEmail`; confirmation `If an account exists for that email, we sent reset instructions.`; `setAuthPhase('reset_password')` |
| Error | `normalizeAuthError(err, 'recovery')` + Retry |
| Nav | Back → `email` |

---

## ResetPasswordScreen (`reset_password`)

| Item | Contract |
| --- | --- |
| Default mode | `'token'` (deep link may prefill token via `pendingResetToken`) |
| Fields | otp (6) **or** resetToken (max 128, valid if trim ≥ 8); newPassword; confirmPassword |
| Missing code | `Enter the 6-digit code.` |
| Missing token | `Enter the reset token from your email.` |
| Policy / mismatch | same password messages / `Passwords do not match.` |
| API reset OTP | `submitPasswordReset({ email: passwordResetEmail, otp, newPassword })` |
| API reset token | `submitPasswordReset({ token: resetToken.trim(), newPassword })` → `POST /v1/auth/password/reset` |
| Success toast | `Password reset. Sign in with your new password.` → `setAuthPhase('email')` |
| Resend | `requestPasswordReset(passwordResetEmail)`; toast `Reset instructions sent.`; UI `Resend instructions` / `Sending…`; tag `Code sent`; cooldown 60 / retryAfter |
| Nav | Back → `forgot_password` |

---

## Characterization tests required

Validators + request payload builders for phone/email/signup/otp/forgot/reset must have tests that lock exact messages and payload shapes before UI deletion; keep green after rewrite.
