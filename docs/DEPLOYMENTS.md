# Deployments (evidence for the report: Implementation section)

## Local Anvil: chain ID 31337

- Date: 2026-12-01
- Tools: Foundry 1.10.1, solc 0.8.24, optimizer enabled with 200 runs
- Deployer: Anvil's development account (0), `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`. It signed with `--unlocked`, so no private key is stored anywhere.
- Command, run from `contracts/`:
  `forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`

| Position | Constructor (quantity, debtCents, threshold %) | Address | Deployment tx hash | Block | Status |
|---|---|---|---|---|---|
| A | (2, 120000, 80) | `0x5FbDB2315678afecb367f032d93F642f64180aa3` | `0xa20367b30903d3ebbe4fe2a251167eb7e5567ee96e483fd447953cfc816464ba` | 1 | 0x1 (success) |
| B | (7, 280000, 80) | `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512` | `0x3973947118f481dbf1d8d0f9e40437beb1c4d4741537e3ddc750f1406ccf1099` | 2 | 0x1 (success) |
| C | (2, 0, 80) | `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` | `0x970c665d94388e8072f75bc3edd5bcdc475da94420553da83ecad040f8ef6992` | 3 | 0x1 (success) |

### Read-back check with `cast call <address> "position()(uint256,uint256,uint8)"`

| Position | Expected | Observed | Result |
|---|---|---|---|
| A | 2, 120000, 80 | 2, 120000, 80 | PASS |
| B | 7, 280000, 80 | 7, 280000, 80 | PASS |
| C | 2, 0, 80 | 2, 0, 80 | PASS |

### State persistence

We stopped Anvil and restarted it with `--state .anvil/state.json`. After the restart the chain was still at block 3, and position A still returned (2, 120000, 80). PASS.

**Note.** On a fresh Anvil without a saved state, the deploy script gives the same three addresses. The deployer's nonces are always 0, 1 and 2, and the address of a new contract depends only on the deployer's address and its nonce. The transaction hashes can change if the gas settings change.
