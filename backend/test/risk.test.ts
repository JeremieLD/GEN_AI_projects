// T6: unit tests copied from docs/GOLDEN_TABLE.md (hand-computed before the code).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScenario,
  formatHundredths,
  parsePriceCents,
  PRICE_ERROR,
  type PositionData,
} from '../src/risk.ts';

const A: PositionData = { quantity: 2n, debtCents: 120_000n, thresholdPercent: 80n };
const B: PositionData = { quantity: 7n, debtCents: 280_000n, thresholdPercent: 80n };
const C: PositionData = { quantity: 2n, debtCents: 0n, thresholdPercent: 80n };

// [id, position, priceCents, status, adjusted, healthFactor, boundary] (display strings)
const golden = [
  ['G1', A, 75_000n, 'At boundary', '1200.00', '1.00', '750.00'],
  ['G2', A, 74_999n, 'Below threshold', '1199.98', '1.00', '750.00'],
  ['G3', A, 100_000n, 'Above threshold', '1600.00', '1.33', '750.00'],
  ['G4', A, 50_000n, 'Below threshold', '800.00', '0.67', '750.00'],
  ['G5', A, 1n, 'Below threshold', '0.02', '0.00', '750.00'],
  ['G6', B, 50_000n, 'At boundary', '2800.00', '1.00', '500.00'],
  ['G7', B, 49_999n, 'Below threshold', '2799.94', '1.00', '500.00'],
  ['G8', B, 50_001n, 'Above threshold', '2800.06', '1.00', '500.00'],
] as const;

for (const [id, position, price, status, adjusted, hf, boundary] of golden) {
  test(`${id}: price ${formatHundredths(price)} → ${status}`, () => {
    const s = computeScenario(position, price);
    assert.equal(s.status, status);
    assert.equal(formatHundredths(s.adjustedValueCents), adjusted);
    assert.equal(formatHundredths(s.healthFactorX100!), hf);
    assert.equal(formatHundredths(s.boundaryPriceCents!), boundary);
  });
}

test('Check 1: $750.00 and $749.99 both display 1.00 but have different statuses', () => {
  const at = computeScenario(A, 75_000n);
  const below = computeScenario(A, 74_999n);
  assert.equal(formatHundredths(at.healthFactorX100!), formatHundredths(below.healthFactorX100!));
  assert.notEqual(at.status, below.status);
});

test('G9 / Check 3: zero debt → "No debt", blank health factor and boundary, no throw', () => {
  // BigInt division by 0n throws a RangeError, so not throwing proves no division by the debt.
  const s = computeScenario(C, 75_000n);
  assert.equal(s.status, 'No debt');
  assert.equal(s.healthFactorX100, null);
  assert.equal(s.boundaryPriceCents, null);
  assert.equal(formatHundredths(s.adjustedValueCents), '1200.00');
});

test('R1: boundary 416.666… rounds UP to 416.67', () => {
  const s = computeScenario({ quantity: 3n, debtCents: 100_000n, thresholdPercent: 80n }, 1n);
  assert.equal(formatHundredths(s.boundaryPriceCents!), '416.67');
});

test('R2/R3: rounded-up boundary is the first price at or above the threshold', () => {
  const p = { quantity: 3n, debtCents: 100_000n, thresholdPercent: 80n };
  assert.equal(computeScenario(p, 41_667n).status, 'Above threshold');
  assert.equal(computeScenario(p, 41_666n).status, 'Below threshold');
});

test('R4: health factor 1.005 rounds half-UP to 1.01', () => {
  const s = computeScenario({ quantity: 1n, debtCents: 200n, thresholdPercent: 100n }, 201n);
  assert.equal(formatHundredths(s.healthFactorX100!), '1.01');
});

test('Float trap documented in ISSUES_LOG I-1: JS floats miss the $500 boundary', () => {
  assert.equal(2800 / (7 * 0.8), 499.99999999999994); // why we never use floats
  assert.equal(formatHundredths(computeScenario(B, 1n).boundaryPriceCents!), '500.00');
});

const validPrices = [
  ['750', 75_000n],
  ['749.99', 74_999n],
  ['750.5', 75_050n],
  ['0.01', 1n],
  [' 750.00 ', 75_000n],
] as const;

for (const [input, cents] of validPrices) {
  test(`parsePriceCents(${JSON.stringify(input)}) → ${cents} cents`, () => {
    assert.deepEqual(parsePriceCents(input), { ok: true, priceCents: cents });
  });
}

const invalidPrices = ['0', '0.00', '-1', '', 'abc', '1.001', '749,99', '1e3', '+5', '.', '5.'];

test('Check 5: invalid prices are rejected with one message', () => {
  for (const input of invalidPrices) {
    assert.deepEqual(parsePriceCents(input), { ok: false, error: PRICE_ERROR }, `input ${JSON.stringify(input)}`);
  }
});

test('computeScenario refuses invalid positions and non-positive prices', () => {
  assert.throws(() => computeScenario({ ...A, quantity: 0n }, 1n), RangeError);
  assert.throws(() => computeScenario({ ...A, thresholdPercent: 0n }, 1n), RangeError);
  assert.throws(() => computeScenario({ ...A, thresholdPercent: 101n }, 1n), RangeError);
  assert.throws(() => computeScenario(A, 0n), RangeError);
});
