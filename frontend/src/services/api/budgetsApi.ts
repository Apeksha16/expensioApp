import type { AllocatedExpense, BudgetDraft, BudgetItem, BudgetMetadata, BudgetSource, BudgetsMonth, UnallocatedExpense } from '../../types/budgets';
import { apiClient } from './apiClient';
import { normalizeBudgetsError } from './budgetsErrors';
import { mapAllocated, mapBudgetItem, mapBudgetsMonth, mapMetadata, mapUnallocated, toMinor } from './budgetsMappers';

const PREFIX = '/api/v1/budgets';

function unwrap(response: unknown): unknown {
  if (!response || typeof response !== 'object') return response;
  const record = response as { success?: boolean; data?: unknown };
  if (typeof record.success === 'boolean' && 'data' in record) return record.data;
  return response;
}

function qs(params: Record<string, string | number | null | undefined>): string {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!entries.length) return '';
  return `?${entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&')}`;
}

export const budgetsApi = {
  async getMonth(month: number, year: number, signal?: AbortSignal): Promise<BudgetsMonth> {
    try {
      const response = await apiClient.get<unknown>(`${PREFIX}${qs({ month, year })}`, { requiresAuth: true, signal });
      return mapBudgetsMonth(unwrap(response));
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async getMetadata(signal?: AbortSignal): Promise<BudgetMetadata> {
    try {
      const response = await apiClient.get<unknown>(`${PREFIX}/metadata`, { requiresAuth: true, signal });
      return mapMetadata(unwrap(response));
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async listAllocated(budgetId: string, signal?: AbortSignal): Promise<AllocatedExpense[]> {
    try {
      const response = await apiClient.get<unknown>(`${PREFIX}/${encodeURIComponent(budgetId)}/expenses`, { requiresAuth: true, signal });
      return mapAllocated(unwrap(response));
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async listUnallocated(month: number, year: number, source?: BudgetSource): Promise<UnallocatedExpense[]> {
    try {
      const response = await apiClient.get<unknown>(`${PREFIX}/unallocated${qs({ month, year, source })}`, { requiresAuth: true });
      return mapUnallocated(unwrap(response));
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async create(draft: BudgetDraft): Promise<BudgetItem> {
    try {
      const response = await apiClient.post<unknown>(PREFIX, {
        name: draft.name.trim(),
        categoryId: draft.categoryId.trim().toLowerCase(),
        iconId: draft.iconId,
        amountMinor: toMinor(draft.amount),
        source: draft.source,
        month: draft.month,
        year: draft.year,
        carryForward: draft.carryForward,
      }, { requiresAuth: true });
      return mapBudgetItem(unwrap(response));
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async update(budgetId: string, draft: Partial<BudgetDraft>): Promise<BudgetItem> {
    try {
      const response = await apiClient.patch<unknown>(`${PREFIX}/${encodeURIComponent(budgetId)}`, {
        name: draft.name?.trim(),
        categoryId: draft.categoryId?.trim().toLowerCase(),
        iconId: draft.iconId,
        amountMinor: draft.amount != null ? toMinor(draft.amount) : undefined,
        source: draft.source,
        carryForward: draft.carryForward,
      }, { requiresAuth: true });
      return mapBudgetItem(unwrap(response));
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async remove(budgetId: string): Promise<void> {
    try {
      await apiClient.delete(`${PREFIX}/${encodeURIComponent(budgetId)}`, undefined, { requiresAuth: true });
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },

  async assign(expenseId: string, budgetId: string): Promise<void> {
    try {
      await apiClient.post(`${PREFIX}/assign-share`, { expenseId, budgetId }, { requiresAuth: true });
    } catch (error) {
      throw normalizeBudgetsError(error);
    }
  },
};
