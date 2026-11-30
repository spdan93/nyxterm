// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { formatBlameLine, formatCommitAge, formatHistoryMenuLabel, getBlameCommitForLine } from "./preview-git-util";

const Now = 1_800_000_000_000;

describe("formatCommitAge", () => {
    it("uses the largest whole unit", () => {
        expect(formatCommitAge(Now / 1000 - 30, Now)).toBe("just now");
        expect(formatCommitAge(Now / 1000 - 3600 * 5, Now)).toBe("5 hours ago");
        expect(formatCommitAge(Now / 1000 - 86400, Now)).toBe("1 day ago");
        expect(formatCommitAge(Now / 1000 - 86400 * 400, Now)).toBe("1 year ago");
    });
});

describe("blame helpers", () => {
    const blame: GitBlameRtnData = {
        isrepo: true,
        commits: [{ hash: "abcdef1234", author: "Ana", ts: Now / 1000 - 86400 * 3, subject: "Fix login" }],
        linecommits: [0, -1],
    };

    it("maps lines to commits", () => {
        expect(getBlameCommitForLine(blame, 1)?.author).toBe("Ana");
        expect(getBlameCommitForLine(blame, 2)).toBeNull();
        expect(getBlameCommitForLine(blame, 3)).toBeNull();
    });

    it("formats the inline text and history labels", () => {
        expect(formatBlameLine(blame.commits[0], Now)).toBe("Ana, 3 days ago • Fix login");
        expect(formatBlameLine(null, Now)).toBe("You • Uncommitted changes");
        expect(formatHistoryMenuLabel(blame.commits[0], Now)).toBe("abcdef1  Fix login  (Ana, 3 days ago)");
    });
});
