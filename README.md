# Borrowing risk dashboard

Prompt Engineering final project (TD7–TD10), Subject 2.

A borrower enters a hypothetical collateral price. The dashboard shows:

- the adjusted collateral value;
- the health factor;
- the liquidation boundary price;
- a status: "Below threshold", "At boundary", "Above threshold" or "No debt".

The position is read from our own contract on a local Anvil node (chain ID 31337), and every result shows the block it was read at.

See [docs/PLAN.md](docs/PLAN.md) for the plan, units and API design.

## Repository layout

| Path | Contents |
|---|---|
| `contracts/` | Foundry project: `src/Position.sol`, tests in `test/`, deploy script in `script/` (T4) |
| `backend/` | Node.js 24 HTTP API using viem (T5–T8) |
| `frontend/` | React + Vite page (T9–T10) |
| `docs/` | Plan, diagrams, evidence log |
| `prompts/` | Prompts sent to the AI and the raw responses |

## Prerequisites

- Node.js 24 LTS with npm
- Foundry (`forge`, `anvil`, `cast`), installed with `foundryup`. On Windows, run `foundryup` from Git Bash or WSL.

## Install

```bash
git clone --recurse-submodules <repo-url>
# If you already cloned without submodules:
git submodule update --init --recursive
```

## Test

```bash
cd contracts && forge test    # contract tests: reverts and stored fields
cd backend && npm test        # API and calculation tests (node --test)
```

## Run

> Work in progress. The commands below will be added as the tasks are done.

1. Start the local chain: `anvil --chain-id 31337 --state .anvil/state.json`
2. Deploy positions A, B and C (T4).
3. Copy `backend/.env.example` to `backend/.env` and fill in the addresses.
4. Start the API (T7) and the frontend (T9).
