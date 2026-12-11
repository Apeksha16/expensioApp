import type { BudgetItem, PaceStatus } from '../../types/budgets';
import { formatINR } from '../../utils/format';

export function paceLabel(status: PaceStatus | string | null | undefined) {
  if (status === 'EXCEEDED') return 'Exceeded';
  if (status === 'WARNING') return 'Warning';
  return 'On track';
}

/** One label for the row badge and the pace line, so the two cannot disagree. */
export function budgetStatusLabel(item: BudgetItem) {
  if (item.paceStatus) return paceLabel(item.paceStatus);
  if (item.status === 'OVERSPENT' || item.status === 'EXHAUSTED') return 'Exceeded';
  if (item.status === 'NEAR_LIMIT') return 'Warning';
  return 'On track';
}

function rupees(value: number) {
  if (!Number.isFinite(value)) return null;
  const amount = Object.is(value, -0) ? 0 : value;
  if (amount > 0 && amount < 1) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }
  return formatINR(amount);
}

export interface BudgetPaceMetrics {
  safePerDay: string;
  projected: string;
  statusLabel: string;
  daysLeftLabel: string | null;
  isProjectedOver: boolean;
}

export function budgetPaceMetrics(item: BudgetItem): BudgetPaceMetrics | null {
  if (item.safeToSpend == null || item.projectedSpend == null) return null;
  const safe = rupees(item.safeToSpend);
  const projected = rupees(item.projectedSpend);
  if (safe == null || projected == null) return null;

  let daysLeftLabel: string | null = null;
  if (item.daysLeft != null && Number.isFinite(item.daysLeft)) {
    const days = Math.round(item.daysLeft);
    daysLeftLabel = days <= 0 ? 'Ended' : days === 1 ? '1 day' : `${days} days`;
  }

  return {
    safePerDay: `${safe}/day`,
    projected,
    statusLabel: budgetStatusLabel(item),
    daysLeftLabel,
    isProjectedOver: item.allocated > 0 && item.projectedSpend > item.allocated,
  };
}

export function paceLine(item: BudgetItem) {
  const metrics = budgetPaceMetrics(item);
  if (!metrics) return null;
  return `${metrics.safePerDay} · Projected ${metrics.projected} · ${metrics.statusLabel}`;
}
