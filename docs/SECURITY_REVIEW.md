# Security review with AI (R3): prompt P3

This is the evidence for the "Prompts and security" section of the report. The brief asks for the AI's claim, the evidence, any change we made, and the retest result.

- Prompt: [prompts/P3_security_review_prompt.md](../prompts/P3_security_review_prompt.md). The HTTP layer excerpt, with no credentials, is passed as delimited data.
- Raw answer: [prompts/P3_response.md](../prompts/P3_response.md). Model: Claude Opus 5.5, sub-agent with no project context.

## 1. The AI's claim

> `backend/src/server.ts` line 17 prints the full `RPC_URL` at startup. With a paid Sepolia provider (`https://…/v2/<KEY>`), the API key ends up in the terminal, in screenshots and in logs. **Safeguard:** print only `new URL(rpcUrl).origin`. **Confidence:** high that the line prints the URL, medium on impact (nothing secret today with Anvil).

## 2. How we checked it

| Step | What we did | Result |
|---|---|---|
| Read the code | `config.ts` returns `rpcUrl` as is, with no redaction before line 17 | The claim holds |
| Review the AI's proposed check | It runs `npm run dev`, which is not our script (ours is `npm start`). It also has a hidden flaw: if the dev API already holds port 3001, the new process crashes with `EADDRINUSE` **before** logging, so the check would report "no leak" even before the fix (a false negative). | We **rejected** the command as written and wrote our own check |
| Our check | `backend/test/server-log.test.ts` starts the **real** server process with `RPC_URL=https://sepolia.example.invalid/v2/CANARY_KEY_123` and `PORT=0` (a random free port, so a running dev API cannot hide the line). It then inspects stdout. A second case puts the key in `user:pass@` and `?apikey=`. | Automated and repeatable |
| **Before the fix** | `node --test test/server-log.test.ts` | **2 failed**: `key leaked in: API listening on http://127.0.0.1:0 (chain 11155111, RPC https://sepolia.example.invalid/v2/CANARY_KEY_123)` |

## 3. Change made

- We **kept** the AI's safeguard (`URL.origin`), wrapped in a named, testable function `redactRpcUrl()` in `src/config.ts`. It returns `<invalid RPC_URL>` if the URL cannot be parsed.
- `src/server.ts` now logs `RPC ${redactRpcUrl(config.rpcUrl)}`.

## 4. Retest

| Check | Result |
|---|---|
| Key in the path (`/v2/<KEY>`) | PASS: the log shows `RPC https://sepolia.example.invalid` |
| Key in `user:pass@` and `?apikey=` | PASS: the canary is absent |
| **Extra leak path we checked ourselves** (not raised by the AI): viem error messages contain the request URL. Could they reach the browser? We pointed the reader at a closed port, with the canary in the URL, and called `/api/scenario`. | PASS: 503 with the generic message, no canary. Reader errors are mapped to fixed messages in `app.ts`. |
| `grep` for other uses of `rpcUrl` in `src/` | Only used to build the viem transport (`chain.ts`) and in the now-redacted log |
| Full suite | 45/45 tests pass, typecheck clean |

## 5. Remaining risk (not fixed, documented)

- `app.ts` line 139 logs *unexpected* errors with `console.error(error)`. Today no reader error reaches that line, because they are all mapped to `HttpError`. A future change could break that. Mitigation if we move to Sepolia: log `error.name` only, or pass it through `redactRpcUrl`.
- The browser never sees the RPC URL: the Vite proxy forwards `/api` only, and `RPC_URL` lives in `backend/.env`, which git ignores.

## 6. Other security findings recorded during the project

| Finding | Where | Evidence |
|---|---|---|
| A threshold above 255 would be silently truncated by the `uint8` cast (336 becomes 80) | `contracts/src/Position.sol` | Checked before the cast; `forge test` revert test. ISSUES_LOG I-2 |
| The deploy script refuses any chain other than 31337, and signs with `--unlocked`, so no private key sits in the repo | `contracts/script/Deploy.s.sol` | DEPLOYMENTS.md |
| The API binds to `127.0.0.1` only | `backend/src/server.ts` | Not reachable from the network |
| Invalid input is rejected **before** any node call | `app.ts` line 119 | Test "Check 5 … the node is never called" |
