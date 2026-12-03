# Project plan: Borrowing risk dashboard (Subject 2)

Team: Andréa, Hugo, Jérémie. Time available: 6 hours in four 90-minute sessions (TD7 to TD10), all in the week of 1 December 2026.

This is the plan the team will follow. It started from the AI draft in [`prompts/P1_response.md`](../prompts/P1_response.md); section 7 lists what we changed in that draft and why.

---

## 1. Goal and scope

**Goal.** A borrower enters a hypothetical collateral price. The dashboard shows the adjusted collateral value, the health factor, the boundary price and a status. The position comes from our own contract on Anvil. All results come from a single block, and every number can be checked by hand.

| In scope | Out of scope |
|---|---|
| A `Position` contract that checks its inputs in the constructor, with `position()` | Price oracles, token transfers |
| A read-only HTTP API: read the position at a block, then compute a scenario | Wallets, signing transactions, editing a position |
| A React page: choose a position, enter a price, see the result, "No debt", an error with a Retry button, compare two prices | Testnet or mainnet, authentication, calling an LLM at runtime |
| Automated tests, an evidence log, and the group report with the ZIP to submit | Positions stored in a database |

**Stack**

| Part | Tools |
|---|---|
| Contract | Solidity 0.8.24 |
| Blockchain tooling | Foundry 1.10.1: `forge`, `anvil`, `cast` |
| Backend | Node.js 24 + TypeScript, viem 2 |
| Frontend | React + Vite |
| Tests | `node --test` and `forge test` |

## 2. Decisions on units and rounding

| # | Question from the AI draft | Decision |
|---|---|---|
| A1 | Units stored on-chain | `quantity` is a number of whole tokens (`uint256`). `debtCents` is the debt in US cents (`uint256`). `thresholdPercent` is a percentage from 1 to 100 (`uint8`). No 18-decimal amounts. |
| A2 | Scenario price | The user enters a decimal string with at most 2 decimals. It is converted to `priceCents` as a BigInt, never through a float. |
| A3 | Positions | We deploy 3 instances. A: 2 tokens, $1,200 debt, 80 %. B: 7 tokens, $2,800 debt, 80 %. C: 2 tokens, debt $0, 80 %. |
| A4 | JSON | Every integer is sent as a string. The API also sends ready-to-display strings. |
| Q1 | Health factor display | Rounded half-up to 2 decimals. At $749.99 the health factor is 0.99998…, which displays as **1.00**. |
| Q2 | Boundary price display | Rounded **up** to the next cent. This is the cautious choice for the borrower. |
| Q3 | Fractions of a token | Not supported. Quantity is a whole number of tokens. |
| Q4 | Same block when comparing prices | The position is read once and its block number N is kept. Every scenario request passes `block=N` (see §3). |
| Q5 | Invalid price input | We reject an empty field, anything that is not a number, a price ≤ 0, and more than 2 decimals. One message covers all cases: "Enter a positive price with at most 2 decimals". The accepted format is digits with an optional `.` and 1 or 2 decimals, and spaces around the value are ignored. We reject `,` as a decimal separator, signs, and exponent notation such as `1e3`. |
| Q6 | What to clear on an invalid price | The status, health factor, boundary price and adjusted value are all cleared. |

**Formulas, all in integers.** Let q be the quantity, p the price in cents, t the threshold percent and D the debt in cents.

| Value | Integer formula |
|---|---|
| Status | Compare `q·p·t` with `D·100` *before rounding*: smaller gives "Below threshold", equal gives "At boundary", larger gives "Above threshold". |
| Adjusted value, in cents, rounded half-up | `(q·p·t + 50) / 100` (display only; the status never uses it) |
| Health factor × 100, rounded half-up | `(2·q·p·t + D) / (2·D)` |
| Boundary price, in cents, rounded up | `(D·100 + q·t − 1) / (q·t)` |
| When D = 0 | No division. The status is "No debt", and the health factor and boundary price are `null`. |

## 3. API

| Route | Role | Response |
|---|---|---|
| `GET /api/position?id=A` | Reads `position()` at the latest block | `{ chainId, blockNumber, address, quantity, debtCents, thresholdPercent }` |
| `GET /api/scenario?id=A&price=749.99&block=N` | Reads `position()` **at block N** and computes the scenario | the same fields, plus `{ priceCents, adjustedValue, healthFactor, boundaryPrice, status }` |

| Error | HTTP code | What the page shows |
|---|---|---|
| Invalid price, invalid `block`, or a block not mined yet | 400 | The input message from Q5. The previous result is cleared. |
| Unknown `id` | 400 | An error message |
| No contract at this address at this block | 404 | "Check the deployment" |
| The node is up but cannot serve the requested block | 409 | "Reload the position to use the latest block" (added in T7, ISSUES_LOG I-6) |

Every error body is `{ "error": "<message>", "code": "<CODE>" }`. The frontend chooses its recovery action from `code`, not from the HTTP status (added in T9, ISSUES_LOG I-8):

