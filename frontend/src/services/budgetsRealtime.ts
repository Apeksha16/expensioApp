import { logger } from '../utils/logger';
import { connectStompChannel } from './stompChannel';

/**
 * Live budgets channel. Spring publishes `BUDGET_MONTH_CHANGED` on `/user/queue/budgets`
 * after a budget or expense write. The payload names the month; the screen refetches
 * that month in place.
 */
export function subscribeBudgetMonths(
  onChange: (event: { month: number; year: number }) => void,
): () => void {
  return connectStompChannel({
    label: 'budgetsRealtime',
    destination: '/user/queue/budgets',
    onBody: (body) => {
      try {
        const payload = body ? JSON.parse(body) as {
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
    },
  });
}
