// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { getEntriesSince, parseChangelog } from "./whatsnew-util";

const Changelog = `# Changelog

Each \`## [version]\` section becomes the notes of the GitHub release for that tag.

## [0.2.1] - 2026-12-07

- New thing.

## [0.2.0] - 2026-12-04

- Templates.
- Autonomy.

## [0.1.8] - 2026-12-03

Intro line.

- Processes.
`;

describe("parseChangelog", () => {
    it("splits sections with version, date and body", () => {
        const entries = parseChangelog(Changelog);
        expect(entries.map((e) => e.version)).toEqual(["0.2.1", "0.2.0", "0.1.8"]);
        expect(entries[1]).toEqual({ version: "0.2.0", date: "2026-12-04", body: "- Templates.\n- Autonomy." });
        expect(entries[2].body).toBe("Intro line.\n\n- Processes.");
    });

    it("handles CRLF and a missing date", () => {
        const entries = parseChangelog("## [1.0.0]\r\n\r\n- a\r\n");
        expect(entries).toEqual([{ version: "1.0.0", date: "", body: "- a" }]);
    });
});

describe("getEntriesSince", () => {
    const entries = parseChangelog(Changelog);

    it("returns every version after the last seen one, up to the running one", () => {
        expect(getEntriesSince(entries, "0.1.8", "0.2.1").map((e) => e.version)).toEqual(["0.2.1", "0.2.0"]);
        expect(getEntriesSince(entries, "0.1.8", "0.2.0").map((e) => e.version)).toEqual(["0.2.0"]);
    });

    it("returns nothing when the version did not go up", () => {
        expect(getEntriesSince(entries, "0.2.1", "0.2.1")).toEqual([]);
        expect(getEntriesSince(entries, "0.2.1", "0.2.0")).toEqual([]);
    });

    it("shows only the running version without a record", () => {
        expect(getEntriesSince(entries, null, "0.2.1").map((e) => e.version)).toEqual(["0.2.1"]);
        expect(getEntriesSince(entries, null, "9.9.9")).toEqual([]);
    });
});
