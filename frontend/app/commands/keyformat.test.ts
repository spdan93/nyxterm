// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { formatKeyDesc, scoreMatch } from "./keyformat";

describe("formatKeyDesc", () => {
    it("formats for macOS with symbols", () => {
        expect(formatKeyDesc("Cmd:Shift:p", "mac")).toBe("⇧⌘P");
        expect(formatKeyDesc("Ctrl:Shift:ArrowUp", "mac")).toBe("⌃⇧↑");
        expect(formatKeyDesc("Ctrl:Shift:c{Digit1}", "mac")).toBe("⌃⇧1");
    });
    it("maps Cmd to Alt on Windows and Linux", () => {
        expect(formatKeyDesc("Cmd:t", "windows")).toBe("Alt+T");
        expect(formatKeyDesc("Cmd:Shift:p", "linux")).toBe("Alt+Shift+P");
        expect(formatKeyDesc("Ctrl:Shift:v", "windows")).toBe("Ctrl+Shift+V");
    });
});

describe("scoreMatch", () => {
    it("ranks prefix and substring matches above scattered ones", () => {
        const a = scoreMatch("split", { label: "Split right" });
        const b = scoreMatch("split", { label: "Show special tips" });
        expect(a).toBeGreaterThan(b);
    });
    it("matches subsequences and falls back to detail", () => {
        expect(scoreMatch("ntb", { label: "New tab" })).toBeGreaterThan(0);
        expect(scoreMatch("youcraft", { label: "index.ts", detail: "~/Developer/youcraft/src" })).toBeGreaterThan(0);
        expect(scoreMatch("zzz", { label: "New tab" })).toBe(-1);
    });
});
