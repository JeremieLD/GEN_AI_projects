# Product verification (T11)

This is the evidence for the report's "Product verification" section. The brief asks for the input, the expected result, the observed result and PASS/FAIL for every acceptance row, and for a normal case, a boundary case and an invalid or unavailable-data case.

**Environment:**

| Tool | Version |
|---|---|
| Node.js | 24.11.1 |
| Foundry | 1.10.1 |
| solc | 0.8.24 |
| viem | 2.58.8 |
| React | 19 |
| Vite | 6 |
| Chrome | headless |

Local Anvil runs on chain 31337. All runs date from 2026-12-01.

**Automated totals:**
- `forge test`: 9/9 passed.
- `npm test` in `backend/`: 45/45 passed.
- Browser check in Chrome: 12/12 passed.

## 1. Acceptance rows from the brief (Subject 2)

| # | Input or event | Expected (brief) | Observed | How it was checked | Result |
|---|---|---|---|---|---|
| S1 | Position (2 tokens, $1,200, 80 %): price **$750.00**, then **$749.99** | Health factor = 1 at $750. At $749.99 the status is below threshold, even though the display rounds to 1.00. | $750.00 → "At boundary", HF "1.00". $749.99 → "Below threshold", HF "1.00". | `risk.test.ts` G1, G2 and "Check 1"; `app.test.ts` Check 1; `integration.anvil.test.ts` golden rows; browser check 2 and check 4 | PASS |
| S2 | Debt = $0 (position C) | Show "No debt" and skip the division | "No debt"; HF and boundary `null` in the API and blank on screen | `risk.test.ts` G9 (a BigInt `/0n` would throw, so this proves no division happens); `app.test.ts` Check 3; browser check 3 | PASS |
| S3 | Compare two scenario prices | Collateral, debt, threshold and source block stay fixed; only the price changes | After a new block was mined, both requests used `block=4`, with an identical position; only the price and status differ | `app.test.ts` Check 4; `integration.anvil.test.ts` Check 4; browser check 4 | PASS |
| S4 | Scenario price = $0 or less | Ask for a positive price and clear the status until corrected | 400 `INVALID_PRICE` "Enter a positive price with at most 2 decimals"; the node is never called; the screen shows the message under the input and clears the results | `risk.test.ts` Check 5; `app.test.ts` Check 5; browser check 5 (−5) | PASS |
| S5 | Brief formula check: 7 tokens, $2,800, 80 %, exactly **$500** | At boundary | "At boundary", boundary $500.00 (a JavaScript float would give 499.99999999999994) | `risk.test.ts` G6 and the float-trap test; `app.test.ts` Check 2; golden rows on live Anvil | PASS |

## 2. Our own acceptance rows (PLAN.md)

| # | Input or event | Expected | Observed | Result |
|---|---|---|---|---|
| P6 | Anvil stopped while the user requests a scenario | Read error and Retry; no stale result | 503 `NODE_UNAVAILABLE` and Retry, 0 result cards; after the restart, Retry repeats the same request and succeeds | PASS (`app.test.ts`, `integration.anvil.test.ts`, browser) |
| P7 | The node restarted from saved state can no longer serve the pinned block | Reload action | 409 `BLOCK_UNAVAILABLE` and "Reload position at latest block", which then works at the newer block | PASS (browser, `app.test.ts`) |
| P8 | The API process is stopped | Error and Retry | "Cannot reach the dashboard API…" and Retry | PASS (browser) |
| P9 | Contract deployed with quantity 0, threshold 0, 101 or 336 | Deployment reverts | Reverts with "Empty collateral" or "Invalid threshold" | PASS (`forge test`) |
| P10 | Startup log with a provider key in `RPC_URL` | Key not printed | Origin only | PASS after fix (`server-log.test.ts`, SECURITY_REVIEW.md) |

## 3. Normal, boundary and invalid cases (the three cases the brief asks for)

| Kind | Input | Expected | Observed | Result |
|---|---|---|---|---|
| **Normal** | Position A, $1,000 | Above threshold; HF 1.33; adjusted value $1,600.00; boundary $750.00 | Same values (`curl`, live API, block 3) | PASS |
| **Boundary** | Position A, $750.00 and $749.99 | At boundary, then Below threshold; both HF 1.00 | Same | PASS |
| **Invalid** | Price `749,99` (comma), `1.001`, `-1`, `abc` | 400 `INVALID_PRICE`; no node call | Same; `fake.reads.length === 0` | PASS |
| **Unavailable data** | Anvil stopped | 503 and Retry; recovery after restart | Same | PASS |

## 4. Corrections and retests

Each entry is detailed in [ISSUES_LOG.md](ISSUES_LOG.md).

| Issue | Failure observed | Correction | Retest |
|---|---|---|---|
| I-3 | The deploy script could not write `backend/.env` | `fs_permissions` scoped to the `backend` directory | Deployed, `cast call` matches. PASS |
| I-5 | The API crashed on start (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`) | Explicit field; `erasableSyntaxOnly` in `tsconfig` | Server starts; `tsc` now rejects that syntax. PASS |
| I-6 | 503 "node down" while the node was up (stale block) | Classify viem errors by type; new 409 | 409 with reload message. PASS |
| I-8 | The UI would have shown a block error as a price error (P2 output) | `code` on every API error; UI acts on `code` | 45/45 tests and 12/12 browser checks. PASS |
| I-9 | The RPC key appeared in the startup log (P3 finding) | `redactRpcUrl()` | Canary absent. PASS |

**Test quality.** Deliberate mutations were caught (I-4, I-7): truncated health factor → 5 tests fail; boundary rounded down → R1 fails; pinned block ignored → 2 tests fail.

## 5. What remains untested

- **Behaviour on Sepolia or any real network.** Only local Anvil was used. The API checks the chain ID, so it would refuse to read a wrong network.
- **Real screen readers.** We checked `aria-live` and the labels, but we did not test with NVDA or VoiceOver.
- **Running the browser check on another machine.** The script lives outside the repository: it kills processes and uses local paths. Teammates use the manual steps in [UI_CHECKS.md](UI_CHECKS.md).
- **Packaging on Linux or macOS.** The ZIP was built and checked on Windows only.
- **Very large inputs,** such as a 10,000-digit price. They are accepted by the regex and handled by BigInt, but we did not measure their performance.

## 6. Clean-copy reproduction (T12)

The brief asks: "ask a teammate to unpack the ZIP and reproduce the first result using the README". Before anything was committed, we simulated this with a copy of exactly the files git would commit (`git ls-files -co --exclude-standard`, 64 files plus the `forge-std` submodule) in an empty folder. We then followed the README "Test" section.

| Step | Result |
|---|---|
| Copy contains no `.env`, `node_modules`, `dist`, `out`, `cache` or `.anvil` | PASS (767 KB without the submodule) |
| `cd contracts && forge test` | 9/9 PASS |
| `cd backend && npm install && npm test` | 45/45 PASS (the integration test started its own Anvil on port 8555) |
| `npm run typecheck` | clean |
| `cd frontend && npm install && npm run build && npm run lint` | build OK, 0 lint errors |

**Still to do by a teammate:** run the README "Run" section (Anvil, deploy, API, frontend) on their own machine, and ideally on macOS or Linux as well, since this check ran on Windows only.
