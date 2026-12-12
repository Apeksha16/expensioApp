import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ExpenseItem, PaymentMode } from '../../types/expenses';

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const PAYMENT_MODES: readonly {
  key: PaymentMode;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}[] = [
  { key: 'CASH', label: 'Cash', icon: 'cash-outline' },
  { key: 'DEBIT_CARD', label: 'Debit card', icon: 'card-outline' },
  { key: 'CREDIT_CARD', label: 'Credit card', icon: 'card' },
];

export interface ExpenseSeed {
  name: string;
  amountText: string;
  paymentMode: PaymentMode;
  categoryId: string;
  date: string;
}

export interface ExpenseDateGroup {
  date: string;
  label: string;
  items: ExpenseItem[];
}

export function shiftMonth(month: number, year: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

export function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day, 12, 0, 0);
}

export function todayIso() {
  return isoDate(new Date());
}

export function shiftDay(value: string, delta: number) {
  const [year, month, day] = value.split('-').map(Number);
  return isoDate(new Date(year, month - 1, day + delta));
}

export function clampDate(value: string) {
  const today = todayIso();
  return value > today ? today : value;
}

export function defaultDate(month: number, year: number) {
  const today = new Date();
  if (today.getFullYear() === year && today.getMonth() + 1 === month) return todayIso();
  const last = new Date(year, month, 0);
  return clampDate(isoDate(last));
}

export function formatDay(value: string) {
  const today = todayIso();
  if (value === today) return 'Today';
  if (value === shiftDay(today, -1)) return 'Yesterday';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDateHeading(value: string) {
  const today = todayIso();
  if (value === today) return 'Today';
  if (value === shiftDay(today, -1)) return 'Yesterday';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value || 'Earlier';
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function modeLabel(mode: PaymentMode) {
  return PAYMENT_MODES.find((item) => item.key === mode)?.label ?? 'Cash';
}

export function modeIcon(mode: PaymentMode): React.ComponentProps<typeof Ionicons>['name'] {
  return PAYMENT_MODES.find((item) => item.key === mode)?.icon ?? 'cash-outline';
}

export function newIdempotencyKey() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function equalShare(amount: number, index: number, count: number) {
  if (count <= 0) return 0;
  const minor = Math.round(amount * 100);
  const base = Math.floor(minor / count);
  const extra = index < (minor % count) ? 1 : 0;
  return (base + extra) / 100;
}

export function groupExpensesByDate(items: ExpenseItem[]): ExpenseDateGroup[] {
  const groups: ExpenseDateGroup[] = [];
  const indexByDate = new Map<string, number>();

  for (const item of items) {
    const dateKey = item.expenseDate || 'undated';
    const existingIndex = indexByDate.get(dateKey);
    if (existingIndex !== undefined) {
      groups[existingIndex].items.push(item);
      continue;
    }
    indexByDate.set(dateKey, groups.length);
    groups.push({
      date: dateKey,
      label: dateKey === 'undated' ? 'Earlier' : formatDateHeading(dateKey),
      items: [item],
    });
  }

  return groups;
}
