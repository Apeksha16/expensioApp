import type {
  ExpenseCategory,
  ExpenseItem,
  ExpensePage,
  ExpenseParticipant,
  ExpenseSummary,
  PaymentMode,
} from '../../types/expenses';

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

export function fromMinor(value: unknown): number {
  return Math.round(num(value)) / 100;
}

export function toMinor(rupees: number): number {
  return Math.round(rupees * 100);
}

function paymentMode(value: unknown): PaymentMode {
  if (value === 'CASH' || value === 'DEBIT_CARD' || value === 'CREDIT_CARD') return value;
  return 'CASH';
}

function mapParticipant(raw: unknown): ExpenseParticipant | null {
  const data = rec(raw);
  if (!data) return null;
  const userId = str(data.userId);
  if (!userId) return null;
  return {
    userId,
    displayName: str(data.displayName, 'Friend'),
    share: fromMinor(data.shareMinor),
    role: str(data.role),
  };
}

export function mapExpense(raw: unknown): ExpenseItem {
  const data = rec(raw) ?? {};
  const participants = Array.isArray(data.participants)
    ? data.participants.map(mapParticipant).filter((item): item is ExpenseParticipant => item !== null)
    : [];
  return {
    id: str(data.id),
    name: str(data.name),
    amount: fromMinor(data.amountMinor),
    userShare: fromMinor(data.userShareMinor ?? data.amountMinor),
    currency: str(data.currency, 'INR'),
    paymentMode: paymentMode(data.paymentMode),
    categoryId: str(data.categoryId, 'others'),
    categoryName: str(data.categoryName, 'Others'),
    iconId: str(data.iconId, 'others'),
    expenseDate: str(data.expenseDate),
    isSplit: data.isSplit === true || data.split === true,
    creatorUserId: str(data.creatorUserId),
    creatorName: str(data.creatorName),
    canEdit: data.canEdit === true,
    canDelete: data.canDelete === true,
    version: num(data.version),
    participants,
  };
}

export function mapExpensePage(raw: unknown): ExpensePage {
  const data = rec(raw) ?? {};
  const items = Array.isArray(data.items) ? data.items.map(mapExpense) : [];
  const cursor = data.nextCursor;
  return {
    month: str(data.month),
    items,
    nextCursor: typeof cursor === 'string' && cursor ? cursor : null,
    hasMore: data.hasMore === true && typeof cursor === 'string' && cursor.length > 0,
  };
}

export function mapSummary(raw: unknown): ExpenseSummary {
  const data = rec(raw) ?? {};
  return {
    month: str(data.month),
    total: fromMinor(data.totalMinor),
    currency: str(data.currency, 'INR'),
    count: num(data.expenseCount),
  };
}

export function mapCategories(raw: unknown): ExpenseCategory[] {
  const data = rec(raw) ?? {};
  const rows = Array.isArray(data.categories) ? data.categories : Array.isArray(raw) ? raw : [];
  return rows.map((row) => {
    const item = rec(row) ?? {};
    return {
      categoryId: str(item.categoryId, 'others'),
      name: str(item.name, 'Others'),
      iconId: str(item.iconId, 'others'),
      systemManaged: item.systemManaged === true,
    };
  });
}
