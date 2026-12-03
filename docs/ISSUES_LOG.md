# Issues, corrections and retests

This log records each problem we met, its cause, the fix, and the retest. It feeds the "Product verification" section of the report, which asks for a correction and a retest, and the T11 evidence log.

`AI` in the "Found by" column means the issue was raised by the coding assistant (Claude Opus 5.5 in Claude Code). Every entry was then checked with the evidence listed.

| # | Date | Task | Found by |
|---|---|---|---|
| I-1 | 2026-12-01 | T2 / P1 review | AI review of the P1 response |
| I-2 | 2026-12-01 | T3 contract | AI, while writing the contract |
| I-3 | 2026-12-01 | T4 deploy | Failed run |
| I-4 | 2026-12-01 | T5/T6 tests | Deliberate mutation check |
| I-5 | 2026-12-01 | T7 API | Server crashed on start |
| I-6 | 2026-12-01 | T7 API | Error-path check with `curl` |
| I-7 | 2026-12-01 | T8 tests | Deliberate mutation check |
| I-8 | 2026-12-01 | T9 UI | Review of the P2 output against the API tests |
| I-9 | 2026-12-01 | R3 security | AI security review (P3) |
| I-10 | 2026-12-01 | R4 packaging | Failed run |

---

## I-1: Health factor at $749.99 would show 0.99 with floor rounding

- **Context:** the P1 plan (open question Q1) pointed out that acceptance check 1 needs the health factor to display **1.00** at $749.99.
- **Evidence:** in Node, `2*749.99*0.8/1200` gives `0.9999866666666668`. Truncating it to 2 decimals gives 0.99, which fails the check. Rounding to the nearest value gives 1.00.
- **Decision:** round the health factor half-up to 2 decimals (PLAN.md §2, Q1). The status is decided *before* rounding, with integers: `2·74999·80 = 11,999,840 < 12,000,000`, so "Below threshold".
- **Related evidence:** with floats, `2800 / (7 × 0.8)` gives `499.99999999999994` instead of 500, because `7*0.8` is `5.6000000000000005`. This is why every calculation uses BigInt integers.
- **Retest:** to be covered by the unit tests in T6.

## I-2: A threshold above 255 could be stored as a wrong value

- **Context:** the contract stores the threshold in a `uint8`, which holds values from 0 to 255. Converting a larger number to `uint8` keeps only its lowest byte. For example, 336 would become 336 − 256 = **80**. The deployment would succeed and silently look like a valid 80 % position.
- **Safeguard:** the constructor takes the threshold as a `uint256` and checks `1 ≤ t ≤ 100` **before** converting it (`contracts/src/Position.sol`).
- **Check:** we added the test `test_RevertWhen_ThresholdWouldOverflowUint8`, which deploys with 336 and expects the revert message "Invalid threshold".
- **Result:** PASS. `forge test` passes 9 of 9 tests.
- **Note:** this can serve as the security finding for R3, provided the team runs the explicit AI security-review prompt on it as the brief requires.

## I-3: The deploy script could not write `backend/.env`

- **Symptom:** the first run of `forge script script/Deploy.s.sol --broadcast` failed with:
  `vm.writeFile: the path ../backend/.env is not allowed to be accessed for write operations`
- **Impact:** none on the chain. Foundry simulates the script before broadcasting it, and the simulation failed, so no transaction was sent. The deployer's nonce stayed at 0, which keeps the expected addresses.
- **Cause:** `foundry.toml` allowed writing to a single file, `fs_permissions = [{ access = "write", path = "../backend/.env" }]`, and Foundry 1.10.1 on Windows refused that path.
- **Fix:** we allowed the directory instead, `path = "../backend"`. This is still the smallest scope that works: the script can only write inside `backend/`.
- **Retest:** we re-ran the same command. It printed `ONCHAIN EXECUTION COMPLETE & SUCCESSFUL`, `backend/.env` was written, and `cast call` on A, B and C returned the expected values. PASS. See [DEPLOYMENTS.md](DEPLOYMENTS.md).

