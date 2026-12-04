import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import { ENV } from '../config/env';
import { FRIENDS_CONFIG } from '../config/friendsConfig';
import { readSession } from '../core/storage/session';
import { logger } from '../utils/logger';
import type { FriendsRealtimeEvent, FriendsRealtimeTransport } from './friendsSync';

function toWsBaseUrl(apiBaseUrl: string): string {
  const trimmed = apiBaseUrl.replace(/\/+$/, '');
  if (trimmed.startsWith('https://')) return `wss://${trimmed.slice('https://'.length)}`;
  if (trimmed.startsWith('http://')) return `ws://${trimmed.slice('http://'.length)}`;
  return trimmed;
}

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
 * Connects to Spring `/ws` and subscribes to `/user/queue/friends`.
 * Thin events only trigger a REST list refetch (never patch local graphs).
 */
export function createFriendsStompTransport(): FriendsRealtimeTransport | undefined {
  if (!FRIENDS_CONFIG.ENABLE_REALTIME || FRIENDS_CONFIG.USE_FRIENDS_MOCK) {
    return undefined;
  }

  return {
    subscribe(onEvent) {
      let disposed = false;
      let client: Client | null = null;
      let subscription: StompSubscription | null = null;

      const start = async () => {
        if (disposed) return;

        const brokerURL = `${toWsBaseUrl(ENV.API_BASE_URL)}/ws`;
        client = new Client({
          brokerURL,
          reconnectDelay: 4000,
          heartbeatIncoming: 10000,
          heartbeatOutgoing: 10000,
          beforeConnect: async () => {
            // Re-read JWT on every (re)connect so refreshed tokens stay valid.
            const session = await readSession();
            const token = session?.accessToken;
            if (!token || disposed) {
              throw new Error('Friends STOMP aborted: missing access token');
            }
            if (client) {
              client.connectHeaders = {
                Authorization: `Bearer ${token}`,
              };
            }
          },
          onConnect: () => {
            if (disposed || !client) return;
            subscription = client.subscribe('/user/queue/friends', (message: IMessage) => {
              try {
                const payload = message.body ? JSON.parse(message.body) as {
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
            });
          },
          onStompError: (frame) => {
            logger.warn('[friendsRealtime] STOMP error', {
              message: frame.headers['message'] || frame.body || 'unknown',
            });
          },
          onWebSocketError: () => {
            logger.warn('[friendsRealtime] WebSocket error');
          },
        });

        client.activate();
      };

      void start();

      return () => {
        disposed = true;
        try {
          subscription?.unsubscribe();
        } catch {
          // ignore
        }
        subscription = null;
        if (client) {
          try {
            void client.deactivate();
          } catch {
            // ignore shutdown races
          }
          client = null;
        }
      };
    },
  };
}
