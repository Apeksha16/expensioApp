import type {
  FriendBalanceDirection,
  FriendHistoryItem,
  SplitPaymentMethod,
} from '../../types/splits';

function sanitizePaise(paise: number): number {
  if (!Number.isFinite(paise) || Object.is(paise, -0) || paise === 0) {
    return 0;
  }
  return Math.round(paise);
}

/**
 * Formats an integer paise amount as INR (single-currency).
 * Never returns NaN, Infinity, or "-0".
 */
export function formatPaiseToInr(paise: number): string {
  const safe = sanitizePaise(paise);
  if (safe === 0) {
    return '₹0';
  }
  const abs = Math.abs(safe);
  const rupees = abs / 100;
  const formatted = Number.isInteger(rupees)
    ? rupees.toLocaleString('en-IN')
    : rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return safe < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function balanceDirectionLabel(
  direction: FriendBalanceDirection | string | null | undefined,
): string {
  if (direction === 'YOU_OWE') return 'You owe';
  if (direction === 'THEY_OWE') return 'Owes you';
  return 'Settled up';
}

export function directionFromNetMinor(netMinor: number): FriendBalanceDirection {
  const safe = sanitizePaise(netMinor);
  if (safe > 0) return 'THEY_OWE';
  if (safe < 0) return 'YOU_OWE';
  return 'SETTLED';
}

export function balanceSummaryText(
  netMinor: number,
  direction?: FriendBalanceDirection | string | null,
): string {
  const safe = sanitizePaise(netMinor);
  const resolvedDirection = direction === 'YOU_OWE' || direction === 'THEY_OWE' || direction === 'SETTLED'
    ? direction
    : directionFromNetMinor(safe);
  if (resolvedDirection === 'SETTLED' || safe === 0) {
    return 'Settled up';
  }
  return `${balanceDirectionLabel(resolvedDirection)} ${formatPaiseToInr(Math.abs(safe))}`;
}

export function parseRupeesToPaise(input: string): number | null {
  const trimmed = input.trim().replace(/,/g, '');
  if (!trimmed || !/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const paise = Math.round(value * 100);
  return paise > 0 ? paise : null;
}

export function validateSettleAmountPaise(
  amountPaise: number | null,
  maxBalancePaise: number,
): string | null {
  const safeMax = Math.abs(sanitizePaise(maxBalancePaise));
  if (safeMax <= 0) {
    return 'You are already settled up.';
  }
  if (amountPaise === null || !Number.isFinite(amountPaise) || amountPaise <= 0) {
    return 'Enter an amount greater than ₹0.';
  }
  if (amountPaise > safeMax) {
    return `Amount cannot exceed ${formatPaiseToInr(safeMax)}.`;
  }
  return null;
}

export function paymentMethodLabel(
  method: SplitPaymentMethod | string | null | undefined,
): string {
  switch (method) {
    case 'UPI':
      return 'UPI';
    case 'CASH':
      return 'Cash';
    case 'BANK_TRANSFER':
      return 'Bank';
    case 'OTHER':
      return 'Other';
    default:
      return 'Other';
  }
}

export function mergeFriendHistoryItems(
  existing: FriendHistoryItem[],
  incoming: FriendHistoryItem[],
): FriendHistoryItem[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export function todayIsoDate(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseIsoDateInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year
    || dt.getUTCMonth() !== month - 1
    || dt.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}
