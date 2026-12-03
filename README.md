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
| `docs/` | Plan, diagrams and evidence (see the table below) |
| `prompts/` | The prompts P1–P3 sent to the AI, their raw responses, and our review of each |

| Document | Used in the report section |
|---|---|
| [docs/PLAN.md](docs/PLAN.md), [prompts/P1_*](prompts/) | Project plan |
| [docs/DIAGRAMS.md](docs/DIAGRAMS.md) and `docs/diagrams/*.png` | Workflows |
| [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md), [docs/API_CHECKS.md](docs/API_CHECKS.md) | Implementation |
| [prompts/](prompts/), [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Prompts and security |
| [docs/VERIFICATION.md](docs/VERIFICATION.md), [docs/GOLDEN_TABLE.md](docs/GOLDEN_TABLE.md), [docs/UI_CHECKS.md](docs/UI_CHECKS.md), [docs/ISSUES_LOG.md](docs/ISSUES_LOG.md) | Product verification |

## Prerequisites

- Node.js 24 LTS with npm
- Foundry (`forge`, `anvil`, `cast`), installed with `foundryup`. On Windows, run `foundryup` from Git Bash or WSL.

## Install

From git:

```bash
git clone --recurse-submodules <repo-url>
# If you already cloned without submodules:
git submodule update --init --recursive
```

From the submission `code.zip`: installed dependencies are left out, so reinstall Foundry's test library once. The version is pinned in `contracts/foundry.lock`.

```bash
cd contracts && forge install foundry-rs/forge-std@v1.17.0 --no-git
```

## Package the submission

Run this from the repository root, once the report is final:

```bash
node scripts/package.mjs <GroupName> path/to/report.pdf
# → submission/<GroupName>.zip = <GroupName>/<GroupName>_Report.pdf + <GroupName>/code.zip
```

`code.zip` contains only the files git tracks, so no `.env`, `node_modules`, build output or Anvil state can end up in it. The script refuses to run if any of them would.

## Test

```bash
cd contracts && forge test                # 9 tests: reverts and stored fields
cd backend && npm install && npm test     # 45 tests (node --test)
cd backend && npm run typecheck           # TypeScript check (no build step: Node 24 strips types)
cd frontend && npm install && npm run build && npm run lint
```

You don't need Anvil running for these commands. The integration test starts its own node.

| Test file | What it covers | Needs |
|---|---|---|
| `contracts/test/Position.t.sol` | Constructor reverts and the stored fields; fuzz test | Foundry |
| `backend/test/risk.test.ts` | Calculation and rounding, from [docs/GOLDEN_TABLE.md](docs/GOLDEN_TABLE.md), plus price parsing | nothing |
| `backend/test/app.test.ts` | HTTP routes, acceptance checks 1–6, error codes 400/404/409/503 (with a fake node) | nothing |
| `backend/test/integration.anvil.test.ts` | End to end on a real node: golden rows, check 4 across new blocks, check 6 (node stopped, then retry) | Foundry; starts its own Anvil on port **8555** and deploys its own contracts. Skipped if Foundry is not installed |
| `backend/test/server-log.test.ts` | Security: the startup log never prints an RPC API key, and node errors never leak the RPC URL ([docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md)) | nothing |

## Run

1. **Start the local chain** from the repository root, in its own terminal, and leave it open:
   ```bash
   anvil --chain-id 31337 --state .anvil/state.json --state-interval 2
   ```
   `--state` saves the chain to `.anvil/state.json` and reloads it on the next start, so deployed contracts survive a restart.

2. **Deploy positions A, B and C.** Do this once, or again after deleting `.anvil/`. Run it from `contracts/`:
   ```bash
   forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast \
     --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
   ```
   The script refuses any chain other than 31337 and writes the three addresses to `backend/.env`. Expected addresses and the deployment evidence are in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md).

3. **Check one read:**
   ```bash
   cast call 0x5FbDB2315678afecb367f032d93F642f64180aa3 "position()(uint256,uint256,uint8)" --rpc-url http://127.0.0.1:8545
   # Expected output: 2, 120000, 80
   ```

4. **Start the API.** Run this in `backend/`, after `npm install`. It reads `backend/.env`:
   ```bash
   npm start                 # API on http://127.0.0.1:3001
   curl "http://127.0.0.1:3001/api/position?id=A"
   curl "http://127.0.0.1:3001/api/scenario?id=A&price=749.99&block=3"
   ```
   The routes, error codes and observed results are in [docs/API_CHECKS.md](docs/API_CHECKS.md).

   > **Windows:** stopping `npm start` can leave `node` running on port 3001. If a restart fails with `EADDRINUSE`, run
   > `Get-NetTCPConnection -LocalPort 3001 -State Listen | % { Stop-Process -Id $_.OwningProcess }`.

5. **Start the frontend** in `frontend/`, in a third terminal:
   ```bash
   npm install
   npm run dev               # open http://127.0.0.1:5173
   ```
   Pick a position, then enter hypothetical prices. Vite forwards `/api` to the backend on :3001. Browser checks and screenshots are in [docs/UI_CHECKS.md](docs/UI_CHECKS.md).

**Quick start: three terminals**

| Terminal | Folder | Command |
|---|---|---|
| 1 | repository root | `anvil --chain-id 31337 --state .anvil/state.json --state-interval 2` |
| 2 | `backend/` | `npm start` |
| 3 | `frontend/` | `npm run dev` |
