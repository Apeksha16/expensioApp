// =============================================================================
// Friends Module Configuration & Feature Flags
// Single place to adjust route prefixes, mock mode, polling, and feature gates.
// =============================================================================

const runtimeGlobal = globalThis as {
  __DEV__?: boolean;
  process?: { env?: Record<string, string | undefined> };
};

const rawEnv: Record<string, string | undefined> = runtimeGlobal.process?.env ?? {};

const isDevRuntime =
  typeof runtimeGlobal.__DEV__ === 'boolean'
    ? runtimeGlobal.__DEV__
    : rawEnv.NODE_ENV !== 'production';

// Ship-gate Friends off in release builds unless explicitly enabled.
const friendsEnabled = isDevRuntime
  ? rawEnv.FRIENDS_ENABLED !== 'false'
  : rawEnv.FRIENDS_ENABLED === 'true';

/** Opt-in mock only — live Spring Boot Friends APIs are the default when Friends is on. */
const useFriendsMock =
  isDevRuntime
  && friendsEnabled
  && rawEnv.USE_FRIENDS_MOCK === 'true';

export const FRIENDS_CONFIG = {
  /**
   * Release feature gate for the entire Friends surface (Home tile, Splits entry,
   * Friends tab/stack, and background sync).
   */
  FRIENDS_ENABLED: friendsEnabled,

  /**
   * REST prefix for Spring Boot Friends module.
   */
  API_PREFIX: (rawEnv.FRIENDS_API_PREFIX || '/api/v1/friends').replace(/\/+$/, ''),

  /**
   * Mock adapter is strictly prohibited in production builds.
   * Enable in dev only with USE_FRIENDS_MOCK=true.
   */
  USE_FRIENDS_MOCK: useFriendsMock,

  /**
   * Guest avatar editing — available whenever Friends is on (backend PATCH exists).
   */
  ENABLE_GUEST_AVATAR_EDIT:
    friendsEnabled && rawEnv.ENABLE_GUEST_AVATAR_EDIT !== 'false',

  /**
   * STOMP invalidate channel — on by default for live Friends; disable with ENABLE_FRIENDS_REALTIME=false.
   */
  ENABLE_REALTIME:
    friendsEnabled
    && !useFriendsMock
    && rawEnv.ENABLE_FRIENDS_REALTIME !== 'false',

  /**
   * Light foreground polling while Friends screen is visible.
   */
  ENABLE_POLLING: friendsEnabled && rawEnv.ENABLE_FRIENDS_POLLING !== 'false',
  POLL_INTERVAL_MS: 25_000,
  POLL_MAX_BACKOFF_MS: 120_000,

  /**
   * Search behavior constants (§3.2 / §5).
   */
  SEARCH_DEBOUNCE_MS: 500,
  /** Must match backend `app.friends.search.min-query-length`. */
  SEARCH_MIN_CHARS: 2,
  /** Must match backend `app.friends.search.max-query-length`. */
  SEARCH_MAX_CHARS: 50,
  SEARCH_REVEAL_THRESHOLD: 8,
  SEARCH_PAGE_SIZE: 25,
  LIST_PAGE_SIZE: 50,
  /** Guest name/username caps — must match CreateGuestRequest / GuestService. */
  GUEST_NAME_MAX: 100,
  GUEST_USERNAME_MIN: 2,
  GUEST_USERNAME_MAX: 50,
  /** Coalesce STOMP invalidations into a single list refetch. */
  REALTIME_DEBOUNCE_MS: 300,

  /**
   * Optional non-zero balance chip on accepted friend rows (off by default:
   * Friends does not own balances).
   */
  ENABLE_SPLIT_BALANCE_CHIPS: rawEnv.ENABLE_FRIEND_BALANCE_CHIPS === 'true',
} as const;
