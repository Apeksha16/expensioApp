import type {
  ShareReviewStatus,
  SplitExpenseRecord,
  SplitMethodWire,
  SplitShareInputRequest,
} from '../../types/splits';

export const SPLIT_CATEGORIES: readonly { id: string; label: string }[] = [
  { id: 'food', label: 'Food' },
  { id: 'travel', label: 'Travel' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'bills', label: 'Bills' },
  { id: 'entertainment', label: 'Fun' },
  { id: 'groceries', label: 'Groceries' },
  { id: 'rent', label: 'Home' },
  { id: 'others', label: 'Others' },
];

export const SPLIT_METHODS: readonly { key: SplitMethodWire; label: string }[] = [
  { key: 'EQUAL', label: 'Equal' },
  { key: 'EXACT_AMOUNT', label: 'Exact' },
  { key: 'PERCENTAGE', label: '%' },
  { key: 'SHARES', label: 'Shares' },
];

export function splitIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function todaySplitIso(now = new Date()): string {
  return splitIsoDate(now);
}

export function parseSplitIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day, 12, 0, 0);
}

export function shiftSplitDay(value: string, delta: number): string {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return splitIsoDate(new Date(year, month - 1, day + delta));
}

export function clampSplitDate(value: string, now = new Date()): string {
  const today = todaySplitIso(now);
  return value > today ? today : value;
}

