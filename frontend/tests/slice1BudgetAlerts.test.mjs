import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.resolve(frontendDir, '.test-dist/cjs');
const fixture = JSON.parse(
  fs.readFileSync(path.join(frontendDir, 'src/services/api/contract/slice1-wire.json'), 'utf8'),
);

const req = Module.createRequire(import.meta.url);
const { paceLabel, budgetStatusLabel, budgetPaceMetrics, paceLine } = req(path.join(distDir, 'screens/budgets/budgetPace.js'));
const { missingBudgetCopy, readBudgetAlert } = req(path.join(distDir, 'screens/budgets/budgetMissing.js'));
const { formatUnreadBadge } = req(path.join(distDir, 'services/unreadBadge.js'));
const { mergeNotificationItems } = req(path.join(distDir, 'services/api/notificationList.js'));
const { mapBudgetsMonth } = req(path.join(distDir, 'services/api/budgetsMappers.js'));

function item(overrides) {
  return {
    status: 'WITHIN_BUDGET',
    paceStatus: 'ON_TRACK',
    safeToSpend: 0,
    projectedSpend: 0,
    ...overrides,
  };
}

test('pace formatting covers zero, non-finite, sub-rupee and threshold labels', () => {
  assert.match(paceLine(item({ safeToSpend: 0, projectedSpend: 0 })), /₹0\/day/);
  assert.equal(paceLine(item({ safeToSpend: NaN, projectedSpend: 0 })), null);
  assert.equal(paceLine(item({ safeToSpend: 10, projectedSpend: Infinity })), null);
  const negativeZero = paceLine(item({ safeToSpend: -0, projectedSpend: -0 }));
  assert.match(negativeZero, /₹0/);
  assert.equal(negativeZero.includes('-₹'), false);
  assert.match(paceLine(item({ safeToSpend: 0.4, projectedSpend: 100, paceStatus: 'WARNING' })), /₹0\.40\/day/);
  assert.match(paceLine(item({ paceStatus: 'WARNING' })), /Warning/);
  assert.match(paceLine(item({ paceStatus: 'EXCEEDED' })), /Exceeded/);
  assert.equal(paceLabel('NOPE'), 'On track');
  assert.equal(paceLabel(null), 'On track');
  assert.equal(paceLabel(undefined), 'On track');
  assert.equal(budgetStatusLabel(item({ paceStatus: null, status: 'OVERSPENT' })), 'Exceeded');
  assert.equal(budgetStatusLabel(item({ paceStatus: null, status: 'EXHAUSTED' })), 'Exceeded');
  assert.equal(budgetStatusLabel(item({ paceStatus: null, status: 'NEAR_LIMIT' })), 'Warning');
  assert.equal(budgetStatusLabel(item({ paceStatus: 'NOT_A_STATUS', status: 'OVERSPENT' })), 'On track');
});

test('budgetPaceMetrics formats structured pace fields and over-projection state', () => {
  assert.deepEqual(
    budgetPaceMetrics(item({ allocated: 2030, safeToSpend: 78, projectedSpend: 2500, daysLeft: 26, paceStatus: 'WARNING' })),
    {
      safePerDay: '₹78/day',
      projected: '₹2,500',
      statusLabel: 'Warning',
      daysLeftLabel: '26 days',
      isProjectedOver: true,
    },
  );
  assert.equal(
    budgetPaceMetrics(item({ allocated: 2030, safeToSpend: 0, projectedSpend: 0, daysLeft: 1 })).daysLeftLabel,
    '1 day',
  );
  assert.equal(
    budgetPaceMetrics(item({ allocated: 2030, safeToSpend: 0, projectedSpend: 0, daysLeft: 0 })).daysLeftLabel,
    'Ended',
  );
  assert.equal(
    budgetPaceMetrics(item({ allocated: 2030, safeToSpend: 0, projectedSpend: 0, daysLeft: null })).daysLeftLabel,
    null,
  );
  assert.equal(budgetPaceMetrics(item({ safeToSpend: null, projectedSpend: 100 })), null);
});

