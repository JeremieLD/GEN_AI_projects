# UI checks (T9): the browser against acceptance checks 1–7

- Date: 2026-12-01
- Setup: Chrome (headless), driven by a Playwright script; Vite dev server on `:5173`; API on `:3001`; dev Anvil (chain 31337) with positions A, B and C.
- The script really stops and restarts Anvil and the API process for check 6.
- **Result: 12/12 passed.**

| Check | Action | Expected | Observed | Result |
|---|---|---|---|---|
| 1 | Select position A | On-chain panel with block number | Block 4 | PASS |
| 2 | Enter 749.99 | Below threshold, $1199.98, HF 1.00, boundary $750.00, labelled "Scenario price (hypothetical)" | Same values | PASS |
| 2 | (same) | Result labelled with network, chain ID, block, address | "Position A · Anvil (local) · chain ID 31337 · block 4 · 0x5FbD…0aa3" | PASS |
| 4 | Mine a block, then enter 750.00 | Two cards side by side: Below threshold, then At boundary | 2 cards: Below threshold / At boundary | PASS |
| 4 | (same) | Both requests use the snapshot block, not the new latest | `…price=749.99&block=4`, `…price=750.00&block=4` | PASS |
| 5 | Enter −5 | Message next to the input, previous results cleared, `aria-invalid` | "Enter a positive price with at most 2 decimals"; 0 cards | PASS |
| 3 | Position C, 750 | "No debt"; HF and boundary blank (no null, 0 or $) | "No debt", "", "", $1200.00 | PASS |
| 6 | Stop Anvil, enter 760 | 503 message + Retry, no stale cards | "Position unavailable… then retry." + Retry, 0 cards | PASS |
| 6 | Restart Anvil, click Retry | The same request is repeated, and the result appears | `…price=760&block=5`, 1 card | PASS |
| 6 | Mine a block, restart Anvil from saved state, enter 750 | 409 + "Reload position at latest block", then works at a newer block | "The node cannot serve block 5…" → reloaded at block 6 → result | PASS |
| 6 | Stop the API process, enter 750 | "Cannot reach the dashboard API" + Retry | Same | PASS |
| 7 | Inspect the page | Results region `aria-live="polite"`; visible label on the price input | `polite`; "Scenario price (hypothetical), USD per token" | PASS |

## Screenshots

| File | State |
|---|---|
| [1-comparison.png](screenshots/1-comparison.png) | Check 4: $749.99 against $750.00 on the same snapshot |
| [2-invalid-price.png](screenshots/2-invalid-price.png) | Check 5: invalid price |
| [3-no-debt.png](screenshots/3-no-debt.png) | Check 3: position C, "No debt" |
| [4-node-down.png](screenshots/4-node-down.png) | Check 6: node stopped, Retry |
| [4b-stale-block.png](screenshots/4b-stale-block.png) | Check 6: stale block, reload action |
| [5-api-down.png](screenshots/5-api-down.png) | Check 6: API process stopped |

Note: these screenshots were taken before one cosmetic change, the heading "On-chain data" plus a separate "Source" line. The values and behaviour are unchanged.

## Manual reproduction (for a teammate)

1. Start Anvil, the API (`npm start` in `backend/`) and the frontend (`npm run dev` in `frontend/`). Open http://127.0.0.1:5173.
2. Follow the "Action" column above. Open DevTools → Network, filtered on `api`, to see the `block=` parameter of each request.
3. For check 6:
   - Stop Anvil with Ctrl+C and click Run scenario. Restart Anvil with the same command and click Retry.
   - For the stale-block case: run `cast rpc evm_mine --rpc-url http://127.0.0.1:8545`, wait 3 seconds, restart Anvil, then submit a price without reloading the position.