export function formatSplitDay(value: string, now = new Date()): string {
  const today = todaySplitIso(now);
  if (value === today) return 'Today';
  if (value === shiftSplitDay(today, -1)) return 'Yesterday';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatSplitDateHeading(value: string, now = new Date()): string {
  const today = todaySplitIso(now);
  if (value === today) return 'Today';
  if (value === shiftSplitDay(today, -1)) return 'Yesterday';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value || 'Earlier';
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatMinorToInr(minor: number): string {
  const safe = Number.isFinite(minor) ? minor : 0;
  const abs = Math.abs(Math.round(safe));
  const rupees = abs / 100;
  const formatted = Number.isInteger(rupees)
    ? rupees.toLocaleString('en-IN')
    : rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return safe < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function splitMethodLabel(method: SplitMethodWire): string {
  switch (method) {
    case 'EQUAL':
      return 'Equal split';
    case 'EXACT_AMOUNT':
      return 'Exact amounts';
    case 'PERCENTAGE':
      return 'By percentage';
    case 'SHARES':
      return 'By shares';
    default:
      return 'Split';
  }
}

export function shareReviewLabel(status: ShareReviewStatus): string {
  switch (status) {
    case 'ACKNOWLEDGED':
      return 'Confirmed';
    case 'FLAGGED':
      return 'Flagged';
    default:
      return 'Pending';
  }
}

export function categoryLabel(categoryId: string | null | undefined): string {
  if (!categoryId) return 'Others';
  return SPLIT_CATEGORIES.find((c) => c.id === categoryId.toLowerCase())?.label ?? categoryId;
}

export function resolveCurrentUserIdInExpense(
  expense: Pick<SplitExpenseRecord, 'creatorUserId' | 'payerParticipantId' | 'shares'>,
  knownUserId: string | null | undefined,
  friendIds: ReadonlySet<string>,
): string | null {
  if (knownUserId) return knownUserId;
  if (!friendIds.has(expense.creatorUserId)) return expense.creatorUserId;
  const nonFriendShare = expense.shares.find((s) => !friendIds.has(s.participantId));
  return nonFriendShare?.participantId ?? null;
}

export interface UserExpenseImpact {
  label: string;
  minor: number;
  tone: 'owed' | 'owe' | 'settled' | 'voided';
}

export function getUserExpenseImpact(
  expense: SplitExpenseRecord,
  currentUserId: string | null,
): UserExpenseImpact {
  if (expense.status === 'VOIDED') {
    return { label: 'Voided', minor: 0, tone: 'voided' };
  }
  if (!currentUserId) {
    return { label: 'Total', minor: expense.totalMinor, tone: 'settled' };
  }

  const myShare = expense.shares.find((s) => s.participantId === currentUserId);
  if (expense.payerParticipantId === currentUserId) {
    const owedToMe = expense.shares
      .filter((s) => s.participantId !== currentUserId)
      .reduce((sum, s) => sum + s.shareMinor, 0);
    if (owedToMe <= 0) return { label: 'Settled', minor: 0, tone: 'settled' };
    return { label: 'You get back', minor: owedToMe, tone: 'owed' };
  }

  if (myShare && myShare.shareMinor > 0) {
    return { label: 'You owe', minor: myShare.shareMinor, tone: 'owe' };
  }

  return { label: 'Not involved', minor: 0, tone: 'settled' };
}

export function computeEqualSharesMinor(participantIds: string[], totalMinor: number): number[] {
  const n = participantIds.length;
  if (n <= 0 || totalMinor <= 0) return participantIds.map(() => 0);
  const base = Math.floor(totalMinor / n);
  const rem = totalMinor % n;
  return participantIds.map((_, index) => base + (index < rem ? 1 : 0));
}

export function computePercentageSharesMinor(
  percentageBpsList: number[],
  totalMinor: number,
): { sharesMinor: number[]; totalBps: number } {
  const n = percentageBpsList.length;
  if (n <= 0 || totalMinor <= 0) {
    return {
      sharesMinor: percentageBpsList.map(() => 0),
      totalBps: percentageBpsList.reduce((sum, bps) => sum + Math.max(0, Math.round(bps)), 0),
    };
  }
  let totalBps = 0;
  let allocated = 0;
  const base = percentageBpsList.map((raw) => {
    const bps = Math.max(0, Math.round(raw));
    totalBps += bps;
    const share = Math.floor((totalMinor * bps) / 10_000);
    allocated += share;
    return share;
  });
  const rem = Math.max(0, totalMinor - allocated);
  return {
    sharesMinor: base.map((share, idx) => share + (idx < rem ? 1 : 0)),
    totalBps,
  };
}

export function computeWeightedSharesMinor(weights: number[], totalMinor: number): number[] {
  const n = weights.length;
  if (n <= 0 || totalMinor <= 0) return weights.map(() => 0);
  const safe = weights.map((w) => Math.max(1, Math.round(w)));
  const totalWeight = safe.reduce((sum, w) => sum + w, 0);
  let allocated = 0;
  const base = safe.map((w) => {
    const share = Math.floor((totalMinor * w) / totalWeight);
    allocated += share;
    return share;
  });
  const rem = Math.max(0, totalMinor - allocated);
  return base.map((share, idx) => share + (idx < rem ? 1 : 0));
}

export function buildSplitShareInputs(
  method: SplitMethodWire,
  participantIds: string[],
  totalMinor: number,
  options: {
    exactMinorById?: Record<string, number>;
    percentById?: Record<string, number>;
    weightById?: Record<string, number>;
  } = {},
): SplitShareInputRequest[] {
  if (method === 'EQUAL') {
    return participantIds.map((participantId) => ({ participantId }));
  }
  if (method === 'EXACT_AMOUNT') {
    return participantIds.map((participantId) => ({
      participantId,
      shareMinor: Math.max(0, Math.round(options.exactMinorById?.[participantId] ?? 0)),
    }));
  }
  if (method === 'PERCENTAGE') {
    return participantIds.map((participantId) => ({
      participantId,
      percentageBps: Math.max(0, Math.round((options.percentById?.[participantId] ?? 0) * 100)),
    }));
  }
  return participantIds.map((participantId) => ({
    participantId,
    weight: Math.max(1, Math.round(options.weightById?.[participantId] ?? 1)),
  }));
}

export function groupSplitExpensesByDate(
  expenses: SplitExpenseRecord[],
  now = new Date(),
): { date: string; label: string; items: SplitExpenseRecord[] }[] {
  const map = new Map<string, SplitExpenseRecord[]>();
  const sorted = [...expenses].sort((a, b) => {
    const d = (b.expenseDate || '').localeCompare(a.expenseDate || '');
    if (d !== 0) return d;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
  for (const item of sorted) {
    const key = item.expenseDate || 'undated';
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return Array.from(map.entries()).map(([date, items]) => ({
    date,
    label: date === 'undated' ? 'Earlier' : formatSplitDateHeading(date, now),
    items,
  }));
}
