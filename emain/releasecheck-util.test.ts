// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { getUpgradeCommand, isNewerVersion } from "./releasecheck-util";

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
