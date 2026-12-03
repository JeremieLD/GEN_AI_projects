// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {Position} from "../src/Position.sol";

/// @notice Deploys the three classroom positions (docs/PLAN.md §2, A3) on local Anvil
///         and writes their addresses to backend/.env.
/// @dev Run from contracts/ (see README):
///      forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast \
///        --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
///      --unlocked lets Anvil sign with its own dev account: no private key in the repo.
contract Deploy is Script {
    uint256 internal constant ANVIL_CHAIN_ID = 31337;

    function run() external {
        require(block.chainid == ANVIL_CHAIN_ID, "Deploy script is for local Anvil (31337) only");

        vm.startBroadcast();
        Position a = new Position(2, 120_000, 80); // A: 2 tokens, $1,200, 80 %
        Position b = new Position(7, 280_000, 80); // B: 7 tokens, $2,800, 80 %
        Position c = new Position(2, 0, 80);       // C: 2 tokens, no debt, 80 %
        vm.stopBroadcast();

        console.log("POSITION_A", address(a));
        console.log("POSITION_B", address(b));
        console.log("POSITION_C", address(c));

        string memory env = string.concat(
            "RPC_URL=http://127.0.0.1:8545\n",
            "CHAIN_ID=31337\n",
            "POSITION_A=", vm.toString(address(a)), "\n",
            "POSITION_B=", vm.toString(address(b)), "\n",
            "POSITION_C=", vm.toString(address(c)), "\n"
        );
        vm.writeFile("../backend/.env", env);
        console.log("Wrote ../backend/.env");
    }
}
