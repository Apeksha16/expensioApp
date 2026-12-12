/** Hide the bell badge at zero and cap a crowded count at 99+. */
export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  if (whole > 99) return '99+';
  return String(whole);
}
