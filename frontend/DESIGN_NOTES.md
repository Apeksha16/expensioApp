# Auth Flow Redesign — Design Notes

Stack: **Expo 58 / React Native 0.88 / React Navigation 7** · Theme: `src/theme` · Icons: Ionicons · Fonts: Plus Jakarta Sans

## Screen checklist

- [x] **Auth entry / welcome gate** (`AuthEntryScreen`) — padding + typography aligned to new tokens; Google CTA restyled via shared `PrimaryButton` (no new providers)
- [x] **Phone sign-in** (`MobileLoginScreen`) — step 1 of 2, sticky “Send code”, fused `PhoneField`, searchable country sheet, terms links, “Use email instead”
- [x] **OTP verification** (`OtpScreen`) — step 2 of 2, boxed OTP, shake + haptic on error, auto-submit on 6th digit, sticky “Verify”, resend toast, masked chip + edit
- [x] **Email login** (`EmailAuthScreen` · Log in tab) — hero segmented control above card, sticky “Log in”, forgot link, “Continue with phone”
- [x] **Email sign-up** (`EmailAuthScreen` · Sign up tab) — same shell, strength meter, confirm password (required by existing logic), sticky “Create account”
- [x] **Forgot password** (`ForgotPasswordScreen`) — step 1 of 2, sticky CTA, security microcopy, retry banner
- [x] **Reset password** (`ResetPasswordScreen`) — step 2 of 2, code/token segmented control on dark bg, strength meter, sticky CTA
- [x] **Terms / Privacy** — existing `LegalDocumentSheet` unchanged (tappable links from entry + phone)
- [x] **Loading / disabled / error / success CTA states** — `PrimaryButton` keeps label + spinner; optional success check; disabled until valid
- [x] **Profile setup progress** — `ScreenHeader` now uses shared `AuthProgress` (“Step n of N”)

## Tokens added / refined (`src/theme/index.ts`)

| Token | Change |
| --- | --- |
| `layout.screenMargin` | 20 → **24** |
| `layout.headerButtonSize` | 44 → **48** (min touch target) |
| `layout.iconTileSize` | 52 → **48** |
| `layout.iconSize` / `iconStroke` | 24 / 1.75 |
| `layout.otpBox*` / `touchTarget` / `focusRingWidth` | new |
| `radius.input` | **16** |
| `motion.fast/base/slow` | 150 / 200 / 250 |
| `typography.display` | **32/36**; added `title` **24/30**; body lineHeight **24** |
| Colors | `focusRing`, `focusRingOnCream`, `error`, `errorOnDark`, `surfaceInnerBorder`, `stickyBarBg/Border` |

Screens use tokens only — no hardcoded hex/font sizes in auth screens.

## Shared components (`src/components/auth/`)

| Component | Role |
| --- | --- |
| `AuthScaffold` | Safe area, decoration, keyboard height tracking, scroll, collapsing hero, **sticky CTA bar above keyboard** |
| `AuthHeader` | 48px back + `AuthProgress` |
| `AuthProgress` | Animated segmented bar + “Step n of N” (a11y + visible) |
| `AuthHero` | Icon tile + lime-highlighted headline; collapses to one-line title when keyboard open |
| `PhoneField` + `CountrySheet` | Single-border phone input; searchable bottom sheet |
| `AuthDivider` / `AuthBanner` | Or-divider; inline error/success with Retry |
| Index | `src/components/auth/index.ts` |

Upgraded in place: `PrimaryButton` (loading keeps label, pressed scale 0.98 + light haptic, success check), `OtpInput` (48×56 boxes, lime ring, shake), `InputField` (focus ring + `radius.input`), `SegmentedControl` (`hero` variant), `FieldError` (icon + color), `ScreenHeader` → `AuthProgress`.

`AuthHeroShell` is a deprecated re-export of `AuthScaffold`.

## Key UX decisions

1. **Sticky CTA above keyboard** — Keyboard listeners pad a fixed bottom bar (not `KeyboardAvoidingView` alone). Content scrolls behind it; hero collapses so SE-class heights stay usable.
2. **Login | Sign up** lives on the dark background (`variant="hero"`), above the cream card. Back always returns to the previous auth step (entry), never switches tabs.
3. **Buttons stay pill (`radius.full`)** everywhere for consistency with the existing brand.
4. **Confirm password kept** — existing signup API/validation requires it.
5. **Country list** — reused existing 5-country dataset with search UI ready for expansion.
6. **OTP auto-submit** retained; sticky Verify remains for accessibility.
7. **Resend** confirms via existing `showToast` success toast.

## Minimal logic changes

- OTP / reset **resend success toast** (`showToast('success', …)`).
- Email form: **inline validation on blur** for name/email (submit rules unchanged).
- OTP error copy fallback: “That code didn't match. Try again.”
- Light haptic on primary press; error haptic + shake on OTP mismatch (already cleared digits + refocus).

No API, route, analytics, or validation-policy changes.

## Verification

- `npx tsc --noEmit` — clean
- `npm run lint` — 0 new errors (pre-existing warnings elsewhere)
- Tests: F-17 updated for `screenMargin: 24`. F-06 AuthEntry Google test fails on missing `expo-modules-core` declaration in this environment (pre-existing; AuthEntry Google wiring unchanged)

## Known follow-ups

- Wire scroll-into-view of the focused field above the sticky bar on Android when Dynamic Type is maxed
- Caps-lock hint when/if RN exposes a reliable signal on both platforms
- Expand `countryCodes` beyond the current 5 entries
- Optional biometric unlock affordance once session APIs support it
- Remove `AuthHeroShell` re-export after any external imports are gone
