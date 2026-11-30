// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import {
    baseName,
    entriesToNodes,
    groupSearchMatches,
    joinPath,
    relativePath,
    splitSearchLine,
} from "./projectexplorer-util";

describe("projectexplorer-util", () => {
    it("joins paths without doubling separators", () => {
        expect(joinPath("/home/dan", "src")).toBe("/home/dan/src");
        expect(joinPath("/", "etc")).toBe("/etc");
    });

    it("computes base names", () => {
        expect(baseName("/home/dan/my project/")).toBe("my project");
        expect(baseName("~")).toBe("~");
        expect(baseName("/")).toBe("/");
    });

    it("sorts directories first, naturally, and hides .git", () => {
        const nodes = entriesToNodes("/p", [
            { path: "/p/file10.ts", name: "file10.ts" },
            { path: "/p/.git", name: ".git", isdir: true },
            { path: "/p/file2.ts", name: "file2.ts" },
            { path: "/p/src", name: "src", isdir: true },
            { path: "/p/..", name: ".." },
            { path: "/p/ação.md", name: "ação.md" },
        ]);
        expect(nodes.map((n) => n.label)).toEqual(["src", "ação.md", "file2.ts", "file10.ts"]);
        expect(nodes[0].isDirectory).toBe(true);
        expect(nodes[0].parentId).toBe("/p");
    });

    it("builds relative paths only inside the root", () => {
        expect(relativePath("/p", "/p/src/a b.ts")).toBe("src/a b.ts");
        expect(relativePath("/p/", "/p/x")).toBe("x");
        expect(relativePath("/p", "/px/y")).toBe("/px/y");
    });
});

describe("project search helpers", () => {
    const m = (path: string, line: number, text: string, col: number, len: number): SearchTextMatch => ({
        path,
        line,
        text,
        col,
        len,
    });

    it("groups matches by file keeping order", () => {
        const groups = groupSearchMatches([m("a.ts", 1, "x", 0, 1), m("b.ts", 3, "x", 0, 1), m("a.ts", 9, "x", 0, 1)]);
        expect(groups.map((g) => [g.path, g.matches.map((mm) => mm.line)])).toEqual([
            ["a.ts", [1, 9]],
            ["b.ts", [3]],
        ]);
    });

    it("splits the line around the hit using rune columns", () => {
        expect(splitSearchLine(m("a.ts", 1, "    const ação = login();", 17, 5))).toEqual({
            before: "const ação = ",
            hit: "login",
            after: "();",
        });
    });
});