| Code | Frontend action |
|---|---|
| `INVALID_PRICE` | Show the message under the price input |
| `BLOCK_NOT_MINED`, `BLOCK_UNAVAILABLE` | Offer "Reload position at latest block" |
| `NODE_UNAVAILABLE`, `WRONG_NETWORK`, `NO_CONTRACT`, `API_UNREACHABLE` (client side) | Offer Retry |
| Wrong chain ID, or the node can't be reached | 503 | "Position unavailable" with a **Retry** button. No stale result stays on screen. |

## 4. Tasks

| # | Task | Depends on | Time | Done when |
|---|---|---|---|---|
| T1 | Repo structure, Foundry project, README skeleton | – | 45 min | `anvil` starts; `forge test` and `node --test` run |
| T2 | Freeze §2 and §3, and build the hand-calculated reference table ("golden table") | – | 60 min | The table covers checks 1–6 plus edge cases |
| T3 | `Position.sol` and `forge test` for the reverts | T1 | 60 min | quantity 0, threshold 0 and threshold 101 revert; debt 0 deploys |
| T4 | Deploy script for A, B and C; addresses written to `.env` | T3 | 30 min | `cast call <A> "position()"` returns (2, 120000, 80) |
| T5 | Calculation module, BigInt only | T2 | 60 min | Pure functions with no floats |
| T6 | Unit tests built from the golden table | T2, T5 | 45 min | Every row passes |
| T7 | API: viem reads, the `/position` and `/scenario` routes | T4, T5 | 75 min | `curl` output matches the golden table |
| T8 | API errors (400 and 503) and integration tests | T7 | 60 min | Tests pass against Anvil |
| T9 | React page: result, "No debt", error with Retry | T2, T7 | 90 min | Manual checks 1, 2, 3, 5 and 6 pass |
| T10 | Compare two prices on the same block | T9 | 30 min | Check 4 passes |
| T11 | Evidence log: each AI output against our hand calculation, the test result and the `cast` output | T4, T6 | 60 min | One row per acceptance check |
| T12 | Demo script and README (install, configure, deploy, run, test) | All | 45 min | A clean clone runs by following the README |
| R1 | Report diagrams: the feature workflow and the contract's internal logic | T3, T7 | 45 min | 2 diagrams exported |
| R2 | Report on prompts P1 to P3: the prompt, the technique used, an excerpt of the output, how we checked it, and its effect on the app | T11 | 60 min | 3 prompts written up |
| R3 | Security review with the AI: the AI's claim, our evidence, the fix and the retest | T8 | 45 min | One finding written up, with its retest |
| R4 | Assemble the report, build the ZIP (no `.env`, no `node_modules`) and run a clean-clone test | All | 30 min each | `GroupName.zip` is ready |

## 5. Responsibilities

| Owner | Tasks | Total |
|---|---|---|
| Andréa | T2, T5, T6, T11, R2 + R4 | 315 min |
| Hugo | T1, T7, T8, T12, R3 + R4 | 300 min |
| Jérémie | T3, T4, T9, T10, R1 + R4 | 285 min |

## 6. Milestones

| Session | Deliverable | How to verify |
|---|---|---|
| TD7 | Spec and golden table frozen; contracts A, B and C deployed | `forge test` passes; the `cast call` output is saved |
| TD8 | Calculation module and API | `node --test` passes; `curl` for A, B and C matches the golden table |
| TD9 | The page works end to end; diagrams drafted | Checks 1 to 6 pass in the browser |
| TD10 | Evidence log, security review, report, ZIP | A clean clone works; the full verification table is filled in |

**Test plan.** Each acceptance check is mapped to its automated test and its manual check in `P1_response.md` §6. That mapping is kept as it is, with Q5 now decided.

To keep the chain state between sessions, run `anvil --chain-id 31337 --state .anvil/state.json`. If the state is lost, re-run the deploy script.

## 7. Changes from the AI draft (for the report)

| AI draft | Our change | Why |
|---|---|---|
| No task for the report (diagrams, P1–P3, security review, ZIP) | Added R1 to R4 | The report and the submission are a large part of the grade, and the brief requires each of them. |
| Q4 left open: either one request, or the second request pinned to the first one's block | Two routes, with `block=N` passed explicitly | The brief says the dashboard reads the position at a single block and reuses that same snapshot. Passing the block makes this testable. |
| The float boundary formula flagged as an ambiguity to raise with the teacher | Not an ambiguity: the brief already requires the integer comparison. We record the float result `499.99999999999994` as evidence. | Avoids an unnecessary question. |
| Q1, Q2, Q5 and Q6 left open | Decided in §2 | We need them before writing the golden table. |
| T10 planned at 45 min | Reduced to 30 min | Frees time for the report tasks. |
| Risk "Anvil restart wipes the state": only a deploy script | Also run `anvil --state` | Keeps the same addresses between sessions. |
| The AI's arithmetic | **Kept**, after we checked it with Node: 12,000,000 = 12,000,000; 11,999,840 < 12,000,000; HF 0.99998 displays as 1.00; `2800/(7*0.8)` = 499.99999999999994 | We checked these values ourselves; we did not take them on trust. |
