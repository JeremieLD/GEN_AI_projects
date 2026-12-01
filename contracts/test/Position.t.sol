// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Position} from "../src/Position.sol";

contract PositionTest is Test {
    // --- Classroom positions (docs/PLAN.md §2, A3) ---

    function test_PositionA_ReturnsStoredFields() public {
        Position p = new Position(2, 120_000, 80);
        (uint256 q, uint256 d, uint8 t) = p.position();
        assertEq(q, 2);
        assertEq(d, 120_000);
        assertEq(t, 80);
    }

    function test_PositionB_ReturnsStoredFields() public {
        Position p = new Position(7, 280_000, 80);
        (uint256 q, uint256 d, uint8 t) = p.position();
        assertEq(q, 7);
        assertEq(d, 280_000);
        assertEq(t, 80);
    }

    /// Recovery scenario: a zero-debt position must deploy (the API shows "No debt").
    function test_PositionC_ZeroDebtDeploys() public {
        Position p = new Position(2, 0, 80);
        (, uint256 d,) = p.position();
        assertEq(d, 0);
    }

    // --- Domain boundaries: valid edges ---

    function test_ThresholdEdges_1And100_Deploy() public {
        (,, uint8 low) = new Position(1, 1, 1).position();
        (,, uint8 high) = new Position(1, 1, 100).position();
        assertEq(low, 1);
        assertEq(high, 100);
    }

    // --- Domain boundaries: invalid inputs revert ---

    function test_RevertWhen_QuantityIsZero() public {
        vm.expectRevert(bytes("Empty collateral"));
        new Position(0, 120_000, 80);
    }

    function test_RevertWhen_ThresholdIsZero() public {
        vm.expectRevert(bytes("Invalid threshold"));
        new Position(2, 120_000, 0);
    }

    function test_RevertWhen_ThresholdIs101() public {
        vm.expectRevert(bytes("Invalid threshold"));
        new Position(2, 120_000, 101);
    }

    /// A threshold above 255 must revert with the message, not be silently
    /// truncated by the uint8 cast (e.g. 336 would otherwise become 80).
    function test_RevertWhen_ThresholdWouldOverflowUint8() public {
        vm.expectRevert(bytes("Invalid threshold"));
        new Position(2, 120_000, 336);
    }

    // --- Fuzz: any valid input is stored unchanged ---

    function testFuzz_ValidInputsRoundTrip(uint256 q, uint256 d, uint256 t) public {
        q = bound(q, 1, type(uint128).max);
        t = bound(t, 1, 100);
        (uint256 rq, uint256 rd, uint8 rt) = new Position(q, d, t).position();
        assertEq(rq, q);
        assertEq(rd, d);
        assertEq(rt, t);
    }
}
