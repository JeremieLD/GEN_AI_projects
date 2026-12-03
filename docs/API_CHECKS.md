# API checks (T7): live API against the golden table

- Date: 2026-12-01
- Setup: local Anvil (chain 31337) with positions A, B and C deployed (see [DEPLOYMENTS.md](DEPLOYMENTS.md)); API started with `npm start` on `http://127.0.0.1:3001`.
- Request: `curl "http://127.0.0.1:3001/api/scenario?id=<id>&price=<price>&block=3"`

## Scenarios: expected values from [GOLDEN_TABLE.md](GOLDEN_TABLE.md), observed values from the API

| Golden | Request | Expected: status, adjusted value, HF, boundary | Observed (chain 31337, block 3) | Result |
|---|---|---|---|---|
| G1 | A, 750.00 | At boundary, 1200.00, 1.00, 750.00 | At boundary, 1200.00, 1.00, 750.00 | PASS |
| G2 | A, 749.99 | Below threshold, 1199.98, 1.00, 750.00 | Below threshold, 1199.98, 1.00, 750.00 | PASS |
| G3 | A, 1000 | Above threshold, 1600.00, 1.33, 750.00 | Above threshold, 1600.00, 1.33, 750.00 | PASS |
| G4 | A, 500 | Below threshold, 800.00, 0.67, 750.00 | Below threshold, 800.00, 0.67, 750.00 | PASS |
| G5 | A, 0.01 | Below threshold, 0.02, 0.00, 750.00 | Below threshold, 0.02, 0.00, 750.00 | PASS |
| G6 | B, 500 | At boundary, 2800.00, 1.00, 500.00 | At boundary, 2800.00, 1.00, 500.00 | PASS |
| G7 | B, 499.99 | Below threshold, 2799.94, 1.00, 500.00 | Below threshold, 2799.94, 1.00, 500.00 | PASS |
| G8 | B, 500.01 | Above threshold, 2800.06, 1.00, 500.00 | Above threshold, 2800.06, 1.00, 500.00 | PASS |
| G9 | C, 750 | No debt, 1200.00, blank, blank | No debt, 1200.00, `null`, `null` | PASS |

## Check 4: same snapshot for two prices

We mined one extra block (`cast rpc evm_mine`), so the latest block became 4. Then we requested two prices pinned to block 3.

| Request | blockNumber | position | status |
|---|---|---|---|
| A, 750.00, `block=3` | 3 | (2, 120000, 80) | At boundary |
| A, 749.99, `block=3` | 3 | (2, 120000, 80) | Below threshold |

Only the price changed between the two responses: same chain, same block, same position. PASS. Over the same period, `/api/position?id=A` returned block 4, which shows that the `block` parameter really pins the read.

## Error paths

| Request | Expected | Observed | Result |
|---|---|---|---|
| `price=0` | 400, price message | 400 "Enter a positive price with at most 2 decimals" | PASS |
| `price=749,99` | 400 | 400, same message | PASS |
| `price=1.001` | 400 | 400, same message | PASS |
| price missing | 400 | 400, same message | PASS |
| `id=Z` | 400 | 400 "Unknown position. Use one of: A, B, C." | PASS |
| `block=abc` | 400 | 400 "block must be a non-negative integer." | PASS |
| `block=999` (not mined yet) | 400 | 400 "Block 999 is not mined yet (latest is 3)." | PASS |
| `block=2` on C, `block=0` on A (state not kept by the restarted Anvil) | 409, reload message | first 503 "node down" (**FAIL**); after the fix in [ISSUES_LOG](ISSUES_LOG.md) I-6, 409 "The node cannot serve block N. Reload the position to use the latest block." | PASS after fix |
| unknown route | 404 | 404 "Unknown route." | PASS |
| Node down (closed port), reader level | `unreachable` | `unreachable` | PASS (an API-level test with Anvil stopped comes in T8) |
| Contract address with no code, reader level | `no-contract` | `no-contract` | PASS |
