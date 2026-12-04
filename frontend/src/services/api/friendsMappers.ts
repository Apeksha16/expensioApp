import type {
  FriendPerson,
  FriendsCounts,
  FriendsGroupedData,
  Friendship,
  FriendshipDirection,
  FriendshipStatus,
  SearchCandidate,
} from '../../types/friends';
import { partitionFriendships } from '../friendsStore';

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === 'object' ? (value as UnknownRecord) : null;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function mapPerson(raw: unknown, ownerUserId?: string | null): FriendPerson | null {
  const data = asRecord(raw);
  if (!data) return null;
  const id = asString(data.id);
  if (!id) return null;
  return {
    id,
    displayName: asString(data.displayName, 'Unknown'),
    username: asString(data.username),
    avatarId: asNullableString(data.avatarId),
    avatarUri: asNullableString(data.avatarUri),
    isGuest: asBoolean(data.isGuest),
    ownerUserId: asNullableString(data.ownerUserId) ?? (asBoolean(data.isGuest) ? ownerUserId ?? null : null),
  };
}

function mapDirection(value: unknown, status: FriendshipStatus): FriendshipDirection {
  if (value === 'INCOMING' || value === 'OUTGOING' || value === 'NONE') return value;
  return status === 'ACCEPTED' ? 'NONE' : 'OUTGOING';
}

function mapStatus(value: unknown): FriendshipStatus {
  return value === 'PENDING' ? 'PENDING' : 'ACCEPTED';
}

/** Map Spring FriendItemDto / FriendshipResponseDto (person|participant). */
export function mapFriendshipDto(raw: unknown, ownerUserId?: string | null): Friendship | null {
  const data = asRecord(raw);
  if (!data) return null;
  const friendshipId = asString(data.friendshipId);
  const person = mapPerson(data.person ?? data.participant, ownerUserId);
  if (!friendshipId || !person) return null;
  const status = mapStatus(data.status);
  return {
    friendshipId,
    status,
    direction: mapDirection(data.direction, status),
    person,
    createdAt: asString(data.createdAt, new Date().toISOString()),
    acceptedAt: asNullableString(data.acceptedAt),
  };
}

function mapGuestAsFriendship(raw: unknown, ownerUserId?: string | null): Friendship | null {
  const data = asRecord(raw);
  if (!data) return null;
  const guestId = asString(data.id);
  if (!guestId) return null;
  const friendshipId = asString(data.friendshipId) || `guest-link:${guestId}`;
  return {
    friendshipId,
    status: 'ACCEPTED',
    direction: 'NONE',
    person: {
      id: guestId,
      displayName: asString(data.displayName, asString(data.name, 'Guest')),
      username: asString(data.username),
      avatarId: asNullableString(data.avatarId),
      avatarUri: null,
      isGuest: true,
      ownerUserId: ownerUserId ?? null,
    },
    createdAt: asString(data.createdAt, new Date().toISOString()),
    acceptedAt: asString(data.createdAt, new Date().toISOString()),
  };
}

function mapCounts(raw: unknown, fallback: FriendsGroupedData): FriendsCounts {
  const data = asRecord(raw);
  if (!data) return fallback.counts;
  return {
    accepted: typeof data.accepted === 'number' ? data.accepted : fallback.counts.accepted,
    incoming: typeof data.incoming === 'number' ? data.incoming : fallback.counts.incoming,
    outgoing: typeof data.outgoing === 'number' ? data.outgoing : fallback.counts.outgoing,
    guests: typeof data.guests === 'number' ? data.guests : fallback.counts.guests,
    totalUsed: typeof data.totalUsed === 'number' ? data.totalUsed : fallback.counts.totalUsed,
    friendCap: typeof data.friendCap === 'number' ? data.friendCap : fallback.counts.friendCap,
    guestCap: typeof data.guestCap === 'number' ? data.guestCap : fallback.counts.guestCap,
  };
}