test('unread badge hides at zero and caps at 99+', () => {
  assert.equal(formatUnreadBadge(0), null);
  assert.equal(formatUnreadBadge(-0), null);
  assert.equal(formatUnreadBadge(Number.NaN), null);
  assert.equal(formatUnreadBadge(1), '1');
  assert.equal(formatUnreadBadge(99), '99');
  assert.equal(formatUnreadBadge(100), '99+');
});

test('load-more drops rows that are already on screen', () => {
  const merged = mergeNotificationItems(
    [{ id: 'a' }, { id: 'b' }],
    [{ id: 'b' }, { id: 'c' }],
  );
  assert.deepEqual(merged.map((row) => row.id), ['a', 'b', 'c']);
});

test('a deleted budget tap is marked with a friendly message and a bad payload does not navigate', () => {
  const opened = missingBudgetCopy(true, 'December', 2026);
  assert.equal(opened.title, 'This budget is no longer available');
  assert.match(opened.description, /marked read/);
  const otherMonth = missingBudgetCopy(false, 'November', 2026);
  assert.equal(otherMonth.title, 'Not in this month');
  const payload = '{"budgetId":"11111111-1111-1111-1111-111111111111","threshold":80,"month":12,"year":2026}';
  assert.deepEqual(readBudgetAlert(payload), {
    budgetId: '11111111-1111-1111-1111-111111111111',
    month: 12,
    year: 2026,
  });
  assert.equal(readBudgetAlert('not-json'), null);
  assert.equal(readBudgetAlert(null), null);
  for (const key of fixture.alertDataKeys) {
    assert.equal(payload.includes(`"${key}"`), true);
  }
});

test('budget wire keys stay in paise and match the shared fixture', () => {
  const wire = {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Food',
    categoryId: 'food',
    iconId: 'food',
    allocatedMinor: 10000,
    spentMinor: 8000,
    remainingMinor: 2000,
    overspentMinor: 0,
    progressPercent: 80,
    visualFillPercent: 80,
    status: 'NEAR_LIMIT',
    currency: 'INR',
    source: 'INCOME',
    month: 12,
    year: 2026,
    carryForward: false,
    originalBudgetId: null,
    createdAt: '2026-12-06T06:00:00Z',
    updatedAt: '2026-12-06T06:00:00Z',
    percentUsed: 80,
    daysLeft: 26,
    safeToSpendMinorPerDay: 50,
    projectedSpendMinor: 12345,
    paceStatus: 'WARNING',
  };
  for (const key of fixture.budgetItemKeys) {
    assert.equal(Object.prototype.hasOwnProperty.call(wire, key), true);
  }
  const mapped = mapBudgetsMonth({
    month: 12,
    year: 2026,
    budgets: [wire],
    others: {},
    incomeSummary: {},
    cashSummary: {},
    combinedOverview: {},
  }).budgets[0];
  assert.equal(mapped.safeToSpend, 0.5);
  assert.equal(mapped.projectedSpend, 123.45);
  assert.equal(mapped.percentUsed, 80);
  assert.equal(mapped.daysLeft, 26);
  assert.equal(mapped.paceStatus, 'WARNING');
  assert.equal(mapped.allocated, 100);

  const unknown = { ...wire, id: '22222222-2222-2222-2222-222222222222', paceStatus: 'NOPE' };
  assert.equal(mapBudgetsMonth({
    month: 12,
    year: 2026,
    budgets: [unknown],
    others: {},
    incomeSummary: {},
    cashSummary: {},
    combinedOverview: {},
  }).budgets[0].paceStatus, null);

  const client = fs.readFileSync(path.join(frontendDir, 'src/services/api/notificationsApi.ts'), 'utf8');
  assert.equal(client.includes(fixture.paths.list), true);
  assert.equal(client.includes(fixture.paths.unreadCount), true);
  assert.equal(client.includes(fixture.paths.markAllRead), true);
  assert.equal(client.includes(`${fixture.paths.cursorParam}=`), true);
  assert.equal(client.includes("requiresAuth: true"), true);
});
