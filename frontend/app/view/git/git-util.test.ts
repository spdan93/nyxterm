// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import {
    filterGitBranches,
    GitTouchedWindowMs,
    groupGitFiles,
    isGitTouchRecent,
    isValidNewBranchName,
    makeGitDecorations,
    splitPath,
    updateGitTouches,
} from "./git-util";

const Files: GitFileStatus[] = [
    { path: "src/app.ts", index: ".", worktree: "M" },
    { path: "src/new.ts", index: "A", worktree: "." },
    { path: "both.ts", index: "M", worktree: "M" },
    { path: "renamed.ts", origpath: "old.ts", index: "R", worktree: "." },
    { path: "gone.ts", index: ".", worktree: "D" },
    { path: "conflict.ts", index: "U", worktree: "U", conflict: true },
    { path: "notes/", index: ".", worktree: "?" },
];

describe("git-util", () => {
    it("groups files like VS Code source control", () => {
        const groups = groupGitFiles(Files);
        expect(groups.map((g) => g.key)).toEqual(["conflicts", "staged", "changes", "untracked"]);
        const byKey = Object.fromEntries(groups.map((g) => [g.key, g.entries.map((e) => `${e.badge} ${e.path}`)]));
        expect(byKey.staged).toEqual(["M both.ts", "R renamed.ts", "A src/new.ts"]);
        expect(byKey.changes).toEqual(["M both.ts", "D gone.ts", "M src/app.ts"]);
        expect(byKey.untracked).toEqual(["U notes/"]);
        expect(byKey.conflicts).toEqual(["! conflict.ts"]);
        expect(groupGitFiles([])).toEqual([]);
    });

    it("decorates files and their parent folders", () => {
        const deco = makeGitDecorations("~/proj", Files);
        expect(deco.get("~/proj/src/app.ts")).toBe("M");
        expect(deco.get("~/proj/src/new.ts")).toBe("A");
        expect(deco.get("~/proj/src")).toBe("•");
        expect(deco.get("~/proj/notes")).toBe("U");
        expect(deco.get("~/proj/conflict.ts")).toBe("!");
        expect(deco.get("~/proj/both.ts")).toBe("M");
        expect(deco.has("~/proj")).toBe(false);
    });

    it("splits paths", () => {
        expect(splitPath("a/b/c.ts")).toEqual({ name: "c.ts", dir: "a/b" });
        expect(splitPath("c.ts")).toEqual({ name: "c.ts", dir: "" });
        expect(splitPath("notes/")).toEqual({ name: "notes", dir: "" });
    });
});

describe("updateGitTouches", () => {
    const file = (path: string, mtime: number) => ({ path, index: ".", worktree: "M", mtime }) as GitFileStatus;

    it("records mtimes without touching on the first poll", () => {
        const touches = updateGitTouches({}, [file("a.ts", 100)], 1000, true);
        expect(touches["a.ts"]).toEqual({ mtime: 100, touchedAt: 0 });
        expect(isGitTouchRecent(touches["a.ts"], 1000)).toBe(false);
    });

    it("marks files whose mtime changed or that just appeared", () => {
        const first = updateGitTouches({}, [file("a.ts", 100), file("b.ts", 100)], 1000, true);
        const second = updateGitTouches(first, [file("a.ts", 200), file("b.ts", 100), file("c.ts", 50)], 2000, false);
        expect(second["a.ts"].touchedAt).toBe(2000);
        expect(second["b.ts"].touchedAt).toBe(0);
        expect(second["c.ts"].touchedAt).toBe(2000);
        expect(isGitTouchRecent(second["a.ts"], 2000 + GitTouchedWindowMs - 1)).toBe(true);
        expect(isGitTouchRecent(second["a.ts"], 2000 + GitTouchedWindowMs)).toBe(false);
    });

    it("keeps the touch time while the file stays unchanged and drops files that left the list", () => {
        const first = updateGitTouches({}, [file("a.ts", 100)], 1000, true);
        const second = updateGitTouches(first, [file("a.ts", 200)], 2000, false);
        const third = updateGitTouches(second, [file("a.ts", 200)], 3000, false);
        expect(third["a.ts"].touchedAt).toBe(2000);
        expect(updateGitTouches(third, [], 4000, false)).toEqual({});
    });
});

describe("filterGitBranches", () => {
    const branches: GitBranchInfo[] = [
        { name: "main", committs: 100 },
        { name: "feature/a", committs: 300, current: true },
        { name: "fix-b", committs: 200 },
        { name: "origin/main", remote: true, committs: 100 },
        { name: "origin/HEAD", remote: true },
        { name: "origin/release", remote: true, committs: 400 },
    ];

    it("puts current first, then locals by recency, then remote-only branches", () => {
        expect(filterGitBranches(branches, "").map((b) => b.name)).toEqual([
            "feature/a",
            "fix-b",
            "main",
            "origin/release",
        ]);
    });

    it("filters case-insensitively", () => {
        expect(filterGitBranches(branches, "FI").map((b) => b.name)).toEqual(["fix-b"]);
    });
});

describe("isValidNewBranchName", () => {
    it("accepts normal names", () => {
        expect(isValidNewBranchName("feature/login-v2")).toBe(true);
    });

    it("rejects names git would refuse", () => {
        for (const name of ["", "-x", "a b", "a..b", "x.lock", "a:b", "a/", "x~1", "a@{b"]) {
            expect(isValidNewBranchName(name)).toBe(false);
        }
    });
});
