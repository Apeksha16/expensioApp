import type {
  AllocatedExpense,
  BudgetItem,
  PaceStatus,
  BudgetMetadata,
  BudgetsMonth,
  SourceSummary,
  UnallocatedExpense,
} from '../../types/budgets';

type Rec = Record<string, unknown>;

function rec(value: unknown): Rec | null {
  return value && typeof value === 'object' ? value as Rec : null;
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Spring stores paise; the UI speaks rupees. */
export function fromMinor(value: unknown): number {
  return Math.round(num(value)) / 100;
}

export function toMinor(rupees: number): number {
  return Math.round(rupees * 100);
}

function mapSource(raw: unknown, fallback: 'INCOME' | 'CASH'): SourceSummary {
  const data = rec(raw) ?? {};
  const source = data.source === 'CASH' || data.source === 'INCOME' ? data.source : fallback;
  return {
    source,
    configured: data.configured !== false,
    totalAvailable: fromMinor(data.totalAvailableMinor),
    allocated: fromMinor(data.allocatedMinor),
    spentOnBudgets: fromMinor(data.spentOnBudgetsMinor),
    unallocatedExpenses: fromMinor(data.unallocatedExpensesMinor),
    unallocatedAmount: fromMinor(data.unallocatedAmountMinor),
    currency: str(data.currency, 'INR'),
  };
}

function mapBudget(raw: unknown): BudgetItem | null {
  const data = rec(raw);
  if (!data || typeof data.id !== 'string') return null;
  const status = data.status;
  return {
    id: data.id,
    name: str(data.name, 'Budget'),
    categoryId: str(data.categoryId),
    iconId: str(data.iconId, 'others'),
    allocated: fromMinor(data.allocatedMinor),
    spent: fromMinor(data.spentMinor),
    remaining: fromMinor(data.remainingMinor),
    overspent: fromMinor(data.overspentMinor),
    progressPercent: num(data.progressPercent),
    visualFillPercent: num(data.visualFillPercent),
    status: status === 'NEAR_LIMIT' || status === 'EXHAUSTED' || status === 'OVERSPENT' || status === 'WITHIN_BUDGET'
      ? status
      : 'WITHIN_BUDGET',
    currency: str(data.currency, 'INR'),
    source: data.source === 'CASH' ? 'CASH' : 'INCOME',
    month: num(data.month),
    year: num(data.year),
    carryForward: data.carryForward === true,
    originalBudgetId: typeof data.originalBudgetId === 'string' ? data.originalBudgetId : null,
    percentUsed: typeof data.percentUsed === 'number' ? data.percentUsed : null,
    daysLeft: typeof data.daysLeft === 'number' ? data.daysLeft : null,
    safeToSpend: typeof data.safeToSpendMinorPerDay === 'number' ? fromMinor(data.safeToSpendMinorPerDay) : null,
    projectedSpend: typeof data.projectedSpendMinor === 'number' ? fromMinor(data.projectedSpendMinor) : null,
    paceStatus: data.paceStatus === 'WARNING' || data.paceStatus === 'EXCEEDED' || data.paceStatus === 'ON_TRACK'
      ? data.paceStatus as PaceStatus
      : null,
  };
}

export function mapBudgetsMonth(raw: unknown): BudgetsMonth {
  const data = rec(raw) ?? {};
  const others = rec(data.others) ?? {};
  const combined = rec(data.combinedOverview) ?? {};
  return {
    month: num(data.month),
    year: num(data.year),
    budgets: Array.isArray(data.budgets)
      ? data.budgets.map(mapBudget).filter(Boolean) as BudgetItem[]
      : [],
    others: {
      categoryId: str(others.categoryId, 'others'),
      name: str(others.name, 'Others'),
      iconId: str(others.iconId, 'others'),
      incomeUnallocatedExpenses: fromMinor(others.incomeUnallocatedExpensesMinor),
      cashUnallocatedExpenses: fromMinor(others.cashUnallocatedExpensesMinor),
      totalUnallocatedExpenses: fromMinor(others.totalUnallocatedExpensesMinor),
      currency: str(others.currency, 'INR'),
    },
    incomeSummary: mapSource(data.incomeSummary, 'INCOME'),
    cashSummary: mapSource(data.cashSummary, 'CASH'),
    combinedOverview: {
      totalAvailable: fromMinor(combined.totalAvailableMinor),
      totalAllocated: fromMinor(combined.totalAllocatedMinor),
      totalSpentOnBudgets: fromMinor(combined.totalSpentOnBudgetsMinor),
      totalUnallocatedExpenses: fromMinor(combined.totalUnallocatedExpensesMinor),
      totalUnallocatedAmount: fromMinor(combined.totalUnallocatedAmountMinor),
      currency: str(combined.currency, 'INR'),
    },
  };
}

export function mapBudgetItem(raw: unknown): BudgetItem {
  const item = mapBudget(raw);
  if (!item) throw new Error('Invalid budget response from server.');
  return item;
}

export function mapMetadata(raw: unknown): BudgetMetadata {
  const data = rec(raw) ?? {};
  const categories = Array.isArray(data.categories)
    ? data.categories.map((item) => {
      const row = rec(item);
      if (!row) return null;
      return {
        id: str(row.categoryId || row.id),
        name: str(row.name),
        iconId: str(row.defaultIconId || row.iconId, 'others'),
      };
    }).filter(Boolean) as BudgetMetadata['categories']
    : [];
  return {
    categories,
    iconAllowlist: Array.isArray(data.iconAllowlist) ? data.iconAllowlist.filter((id) => typeof id === 'string') : [],
    reservedCategories: Array.isArray(data.reservedCategories) ? data.reservedCategories.filter((id) => typeof id === 'string') : ['others'],
    defaultIconId: str(data.defaultIconId, 'others'),
  };
}

export function mapAllocated(raw: unknown): AllocatedExpense[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.flatMap((item) => {
    const data = rec(item);
    if (!data || typeof data.expenseId !== 'string') return [];
    return [{
      expenseId: data.expenseId,
      name: str(data.name, 'Expense'),
      categoryId: str(data.categoryId),
      amount: fromMinor(data.amountMinor),
      source: data.source === 'CASH' ? 'CASH' as const : 'INCOME' as const,
      expenseDate: typeof data.expenseDate === 'string' ? data.expenseDate : null,
    }];
  });
}

export function mapUnallocated(raw: unknown): UnallocatedExpense[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((item) => {
    const data = rec(item);
    if (!data || typeof data.expenseId !== 'string') return null;
    return {
      expenseId: data.expenseId,
      name: str(data.name, 'Expense'),
      categoryId: str(data.categoryId),
      amount: fromMinor(data.amountMinor),
      source: data.source === 'CASH' ? 'CASH' as const : 'INCOME' as const,
      expenseDate: typeof data.expenseDate === 'string' ? data.expenseDate : null,
    };
  }).filter(Boolean) as UnallocatedExpense[];
}
