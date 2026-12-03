// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export const ReleaseRepo = "spdan93/nyxterm";
export const ReleasesPageUrl = `https://github.com/${ReleaseRepo}/releases/latest`;
export const LatestReleaseApiUrl = `https://api.github.com/repos/${ReleaseRepo}/releases/latest`;
export const ReleaseTagUrlPrefix = `https://github.com/${ReleaseRepo}/releases/tag/`;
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

// github.com/<repo>/releases/latest redirects to .../releases/tag/<tag>, so the latest tag can be read
// from the redirect target without calling the API.
export function getTagFromReleaseUrl(url: string): string {
    if (url == null || !url.startsWith(ReleaseTagUrlPrefix)) {
        return null;
    }
    const tag = decodeURIComponent(url.substring(ReleaseTagUrlPrefix.length).split(/[?#/]/)[0]);
    return tag == "" ? null : tag;
}

export function isRateLimitResponse(status: number, remaining: string): boolean {
    return status == 429 || (status == 403 && remaining == "0");
}

export function makeFriendlyCheckError(status: number, rateLimited: boolean): string {
    if (rateLimited) {
        return "GitHub is limiting update checks from your network right now. Please try again in a few minutes.";
    }
    if (status != null) {
        return `GitHub didn't answer the update check (error ${status}). Please try again in a few minutes.`;
    }
    return "Couldn't reach GitHub to check for updates. Check your internet connection and try again.";
}

export type InstallMarker = { version: string; stamp: string };

export function parsePlistVersion(plist: string): string {
    const m = (plist ?? "").match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
    return m == null ? null : m[1].trim();
}

// macOS tells us the installed version (Info.plist); Linux only tells us that the installed files changed.
export function isNewInstall(startMarker: InstallMarker, curMarker: InstallMarker, runningVersion: string): boolean {
    if (curMarker == null) {
        return false;
    }
    if (curMarker.version != null) {
        return isNewerVersion(curMarker.version, runningVersion);
    }
    return startMarker != null && curMarker.stamp != startMarker.stamp;
}

export const InAppUpdateTerminal = "terminal";
export const InAppUpdateQuit = "quit";

// Apps opened from Finder get a minimal PATH, so brew's usual locations are added before calling it.
export function getTerminalUpgradeCommand(platform: string): string {
    if (platform == "darwin") {
        return `export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"; ${getUpgradeCommand(platform)}`;
    }
    return getUpgradeCommand(platform);
}

// scoop keeps each version in <scoop>\apps\nyxterm\<version> and points "current" at the active one
export function getScoopAppDir(execPath: string): string {
    const m = (execPath ?? "").match(/^(.*[\\/]apps[\\/]nyxterm)[\\/][^\\/]+[\\/][^\\/]+$/i);
    return m == null ? null : m[1];
}

function quotePwsh(s: string): string {
    return `'${s.replace(/'/g, "''")}'`;
}

// Runs in its own PowerShell window after NyxTerm quits: scoop refuses to replace files of a running app.
export function makeScoopUpdateScript(appDir: string, exeName: string): string {
    const dir = quotePwsh(appDir);
    const exe = quotePwsh(`${appDir}\\current\\${exeName}`);
    return [
        `$host.UI.RawUI.WindowTitle = 'Updating NyxTerm'`,
        `Write-Host 'Waiting for NyxTerm to close...'`,
        `$deadline = (Get-Date).AddSeconds(60)`,
        `while ((Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith(${dir}, 'OrdinalIgnoreCase') }) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 500 }`,
        `scoop update`,
        `scoop update nyxterm`,
        `$ok = $?`,
        `Start-Process ${exe}`,
        `if (-not $ok) { Read-Host 'The update failed. Press Enter to close' }`,
    ].join("\n");
}