/** Normalize GET /api/v1/friends list payload into FE grouped friendships. */
export function mapFriendsListResponse(raw: unknown, ownerUserId?: string | null): FriendsGroupedData {
  const data = asRecord(raw) ?? {};
  const accepted = Array.isArray(data.accepted)
    ? data.accepted.map((item) => mapFriendshipDto(item, ownerUserId)).filter(Boolean) as Friendship[]
    : [];
  const incoming = Array.isArray(data.incoming)
    ? data.incoming.map((item) => mapFriendshipDto(item, ownerUserId)).filter(Boolean) as Friendship[]
    : [];
  const outgoing = Array.isArray(data.outgoing)
    ? data.outgoing.map((item) => mapFriendshipDto(item, ownerUserId)).filter(Boolean) as Friendship[]
    : [];
  const guests = Array.isArray(data.guests)
    ? data.guests.map((item) => mapGuestAsFriendship(item, ownerUserId)).filter(Boolean) as Friendship[]
    : [];

  const guestIds = new Set(guests.map((g) => g.person.id));
  const acceptedWithoutDupGuests = accepted.filter((item) => !item.person.isGuest || !guestIds.has(item.person.id));
  const mergedAccepted = [...acceptedWithoutDupGuests, ...guests];
  const partitioned = partitionFriendships([...mergedAccepted, ...incoming, ...outgoing]);
  return {
    ...partitioned,
    counts: mapCounts(data.counts, partitioned),
    nextCursor: asNullableString(data.nextCursor),
  };
}

/** Normalize GET /search — supports `{ items }` envelope or bare array. */
export function mapSearchResponse(raw: unknown): SearchCandidate[] {
  const envelope = asRecord(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(envelope?.items)
      ? envelope.items
      : Array.isArray(envelope?.data)
        ? envelope.data
        : [];

  return list
    .map((item) => {
      const data = asRecord(item);
      if (!data) return null;
      const nested = asRecord(data.person) ?? asRecord(data.participant) ?? data;
      const id = asString(nested.id);
      if (!id) return null;
      const candidate: SearchCandidate = {
        id,
        displayName: asString(nested.displayName, 'Unknown'),
        username: asString(nested.username),
        avatarId: asNullableString(nested.avatarId),
        isEligible: asBoolean(data.isEligible, true),
        relationshipStatus:
          data.relationshipStatus === 'FRIEND'
          || data.relationshipStatus === 'REQUEST_SENT'
          || data.relationshipStatus === 'REQUEST_RECEIVED'
          || data.relationshipStatus === 'NONE'
            ? data.relationshipStatus
            : 'NONE',
      };
      return candidate;
    })
    .filter(Boolean) as SearchCandidate[];
}

/** Normalize POST /guests → Friendship for local UI. */
export function mapGuestCreatedResponse(raw: unknown, ownerUserId?: string | null): Friendship | null {
  const data = asRecord(raw);
  if (!data) return null;
  if (data.guest) {
    const guest = asRecord(data.guest) ?? {};
    return mapGuestAsFriendship(
      {
        ...guest,
        friendshipId: asString(data.friendshipId) || asString(guest.friendshipId),
      },
      ownerUserId,
    );
  }
  return mapFriendshipDto(raw, ownerUserId) ?? mapGuestAsFriendship(raw, ownerUserId);
}

/** Normalize PATCH guest avatar → Friendship patch source. */
export function mapGuestSummaryToFriendship(
  raw: unknown,
  friendshipId: string | null | undefined,
  ownerUserId?: string | null,
): Friendship | null {
  const data = asRecord(raw);
  if (!data) return null;
  return mapGuestAsFriendship(
    {
      ...data,
      friendshipId: friendshipId || asString(data.friendshipId),
    },
    ownerUserId,
  );
}

export function mapRemovalPreflight(raw: unknown): {
  canRemove: boolean;
  blockedByDebt: boolean;
  unsettledAmount: number;
  reason?: string;
  splitTitle?: string;
} | null {
  const data = asRecord(raw);
  if (!data) return null;
  const code = asNullableString(data.code);
  const canRemove = asBoolean(data.canRemove, true);
  const blockedByDebt =
    asBoolean(data.blockedByDebt)
    || code === 'OUTSTANDING_SPLIT_OBLIGATIONS'
    || code === 'UNSETTLED_OBLIGATIONS'
    || code === 'DEBT_BLOCKED';
  return {
    canRemove,
    blockedByDebt,
    unsettledAmount: typeof data.unsettledAmount === 'number' ? data.unsettledAmount : 0,
    reason: asNullableString(data.reason) ?? undefined,
    splitTitle: asNullableString(data.splitTitle) ?? undefined,
  };
}