## I-4: Do the unit tests actually catch rounding mistakes?

- **Context:** all 21 unit tests in `backend/test/risk.test.ts` passed on the first run. A test that has never failed proves little, so we checked that the tests can fail.
- **Method:** in a scratch copy of the backend, we introduced one deliberate bug at a time into `src/risk.ts` and ran `node --test` again.

| Mutation | Tests that failed | Result |
|---|---|---|
| Health factor truncated: `weighted / d` instead of the half-up formula | G2, G4, G7, Check 1, R4 (5 of 21) | Caught |
| Boundary price rounded down: `debtX100 / qt` instead of the round-up formula | R1 only (1 of 21) | Caught |

- **Finding:** only R1 catches the boundary-rounding bug. On the classroom positions A and B the boundary is a whole number of cents ($750.00 and $500.00), so rounding up and rounding down give the same answer there. Without the extra rounding rows in the golden table (§2), this bug would have passed every acceptance check.
- **Result:** the real code passes 21 of 21 tests.

## I-5: The API crashed on start because of TypeScript syntax Node cannot run

- **Symptom:** `npm start` failed with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX: TypeScript parameter property is not supported in strip-only mode`. The problem was `constructor(readonly status: number, ...)` in `src/app.ts`.
- **Cause:** Node 24 runs `.ts` files by *stripping* the types, without compiling them. A parameter property generates JavaScript code (`this.status = status`), so stripping cannot handle it. The AI-written code used it, and the IDE gave no warning because there was no `tsconfig`.
- **Fix:**
  1. We rewrote the class with an explicit field and assignment.
  2. We added `tsconfig.json` with `erasableSyntaxOnly: true`, plus `typescript` and `@types/node` as devDependencies, and a `npm run typecheck` script.
- **Check that the safeguard works:** a temporary file containing a parameter property makes `tsc` fail with `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled` (exit code 2). Without that file, the typecheck is clean.
- **Retest:** the server starts. The unit tests pass 21 of 21 and the typecheck is clean.

## I-6: "Node down" message when the node was up but could not serve the block

- **Symptom:** `GET /api/scenario?id=C&price=750&block=2` returned **503** "Position unavailable. Check that the node is running", while Anvil was running fine. A user would have restarted a node that was working.
- **Investigation:** we printed viem's chain of error causes. The root cause was `BlockOutOfRangeError: block height is 4 but requested was 2`. When Anvil is restarted from `--state`, it reloads only the latest state, so it can no longer serve older blocks. Our first error mapping matched on the message text (`/returned no data/`), never matched this case, and fell back to 503.
- **Fix:** `src/chain.ts` now classifies errors by type, with viem's `error.walk()`, instead of matching message text:
  - `HttpRequestError` or `TimeoutError` → **unreachable** → 503, "retry";
  - `ContractFunctionZeroDataError` → **no-contract** → 404, "check deployment";
  - any other `RpcRequestError` (the node answered with an error) → **block-unavailable** → 409, "Reload the position to use the latest block".
- **Retest pitfall:** the first retest still returned 503. The new server had failed with `EADDRINUSE`, because on Windows stopping `npm start` left the old `node` process running on port 3001. So we were testing the old code. We found the process with `Get-NetTCPConnection -LocalPort 3001`, stopped it, and restarted. **Lesson:** always check that the server you are testing actually restarted.
- **Retest (on the real new server):**
  - `block=2` on C and `block=0` on A → 409 with the reload message;
  - golden rows G2 and G9 → unchanged;
  - reader level: closed port → `unreachable`, address with no code → `no-contract`.

  PASS. Details in [API_CHECKS.md](API_CHECKS.md).

## I-7: Do the integration tests catch an API that ignores the pinned block?

- **Context:** T8 added 16 HTTP-layer tests (`test/app.test.ts`, with a fake node) and 4 tests against a live Anvil (`test/integration.anvil.test.ts`, which starts its own node on port 8555 and deploys its own contracts). All of them passed on the first run, so we checked that they can fail.
- **Mutation:** in `src/app.ts` we replaced `const blockNumber = requestedBlock ?? latest;` with `const blockNumber = latest;`. With this bug the API silently ignores `block=N`, which breaks acceptance check 4 (one snapshot for all scenario prices).
- **Result:** 2 of 42 tests failed: "Check 4 … read block 3, not latest" (fake node) and "Check 4 … after new blocks …" (live Anvil). Caught at both levels. With the code restored, 42 of 42 pass.

## I-8: The UI would have shown a stale-block error as a price error

- **Found by:** reviewing the P2 output (AI-generated frontend) against our backend tests.
- **Problem:** the P2 code treated *every* HTTP 400 on a scenario request as a price-format error. It showed the message under the price input and offered no action. But the API also returns 400 when the pinned block is not mined yet (`Block 3 is not mined yet`), for example after Anvil restarts from scratch. Sam would have seen a block error presented as a price problem, with no way to recover. P2's own test script expected a 409 there; the backend test "block in the future → 400" shows that expectation is wrong.
- **Root cause:** the API exposed only the HTTP status, and one status covered several situations needing different recovery actions.
- **Fix:**
  - **Backend:** every error body now carries a machine-readable `code`: `INVALID_PRICE`, `BLOCK_NOT_MINED`, `BLOCK_UNAVAILABLE`, `NODE_UNAVAILABLE`, `WRONG_NETWORK`, `NO_CONTRACT`, …
  - **Frontend:** the recovery action is chosen from `code`, not from the status. A price error goes under the input; a block problem offers "Reload position at latest block"; a node or API outage offers "Retry".
  - **Second fix from the same review:** a backend that is down (the Vite proxy returns a non-JSON 5xx) now maps to `API_UNREACHABLE` with Retry. Before, it showed "Unexpected server response (HTTP 500)" with no action.
- **Retest:**
  - Backend: 42/42 tests pass, now asserting `code` on every error case. Typecheck is clean.
  - Browser (Chrome, live Anvil and API): 12/12 UI checks pass, including the stale-block 409 → reload case and the API-down → Retry case. See [UI_CHECKS.md](UI_CHECKS.md) and [prompts/P2_review.md](../prompts/P2_review.md).

## I-9: The startup log printed the full RPC URL, which would include a provider API key

- **Found by:** the AI security review (prompt P3). Full evidence in [SECURITY_REVIEW.md](SECURITY_REVIEW.md).
- **Before:** the test `test/server-log.test.ts` starts the real server with `RPC_URL=…/v2/CANARY_KEY_123`. Result: 2 tests fail, and the log shows the canary.
- **Fix:** `redactRpcUrl()` returns `URL.origin` only.
- **After:** 3/3 tests pass, including an extra check we added: viem errors with the URL never reach the HTTP response. The full suite passes 45/45.
- **AI output we rejected:** the proposed verification command used the wrong npm script. It could also give a false "no leak" when port 3001 was already in use, because the server crashes before logging. Our test uses `PORT=0`.

## I-10: The packaging script failed in Git Bash (`tar: Cannot connect to C: resolve failed`)

- **Symptom:** the first version of `scripts/package.mjs` called `tar -a` to build the ZIPs. Run from Git Bash, it failed without producing anything.
- **Cause:** in Git Bash, `tar` resolves to GNU tar, not Windows' bsdtar. GNU tar reads `C:\…` as `host:path`, a remote archive. The same script would also have failed on Linux, where GNU tar cannot write ZIP files.
- **Fix:** we write the ZIP in Node (`scripts/zip.mjs`, using `zlib` deflate and crc32), so no external tool is needed.
- **Retest:**
  - Windows' own `Expand-Archive` opens the result: `GroupTest/` with the report PDF and `code.zip` (66 files, 0 forbidden files).
  - From the extracted `code.zip`, after `forge install foundry-rs/forge-std@v1.17.0 --no-git`: `forge test` 9/9, `npm ci` and `npm test` 45/45, typecheck clean, frontend build OK.

  PASS.
