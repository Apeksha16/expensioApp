import { FRIENDS_CONFIG } from '../../config/friendsConfig';
import {
  readJson,
  removeValue,
  sanitizeStorageKey,
  STORAGE_KEYS,
  writeJson,
} from '../../core/storage/localPersistence';
import type {
  CreateGuestInput,
  FriendPerson,
  FriendsGroupedData,
  FriendsPaginationParams,
  Friendship,
  PreflightRemovalResult,
  SearchCandidate,
  UpdateGuestAvatarInput,
} from '../../types/friends';
import { partitionFriendships, normalizeHandle, normalizeSearchQuery } from '../friendsStore';
import { apiClient } from './apiClient';
import {
  isAbortError,
  isRetryableFriendsReadError,
  normalizeFriendsError,
} from './friendsErrors';
import {
  mapFriendsListResponse,
  mapFriendshipDto,
  mapGuestCreatedResponse,
  mapGuestSummaryToFriendship,
  mapRemovalPreflight,
  mapSearchResponse,
} from './friendsMappers';
import { logger } from '../../utils/logger';

function getDevMockAdapter(): typeof import('./friendsMockAdapter').friendsMockAdapter | null {
  if (__DEV__ && FRIENDS_CONFIG.USE_FRIENDS_MOCK) {
    return (require('./friendsMockAdapter') as typeof import('./friendsMockAdapter')).friendsMockAdapter;
  }
  return null;
}

/** Accept standard ApiResponse envelope or raw Spring body. */
function unwrapFriendsBody(response: { data?: unknown; success?: boolean } | unknown): unknown {
  if (!response || typeof response !== 'object') return response;
  const record = response as { data?: unknown; success?: boolean };
  if (typeof record.success === 'boolean' && 'data' in record) {
    return record.data;
  }
  return response;
}

export interface FriendsCachePayload {
  grouped: FriendsGroupedData;
  cachedAt: number;
}

export interface ListFriendsOptions extends FriendsPaginationParams {
  ownerId?: string | null;
  signal?: AbortSignal;
}

export interface SearchCandidatesOptions extends FriendsPaginationParams {
  currentUserId?: string;
  ownerId?: string | null;
  signal?: AbortSignal;
}

function buildQueryString(params: Record<string, string | number | null | undefined>): string {
  const entries = Object.entries(params).filter(
    ([, val]) => val !== undefined && val !== null && val !== '',
  );
  if (!entries.length) return '';
  return `?${entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}`;
}

function cacheStorageKey(ownerId?: string | null): string {
  return ownerId
    ? `${STORAGE_KEYS.friendshipsAccountPrefix}cache_${sanitizeStorageKey(ownerId)}`
    : `${STORAGE_KEYS.friendships}_cache`;
}

function sanitizeFriendshipForCache(item: Friendship): Friendship {
  return {
    friendshipId: item.friendshipId,
    status: item.status,
    direction: item.direction,
    person: {
      id: item.person.id,
      displayName: item.person.displayName,
      username: item.person.username,
      avatarId: item.person.avatarId,
      avatarUri: item.person.avatarUri ?? null,
      isGuest: item.person.isGuest,
      ownerUserId: item.person.ownerUserId ?? null,
    },
    createdAt: item.createdAt,
    acceptedAt: item.acceptedAt ?? null,
  };
}

const LEGACY_SEED_FRIENDSHIP_IDS = new Set([
  'fr-initial-1',
  'fr-initial-2',
  'fr-initial-3',
  'fr-initial-4',
]);

