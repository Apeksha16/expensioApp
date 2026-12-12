export function missingBudgetCopy(stillOnOpenedMonth: boolean, monthName: string, year: number) {
  if (stillOnOpenedMonth) {
    return {
      title: 'This budget is no longer available',
      description: 'It may have been deleted. This alert is marked read.',
    };
  }
  return {
    title: 'Not in this month',
    description: `This budget is not set for ${monthName} ${year}.`,
  };
}

/** Keys written by BudgetAlertService and read when a notification is tapped. */
export function readBudgetAlert(data: string | null | undefined): { budgetId: string; month: number; year: number } | null {
  if (!data) return null;
  try {
    const parsed = JSON.parse(data) as { budgetId?: unknown; month?: unknown; year?: unknown };
    if (typeof parsed.budgetId !== 'string' || !parsed.budgetId) return null;
    if (typeof parsed.month !== 'number' || typeof parsed.year !== 'number') return null;
    if (!Number.isFinite(parsed.month) || !Number.isFinite(parsed.year)) return null;
    return { budgetId: parsed.budgetId, month: parsed.month, year: parsed.year };
  } catch {
    return null;
  }
}
