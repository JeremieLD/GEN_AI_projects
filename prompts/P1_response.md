# P1 — Raw model response (unedited)

- Prompt: `prompts/P1_planning_prompt.md` (sent verbatim)
- Model: Claude Opus 5.5 (`claude-opus-5-5`), via a Claude Code sub-agent with no prior conversation context, no tools
- Date: 2026-12-01

---

# Project plan — Borrowing risk dashboard (Subject 2)

## 1. Goal and scope

**Goal:** Let a borrower enter a hypothetical collateral price and see the health factor, boundary price and status, computed from a position read live from our own contract on Anvil, with every number verifiable by hand.

| In scope | Out of scope |
|---|---|
| Position contract with constructor validation | Price oracles, real token transfers |
| Read-only HTTP API (position + scenario price → result) | Wallets, signing, position editing |
| React page: price input, result, "No debt", error + retry, two-price comparison | Testnet/mainnet, auth, LLM at runtime |
| Automated tests + evidence log comparing AI output vs our checks | Multiple positions per user UI |

**Stack:** kept, with one challenge: **use Foundry instead of Remix** — Anvil is already Foundry, `forge test` covers reverts, and a scripted deploy is reproducible after every Anvil restart. Node 24 runs TypeScript natively (type stripping), so no build step for the API.

## 2. Assumptions and open questions

**Assumptions**
- A1 — On-chain units: `quantity` = whole tokens (`uint256`), `debtCents` = USD cents (`uint256`), `thresholdPercent` = `uint8` 1–100. No 18-decimal ("wei-style") scaling.
- A2 — Scenario price is entered as a decimal string with ≤ 2 decimals and parsed to `priceCents` (BigInt), never via float.
- A3 — One position per deployment; we deploy three instances: A (2, $1,200, 80 %), B (7, $2,800, 80 %), C (debt = 0). The API selects with `?position=A|B|C`.
- A4 — JSON: all integers as **strings** (BigInt isn't JSON-serializable), plus pre-formatted display strings. Example shape:
  `{"chainId":31337,"blockNumber":"3","position":{"quantity":"2","debtCents":"120000","thresholdPercent":80},"scenario":{"priceCents":"74999","status":"Below threshold","healthFactor":"1.00","boundaryPrice":"750.00"}}`
- A5 — "No debt" replaces the status; `healthFactor` and `boundaryPrice` are `null`.

**Open questions (each changes the plan)**
- Q1 — Health-factor display rounding: check 1 needs $749.99 → **1.00** (exact 0.99998…). Floor would give 0.99, so we must round-to-nearest. Confirm half-up?
- Q2 — Boundary price rounding when not a whole cent: nearest or ceiling? (Ceiling is safer for a borrower.)
- Q3 — Must quantity support fractions (e.g. 1.5 tokens)? If yes, A1 changes to 18-decimal quantity and all formulas rescale.
- Q4 — "Source block stays identical" (check 4): (a) one comparison request reads chain once, or (b) the second request is pinned to the first's block? This drives API design.
- Q5 — Price input: reject > 2 decimals, or round? Is "≤ $0" meant to include empty/non-numeric input?
- Q6 — Check 5 "clear the previous status": also clear health factor and boundary? (Assume yes.)

**Ambiguity flagged:** the decimal `boundaryPrice` formula, evaluated in JS floats, gives `2800 / (7 × 0.8) = 499.99999999999994`. We will treat the integer comparison as authoritative and record this as evidence.

## 3. Task breakdown

| # | Task | Depends on | Est. | Done when |
|---|---|---|---|---|
| T1 | Repo, Foundry, Anvil, Node 24, README skeleton | – | 45 min | `anvil` runs; `node --test` runs an empty suite |
| T2 | Freeze units + JSON contract; hand-computed "golden table" | – | 60 min | Table covers checks 1–3 + edge cases, team-signed |
| T3 | Solidity contract + `forge test` for reverts | T1 | 60 min | qty 0, threshold 0/101 revert; debt 0 deploys |
| T4 | Deploy script (A, B, C), addresses to `.env` | T3 | 30 min | `cast call <A> "position()"` returns (2, 120000, 80) |
| T5 | Pure BigInt calculation module | T2 | 60 min | Functions exist, no floats in logic |
| T6 | Unit tests from golden table | T2, T5 | 45 min | All golden rows pass |
| T7 | API: viem read, chainId + blockNumber, `GET /api/scenario` | T4, T5 | 75 min | `curl` output matches golden table |
| T8 | API error paths (400 invalid price, 503 node down) + integration tests | T7 | 60 min | Tests pass against live Anvil |
| T9 | React page: input, result, "No debt", error + retry (mock first, then API) | T2, T7 | 90 min | Manual checks 1–3, 5, 6 pass |
| T10 | Two-price comparison view | T9 | 45 min | Check 4 passes |
| T11 | Evidence log: AI output vs hand calc vs `cast` output | T4, T6 | 60 min | One row per check, screenshots |
| T12 | Demo script, final run, README | All | 45 min | Clean-clone run works |

## 4. Responsibilities

| Owner | Tasks | Total |
|---|---|---|
| Andréa | T2, T5, T6, T11 | 225 min |
| Hugo | T1, T7, T8, T12 | 225 min |
| Jérémie | T3, T4, T9, T10 | 225 min |

## 5. Milestones

| Session | Deliverable | Verification |
|---|---|---|
| TD7 | Spec + golden table frozen; contract deployed | `forge test` green; `cast call` output saved |
| TD8 | Calc module + API working | `node --test` unit green; `curl` for A/B/C matches table |
| TD9 | Full UI ↔ API ↔ chain | Integration tests green; demo of checks 1–6 |
| TD10 | Evidence log, README, rehearsal | Clean-clone run; all tests green; submission tagged |

## 6. Test plan

| Check | Automated | Manual |
|---|---|---|
| 1 | Unit: 12,000,000 = 12,000,000 → "At boundary"; 11,999,840 < 12,000,000 → "Below threshold"; HF both "1.00". Integration on A. | UI on A at both prices |
| 2 | Unit: 7×50000×80 = 280000×100 → "At boundary"; regression test documenting float 499.99999999999994. Integration on B. | UI on B |
| 3 | Unit: debt 0 → nulls, no throw (BigInt `/ 0n` would throw — proves no division). `forge`: debt 0 deploys. Integration on C. | UI shows "No debt", blanks |
| 4 | Integration: two prices → identical position, chainId, blockNumber fields | UI comparison view |
| 5 | API 400 for `0`, `-1`, `""`, `abc`, `1.001` (pending Q5) | UI clears status, prompts |
| 6 | Integration: API pointed at closed port → 503, no data | Stop Anvil → error + Retry; restart → Retry shows fresh result |
| Contract | `forge test` revert cases | – |

## 7. Risks

1. **Float/rounding errors break checks 1–2.** Mitigation: BigInt everywhere, status decided before rounding, golden table as oracle, Q1/Q2 resolved in TD7.
2. **Anvil restart wipes contracts / changes addresses.** Mitigation: idempotent deploy script from Anvil's default account (deterministic nonces → stable addresses); integration tests deploy their own fixtures.
3. **Accepting AI-generated code or numbers unchecked (grade risk).** Mitigation: every AI suggestion gets a row in the T11 log (hand calc + test + `cast` output); no merge without a passing test.
