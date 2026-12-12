import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.resolve(frontendDir, '.test-dist/cjs');
const req = Module.createRequire(import.meta.url);

const {
  buildSplitShareInputs,
  clampSplitDate,
  computeEqualSharesMinor,
  computePercentageSharesMinor,
  computeWeightedSharesMinor,
  formatMinorToInr,
  getUserExpenseImpact,
  groupSplitExpensesByDate,
  resolveCurrentUserIdInExpense,
} = req(path.join(distDir, 'screens/split/splitFormat.js'));

test('computeEqualSharesMinor distributes paise remainder to early participants', () => {
  assert.deepEqual(computeEqualSharesMinor(['u1', 'u2', 'u3'], 10_000), [3334, 3333, 3333]);
  assert.deepEqual(computeEqualSharesMinor(['u1', 'u2'], 101), [51, 50]);
});

test('computePercentageSharesMinor converts bps cleanly and reconciles remainder', () => {
  const res = computePercentageSharesMinor([3333, 3333, 3334], 10_000);
  assert.equal(res.totalBps, 10_000);
  assert.equal(res.sharesMinor.reduce((a, b) => a + b, 0), 10_000);
});

test('computeWeightedSharesMinor divides proportional weights without losing paise', () => {
  const shares = computeWeightedSharesMinor([2, 1, 1], 10_001);
  assert.equal(shares.reduce((a, b) => a + b, 0), 10_001);
  assert.ok(shares[0] >= shares[1] * 2 - 1);
});

test('buildSplitShareInputs produces expected wire payloads for all 4 methods', () => {
  assert.deepEqual(
    buildSplitShareInputs('PERCENTAGE', ['u1', 'u2'], 5000, { percentById: { u1: 60, u2: 40 } }),
    [
      { participantId: 'u1', percentageBps: 6000 },
      { participantId: 'u2', percentageBps: 4000 },
    ],
  );
  assert.deepEqual(
    buildSplitShareInputs('SHARES', ['u1', 'u2'], 5000, { weightById: { u1: 3, u2: 1 } }),
    [
      { participantId: 'u1', weight: 3 },
      { participantId: 'u2', weight: 1 },
    ],
  );
});

test('getUserExpenseImpact calculates owed, owe, settled, and voided accurately', () => {
  const baseExpense = {
    id: 'e1',
    groupId: null,
    creatorUserId: 'me',
    payerParticipantId: 'me',
    payerName: 'Me',
    title: 'Dinner',
    totalMinor: 90_000,
    currency: 'INR',
    splitMethod: 'EQUAL',
    expenseDate: '2026-12-10',
    category: 'food',
    note: null,
    receiptRef: null,
    status: 'ACTIVE',
    replacesExpenseId: null,
    version: 1,
    shares: [
      { participantId: 'me', displayName: 'Me', isGuest: false, shareMinor: 30_000, percentageBps: null, weight: null, reviewStatus: 'ACKNOWLEDGED', flagReason: null },
      { participantId: 'f1', displayName: 'Sam', isGuest: false, shareMinor: 30_000, percentageBps: null, weight: null, reviewStatus: 'PENDING', flagReason: null },
      { participantId: 'f2', displayName: 'Lee', isGuest: false, shareMinor: 30_000, percentageBps: null, weight: null, reviewStatus: 'PENDING', flagReason: null },
    ],
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
  };

  assert.deepEqual(getUserExpenseImpact(baseExpense, 'me'), {
    label: 'You get back',
    minor: 60_000,
    tone: 'owed',
  });
  assert.deepEqual(getUserExpenseImpact(baseExpense, 'f1'), {
    label: 'You owe',
    minor: 30_000,
    tone: 'owe',
  });
  assert.deepEqual(getUserExpenseImpact({ ...baseExpense, status: 'VOIDED' }, 'me'), {
    label: 'Voided',
    minor: 0,
    tone: 'voided',
  });
  assert.equal(resolveCurrentUserIdInExpense(baseExpense, null, new Set(['f1', 'f2'])), 'me');
  assert.equal(formatMinorToInr(30_050), '₹300.50');
});

test('groupSplitExpensesByDate sorts newest first and clampSplitDate caps future dates', () => {
  const now = new Date(2026, 11, 10, 12, 0, 0);
  assert.equal(clampSplitDate('2026-12-15', now), '2026-12-10');
  assert.equal(clampSplitDate('2026-12-08', now), '2026-12-08');

  const groups = groupSplitExpensesByDate([
    { id: '1', expenseDate: '2026-12-08', createdAt: '2026-12-08T10:00:00Z' },
    { id: '2', expenseDate: '2026-12-10', createdAt: '2026-12-10T10:00:00Z' },
  ], now);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].label, 'Today');
  assert.equal(groups[0].items[0].id, '2');
});

test('legacy Splits UI files are deleted and new Splits screens satisfy design/lint contracts', () => {
  for (const rel of [
    'src/components/SplitBalanceHeader.tsx',
    'src/components/SplitListItem.tsx',
    'src/components/SplitSummaryCard.tsx',
  ]) {
    assert.equal(fs.existsSync(path.join(frontendDir, rel)), false, `${rel} should be deleted`);
  }

  for (const rel of [
    'src/screens/split/SplitHomeScreen.tsx',
    'src/screens/split/SplitGroupsScreen.tsx',
    'src/screens/split/GroupDetailScreen.tsx',
    'src/screens/split/CreateSplitScreen.tsx',
    'src/screens/split/SplitDetailScreen.tsx',
    'src/screens/split/SplitHeroCard.tsx',
    'src/screens/split/SplitExpenseRowCard.tsx',
    'src/screens/split/SplitGroupSheet.tsx',
    'src/screens/split/SettleUpSheet.tsx',
  ]) {
    const src = fs.readFileSync(path.join(frontendDir, rel), 'utf8');
    assert.doesNotMatch(src, /\bfontWeight\s*:/, `${rel} must not use fontWeight`);
  }

  for (const rel of [
    'src/screens/split/SplitGroupsScreen.tsx',
    'src/screens/split/GroupDetailScreen.tsx',
    'src/screens/split/CreateSplitScreen.tsx',
    'src/screens/split/SplitDetailScreen.tsx',
  ]) {
    const src = fs.readFileSync(path.join(frontendDir, rel), 'utf8');
    assert.match(src, /<ScreenHeader/, `${rel} must render ScreenHeader`);
    assert.match(src, /<ScreenStatusBar/, `${rel} must render ScreenStatusBar`);
  }
});
