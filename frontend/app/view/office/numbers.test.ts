// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { getRounds, makeCsv, summarize } from "./numbers";

const makeUsage = (outputtokens: number, costusd: number) => ({
    inputtokens: 0,
    cachedtokens: 0,
    outputtokens,
    costusd,
});
const makeStep = (stage: string, round: number, ms: number, tokens = 0): OfficeStep => ({
    stage,
    round,
    ms,
    ...makeUsage(tokens, tokens / 100),
});
const makeRecord = (changes: Partial<OfficeRecord>): OfficeRecord => ({
    ...makeUsage(10, 1),
    runid: "1",
    dir: "/project",
    goal: "Add a sum",
    officename: "Software",
    delivered: true,
    createdts: 0,
    endedts: 0,
    ms: 60000,
    rounds: 1,
    ...changes,
});

describe("numbers of the goals", () => {
    it("put the stages of a round together, with why it came", () => {
        const steps = [
            makeStep("planning", 1, 5000, 10),
            makeStep("planapproval", 1, 2000),
            makeStep("building", 1, 9000, 50),
            makeStep("queued", 2, 10),
            makeStep("building", 2, 4000, 20),
        ];
        const reworks: OfficeRework[] = [
            { kind: "plan", stage: "planapproval" },
            { kind: "tests", stage: "testing", text: "npm test" },
        ];
        const [first, second] = getRounds(steps, reworks);
        expect(first.rework).toBeUndefined();
        expect(first.phases.map(({ key, ms }) => [key, ms])).toEqual([
            ["Team and plan", 7000],
            ["The work", 9000],
        ]);
        expect(second.rework.text).toBe("npm test");
        expect(second.phases.map(({ usage }) => usage.outputtokens)).toEqual([20]);
        expect(getRounds(null, null)).toEqual([]);
    });

    it("sum up a project", () => {
        const tests = { kind: "tests", stage: "testing" };
        const summary = summarize([
            makeRecord({}),
            makeRecord({ rounds: 3, costusd: 5, reworks: [tests, tests] }),
            makeRecord({ costusd: 100 }),
            makeRecord({ delivered: false, costusd: 900, reworks: [{ kind: "user", stage: "delivery" }] }),
        ]);
        expect(summary).toMatchObject({ delivered: 3, cancelled: 1, firstRound: 2, costusd: 5, rounds: 1 });
        expect(summary.reworks).toEqual([
            ["tests", 2],
            ["user", 1],
        ]);
    });

    it("don't run anything in a spreadsheet", () => {
        const [, line] = makeCsv([makeRecord({ goal: '=HYPERLINK("x")' })]).split("\n");
        expect(line).toContain(`"'=HYPERLINK(""x"")"`);
    });
});
