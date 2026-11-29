// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { groupGitFiles, makeGitDecorations, splitPath } from "./git-util";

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
