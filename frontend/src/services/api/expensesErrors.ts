import { ApiError } from './apiError';

export class ExpensesApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ExpensesApiError';
    this.status = status;
    this.code = code;
  }
}

function messageFor(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'EXPENSE_NOT_FOUND':
      return 'This expense is no longer available.';
    case 'EXPENSE_NOT_OWNER':
      return 'Only the person who added this expense can change it.';
    case 'EXPENSE_ACCESS_DENIED':
      return 'You do not have access to this expense.';
    case 'INVALID_CATEGORY':
      return 'Pick a category from your budgets for that month.';
    case 'FUTURE_DATE_NOT_ALLOWED':
      return 'Expense dates stay in the past or today.';
    case 'INVALID_MONTH_YEAR':
      return 'That month is not available.';
    case 'INVALID_PARTICIPANT':
      return 'Every person in a split must be an accepted friend.';
    case 'DUPLICATE_PARTICIPANT':
      return 'Each person can only be in the split once.';
    case 'CREATOR_MUST_BE_PARTICIPANT':
      return 'You need to be included in the split.';
    case 'SPLIT_TOTAL_MISMATCH':
      return 'Split shares have to add up to the expense amount.';
    case 'EXPENSE_HAS_SETTLEMENTS':
      return 'This split already has a settlement, so it cannot change.';
    case 'VERSION_CONFLICT':
      return 'This expense changed. Close it and open it again.';
    case 'IDEMPOTENCY_CONFLICT':
      return 'That save was already sent with different details.';
    case 'RATE_LIMITED':
      return 'Too many expense changes. Wait a moment and try again.';
    case 'VALIDATION_ERROR':
      return fallback || 'Check the expense details and try again.';
    default:
      return fallback || 'Something went wrong. Please try again.';
  }
}

export function normalizeExpensesError(error: unknown): ExpensesApiError {
  if (error instanceof ExpensesApiError) return error;
  if (error instanceof ApiError) {
    const data = error.data && typeof error.data === 'object' ? error.data as Record<string, unknown> : null;
    const code = error.code ?? (typeof data?.code === 'string' ? data.code : undefined);
    return new ExpensesApiError(messageFor(code, error.message), error.status, code);
  }
  if (error instanceof Error) return new ExpensesApiError(error.message, 0);
  return new ExpensesApiError('Something went wrong. Please try again.', 0);
}
