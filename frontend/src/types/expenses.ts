export type PaymentMode = 'CASH' | 'DEBIT_CARD' | 'CREDIT_CARD';
export type SplitType = 'EQUAL' | 'EXACT_AMOUNT';

export interface ExpenseParticipant {
  userId: string;
  displayName: string;
  share: number;
  role: string;
}

export interface ExpenseItem {
  id: string;
  name: string;
  amount: number;
  userShare: number;
  currency: string;
  paymentMode: PaymentMode;
  categoryId: string;
  categoryName: string;
  iconId: string;
  expenseDate: string;
  isSplit: boolean;
  creatorUserId: string;
  creatorName: string;
  canEdit: boolean;
  canDelete: boolean;
  version: number;
  participants: ExpenseParticipant[];
}

export interface ExpensePage {
  month: string;
  items: ExpenseItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ExpenseSummary {
  month: string;
  total: number;
  currency: string;
  count: number;
}

export interface ExpenseCategory {
  categoryId: string;
  name: string;
  iconId: string;
  systemManaged: boolean;
}

export interface ExpenseSplitDraft {
  splitType: SplitType;
  participants: { userId: string; share?: number }[];
}

export interface ExpenseDraft {
  name: string;
  amount: number;
  paymentMode: PaymentMode;
  categoryId: string;
  expenseDate: string;
  version?: number;
  split: ExpenseSplitDraft | null;
}
