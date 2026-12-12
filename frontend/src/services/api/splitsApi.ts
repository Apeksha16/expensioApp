import type {
  CreateSplitExpensePayload,
  CreateSplitGroupPayload,
  FriendDetail,
  FriendHistoryPage,
  FriendSettleUpRequest,
  GroupSimplifyResponse,
  ShareReviewStatus,
  SplitActivityItem,
  SplitBalancesSummary,
  SplitExpenseRecord,
  SplitGroupRecord,
  SplitPayment,
  UpdateSplitExpensePayload,
} from '../../types/splits';
import { apiClient } from './apiClient';
import { ApiError } from './apiError';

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

export function normalizeSplitsError(error: unknown, fallback = 'Something went wrong with Splits.'): Error {
  if (error instanceof ApiError) {
    if (error.isNetworkError) return new Error('You appear to be offline. Check your connection and try again.');
    if (error.code === 'SPLIT_EXPENSE_LOCKED_BY_PAYMENTS') {
      return new Error('Confirmed payments already exist between participants, so this split cannot be edited directly.');
    }
    if (error.code === 'INVALID_SPLIT_PARTICIPANT') {
      return new Error('One or more participants are no longer eligible for new splits.');
    }
    if (error.code === 'INVALID_SHARE_ALLOCATION') {
      return new Error(error.message || 'Shares must match the full expense total.');
    }
    if (error.code === 'SPLIT_EXPENSE_NOT_OWNER') {
      return new Error('Only the person who added this split can edit or void it.');
    }
    if (error.message) return new Error(error.message);
  }
  return error instanceof Error ? error : new Error(fallback);
}

export const splitsApi = {
  async getBalances(signal?: AbortSignal): Promise<SplitBalancesSummary> {
    try {
      const res = await apiClient.get<unknown>(`${PREFIX}/balances`, { requiresAuth: true, signal });
      return unwrap<SplitBalancesSummary>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load split balances.');
    }
  },

  async listExpenses(groupId?: string | null, signal?: AbortSignal): Promise<SplitExpenseRecord[]> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/expenses${qs({ groupId })}`,
        { requiresAuth: true, signal },
      );
      const data = unwrap<SplitExpenseRecord[]>(res);
      return Array.isArray(data) ? data : [];
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load splits.');
    }
  },

  async getExpense(expenseId: string, signal?: AbortSignal): Promise<SplitExpenseRecord> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/expenses/${encodeURIComponent(expenseId)}`,
        { requiresAuth: true, signal },
      );
      return unwrap<SplitExpenseRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load split details.');
    }
  },

  async createExpense(
    payload: CreateSplitExpensePayload,
    idempotencyKey: string,
  ): Promise<SplitExpenseRecord> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/expenses`,
        payload,
        {
          requiresAuth: true,
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      );
      return unwrap<SplitExpenseRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to save split.');
    }
  },

  async updateExpense(
    expenseId: string,
    payload: UpdateSplitExpensePayload,
  ): Promise<SplitExpenseRecord> {
    try {
      const res = await apiClient.put<unknown>(
        `${PREFIX}/expenses/${encodeURIComponent(expenseId)}`,
        payload,
        { requiresAuth: true },
      );
      return unwrap<SplitExpenseRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to update split.');
    }
  },

  async voidExpense(expenseId: string, reason?: string | null): Promise<SplitExpenseRecord> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/expenses/${encodeURIComponent(expenseId)}/void`,
        reason ? { reason } : {},
        { requiresAuth: true },
      );
      return unwrap<SplitExpenseRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to void split.');
    }
  },

  async reviewShare(
    expenseId: string,
    status: Exclude<ShareReviewStatus, 'PENDING'>,
    flagReason?: string | null,
  ): Promise<SplitExpenseRecord> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/expenses/${encodeURIComponent(expenseId)}/shares/review`,
        { status, flagReason: flagReason ?? null },
        { requiresAuth: true },
      );
      return unwrap<SplitExpenseRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to update share review.');
    }
  },

  async listGroups(signal?: AbortSignal): Promise<SplitGroupRecord[]> {
    try {
      const res = await apiClient.get<unknown>(`${PREFIX}/groups`, { requiresAuth: true, signal });
      const data = unwrap<SplitGroupRecord[]>(res);
      return Array.isArray(data) ? data : [];
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load groups.');
    }
  },

  async getGroup(groupId: string, signal?: AbortSignal): Promise<SplitGroupRecord> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/groups/${encodeURIComponent(groupId)}`,
        { requiresAuth: true, signal },
      );
      return unwrap<SplitGroupRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load group.');
    }
  },

  async createGroup(payload: CreateSplitGroupPayload): Promise<SplitGroupRecord> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/groups`,
        payload,
        { requiresAuth: true },
      );
      return unwrap<SplitGroupRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to create group.');
    }
  },

  async addGroupMember(groupId: string, participantId: string): Promise<SplitGroupRecord> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/groups/${encodeURIComponent(groupId)}/members`,
        { participantId },
        { requiresAuth: true },
      );
      return unwrap<SplitGroupRecord>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to add member.');
    }
  },

  async removeGroupMember(groupId: string, participantId: string): Promise<void> {
    try {
      await apiClient.delete<unknown>(
        `${PREFIX}/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(participantId)}`,
        undefined,
        { requiresAuth: true },
      );
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to remove member.');
    }
  },

  async simplifyGroupDebts(groupId: string, signal?: AbortSignal): Promise<GroupSimplifyResponse> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/groups/${encodeURIComponent(groupId)}/simplify`,
        { requiresAuth: true, signal },
      );
      return unwrap<GroupSimplifyResponse>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to calculate simplified debts.');
    }
  },

  async getActivity(action?: string, limit = 25, signal?: AbortSignal): Promise<SplitActivityItem[]> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/activity${qs({ action, limit })}`,
        { requiresAuth: true, signal },
      );
      const data = unwrap<SplitActivityItem[]>(res);
      return Array.isArray(data) ? data : [];
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load activity.');
    }
  },

  async getFriendDetail(friendId: string, signal?: AbortSignal): Promise<FriendDetail> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/friends/${encodeURIComponent(friendId)}`,
        { requiresAuth: true, signal },
      );
      return unwrap<FriendDetail>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load friend details.');
    }
  },

  async getFriendHistory(
    friendId: string,
    cursor?: string | null,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<FriendHistoryPage> {
    try {
      const res = await apiClient.get<unknown>(
        `${PREFIX}/friends/${encodeURIComponent(friendId)}/history${qs({ cursor, limit })}`,
        { requiresAuth: true, signal },
      );
      return unwrap<FriendHistoryPage>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to load friend history.');
    }
  },

  async settleWithFriend(
    friendId: string,
    request: FriendSettleUpRequest,
    idempotencyKey: string,
  ): Promise<SplitPayment> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/friends/${encodeURIComponent(friendId)}/settle`,
        request,
        {
          requiresAuth: true,
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      );
      return unwrap<SplitPayment>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Settlement failed.');
    }
  },

  async undoSettlement(paymentId: string): Promise<SplitPayment> {
    try {
      const res = await apiClient.post<unknown>(
        `${PREFIX}/payments/${encodeURIComponent(paymentId)}/undo`,
        undefined,
        { requiresAuth: true },
      );
      return unwrap<SplitPayment>(res);
    } catch (error) {
      throw normalizeSplitsError(error, 'Unable to undo settlement.');
    }
  },
};
