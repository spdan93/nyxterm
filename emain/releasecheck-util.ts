// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export const ReleaseRepo = "spdan93/nyxterm";
export const ReleasesPageUrl = `https://github.com/${ReleaseRepo}/releases/latest`;
export const LatestReleaseApiUrl = `https://api.github.com/repos/${ReleaseRepo}/releases/latest`;
export const LinuxInstallCmd = `curl -fsSL https://raw.githubusercontent.com/${ReleaseRepo}/main/install.sh | sh`;

type ParsedVersion = { nums: number[]; pre: string };

function parseVersion(version: string): ParsedVersion {
    if (version == null) {
        return null;
    }
    const m = version.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
    if (m == null) {
        return null;
    }
    return { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? "" };
}

// Returns true when "latest" is a strictly newer semver than "current". A release without a
// prerelease suffix is newer than the same version with one (0.2.0 > 0.2.0-beta.1).
export function isNewerVersion(latest: string, current: string): boolean {
    const a = parseVersion(latest);
    const b = parseVersion(current);
    if (a == null || b == null) {
        return false;
    }
    for (let i = 0; i < 3; i++) {
        if (a.nums[i] != b.nums[i]) {
            return a.nums[i] > b.nums[i];
        }
    }
    if (a.pre == b.pre) {
        return false;
    }
    if (a.pre == "") {
        return true;
    }
    if (b.pre == "") {
        return false;
    }
    return a.pre.localeCompare(b.pre, undefined, { numeric: true }) > 0;
}

export function getUpgradeCommand(platform: string): string {
    if (platform == "darwin") {
        // without "brew update" first, brew may still see the old cask version from the tap
        return "brew update && brew upgrade --cask nyxterm";
    }
    if (platform == "win32") {
        return "scoop update; scoop update nyxterm";
    }
    return LinuxInstallCmd;
}
