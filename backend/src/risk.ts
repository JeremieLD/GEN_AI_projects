// Borrowing risk calculation: pure functions, BigInt only, no floats.
// Units and rounding rules: docs/PLAN.md §2. Reference values: docs/GOLDEN_TABLE.md.

export type PositionData = {
  quantity: bigint;         // whole collateral tokens, > 0
  debtCents: bigint;        // US cents, >= 0
  thresholdPercent: bigint; // 1..100
};

export type Status = 'Below threshold' | 'At boundary' | 'Above threshold' | 'No debt';

export type Scenario = {
  status: Status;
  adjustedValueCents: bigint;        // rounded half-up to the cent
  healthFactorX100: bigint | null;   // rounded half-up; null when there is no debt
  boundaryPriceCents: bigint | null; // rounded up; null when there is no debt
};

export const PRICE_ERROR = 'Enter a positive price with at most 2 decimals';

export type PriceParse = { ok: true; priceCents: bigint } | { ok: false; error: string };

// Digits, optionally followed by "." and 1 or 2 digits. No sign, no comma, no exponent.
const PRICE_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/** Parses a user-entered dollar price ("749.99") into integer cents without using floats. */
export function parsePriceCents(input: string): PriceParse {
  const match = PRICE_PATTERN.exec(input.trim());
  if (!match) return { ok: false, error: PRICE_ERROR };
  const [, whole, fraction = ''] = match;
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents <= 0n) return { ok: false, error: PRICE_ERROR };
  return { ok: true, priceCents: cents };
}

function assertValidPosition(p: PositionData): void {
  if (p.quantity <= 0n) throw new RangeError('quantity must be > 0');
  if (p.debtCents < 0n) throw new RangeError('debtCents must be >= 0');
  if (p.thresholdPercent < 1n || p.thresholdPercent > 100n) {
    throw new RangeError('thresholdPercent must be in 1..100');
  }
}

/** Computes the scenario for a hypothetical price. The status is decided before any rounding. */
export function computeScenario(position: PositionData, priceCents: bigint): Scenario {
  assertValidPosition(position);
  if (priceCents <= 0n) throw new RangeError('priceCents must be > 0');

  const { quantity: q, debtCents: d, thresholdPercent: t } = position;
  const weighted = q * priceCents * t; // adjusted value × 100, in cents
  const adjustedValueCents = (weighted + 50n) / 100n;

  if (d === 0n) {
    // Recovery scenario: no division by the debt.
    return { status: 'No debt', adjustedValueCents, healthFactorX100: null, boundaryPriceCents: null };
  }

  const debtX100 = d * 100n;
  const status: Status =
    weighted < debtX100 ? 'Below threshold' : weighted === debtX100 ? 'At boundary' : 'Above threshold';

  // healthFactor = weighted / (d·100); ×100 and rounded half-up → (2·weighted + d) / (2·d)
  const healthFactorX100 = (2n * weighted + d) / (2n * d);
  // boundary = d·100 / (q·t) cents, rounded up
  const qt = q * t;
  const boundaryPriceCents = (debtX100 + qt - 1n) / qt;

  return { status, adjustedValueCents, healthFactorX100, boundaryPriceCents };
}

/** Formats integer hundredths as a decimal string: 74999n → "749.99", 100n → "1.00". */
export function formatHundredths(value: bigint): string {
  const sign = value < 0n ? '-' : '';
  const abs = value < 0n ? -value : value;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}
