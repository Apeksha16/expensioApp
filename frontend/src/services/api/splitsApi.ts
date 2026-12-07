import type {
  FriendDetail,
  FriendHistoryPage,
  FriendSettleUpRequest,
  SplitBalancesSummary,
  SplitPayment,
} from '../../types/splits';
import { apiClient } from './apiClient';

const PREFIX = '/api/v1/splits';

function unwrap<T>(response: unknown): T {
  if (response && typeof response === 'object') {
    const record = response as { success?: boolean; data?: T };
    if (typeof record.success === 'boolean' && 'data' in record && record.data !== undefined) {
      return record.data;
    }
  }
  return response as T;
}

function qs(params: Record<string, string | number | null | undefined>): string {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  );
  if (!entries.length) return '';
  return `?${entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}`;
}

export function createIdempotencyKey(prefix = 'settle'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const splitsApi = {
  async getFriendDetail(friendId: string, signal?: AbortSignal): Promise<FriendDetail> {
    const res = await apiClient.get<unknown>(
      `${PREFIX}/friends/${encodeURIComponent(friendId)}`,
      { requiresAuth: true, signal },
    );
    return unwrap<FriendDetail>(res);
  },

  async getFriendHistory(
    friendId: string,
    cursor?: string | null,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<FriendHistoryPage> {
    const res = await apiClient.get<unknown>(
      `${PREFIX}/friends/${encodeURIComponent(friendId)}/history${qs({ cursor, limit })}`,
      { requiresAuth: true, signal },
    );
    return unwrap<FriendHistoryPage>(res);
  },

  async settleWithFriend(
    friendId: string,
    request: FriendSettleUpRequest,
    idempotencyKey: string,
  ): Promise<SplitPayment> {
    const res = await apiClient.post<unknown>(
      `${PREFIX}/friends/${encodeURIComponent(friendId)}/settle`,
      {
        body: request,
        requiresAuth: true,
        headers: { 'Idempotency-Key': idempotencyKey },
      },
    );
    return unwrap<SplitPayment>(res);
  },

  async undoSettlement(paymentId: string): Promise<SplitPayment> {
    const res = await apiClient.post<unknown>(
      `${PREFIX}/payments/${encodeURIComponent(paymentId)}/undo`,
      { requiresAuth: true },
    );
    return unwrap<SplitPayment>(res);
  },

  async getBalances(signal?: AbortSignal): Promise<SplitBalancesSummary> {
    const res = await apiClient.get<unknown>(`${PREFIX}/balances`, { requiresAuth: true, signal });
    return unwrap<SplitBalancesSummary>(res);
  },
};
