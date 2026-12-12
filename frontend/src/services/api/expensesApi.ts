import type { ExpenseCategory, ExpenseDraft, ExpenseItem, ExpensePage, ExpenseSummary } from '../../types/expenses';
import { apiClient } from './apiClient';
import { normalizeExpensesError } from './expensesErrors';
import { mapCategories, mapExpense, mapExpensePage, mapSummary, toMinor } from './expensesMappers';

const PREFIX = '/api/v1/expenses';

function unwrap(response: unknown): unknown {
  if (!response || typeof response !== 'object') return response;
  const record = response as { success?: boolean; data?: unknown };
  if (typeof record.success === 'boolean' && 'data' in record) return record.data;
  return response;
}

function monthKey(month: number, year: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function qs(params: Record<string, string | number | null | undefined>): string {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!entries.length) return '';
  return `?${entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&')}`;
}

function splitBody(draft: ExpenseDraft) {
  if (!draft.split) return null;
  return {
    splitType: draft.split.splitType,
    participants: draft.split.participants.map((person) => (
      draft.split?.splitType === 'EXACT_AMOUNT'
        ? { userId: person.userId, shareMinor: toMinor(person.share ?? 0) }
        : { userId: person.userId }
    )),
  };
}

export const expensesApi = {
  async list(month: number, year: number, cursor?: string | null, signal?: AbortSignal): Promise<ExpensePage> {
    try {
      const response = await apiClient.get<unknown>(
        `${PREFIX}${qs({ month: monthKey(month, year), cursor, limit: 20 })}`,
        { requiresAuth: true, signal },
      );
      return mapExpensePage(unwrap(response));
    } catch (error) {
      throw normalizeExpensesError(error);
    }
  },

  async summary(month: number, year: number, signal?: AbortSignal): Promise<ExpenseSummary> {
    try {
      const response = await apiClient.get<unknown>(
        `${PREFIX}/summary${qs({ month: monthKey(month, year) })}`,
        { requiresAuth: true, signal },
      );
      return mapSummary(unwrap(response));
    } catch (error) {
      throw normalizeExpensesError(error);
    }
  },

  async categories(month: number, year: number, signal?: AbortSignal): Promise<ExpenseCategory[]> {
    try {
      const response = await apiClient.get<unknown>(
        `${PREFIX}/categories${qs({ month: monthKey(month, year) })}`,
        { requiresAuth: true, signal },
      );
      return mapCategories(unwrap(response));
    } catch (error) {
      throw normalizeExpensesError(error);
    }
  },

  async create(draft: ExpenseDraft, idempotencyKey: string): Promise<ExpenseItem> {
    try {
      const response = await apiClient.post<unknown>(PREFIX, {
        name: draft.name.trim(),
        amountMinor: toMinor(draft.amount),
        paymentMode: draft.paymentMode,
        categoryId: draft.categoryId,
        expenseDate: draft.expenseDate,
        split: splitBody(draft),
      }, { requiresAuth: true, headers: { 'Idempotency-Key': idempotencyKey } });
      return mapExpense(unwrap(response));
    } catch (error) {
      throw normalizeExpensesError(error);
    }
  },

  async update(expenseId: string, draft: ExpenseDraft): Promise<ExpenseItem> {
    try {
      const response = await apiClient.put<unknown>(`${PREFIX}/${encodeURIComponent(expenseId)}`, {
        name: draft.name.trim(),
        amountMinor: toMinor(draft.amount),
        paymentMode: draft.paymentMode,
        categoryId: draft.categoryId,
        expenseDate: draft.expenseDate,
        split: splitBody(draft),
        version: draft.version,
      }, { requiresAuth: true });
      return mapExpense(unwrap(response));
    } catch (error) {
      throw normalizeExpensesError(error);
    }
  },

  async remove(expenseId: string): Promise<void> {
    try {
      await apiClient.delete(`${PREFIX}/${encodeURIComponent(expenseId)}`, undefined, { requiresAuth: true });
    } catch (error) {
      throw normalizeExpensesError(error);
    }
  },
};
