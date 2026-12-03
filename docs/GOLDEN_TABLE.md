# Golden table (T2): reference values computed by hand

These values come from the integer formulas in [PLAN.md §2](PLAN.md), worked out by hand **before** writing the code. The unit tests in `backend/test/risk.test.ts` copy these rows. If the code and this table disagree, we check the table again by hand first and only then fix the code. We never update the table to match the code.

Notation: q is the quantity in whole tokens, p the price in cents, t the threshold in percent, D the debt in cents.

- **Status:** compare `q·p·t` with `D·100`, before any rounding.
- **Adjusted value:** `(q·p·t + 50) / 100` cents, rounded half-up.
- **Health factor ×100:** `(2·q·p·t + D) / (2·D)`, rounded half-up.
- **Boundary price:** `(D·100 + q·t − 1) / (q·t)` cents, rounded up.

## 1. Scenarios on the deployed positions

| # | Position (q, D, t) | Price | q·p·t | D·100 | Status | Adjusted value | Health factor | Boundary price | Covers |
|---|---|---|---|---|---|---|---|---|---|
| G1 | A (2, 120000, 80) | 750.00 | 12,000,000 | 12,000,000 | At boundary | 1200.00 | 1.00 (exact 1) | 750.00 | Check 1 |
| G2 | A | 749.99 | 11,999,840 | 12,000,000 | Below threshold | 1199.98 (exact 1199.984) | 1.00 (exact 0.99998…) | 750.00 | Check 1 |
| G3 | A | 1000.00 | 16,000,000 | 12,000,000 | Above threshold | 1600.00 | 1.33 (exact 1.3333…) | 750.00 | normal |
| G4 | A | 500.00 | 8,000,000 | 12,000,000 | Below threshold | 800.00 | 0.67 (exact 0.6666…) | 750.00 | half-up rounding |
| G5 | A | 0.01 | 160 | 12,000,000 | Below threshold | 0.02 (exact 0.016) | 0.00 | 750.00 | smallest valid price |
| G6 | B (7, 280000, 80) | 500.00 | 28,000,000 | 28,000,000 | At boundary | 2800.00 | 1.00 | 500.00 | Check 2 |
| G7 | B | 499.99 | 27,999,440 | 28,000,000 | Below threshold | 2799.94 (exact 2799.944) | 1.00 (exact 0.99998…) | 500.00 | boundary −1 cent |
| G8 | B | 500.01 | 28,000,560 | 28,000,000 | Above threshold | 2800.06 (exact 2800.056) | 1.00 (exact 1.00002) | 500.00 | boundary +1 cent |
| G9 | C (2, 0, 80) | 750.00 | 12,000,000 | 0 | **No debt** | 1200.00 | *(blank)* | *(blank)* | Check 3: no division |

Worked example, G2:
- Health factor ×100: `(2·11,999,840 + 120,000) / 240,000 = 24,119,680 / 240,000 = 100.4987`, which gives 100, so **1.00**.
- Boundary price: `(12,000,000 + 159) / 160 = 75,000.99`, which gives 75,000 cents, so **750.00**.

## 2. Rounding checks (calculation only, not deployed)

| # | Inputs (q, D, t, p) | Expected | Why this row matters |
|---|---|---|---|
| R1 | (3, 100000, 80, any p) | boundary price = **416.67** (exact 416.666…) | Rounding up is required: rounding down would give 416.66 |
| R2 | (3, 100000, 80, 41667) | Above threshold (10,000,080 > 10,000,000) | The rounded-up boundary price is the first price at or above the boundary |
| R3 | (3, 100000, 80, 41666) | Below threshold (9,999,840 < 10,000,000) | One cent below the rounded boundary is below the threshold |
| R4 | (1, 200, 100, 201) | health factor = **1.01** (exact 1.005) | Half-up rounding is required: truncating would give 1.00 |

## 3. Price input parsing (check 5)

| Input | Expected |
|---|---|
| `"750"` | 75000 cents |
| `"749.99"` | 74999 cents |
| `"750.5"` | 75050 cents |
| `"0.01"` | 1 cent |
| `" 750.00 "` | 75000 cents (spaces trimmed) |
| `"0"`, `"0.00"`, `"-1"`, `""`, `"abc"`, `"1.001"`, `"749,99"`, `"1e3"`, `"+5"`, `"."`, `"5."` | rejected, with the message "Enter a positive price with at most 2 decimals" |
