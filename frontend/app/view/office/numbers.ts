// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// What the numbers of the goals say, without anything of the screen.

export const Phases: { key: string; stages: string[] }[] = [
    {
        key: "Team and plan",
        stages: ["queued", "preparing", "baseline", "choosing", "teamapproval", "planning", "planapproval"],
    },
    { key: "Specialists", stages: ["advising"] },
    { key: "The work", stages: ["hiring", "building", "merging"] },
    { key: "Tests and checks", stages: ["testing"] },
    { key: "Review", stages: ["reviewing", "blocked"] },
    { key: "Report and delivery", stages: ["reporting", "delivery"] },
    { key: "After the delivery", stages: ["done", "cancelled"] },
];

export type PhaseSum = { key: string; ms: number; usage: OfficeUsage };
export type RoundSum = { round: number; rework: OfficeRework; phases: PhaseSum[] };

function sumUsage(items: OfficeUsage[]): OfficeUsage {
    const total: OfficeUsage = { inputtokens: 0, cachedtokens: 0, outputtokens: 0, costusd: 0, noprice: false };
    for (const item of items) {
        total.inputtokens += item.inputtokens;
        total.cachedtokens += item.cachedtokens;
        total.outputtokens += item.outputtokens;
        total.costusd += item.costusd;
        total.noprice ||= item.noprice ?? false;
    }
    return total;
}

// Another plan isn't another round of work, as in the server.
export function getRounds(steps: OfficeStep[], reworks: OfficeRework[]): RoundSum[] {
    const reasons = (reworks ?? []).filter((rework) => rework.kind !== "plan");
    const rounds = [...new Set((steps ?? []).map((step) => step.round))].sort((a, b) => a - b);
    return rounds.map((round) => ({
        round,
        rework: reasons[round - 2],
        phases: Phases.map(({ key, stages }) => {
            const own = steps.filter((step) => step.round === round && stages.includes(step.stage));
            return { key, ms: own.reduce((sum, step) => sum + step.ms, 0), usage: sumUsage(own) };
        }).filter(({ ms, usage }) => ms >= 1000 || usage.inputtokens + usage.cachedtokens + usage.outputtokens > 0),
    }));
}

export type NumbersSummary = {
    delivered: number;
    cancelled: number;
    firstRound: number; // delivered without a correction
    ms: number; // the middle one, because one very long goal would say nothing about the others
    costusd: number;
    rounds: number;
    reworks: [string, number][]; // by kind, the most frequent first
};

function getMiddle(values: number[]): number {
    if (values.length === 0) {
        return 0;
    }
    const sorted = [...values].sort((a, b) => a - b);
    const half = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

export function summarize(records: OfficeRecord[]): NumbersSummary {
    const delivered = records.filter((record) => record.delivered);
    const kinds = new Map<string, number>();
    for (const rework of records.flatMap((record) => record.reworks ?? [])) {
        kinds.set(rework.kind, (kinds.get(rework.kind) ?? 0) + 1);
    }
    return {
        delivered: delivered.length,
        cancelled: records.length - delivered.length,
        firstRound: delivered.filter((record) => record.rounds === 1).length,
        ms: getMiddle(delivered.map((record) => record.ms)),
        costusd: getMiddle(delivered.map((record) => record.costusd)),
        rounds: getMiddle(delivered.map((record) => record.rounds)),
        reworks: [...kinds].sort((a, b) => b[1] - a[1]),
    };
}

// A cell that starts like a formula would run in a spreadsheet, and the text of a goal can come from an issue.
function makeCell(value: string | number): string {
    if (typeof value === "number") {
        return String(value);
    }
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${text.replaceAll('"', '""')}"`;
}

const CsvColumns: [string, (record: OfficeRecord) => string | number][] = [
    ["ended", (record) => new Date(record.endedts).toISOString()],
    ["goal", (record) => record.goal],
    ["office", (record) => record.officename],
    ["path", (record) => record.path ?? ""],
    ["result", (record) => (record.delivered ? "delivered" : "cancelled")],
    ["minutes", (record) => Math.round(record.ms / 6000) / 10],
    ["rounds", (record) => record.rounds],
    ["cost_usd", (record) => Math.round(record.costusd * 10000) / 10000],
    ["tokens_new", (record) => record.inputtokens],
    ["tokens_cached", (record) => record.cachedtokens],
    ["tokens_written", (record) => record.outputtokens],
    ["criteria_met", (record) => record.criteriamet ?? 0],
    ["criteria", (record) => record.criteria ?? 0],
    ["blocks", (record) => record.blocks ?? 0],
    ["reworks", (record) => (record.reworks ?? []).map((rework) => rework.kind).join(" ")],
    [
        "models",
        (record) => (record.agents ?? []).map((agent) => `${agent.name}: ${agent.model || agent.engine}`).join(", "),
    ],
];

export function makeCsv(records: OfficeRecord[]): string {
    const lines = records.map((record) => CsvColumns.map(([, get]) => makeCell(get(record))).join(","));
    return [CsvColumns.map(([name]) => name).join(","), ...lines].join("\n") + "\n";
}
