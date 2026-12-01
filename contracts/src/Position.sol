// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title Teaching borrowing position (Subject 2 · Borrowing risk dashboard)
/// @notice Stores one fixed position for the dashboard to read. Holds no funds.
/// @dev Units (see docs/PLAN.md §2):
///      - quantity:         whole collateral tokens, must be > 0
///      - debtCents:        debt in US cents, may be 0 ("No debt")
///      - thresholdPercent: liquidation threshold in percent, 1..100
///      The scenario price is NOT on-chain: the API applies it.
contract Position {
    uint256 private immutable quantity;
    uint256 private immutable debtCents;
    uint8 private immutable thresholdPercent;

    constructor(uint256 _quantity, uint256 _debtCents, uint256 _thresholdPercent) {
        require(_quantity > 0, "Empty collateral");
        require(_thresholdPercent >= 1 && _thresholdPercent <= 100, "Invalid threshold");
        quantity = _quantity;
        debtCents = _debtCents;
        thresholdPercent = uint8(_thresholdPercent);
    }

    /// @notice Returns the three stored fields, read together at one block.
    /// @return Collateral quantity (whole tokens), debt (US cents), threshold (percent).
    function position() external view returns (uint256, uint256, uint8) {
        return (quantity, debtCents, thresholdPercent);
    }
}
