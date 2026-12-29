// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { formatDecimal, t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as React from "react";
import { PlainButton } from "./office-parts";
import {
    countTokens,
    EngineLabels,
    formatCost,
    formatDuration,
    formatTokens,
    getAgentTitle,
    getTotalUsage,
} from "./office-util";

type ReportList = { title: string; items: string[]; ordered?: boolean };

function getLists(report: OfficeReport): ReportList[] {
    return [
        { title: t("What was done"), items: report.done },
        { title: t("How to try it"), items: report.try, ordered: true },
        { title: t("Decisions the team made"), items: report.decisions },
        { title: t("Left out or needs attention"), items: report.open },
    ].filter((list) => list.items?.length > 0);
}

// What the office measured by itself, so it cost nothing and no agent can get it wrong.
function getFacts(run: OfficeRun): [string, string][] {
    const usage = getTotalUsage(run);
    const lastTest = run.tests?.at(-1);
    const checks = run.reviews?.at(-1)?.checks ?? [];
    const met = checks.filter((check) => check.result === "met").length;
    const files = run.diffstat
        ?.trim()
        .split("\n")
        .at(-1)
        ?.match(/(\d+) files? changed/)?.[1];
    const tests =
        lastTest == null
            ? t("Not run")
            : `${t(lastTest.passed ? "Passed" : "Failed")} (${formatDecimal(lastTest.durationms / 1000, 1)} s)`;
    const facts: [string, string][] = [
        [t("Tests"), tests],
        [t("Files changed"), files ?? "0"],
        [t("Rounds"), String(run.attempt)],
        [t("Time"), formatDuration(run.activems)],
        [t("Cost"), `${formatCost(usage)}, ${formatTokens(countTokens(usage))} tokens`],
        [
            t("Who took part"),
            run.team
                .filter((agent) => countTokens(agent.usage) > 0)
                .map((agent) => `${agent.name} (${getAgentTitle(agent)})`)
                .join(", "),
        ],
        [
            t("Changed program"),
            run.team
                .filter((agent) => agent.switchedfrom && agent.switchedfrom !== agent.engine)
                .map((agent) => `${agent.name}: ${EngineLabels[agent.switchedfrom]} → ${EngineLabels[agent.engine]}`)
                .join(", "),
        ],
        [t("Branch"), run.branch],
        [
            t("Repositories"),
            (run.repos ?? [])
                .filter((repo) => !isBlank(repo.commit))
                .map((repo) => repo.path)
                .join(", "),
        ],
    ];
    if (checks.length > 0) {
        facts.splice(1, 0, [t("Criteria met"), t("{0} of {1}", met, checks.length)]);
    }
    return facts.filter(([, value]) => value !== "");
}

function makeReportText(run: OfficeRun): string {
    const lists = getLists(run.report).map(({ title, items, ordered }) => {
        const lines = items.map((item, idx) => `${ordered ? `${idx + 1}.` : "-"} ${item}`);
        return `## ${title}\n\n${lines.join("\n")}`;
    });
    const facts = getFacts(run).map(([label, value]) => `- ${label}: ${value}`);
    return [`# ${run.goal}`, run.report.summary, ...lists, `## ${t("Numbers")}\n\n${facts.join("\n")}`].join("\n\n");
}

const ReportLists = ({ lists, compact }: { lists: ReportList[]; compact?: boolean }) => (
    <>
        {lists.map(({ title, items, ordered }) => {
            const List = ordered ? "ol" : "ul";
            return (
                <div key={title} className="flex flex-col gap-1">
                    <h4 className={cn("font-medium", compact && "text-xs text-muted")}>{title}</h4>
                    <List className={cn("flex flex-col gap-1 pl-5", ordered ? "list-decimal" : "list-disc")}>
                        {items.map((item, idx) => (
                            <li key={idx}>{item}</li>
                        ))}
                    </List>
                </div>
            );
        })}
    </>
);

// What the user needs to decide about the delivery. The rest is in the full report.
export const ReportSummary = ({ report }: { report: OfficeReport }) => (
    <ReportLists lists={getLists({ ...report, try: null, decisions: null })} compact />
);

export const Report = ({ run }: { run: OfficeRun }) => (
    <section
        className="flex flex-col gap-3 rounded border border-border p-3 text-secondary"
        aria-label={t("Final report")}
    >
        <div className="flex items-center gap-2">
            <h3 className="flex-1 text-base font-medium text-primary">{t("Final report")}</h3>
            <button
                className={cn(PlainButton, "py-0.5 text-xs")}
                onClick={() => navigator.clipboard.writeText(makeReportText(run))}
            >
                {t("Copy")}
            </button>
        </div>
        <p className="whitespace-pre-wrap text-primary">{run.report.summary}</p>
        <ReportLists lists={getLists(run.report)} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 text-xs">
            {getFacts(run).map(([label, value]) => (
                <React.Fragment key={label}>
                    <dt className="text-muted">{label}</dt>
                    <dd className="break-words">{value}</dd>
                </React.Fragment>
            ))}
        </dl>
    </section>
);