export async function readFriendsCache(ownerId?: string | null): Promise<FriendsCachePayload | null> {
  try {
    const raw = await readJson<FriendsCachePayload>(cacheStorageKey(ownerId));
    if (!raw?.grouped || !Array.isArray(raw.grouped.accepted)) return null;
    const all = [
      ...raw.grouped.accepted,
      ...(raw.grouped.incoming ?? []),
      ...(raw.grouped.outgoing ?? []),
    ].filter((item) => !LEGACY_SEED_FRIENDSHIP_IDS.has(item.friendshipId));
    return {
      grouped: partitionFriendships(all),
      cachedAt: typeof raw.cachedAt === 'number' ? raw.cachedAt : Date.now(),
    };
  } catch (err) {
    logger.warn('[friendsApi] Failed to read friends cache', {
      error: err instanceof Error ? err.message : 'unknown',
    });
    return null;
  }
}

export async function writeFriendsCache(
  grouped: FriendsGroupedData,
  ownerId?: string | null,
): Promise<number> {
  const cachedAt = Date.now();
  const payload: FriendsCachePayload = {
    grouped: {
      accepted: grouped.accepted.map(sanitizeFriendshipForCache),
      incoming: grouped.incoming.map(sanitizeFriendshipForCache),
      outgoing: grouped.outgoing.map(sanitizeFriendshipForCache),
      counts: grouped.counts,
      nextCursor: grouped.nextCursor ?? null,
    },
    cachedAt,
  };
  try {
    await writeJson(cacheStorageKey(ownerId), payload);
  } catch (err) {
    logger.warn('[friendsApi] Failed to write friends cache', {
      error: err instanceof Error ? err.message : 'unknown',
    });
  }
  return cachedAt;
}

export async function clearFriendsCache(ownerId?: string | null): Promise<void> {
  try {
    await removeValue(cacheStorageKey(ownerId));
    if (ownerId) {
      await removeValue(`${STORAGE_KEYS.friendshipsAccountPrefix}${sanitizeStorageKey(ownerId)}`);
    }
    await removeValue(STORAGE_KEYS.friendships);
    await removeValue(`${STORAGE_KEYS.friendships}_cache`);
  } catch (err) {
    logger.warn('[friendsApi] Failed to clear friends cache', {
      error: err instanceof Error ? err.message : 'unknown',
    });
  }
}

async function withSafeReadRetry<T>(
  operation: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) throw err;
    const normalized = normalizeFriendsError(err);
    if (!isRetryableFriendsReadError(normalized)) {
      throw normalized;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
    if (signal?.aborted) {
      const abortErr = new Error('Request cancelled');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    try {
      return await operation();
    } catch (retryErr) {
      if (isAbortError(retryErr) || signal?.aborted) throw retryErr;
      throw normalizeFriendsError(retryErr);
    }
  }
}

