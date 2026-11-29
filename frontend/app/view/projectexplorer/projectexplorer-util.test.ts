// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { baseName, entriesToNodes, joinPath, relativePath } from "./projectexplorer-util";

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
