export type BudgetSource = 'INCOME' | 'CASH';

export type BudgetStatus = 'WITHIN_BUDGET' | 'NEAR_LIMIT' | 'EXHAUSTED' | 'OVERSPENT';

export type PaceStatus = 'ON_TRACK' | 'WARNING' | 'EXCEEDED';

export interface BudgetItem {
  id: string;
  name: string;
  categoryId: string;
  iconId: string;
  allocated: number;
  spent: number;
  remaining: number;
  overspent: number;
  progressPercent: number;
  visualFillPercent: number;
  status: BudgetStatus;
  currency: string;
  source: BudgetSource;
  month: number;
  year: number;
  carryForward: boolean;
  originalBudgetId: string | null;
  percentUsed: number | null;
  daysLeft: number | null;
  safeToSpend: number | null;
  projectedSpend: number | null;
  paceStatus: PaceStatus | null;
}

export interface SourceSummary {
  source: BudgetSource;
  configured: boolean;
  totalAvailable: number;
  allocated: number;
  spentOnBudgets: number;
  unallocatedExpenses: number;
  unallocatedAmount: number;
  currency: string;
}

export interface OthersSummary {
  categoryId: string;
  name: string;
  iconId: string;
  incomeUnallocatedExpenses: number;
  cashUnallocatedExpenses: number;
  totalUnallocatedExpenses: number;
  currency: string;
}

export interface CombinedOverview {
  totalAvailable: number;
  totalAllocated: number;
  totalSpentOnBudgets: number;
  totalUnallocatedExpenses: number;
  totalUnallocatedAmount: number;
  currency: string;
}

export interface BudgetsMonth {
  month: number;
  year: number;
  budgets: BudgetItem[];
  others: OthersSummary;
  incomeSummary: SourceSummary;
  cashSummary: SourceSummary;
  combinedOverview: CombinedOverview;
}

export interface BudgetCategory {
  id: string;
  name: string;
  iconId: string;
}

export interface BudgetMetadata {
  categories: BudgetCategory[];
  iconAllowlist: string[];
  reservedCategories: string[];
  defaultIconId: string;
}

export interface AllocatedExpense {
  expenseId: string;
  name: string;
  categoryId: string;
  amount: number;
  source: BudgetSource;
  expenseDate: string | null;
}

export interface UnallocatedExpense {
  expenseId: string;
  name: string;
  categoryId: string;
  amount: number;
  source: BudgetSource;
  expenseDate: string | null;
}

export interface BudgetDraft {
  name: string;
  categoryId: string;
  iconId: string;
  amount: number;
  source: BudgetSource;
  month: number;
  year: number;
  carryForward: boolean;
}
