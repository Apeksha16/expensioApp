import { Client, type IFrame, type StompSubscription } from '@stomp/stompjs';
import { ENV } from '../config/env';
import { readSession } from '../core/storage/session';
import { logger } from '../utils/logger';

const MAX_FAILURES = 3;
const RETRY_DELAY_MS = 4000;

function toWsBaseUrl(apiBaseUrl: string): string {
  const trimmed = apiBaseUrl.replace(/\/+$/, '');
  if (trimmed.startsWith('https://')) return `wss://${trimmed.slice('https://'.length)}`;
  if (trimmed.startsWith('http://')) return `ws://${trimmed.slice('http://'.length)}`;
  return trimmed;
}

/**
 * One STOMP subscription.
 *
 * The public `/ws` endpoint currently rejects the WebSocket upgrade, so a
 * client that retries on a fixed timer never connects and fills the logs.
 * This tries a few times, then stops. `onConnection` is true only after the
 * broker accepts the session.
 */
export function connectStompChannel(options: {
  label: string;
  destination: string;
  onBody: (body: string) => void;
  onConnection?: (connected: boolean) => void;
}): () => void {
  let disposed = false;
  let failures = 0;
  let reported = false;
  let subscription: StompSubscription | null = null;

  const client = new Client({
    brokerURL: `${toWsBaseUrl(ENV.API_BASE_URL)}/ws`,
    reconnectDelay: RETRY_DELAY_MS,
    connectionTimeout: 8000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    beforeConnect: async () => {
      if (disposed) {
        void client.deactivate();
        return;
      }
      const session = await readSession();
      const token = session?.accessToken;
      if (disposed || !token) {
        // Deactivate instead of throwing. The library does not catch this
        // callback, and a throw becomes the red "Uncaught (in promise)" screen.
        void client.deactivate();
        return;
      }
      client.connectHeaders = { Authorization: `Bearer ${token}` };
    },
    onConnect: () => {
      if (disposed) return;
      failures = 0;
      options.onConnection?.(true);
      try {
        subscription?.unsubscribe();
      } catch {
        // The previous subscription is already gone after a reconnect.
      }
      subscription = client.subscribe(options.destination, (message) => {
        options.onBody(message.body);
      });
    },
    onWebSocketClose: () => {
      options.onConnection?.(false);
      if (disposed) return;
      failures += 1;
      if (failures < MAX_FAILURES) return;
      if (!reported) {
        reported = true;
        logger.warn(`[${options.label}] Live connection unavailable. This screen will keep refreshing from the server.`);
      }
      // Called before the library schedules another attempt, so this ends the loop.
      void client.deactivate();
    },
    onStompError: (frame: IFrame) => {
      logger.warn(`[${options.label}] STOMP error`, {
        message: frame.headers.message || 'unknown',
      });
    },
  });

  client.activate();

  return () => {
    disposed = true;
    options.onConnection?.(false);
    try {
      subscription?.unsubscribe();
    } catch {
      // ignore
    }
    subscription = null;
    try {
      void client.deactivate();
    } catch {
      // ignore shutdown races
    }
  };
}
