// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IDaan {
    function createCampaign(string calldata, string calldata, string calldata, string calldata, uint64, string[] calldata, uint256[] calldata) external returns (uint256);
    function requestRelease(uint256) external;
}

/// @dev Test helper: a campaign creator that refuses to receive ETH (no receive/fallback).
contract RevertingCreator {
    function create(address d, uint64 deadline, uint256 goal) external returns (uint256) {
        string[] memory t = new string[](2); t[0] = "first half"; t[1] = "second half";
        uint256[] memory a = new uint256[](2); a[0] = goal / 2; a[1] = goal - goal / 2;
        return IDaan(d).createCampaign("Griefing campaign", "", "Test", "", deadline, t, a);
    }
    function request(address d, uint256 id) external { IDaan(d).requestRelease(id); }
}