export const friendsApi = {
  /**
   * GET /api/v1/friends
   */
  async listFriends(options: ListFriendsOptions = {}): Promise<FriendsGroupedData> {
    const { ownerId, signal, page, limit = FRIENDS_CONFIG.LIST_PAGE_SIZE, cursor } = options;

    if (!FRIENDS_CONFIG.FRIENDS_ENABLED) {
      return partitionFriendships([]);
    }

    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      const grouped = await mockAdapter.listFriends(ownerId, signal);
      await writeFriendsCache(grouped, ownerId);
      return grouped;
    }

    return withSafeReadRetry(async () => {
      // Walk cursors until exhausted so UI never misses pending buckets under caps.
      let nextCursor: string | null | undefined = cursor ?? null;
      let pages = 0;
      const accepted: Friendship[] = [];
      const incoming: Friendship[] = [];
      const outgoing: Friendship[] = [];
      let counts: FriendsGroupedData['counts'] | undefined;
      const seen = new Set<string>();

      do {
        const qs = buildQueryString({
          page: pages === 0 ? page : undefined,
          limit,
          cursor: nextCursor,
        });
        const response = await apiClient.get<unknown>(
          `${FRIENDS_CONFIG.API_PREFIX}${qs}`,
          { requiresAuth: true, signal },
        );
        const grouped = mapFriendsListResponse(unwrapFriendsBody(response), ownerId);
        counts = grouped.counts;
        for (const item of [...grouped.accepted, ...grouped.incoming, ...grouped.outgoing]) {
          if (seen.has(item.friendshipId)) continue;
          seen.add(item.friendshipId);
          if (item.status === 'ACCEPTED') accepted.push(item);
          else if (item.direction === 'INCOMING') incoming.push(item);
          else outgoing.push(item);
        }
        nextCursor = grouped.nextCursor;
        pages += 1;
      } while (nextCursor && pages < 5 && !signal?.aborted);

      const merged = partitionFriendships([...accepted, ...incoming, ...outgoing]);
      const result: FriendsGroupedData = {
        ...merged,
        counts: counts
          ? {
              ...merged.counts,
              ...counts,
              // Prefer server caps/totals; keep list-derived bucket lengths if server omitted.
              accepted: counts.accepted ?? merged.counts.accepted,
              incoming: counts.incoming ?? merged.counts.incoming,
              outgoing: counts.outgoing ?? merged.counts.outgoing,
              guests: counts.guests ?? merged.counts.guests,
            }
          : merged.counts,
        nextCursor: null,
      };
      await writeFriendsCache(result, ownerId);
      return result;
    }, signal);
  },

  /**
   * GET /api/v1/friends/search?q=...
   */
  async searchCandidates(
    query: string,
    options: SearchCandidatesOptions = {},
  ): Promise<SearchCandidate[]> {
    const trimmed = normalizeSearchQuery(query);
    if (trimmed.length < FRIENDS_CONFIG.SEARCH_MIN_CHARS) return [];
    if (trimmed.length > FRIENDS_CONFIG.SEARCH_MAX_CHARS) return [];

    const {
      currentUserId = 'me',
      ownerId,
      signal,
      page,
      limit = FRIENDS_CONFIG.SEARCH_PAGE_SIZE,
      cursor,
    } = options;

    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      return mockAdapter.searchCandidates(trimmed, currentUserId, ownerId, signal);
    }

    return withSafeReadRetry(async () => {
      const qs = buildQueryString({ q: trimmed, page, limit, cursor });
      const response = await apiClient.get<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/search${qs}`,
        { requiresAuth: true, signal },
      );
      return mapSearchResponse(unwrapFriendsBody(response));
    }, signal);
  },

  /**
   * POST /api/v1/friends/requests
   */
  async sendRequest(
    targetUser: Pick<FriendPerson, 'id' | 'displayName' | 'username' | 'avatarId'>,
    ownerId?: string | null,
  ): Promise<Friendship> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      return mockAdapter.sendRequest(targetUser, ownerId);
    }

    try {
      const response = await apiClient.post<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/requests`,
        { addresseeId: targetUser.id },
        { requiresAuth: true },
      );
      const mapped = mapFriendshipDto(unwrapFriendsBody(response), ownerId);
      if (!mapped) {
        throw new Error('Invalid send-request response from server.');
      }
      return mapped;
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },

  /**
   * POST /api/v1/friends/{friendshipId}/accept
   */
  async acceptRequest(friendshipId: string, ownerId?: string | null): Promise<Friendship> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      return mockAdapter.acceptRequest(friendshipId, ownerId);
    }

    try {
      const response = await apiClient.post<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/${encodeURIComponent(friendshipId)}/accept`,
        {},
        { requiresAuth: true },
      );
      const mapped = mapFriendshipDto(unwrapFriendsBody(response), ownerId);
      if (!mapped) {
        throw new Error('Invalid accept-request response from server.');
      }
      return mapped;
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },

  /**
   * GET /api/v1/friends/{friendshipId}/removal-preflight
   * Soft-fails to null on transport/404 so DELETE remains the authority.
   */
  async getRemovalPreflight(
    friendshipId: string,
    ownerId?: string | null,
  ): Promise<PreflightRemovalResult | null> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      return mockAdapter.checkRemovalPreflight(friendshipId, ownerId);
    }

    try {
      const response = await apiClient.get<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/${encodeURIComponent(friendshipId)}/removal-preflight`,
        { requiresAuth: true },
      );
      return mapRemovalPreflight(unwrapFriendsBody(response));
    } catch {
      return null;
    }
  },

  /**
   * DELETE /api/v1/friends/{friendshipId}
   */
  async deleteRelationship(friendshipId: string, ownerId?: string | null): Promise<void> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      await mockAdapter.deleteRelationship(friendshipId, ownerId);
      return;
    }

    try {
      await apiClient.delete(
        `${FRIENDS_CONFIG.API_PREFIX}/${encodeURIComponent(friendshipId)}`,
        undefined,
        { requiresAuth: true },
      );
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },

  /**
   * POST /api/v1/friends/guests
   */
  async createGuest(input: CreateGuestInput, ownerId?: string | null): Promise<Friendship> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      return mockAdapter.createGuest(input, ownerId);
    }

    try {
      const response = await apiClient.post<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/guests`,
        {
          name: input.name.trim(),
          username: normalizeHandle(input.username),
          avatarId: input.avatarId ?? null,
        },
        { requiresAuth: true },
      );
      const mapped = mapGuestCreatedResponse(unwrapFriendsBody(response), ownerId);
      if (!mapped) {
        throw new Error('Invalid create-guest response from server.');
      }
      return mapped;
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },

  /**
   * PATCH /api/v1/friends/guests/{guestId}/avatar
   */
  async updateGuestAvatar(
    guestId: string,
    payload: UpdateGuestAvatarInput,
    ownerId?: string | null,
    friendshipId?: string | null,
  ): Promise<Friendship> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      return mockAdapter.updateGuestAvatar(guestId, payload, ownerId);
    }

    try {
      const response = await apiClient.patch<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/guests/${encodeURIComponent(guestId)}/avatar`,
        { avatarId: payload.avatarId ?? null },
        { requiresAuth: true },
      );
      const mapped = mapGuestSummaryToFriendship(unwrapFriendsBody(response), friendshipId, ownerId);
      if (!mapped) {
        throw new Error('Invalid guest-avatar response from server.');
      }
      return mapped;
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },

  /**
   * PATCH /api/v1/friends/guests/{guestId}
   */
  async updateGuestName(
    guestId: string,
    name: string,
    ownerId?: string | null,
    friendshipId?: string | null,
  ): Promise<Friendship> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      // Mock adapter has no rename — refresh list after local no-op.
      const grouped = await mockAdapter.listFriends(ownerId);
      const target = grouped.accepted.find((item) => item.person.id === guestId && item.person.isGuest);
      if (!target) throw normalizeFriendsError(new Error('Guest not found'));
      return {
        ...target,
        person: { ...target.person, displayName: name.trim() },
      };
    }

    try {
      const response = await apiClient.patch<unknown>(
        `${FRIENDS_CONFIG.API_PREFIX}/guests/${encodeURIComponent(guestId)}`,
        { name: name.trim() },
        { requiresAuth: true },
      );
      const mapped = mapGuestSummaryToFriendship(unwrapFriendsBody(response), friendshipId, ownerId);
      if (!mapped) {
        throw new Error('Invalid guest-name response from server.');
      }
      return mapped;
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },

  /**
   * DELETE /api/v1/friends/guests/{guestId}
   */
  async retireGuest(guestId: string, ownerId?: string | null): Promise<void> {
    const mockAdapter = getDevMockAdapter();
    if (mockAdapter) {
      const grouped = await mockAdapter.listFriends(ownerId);
      const target = grouped.accepted.find((item) => item.person.id === guestId && item.person.isGuest);
      if (target) {
        await mockAdapter.deleteRelationship(target.friendshipId, ownerId);
      }
      return;
    }

    try {
      await apiClient.delete(
        `${FRIENDS_CONFIG.API_PREFIX}/guests/${encodeURIComponent(guestId)}`,
        undefined,
        { requiresAuth: true },
      );
    } catch (err) {
      throw normalizeFriendsError(err);
    }
  },
};
