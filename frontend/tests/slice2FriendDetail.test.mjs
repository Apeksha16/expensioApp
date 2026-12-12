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
  fs.readFileSync(path.join(frontendDir, 'src/services/api/contract/slice2-wire.json'), 'utf8'),
);

const req = Module.createRequire(import.meta.url);
const {
  formatPaiseToInr,
  balanceDirectionLabel,
  directionFromNetMinor,
  balanceSummaryText,
  parseRupeesToPaise,
  validateSettleAmountPaise,
  paymentMethodLabel,
  mergeFriendHistoryItems,
  todayIsoDate,
  parseIsoDateInput,
} = req(path.join(distDir, 'screens/friends/friendBalanceFormat.js'));

test('formatPaiseToInr handles zero, negative zero, non-finite, and sub-rupee paise', () => {
  assert.equal(formatPaiseToInr(0), '₹0');
  assert.equal(formatPaiseToInr(-0), '₹0');
  assert.equal(formatPaiseToInr(Number.NaN), '₹0');
  assert.equal(formatPaiseToInr(Number.POSITIVE_INFINITY), '₹0');
  assert.equal(formatPaiseToInr(25_000), '₹250');
  assert.equal(formatPaiseToInr(25_050), '₹250.50');
  assert.equal(formatPaiseToInr(-12_345), '-₹123.45');
  assert.equal(formatPaiseToInr(50), '₹0.50');
});

test('balanceDirectionLabel and balanceSummaryText cover owe, owed, settled, and edge values', () => {
  assert.equal(balanceDirectionLabel('YOU_OWE'), 'You owe');
  assert.equal(balanceDirectionLabel('THEY_OWE'), 'Owes you');
  assert.equal(balanceDirectionLabel('SETTLED'), 'Settled up');
  assert.equal(balanceDirectionLabel(null), 'Settled up');

  assert.equal(directionFromNetMinor(100), 'THEY_OWE');
  assert.equal(directionFromNetMinor(-100), 'YOU_OWE');
  assert.equal(directionFromNetMinor(0), 'SETTLED');
  assert.equal(directionFromNetMinor(-0), 'SETTLED');
  assert.equal(directionFromNetMinor(Number.NaN), 'SETTLED');

  assert.equal(balanceSummaryText(15_000, 'THEY_OWE'), 'Owes you ₹150');
  assert.equal(balanceSummaryText(-15_050, 'YOU_OWE'), 'You owe ₹150.50');
  assert.equal(balanceSummaryText(0, 'SETTLED'), 'Settled up');
  assert.equal(balanceSummaryText(-0), 'Settled up');
  assert.equal(balanceSummaryText(Number.NaN), 'Settled up');
});

test('parseRupeesToPaise and validateSettleAmountPaise enforce positive and <= balance bounds', () => {
  assert.equal(parseRupeesToPaise('250'), 25_000);
  assert.equal(parseRupeesToPaise('250.50'), 25_050);
  assert.equal(parseRupeesToPaise('1,200.25'), 120_025);
  assert.equal(parseRupeesToPaise('0'), null);
  assert.equal(parseRupeesToPaise('-10'), null);
  assert.equal(parseRupeesToPaise('abc'), null);

  assert.equal(validateSettleAmountPaise(10_000, 25_000), null);
  assert.equal(validateSettleAmountPaise(25_000, -25_000), null);
  assert.match(validateSettleAmountPaise(25_001, 25_000), /cannot exceed/i);
  assert.match(validateSettleAmountPaise(0, 25_000), /greater than/i);
  assert.match(validateSettleAmountPaise(100, 0), /already settled/i);
});

test('paymentMethodLabel and mergeFriendHistoryItems handle methods and cursor deduplication', () => {
  assert.equal(paymentMethodLabel('UPI'), 'UPI');
  assert.equal(paymentMethodLabel('CASH'), 'Cash');
  assert.equal(paymentMethodLabel('BANK_TRANSFER'), 'Bank');
  assert.equal(paymentMethodLabel('OTHER'), 'Other');

  const merged = mergeFriendHistoryItems(
    [{ id: '1' }, { id: '2' }],
    [{ id: '2' }, { id: '3' }],
  );
  assert.deepEqual(merged.map((i) => i.id), ['1', '2', '3']);
  assert.equal(fixture.directions.includes('YOU_OWE'), true);
});

test('parseIsoDateInput validates YYYY-MM-DD calendar dates and todayIsoDate formats current date', () => {
  assert.equal(parseIsoDateInput('2026-12-07'), '2026-12-07');
  assert.equal(parseIsoDateInput('2026-02-30'), null);
  assert.equal(parseIsoDateInput('12/07/2026'), null);
  assert.equal(parseIsoDateInput(''), null);
  assert.equal(todayIsoDate(new Date(2026, 11, 7)), '2026-12-07');
});
