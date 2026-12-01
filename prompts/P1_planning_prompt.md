# P1 — Planning prompt (draft v1)

> Technique: structured prompt (instruction / context / data / output format) + task decomposition.
> Fill in the [BRACKETS] before sending. Do not ask for code at this stage.

---

## Instruction
You are helping a student team plan a small DeFi web application. Produce a **project plan only — no code**.
Before planning, list any assumption you make and any question whose answer would change the plan.
If a requirement below is ambiguous, say so instead of guessing.

## Context
- Course: Prompt Engineering final project (TD7–TD10). The grade rewards a working prototype *and* evidence that we checked AI output against calculations and blockchain results.
- Team: 3 students — Andréa, Hugo and Jérémie.
- Time: 4 sessions × 90 minutes in class. Deadline: end of the week.
- Required architecture: web interface → HTTP API → local EVM node (Anvil, chain ID 31337) → our own smart contract. No LLM is called at runtime.
- Proposed stack (challenge it if needed): Solidity 0.8.24 compiled and deployed with Remix (or Foundry), Node.js 24 + TypeScript, viem 2 for contract reads, React + Vite for the frontend, `node --test` for automated tests.

## Data — the feature (Subject 2 · Borrowing risk dashboard)
User story: *As a borrower, I want to change the hypothetical price of my collateral so I can see when my loan reaches its liquidation boundary.*

Recovery story: *As a borrower whose position has zero debt, I want the dashboard to say "No debt" instead of showing a meaningless health factor.*

Contract (teaching position, we deploy it):
- Stores collateral quantity (> 0), debt (may be 0) and liquidation threshold (1–100 %). Deployment reverts otherwise.
- `position()` returns (quantity, debt, thresholdPercent).

API calculation (price = user's scenario price, not on-chain):
- adjustedValue = quantity × price × thresholdPercent / 100
- healthFactor = adjustedValue / debt (only if debt > 0)
- boundaryPrice = debt / (quantity × thresholdPercent / 100)
- Status is decided **before rounding**, with integers: compare quantity × priceCents × thresholdPercent with debtCents × 100 → "Below threshold" / "At boundary" / "Above threshold".

Acceptance checks (Given / When / Then):
1. Given 2 tokens, $1,200 debt, 80 % threshold — when price = $750.00 then "At boundary"; when $749.99 then "Below threshold"; both health factors display 1.00.
2. Given 7 tokens, $2,800 debt, 80 % — when price = $500.00 then "At boundary".
3. Given debt = $0 — show "No debt", leave health factor and boundary price blank, no division.
4. When comparing two scenario prices — quantity, debt, threshold, chain ID and source block stay identical; only the price changes.
5. When price ≤ $0 — ask for a positive price and clear the previous status.
6. When the node is unreachable — show a read error and a retry action (no stale result).

## Output format
Answer with these sections, using tables where indicated, in at most ~1,000 words:
1. **Goal and scope** — one-sentence goal; in-scope / out-of-scope list.
2. **Assumptions and open questions** — including the units we should store on-chain (e.g. debt in cents vs. wei-style decimals) and how the API returns them in JSON.
3. **Task breakdown** (table) — task, depends on, estimated time, how we will know it is done.
4. **Responsibilities** (table) — one owner per task, balanced across the 3 members.
5. **Milestones** (table) — mapped to TD7, TD8, TD9, TD10, each with a verifiable deliverable.
6. **Test plan** — map each acceptance check above to an automated test or a manual check.
7. **Risks** — top 3 risks with a mitigation each.
