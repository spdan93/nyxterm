// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";

vi.mock("monaco-editor", () => ({ editor: { setTheme: () => {} } }));
vi.mock("@/app/store/global", () => ({ getSettingsKeyAtom: () => null }));

import { defaultTermThemeFor, resolveAppTheme } from "./apptheme";

describe("resolveAppTheme", () => {
    it("defaults to dark and follows the system when asked", () => {
        expect(resolveAppTheme(undefined, true)).toBe("dark");
        expect(resolveAppTheme("light", false)).toBe("light");
        expect(resolveAppTheme("system", true)).toBe("light");
        expect(resolveAppTheme("system", false)).toBe("dark");
    });

    it("picks the matching Nodyx terminal theme", () => {
        expect(defaultTermThemeFor("light")).toBe("nodyx-light");
        expect(defaultTermThemeFor("dark")).toBe("nodyx-dark");
    });
});
