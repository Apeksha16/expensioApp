import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import { ENV } from '../config/env';
import { readSession } from '../core/storage/session';
import { logger } from '../utils/logger';

function toWsBaseUrl(apiBaseUrl: string): string {
  const trimmed = apiBaseUrl.replace(/\/+$/, '');
  if (trimmed.startsWith('https://')) return `wss://${trimmed.slice('https://'.length)}`;
  if (trimmed.startsWith('http://')) return `ws://${trimmed.slice('http://'.length)}`;
  return trimmed;
}

/**
 * Live budgets channel. Spring publishes `BUDGET_MONTH_CHANGED` on `/user/queue/budgets`
 * after a budget or expense write. The payload names the month; the screen refetches
 * that month in place.
 */
export function subscribeBudgetMonths(
  onChange: (event: { month: number; year: number }) => void,
): () => void {
  let disposed = false;
  let client: Client | null = null;
  let subscription: StompSubscription | null = null;

  const brokerURL = `${toWsBaseUrl(ENV.API_BASE_URL)}/ws`;
  client = new Client({
    brokerURL,
    reconnectDelay: 4000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    beforeConnect: async () => {
      const session = await readSession();
      const token = session?.accessToken;
      if (!token || disposed) {
        throw new Error('Budgets STOMP aborted: missing access token');
      }
      if (client) {
        client.connectHeaders = { Authorization: `Bearer ${token}` };
      }
    },
    onConnect: () => {
      if (disposed || !client) return;
      subscription?.unsubscribe();
      subscription = client.subscribe('/user/queue/budgets', (message: IMessage) => {
        try {
          const payload = message.body ? JSON.parse(message.body) as {
            type?: string;
            month?: number;
            year?: number;
          } : {};
          if (payload.type && payload.type !== 'BUDGET_MONTH_CHANGED') return;
          if (typeof payload.month === 'number' && typeof payload.year === 'number') {
            onChange({ month: payload.month, year: payload.year });
            return;
          }
          onChange({ month: 0, year: 0 });
        } catch (err) {
          logger.warn('[budgetsRealtime] Failed to parse STOMP payload', {
            error: err instanceof Error ? err.message : 'unknown',
          });
          onChange({ month: 0, year: 0 });
        }
      });
    },
    onStompError: (frame) => {
      logger.warn('[budgetsRealtime] STOMP error', {
        message: frame.headers['message'] || frame.body || 'unknown',
      });
    },
    onWebSocketError: () => {
      logger.warn('[budgetsRealtime] WebSocket error');
    },
  });
  client.activate();

  return () => {
    disposed = true;
    try { subscription?.unsubscribe(); } catch { /* ignore */ }
    subscription = null;
    try { void client?.deactivate(); } catch { /* ignore */ }
    client = null;
  };
}
