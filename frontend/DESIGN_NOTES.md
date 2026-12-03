# Auth UI Rewrite — Design Notes

Branch: `auth-ui-rewrite` · Stack: Expo 58 / RN 0.88 / Reanimated 4.7 / react-native-keyboard-controller 1.22 · Fonts: Plus Jakarta Sans · Logic contract: `LOGIC_CONTRACT.md`

## Decisions (locked without asking)

1. **CTA style:** deep green fill (`#0C3D2C`) + lime text (`#C6F36B`) on the cream sheet — one style everywhere in auth.
2. **Login ↔ Sign up** uses the top-bar right action (not a segmented toggle). Navigation behaviour preserved via `setEmailAuthMode`.
3. **Sign-up is 2 UI steps** (name+email → password+confirm); final step calls the same `authenticateEmail(..., 'register', name)` + `beginVerification` payload as before.
4. **Progress** only when `totalSteps >= 2` — never “Step 1 of 1”. Visible label hidden (segmented bar + a11y only) to cut top clutter.
5. **No decorative arcs/circles/blur** on shared auth chrome; one static lime radial glow ≤8% opacity in the header via `LinearGradient`.
6. **Floating Done accessory removed**; CTA is the submit action. **Native keypad only** — never ship a custom digit pad; `PhoneField` / OTP use system `number-pad` / `number-pad`-class keyboards.
7. **Hero marks** are premium **useAnimations** MIT Lottie icons (vendored + recolored lime/forest under `assets/lottie/auth/`), rendered by `AuthLottieIcon` via `lottie-react-native`. Paused on Reduce Motion. SVG `AuthHeroMotion` retired.
8. **Phone legal copy** lives under the CTA in the footer — not as a centered focal block in the cream sheet.
9. **All form auth screens use `density="hero"`** (AuthScaffold defaults): tall green hero with title/subtitle + large centered Lottie (`authLayout.heroLottie = 280`); cream sheet hugs form (`sheetFit="content"`); `heroCollapse="extra"` so only the Lottie collapses when the keyboard opens; `footerMode="attach"`.
10. **Mobile sign-in** uses centered `AuthLottieIcon kind="phone"` at 280px — premium icon (not illustration). No Secure/Instant/Private chips.

## Screen checklist

- [x] Phone sign-in (`MobileLoginScreen`) — hero + phone Lottie, fused PhoneField, Terms/Privacy, “Use email”, Send code →
- [x] OTP (`OtpScreen`) — hero + mail/otp Lottie, 6 boxes, auto-submit kept, resend timer, right “Edit number/email”, Verify CTA
- [x] Email login — hero + lock Lottie, right “Sign up”, forgot link, or + Continue with phone
- [x] Sign-up step 1 — hero + userPlus Lottie, name + email, Continue
- [x] Sign-up step 2 — hero + lock Lottie, password + confirm + StrengthBar, Create account
- [x] Forgot password — hero + key Lottie, step 1 of 2
- [x] Reset password — hero + shield Lottie, step 2 of 2, cream mode tabs (otp | token), StrengthBar
- [x] Auth entry — centered activity Lottie hero (product card stack removed); Google/mobile/email logic unchanged
- [x] Onboarding — same Lottie family (lime on dark slides, forest on light/lime slides)
- [x] Terms/Privacy — existing `LegalDocumentSheet`
- [x] Loading / error banners with Retry

## Tokens (`src/auth/tokens.ts`)

| Token | Value |
| --- | --- |
| Colors | deepGreen, lime, cream, focus ring/border, error — from theme |
| Field / CTA / top bar | 52 / 56 / 56 |
| Sheet radius | 32 |
| Hero Lottie | 280 |
| OTP boxes | 48×56, gap 10 |
| Motion | collapse 200ms, press 150ms, ease-out |
| Spacing | 4/8 grid via theme.spacing |

Screens import auth tokens only — no hardcoded hex/sizes in auth screens.

## Components (`src/components/auth/`)

AuthScaffold, AuthTopBar, AuthHero, AuthProgress, AuthLottieIcon, Field, PasswordField, PhoneField, CountrySheet, OtpInput, PrimaryButton, SecondaryButton, TextButton, StrengthBar, Banner, AuthDivider — exported from `index.ts`. Depends on `lottie-react-native` (native rebuild / pod install required after add).

Controllers: `src/auth/hooks/use{Phone,Otp,Login,Signup,ForgotPassword,ResetPassword}Controller.ts`.

## Lottie set

[useAnimations](https://useanimations.com/) MIT icons — see `assets/lottie/auth/README.md`.

| Screen | Kind |
| --- | --- |
| Auth entry | `activity` |
| Mobile | `phone` |
| Email login | `lock` |
| Signup 1 / 2 | `userPlus` / `lock` |
| OTP mobile / email | `otp` (message-square) / `mail` |
| Forgot / Reset | `key` / `shield` |

## Keyboard approach

- `KeyboardProvider` at app root.
- **One** avoidance path: `KeyboardAwareScrollView` + `KeyboardStickyView` (footer in-flow, solid cream — not an overlay).
- Hero collapse via `useKeyboardHandler` + Reanimated shared values on the UI thread (not JS layout state).
- `keyboardShouldPersistTaps="handled"`, `keyboardDismissMode="interactive"`.
- Footer drops home-indicator inset while keyboard is open (no gap above keyboard).
- Cream continues under translucent keyboard (`KeyboardEffects rounded={false}`) — no green wedges.

## Characterization tests

`tests/authLogicContract.test.mjs` locks validators + request payload builders. Screens must not break controller wiring.

## Deviations (minimal)

1. Reset password still shows credential mode + two password fields on one screen (existing flow); may need scroll on SE + Dynamic Type 200% — sheet scrolls by design.
2. Auth entry keeps full-bleed deep green (no cream sheet) with centered Lottie + CTAs.
3. Shared `InputField` / `PrimaryButton` / `OtpInput` retained for non-auth screens; auth uses its own copies.
4. Profile setup (4 steps) uses the same `AuthScaffold` + `AuthHeroVisual` journey as auth — deep-green hero, cream sheet, auth CTA — so signup → setup → dashboard feels continuous.

## Removed

- Decorative ring/arc AuthScaffold background
- `AuthHeroShell`, `KeyboardDoneAccessory`
- Auth-only `PasswordRequirements` checklist + `CollapsibleSection` (replaced by StrengthBar + steps)
- SVG `AuthHeroMotion` and illustration Lottie `mobile-auth.json`
- Auth entry product-card / RollingCurrency stack
