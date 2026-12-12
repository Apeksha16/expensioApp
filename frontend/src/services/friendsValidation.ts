/**
 * Friends input contracts — keep in sync with Spring Boot Friends module:
 * - GuestService / CreateGuestRequest
 * - FriendsReadService search min/max
 * - FriendsProperties avatarAllowlist + caps
 * - ReservedUsernames
 */

export const FRIENDS_VALIDATION = {
  NAME_MIN: 1,
  NAME_MAX: 100,
  USERNAME_MIN: 2,
  USERNAME_MAX: 50,
  SEARCH_MIN: 2,
  SEARCH_MAX: 50,
  USERNAME_PATTERN: /^[a-z0-9_.-]+$/i,
  RESERVED_USERNAMES: [
    'admin',
    'administrator',
    'root',
    'system',
    'expensio',
    'support',
    'moderator',
    'help',
    'api',
    'auth',
    'null',
    'undefined',
    'guest',
    'superuser',
    'contact',
    'security',
    'test',
    'demo',
    'billing',
    'info',
  ] as const,
  AVATAR_ALLOWLIST: [
    'oliver',
    'maya',
    'leo',
    'zara',
    'finn',
    'sam',
    'chloe',
    'kai',
    'avatar_1',
    'avatar_2',
    'avatar_3',
    'avatar_4',
    'avatar_5',
    'avatar_6',
    'avatar_7',
    'avatar_8',
    'avatar_9',
    'avatar_10',
    'avatar_11',
    'avatar_12',
  ] as const,
  FRIEND_CAP: 10,
  GUEST_CAP: 5,
} as const;

const BIDI_AND_ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g;
const ISO_CONTROL = /[\u0000-\u001F\u007F]/g;

export function stripUnsafeText(value: string): string {
  return value
    .replace(BIDI_AND_ZERO_WIDTH, '')
    .replace(ISO_CONTROL, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Guest / person display name — mirrors GuestService.normalizeAndValidateName. */
export function normalizeGuestName(value: string, maxLength = FRIENDS_VALIDATION.NAME_MAX): string {
  return stripUnsafeText(value).slice(0, maxLength);
}

/** Guest username — mirrors GuestService.normalizeAndValidateUsername. */
export function normalizeGuestUsername(value: string): string {
  return stripUnsafeText(value)
    .replace(/^@+/, '')
    .toLowerCase()
    .slice(0, FRIENDS_VALIDATION.USERNAME_MAX);
}

/** Free-text friend search query — mirrors FriendsReadService.normalizeAndValidateQuery. */
export function normalizeSearchQuery(value: string): string {
  return stripUnsafeText(value).slice(0, FRIENDS_VALIDATION.SEARCH_MAX);
}

export function isReservedUsername(username: string): boolean {
  const normalized = normalizeGuestUsername(username);
  return (FRIENDS_VALIDATION.RESERVED_USERNAMES as readonly string[]).includes(normalized);
}

export function isAllowedAvatarId(avatarId: string | null | undefined): boolean {
  if (!avatarId) return true; // server picks default
  return (FRIENDS_VALIDATION.AVATAR_ALLOWLIST as readonly string[]).includes(avatarId);
}

export interface GuestFormValidation {
  name?: string;
  username?: string;
  avatarId?: string;
  valid: boolean;
}

export function validateGuestForm(input: {
  name: string;
  username: string;
  avatarId?: string | null;
}): GuestFormValidation {
  const name = normalizeGuestName(input.name);
  const username = normalizeGuestUsername(input.username);
  const result: GuestFormValidation = { valid: true };

  if (!name) {
    result.name = 'Display name is required.';
    result.valid = false;
  } else if (name.length < FRIENDS_VALIDATION.NAME_MIN) {
    result.name = `Enter at least ${FRIENDS_VALIDATION.NAME_MIN} character.`;
    result.valid = false;
  }

  if (!username) {
    result.username = 'Username is required.';
    result.valid = false;
  } else if (
    username.length < FRIENDS_VALIDATION.USERNAME_MIN
    || username.length > FRIENDS_VALIDATION.USERNAME_MAX
    || !FRIENDS_VALIDATION.USERNAME_PATTERN.test(username)
  ) {
    result.username = `Use ${FRIENDS_VALIDATION.USERNAME_MIN}-${FRIENDS_VALIDATION.USERNAME_MAX} letters, numbers, dots, dashes, or underscores.`;
    result.valid = false;
  } else if (isReservedUsername(username)) {
    result.username = 'This username is unavailable.';
    result.valid = false;
  }

  if (input.avatarId && !isAllowedAvatarId(input.avatarId)) {
    result.avatarId = 'Pick a valid avatar.';
    result.valid = false;
  }

  return result;
}

export function validateSearchQuery(raw: string): { query: string; ok: boolean; error?: string } {
  const query = normalizeSearchQuery(raw);
  if (query.length < FRIENDS_VALIDATION.SEARCH_MIN) {
    return { query, ok: false };
  }
  if (query.length > FRIENDS_VALIDATION.SEARCH_MAX) {
    return {
      query: query.slice(0, FRIENDS_VALIDATION.SEARCH_MAX),
      ok: false,
      error: `Search is limited to ${FRIENDS_VALIDATION.SEARCH_MAX} characters.`,
    };
  }
  return { query, ok: true };
}
