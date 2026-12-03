// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import {
    getScoopAppDir,
    getTagFromReleaseUrl,
    getTerminalUpgradeCommand,
    getUpgradeCommand,
    isNewerVersion,
    isNewInstall,
    isRateLimitResponse,
    makeFriendlyCheckError,
    makeScoopUpdateScript,
    parsePlistVersion,
} from "./releasecheck-util";

describe("isNewerVersion", () => {
    it("compares major, minor and patch numerically", () => {
        expect(isNewerVersion("v0.2.0", "0.1.0")).toBe(true);
        expect(isNewerVersion("v0.1.10", "0.1.9")).toBe(true);
        expect(isNewerVersion("v1.0.0", "0.9.9")).toBe(true);
        expect(isNewerVersion("v0.1.0", "0.1.0")).toBe(false);
        expect(isNewerVersion("v0.1.0", "0.2.0")).toBe(false);
    });

    it("treats a final release as newer than its prerelease", () => {
        expect(isNewerVersion("v0.2.0", "0.2.0-beta.1")).toBe(true);
        expect(isNewerVersion("v0.2.0-beta.1", "0.2.0")).toBe(false);
        expect(isNewerVersion("v0.2.0-beta.10", "0.2.0-beta.2")).toBe(true);
    });

    it("ignores tags that are not versions", () => {
        expect(isNewerVersion("nightly", "0.1.0")).toBe(false);
        expect(isNewerVersion(null, "0.1.0")).toBe(false);
    });
});

describe("getUpgradeCommand", () => {
    it("uses the package manager of each platform", () => {
        expect(getUpgradeCommand("darwin")).toContain("brew");
        expect(getUpgradeCommand("win32")).toContain("scoop");
        expect(getUpgradeCommand("linux")).toContain("install.sh");
    });
});

describe("getTagFromReleaseUrl", () => {
    it("reads the tag from the redirected releases page", () => {
        expect(getTagFromReleaseUrl("https://github.com/spdan93/nyxterm/releases/tag/v0.1.5")).toBe("v0.1.5");
        expect(getTagFromReleaseUrl("https://github.com/spdan93/nyxterm/releases/tag/v0.2.0-beta.1?x=1")).toBe(
            "v0.2.0-beta.1"
        );
    });

    it("returns null when there was no redirect to a tag", () => {
        expect(getTagFromReleaseUrl("https://github.com/spdan93/nyxterm/releases/latest")).toBe(null);
        expect(getTagFromReleaseUrl("https://github.com/spdan93/nyxterm/releases/tag/")).toBe(null);
        expect(getTagFromReleaseUrl(null)).toBe(null);
    });
});

describe("rate limit handling", () => {
    it("detects GitHub rate limit responses", () => {
        expect(isRateLimitResponse(403, "0")).toBe(true);
        expect(isRateLimitResponse(429, null)).toBe(true);
        expect(isRateLimitResponse(403, "12")).toBe(false);
        expect(isRateLimitResponse(500, "0")).toBe(false);
    });

    it("never shows the raw status for a rate limit", () => {
        expect(makeFriendlyCheckError(403, true)).not.toContain("403");
        expect(makeFriendlyCheckError(502, false)).toContain("502");
    });
});

describe("install detection", () => {
    it("reads the version from Info.plist", () => {
        const plist = `<dict>\n\t<key>CFBundleShortVersionString</key>\n\t<string>0.1.6</string>\n</dict>`;
        expect(parsePlistVersion(plist)).toBe("0.1.6");
        expect(parsePlistVersion("<dict></dict>")).toBe(null);
    });

    it("uses the installed version when known", () => {
        const start = { version: "0.1.5", stamp: "1" };
        expect(isNewInstall(start, { version: "0.1.6", stamp: "2" }, "0.1.5")).toBe(true);
        expect(isNewInstall(start, { version: "0.1.5", stamp: "2" }, "0.1.5")).toBe(false);
        expect(isNewInstall(start, { version: "0.1.4", stamp: "2" }, "0.1.5")).toBe(false);
    });

    it("falls back to a replaced file without a version", () => {
        const start = { version: null, stamp: "1" };
        expect(isNewInstall(start, { version: null, stamp: "1" }, "0.1.5")).toBe(false);
        expect(isNewInstall(start, { version: null, stamp: "2" }, "0.1.5")).toBe(true);
        expect(isNewInstall(null, { version: null, stamp: "2" }, "0.1.5")).toBe(false);
        expect(isNewInstall(start, null, "0.1.5")).toBe(false);
    });
});

describe("in-app update", () => {
    it("adds brew's locations to PATH on macOS", () => {
        expect(getTerminalUpgradeCommand("darwin")).toContain("/opt/homebrew/bin");
        expect(getTerminalUpgradeCommand("darwin")).toContain("brew upgrade --cask nyxterm");
        expect(getTerminalUpgradeCommand("linux")).toBe(getUpgradeCommand("linux"));
    });

    it("finds the scoop app folder from the running exe", () => {
        expect(getScoopAppDir("C:\\Users\\dev\\scoop\\apps\\nyxterm\\0.1.6\\NyxTerm.exe")).toBe(
            "C:\\Users\\dev\\scoop\\apps\\nyxterm"
        );
        expect(getScoopAppDir("C:\\Users\\dev\\scoop\\apps\\nyxterm\\current\\NyxTerm.exe")).toBe(
            "C:\\Users\\dev\\scoop\\apps\\nyxterm"
        );
        expect(getScoopAppDir("C:\\Program Files\\NyxTerm\\NyxTerm.exe")).toBe(null);
    });

    it("quotes paths in the scoop script", () => {
        const script = makeScoopUpdateScript("C:\\Users\\o'neil\\scoop\\apps\\nyxterm", "NyxTerm.exe");
        expect(script).toContain("'C:\\Users\\o''neil\\scoop\\apps\\nyxterm\\current\\NyxTerm.exe'");
        expect(script).toContain("scoop update nyxterm");
    });
});
