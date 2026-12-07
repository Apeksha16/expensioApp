import { FRIENDS_CONFIG } from '../config/friendsConfig';
import { logger } from '../utils/logger';
import { connectStompChannel } from './stompChannel';
import type { FriendsRealtimeEvent, FriendsRealtimeTransport } from './friendsSync';

function mapBackendEventType(type: string | undefined): FriendsRealtimeEvent['type'] | null {
  switch (type) {
    case 'FRIEND_REQUEST_RECEIVED':
      return 'request.received';
    case 'FRIEND_REQUEST_ACCEPTED':
      return 'request.accepted';
    case 'FRIEND_REQUEST_CANCELLED':
    case 'FRIEND_REQUEST_DECLINED':
    case 'FRIEND_REMOVED':
      return 'request.removed';
    case 'GUEST_CREATED':
    case 'GUEST_UPDATED':
    case 'GUEST_RETIRED':
      return 'guest.changed';
    default:
      return null;
  }
}

/**
 * STOMP transport for Friends invalidation events.
 * Subscribes to `/user/queue/friends`. A message only triggers a REST refetch.
 */
export function createFriendsStompTransport(): FriendsRealtimeTransport | undefined {
  if (!FRIENDS_CONFIG.ENABLE_REALTIME || FRIENDS_CONFIG.USE_FRIENDS_MOCK) {
    return undefined;
  }

  return {
    subscribe(onEvent, onConnection) {
      return connectStompChannel({
        label: 'friendsRealtime',
        destination: '/user/queue/friends',
        onConnection,
        onBody: (body) => {
          try {
            const payload = body ? JSON.parse(body) as {
              type?: string;
              friendshipId?: string;
              guestId?: string;
            } : {};
            const mapped = mapBackendEventType(payload.type);
            if (!mapped) {
              onEvent({ type: 'request.removed', friendshipId: payload.friendshipId });
              return;
            }
            onEvent({
              type: mapped,
              friendshipId: payload.friendshipId ?? payload.guestId,
            });
          } catch (err) {
            logger.warn('[friendsRealtime] Failed to parse STOMP payload', {
              error: err instanceof Error ? err.message : 'unknown',
            });
            onEvent({ type: 'request.removed' });
          }
        },
      });
    },
  };
}
