// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { findLigatureRanges } from "./termligatures";

describe("findLigatureRanges", () => {
    it("prefers the longest sequence and reports end-exclusive ranges", () => {
        expect(findLigatureRanges("a === b")).toEqual([[2, 5]]);
        expect(findLigatureRanges("x => y != z")).toEqual([
            [2, 4],
            [7, 9],
        ]);
    });

    it("ignores plain text", () => {
        expect(findLigatureRanges("hello world")).toEqual([]);
        expect(findLigatureRanges("")).toEqual([]);
    });
});
