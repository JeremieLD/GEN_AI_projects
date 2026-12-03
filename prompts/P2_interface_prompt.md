# P2: Interface prompt (v1)

> **Technique:** prompt chaining. The input is the *verified* output of the previous step: real API responses checked against the golden table in T7 and T8 (docs/API_CHECKS.md, 42 passing tests). The prompt is also structured (instruction / context / data / output format) and gives one real example per UI state, so the model maps each response shape to a screen instead of inventing one.
>
> **Why this technique:** the brief's TD9 step says to give the assistant the verified API response and ask for the success and recovery screens. Feeding it real, checked JSON stops it from guessing field names or units, and from recomputing values in the browser.

---

## Instruction
Write the React frontend for a borrowing risk dashboard. The backend already exists and is tested. **Do not change the API, and do not compute any financial value in the browser.** Every number shown must come from the API response as-is. Before the code, list any assumption you make. If a requirement is ambiguous, say so instead of guessing.

## Context
- Stack: React 18 + TypeScript, built with Vite. The Vite dev server proxies `/api` to `http://127.0.0.1:3001`, so the frontend calls relative URLs. No UI library and no state library: plain React state and plain CSS.
- User: Sam, a borrower. He picks a position, then types hypothetical collateral prices to see when his loan reaches the liquidation boundary.
- API (read-only):
  - `GET /api/position?id=A|B|C` reads the position at the latest block.
  - `GET /api/scenario?id=…&price=…&block=N` reads the position **at block N** and computes the scenario.
  - Errors: 400 for bad input, 404 when there is no contract, 409 when the node cannot serve block N, 503 when the node is unreachable or on the wrong chain. Every error body is `{ "error": "<message for the user>" }`.

## Required behaviour (acceptance checks)
1. The user selects a position (A, B, C), and the page loads it with `/api/position`. The page **keeps the returned `blockNumber`** and passes it as `block=` on every scenario request, so all prices are compared on one snapshot. A "Reload position" button fetches a new snapshot at the latest block.
2. The user enters a price and submits. The page shows the status, adjusted collateral value, health factor and boundary price. The entered price is labelled **"Scenario price (hypothetical)"**. The on-chain data is labelled with network, chain ID, block number and contract address.
3. A status of "No debt" shows "No debt", and the health factor and boundary price are left **blank**. Not "null", not 0.
4. Comparison: the last two scenario results are shown side by side. The position, chain ID and block are identical, and only the price differs.
5. A 400 response shows the API's message next to the input and **clears any previous result**.
6. A 503 shows the API's message and a **Retry** button that repeats the same request. Any previous result is cleared, so no stale data stays on screen. A 409 shows its message and a button that reloads the position at the latest block. While a request is pending, show a loading state and disable the submit button.
7. Accessibility: the result region uses `aria-live="polite"`, the input has a visible label, and the status is shown as text, not by colour alone.

## Data: real responses from the running API (verified)

Success, position A at $749.99, block 3:
```json
{"network":"Anvil (local)","chainId":31337,"blockNumber":"3","positionId":"A","address":"0x5FbDB2315678afecb367f032d93F642f64180aa3","source":"on-chain: Position.position()","position":{"quantity":"2","debtCents":"120000","thresholdPercent":"80","debt":"1200.00"},"scenario":{"source":"user input (hypothetical price)","priceCents":"74999","price":"749.99","status":"Below threshold","adjustedValue":"1199.98","healthFactor":"1.00","boundaryPrice":"750.00"}}
```

No debt, position C:
```json
{"network":"Anvil (local)","chainId":31337,"blockNumber":"4","positionId":"C","address":"0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0","source":"on-chain: Position.position()","position":{"quantity":"2","debtCents":"0","thresholdPercent":"80","debt":"0.00"},"scenario":{"source":"user input (hypothetical price)","priceCents":"75000","price":"750.00","status":"No debt","adjustedValue":"1200.00","healthFactor":null,"boundaryPrice":null}}
```

Position only (`/api/position?id=A`):
```json
{"network":"Anvil (local)","chainId":31337,"blockNumber":"3","positionId":"A","address":"0x5FbDB2315678afecb367f032d93F642f64180aa3","source":"on-chain: Position.position()","position":{"quantity":"2","debtCents":"120000","thresholdPercent":"80","debt":"1200.00"}}
```

Errors:
```json
400 {"error":"Enter a positive price with at most 2 decimals"}
409 {"error":"The node cannot serve block 2. Reload the position to use the latest block."}
503 {"error":"Position unavailable. Check that the node is running, then retry."}
```

Possible statuses: `"Below threshold"`, `"At boundary"`, `"Above threshold"`, `"No debt"`.

## Output format
1. **Assumptions and ambiguities.** A short list.
2. **Files.** For each file, the path and its full content: `src/api.ts` (typed fetch helpers), `src/App.tsx`, `src/App.css`, and any small component files. Keep the total under about 300 lines of code.
3. **Manual test script.** For each acceptance check 1–7, give the exact steps to run in the browser and the expected result. For check 6, include stopping and restarting Anvil.
