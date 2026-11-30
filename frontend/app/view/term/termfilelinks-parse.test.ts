// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { parseTermFileRefs, resolveTermFilePath } from "./termfilelinks-parse";

describe("parseTermFileRefs", () => {
    it("finds paths with line and column", () => {
        const text = "src/app/main.ts:42:7 - error TS2322";
        expect(parseTermFileRefs(text)).toEqual([{ start: 0, end: 20, path: "src/app/main.ts", line: 42, col: 7 }]);
    });

    it("finds compiler style (line,col), go and python style refs", () => {
        expect(parseTermFileRefs("foo.tsx(10,3): error")[0]).toMatchObject({ path: "foo.tsx", line: 10, col: 3 });
        expect(parseTermFileRefs("\t./pkg/x/y.go:88 +0x1d")[0]).toMatchObject({ path: "./pkg/x/y.go", line: 88 });
        expect(parseTermFileRefs('  File "/usr/lib/a.py", line 3')[0]).toMatchObject({ path: "/usr/lib/a.py" });
    });

    it("needs a directory or a line number", () => {
        expect(parseTermFileRefs("see e.g. v1.2 and README.md")).toEqual([]);
        expect(parseTermFileRefs("README.md:3")[0]).toMatchObject({ path: "README.md", line: 3 });
        expect(parseTermFileRefs("edited docs/README.md")[0]).toMatchObject({ path: "docs/README.md", start: 7 });
    });

    it("ignores urls", () => {
        expect(parseTermFileRefs("open https://example.com/a/b.js now")).toEqual([]);
    });
});

describe("resolveTermFilePath", () => {
    it("joins relative paths with the cwd", () => {
        expect(resolveTermFilePath("src/a.ts", "/home/d/proj")).toBe("/home/d/proj/src/a.ts");
        expect(resolveTermFilePath("./src/a.ts", "/home/d/proj/")).toBe("/home/d/proj/src/a.ts");
        expect(resolveTermFilePath("../other/b.ts", "/home/d/proj")).toBe("/home/d/other/b.ts");
        expect(resolveTermFilePath("/abs/c.ts", "/home/d/proj")).toBe("/abs/c.ts");
        expect(resolveTermFilePath("~/d.ts", "/x")).toBe("~/d.ts");
    });
});
