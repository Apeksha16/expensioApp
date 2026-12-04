import { ApiError } from './apiError';

export class BudgetsApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly availableAmount?: number;

  constructor(message: string, status: number, code?: string, availableAmount?: number) {
    super(message);
    this.name = 'BudgetsApiError';
    this.status = status;
    this.code = code;
    this.availableAmount = availableAmount;
  }
}

function messageFor(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'BUDGET_EXISTS':
      return 'A budget already exists for this category, source, and month.';
    case 'INSUFFICIENT_SOURCE_FUNDS':
      return fallback || 'That amount is more than what is still available.';
    case 'RESERVED_CATEGORY':
      return 'Others is reserved. Pick another category.';
    case 'INVALID_ICON':
      return 'Pick a valid icon.';
    case 'SOURCE_UNAVAILABLE':
      return 'Income or cash is not set for this month.';
    case 'BUDGET_NOT_FOUND':
      return 'This budget is no longer available.';
    case 'RATE_LIMITED':
      return 'Too many budget changes. Wait a moment and try again.';
    default:
      return fallback || 'Something went wrong. Please try again.';
  }
}

export function normalizeBudgetsError(error: unknown): BudgetsApiError {
  if (error instanceof BudgetsApiError) return error;
  if (error instanceof ApiError) {
    const data = error.data && typeof error.data === 'object' ? error.data as Record<string, unknown> : null;
    const code = error.code ?? (typeof data?.code === 'string' ? data.code : undefined);
    return new BudgetsApiError(messageFor(code, error.message), error.status, code);
  }
  if (error instanceof Error) {
    return new BudgetsApiError(error.message, 0);
  }
  return new BudgetsApiError('Something went wrong. Please try again.', 0);
}
