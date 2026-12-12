export const OTP_RESEND_SECONDS = 60;
export const DEFAULT_COUNTRY_DIAL = '+91';

/**
 * Setup (post-auth) contact linking.
 * - REQUIRE_MOBILE_IN_SETUP: user must enter a valid mobile on profile step 1.
 * - REQUIRE_MOBILE_OTP_IN_SETUP: send SMS OTP before continuing (dev can leave false).
 */
export const REQUIRE_MOBILE_IN_SETUP = true;
export const REQUIRE_MOBILE_OTP_IN_SETUP = false;
