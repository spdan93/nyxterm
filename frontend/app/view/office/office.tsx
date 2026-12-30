// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { SubBlock } from "@/app/block/block";
import { formatDecimal, languageAtom, t, tMessage } from "@/app/i18n/i18n";
import { staticTabActiveAtom } from "@/app/store/tabactive";
import { cn, fireAndForget, HiddenPaneClass, isBlank, makeIconClass } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { CheckResults, getLastChecks } from "./office-checks";
import { Delivered, NewerBase, PlanCommands } from "./office-delivery";
import { Lobby } from "./office-lobby";
import type { ChatTab, OfficeTab, OfficeViewModel } from "./office-model";
import { StepTable } from "./office-numbers";
import {
    AccentButton,
    ActivePicker,
    Field,
    FindModels,
    InputClass,
    LimitInput,
    ModelPicker,
    PlainButton,
    Portrait,
} from "./office-parts";
import { RunPlanLimit } from "./office-plan";
import { DocChanges, Proposals } from "./office-project";
import { Report, ReportSummary } from "./office-report";
import { Room } from "./office-room";
import {
    canResume,
    countTokens,
    countWorking,
    EngineLabels,
    formatCost,
    formatDuration,
    formatMemory,
    formatTokens,
    formatWhen,
    getAgentLook,
    getAgentPose,
    getAgentTitle,
    getFreedoms,
    getHeadline,
    getHire,
    getLead,
    getMainAgent,
    getMember,
    getModelLabel,
    getMonitorInfo,
    getNewAgents,
    getOtherPath,
    getRequestAction,
    getSpeakerName,
    getStageStep,
    getStatusLabel,
    getStoppedTurn,
    getTeamNotes,
    getToolInput,
    getTotalUsage,
    getTurn,
    isAnswering,
    isBusy,
    isFinished,
    isPlanLimit,
    joinNames,
    MomentLabels,
    StageSteps,
    type TeamNote,
} from "./office-util";
import { drawMonitor, MonitorHeight, MonitorWidth } from "./officescreens";

const StopButton =
    "rounded bg-error/80 hover:bg-error transition-colors cursor-pointer px-3 py-1.5 text-sm font-medium text-white";
const Tabs: { key: OfficeTab; label: string }[] = [
    { key: "room", label: "Office" },
    { key: "terminals", label: "Terminals" },
    { key: "work", label: "Work" },
];

const Meter = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [open, setOpen] = jotai.useAtom(model.meterOpenAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const [limit, setLimit] = React.useState<number>(null);
    const usage = getTotalUsage(run);
    const memory = run.team.reduce((sum, agent) => sum + (agent.memorybytes ?? 0), 0);
    const share = run.costlimit > 0 ? usage.costusd / run.costlimit : 0;
    return (
        <div className="shrink-0 border-b border-border bg-black/20 text-xs text-secondary">
            <button
                className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-left hover:bg-hover"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                <span className={cn("text-primary", share >= 0.8 && "text-warning")}>
                    {run.costlimit > 0
                        ? t("{0} of {1}", formatCost(usage), formatDecimal(run.costlimit, 2))
                        : formatCost(usage)}
                </span>
                <span>{formatTokens(countTokens(usage))} tokens</span>
                <span>{formatDuration(run.activems)}</span>
                <span>{formatMemory(memory)}</span>
                <span title={t("Agents working now, and how many can work at the same time")}>
                    {t("{0} of {1} working", countWorking(run), run.maxactive)}
                </span>
                {run.limits?.map((item) => (
                    <span key={item.engine + item.window} className={cn(item.usedpct >= 80 && "text-warning")}>
                        {EngineLabels[item.engine]} {item.window} {Math.round(item.usedpct)}%
                    </span>
                ))}
                <i className={cn(makeIconClass(open ? "chevron-up" : "chevron-down", true), "ml-auto")} />
            </button>
            {open && (
                <div className="flex flex-col gap-2 px-3 pb-3">
                    <table className="w-full text-left">
                        <thead className="text-muted">
                            <tr>
                                <th className="font-normal">{t("Agent")}</th>
                                <th className="font-normal">{t("Cost")}</th>
                                <th className="font-normal">{t("New")}</th>
                                <th className="font-normal">{t("From cache")}</th>
                                <th className="font-normal">{t("Written")}</th>
                                <th className="font-normal">{t("Memory")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {run.team.map((agent) => (
                                <tr key={agent.id}>
                                    <td>{agent.name}</td>
                                    <td>{formatCost(agent.usage)}</td>
                                    <td>{formatTokens(agent.usage?.inputtokens ?? 0)}</td>
                                    <td>{formatTokens(agent.usage?.cachedtokens ?? 0)}</td>
                                    <td>{formatTokens(agent.usage?.outputtokens ?? 0)}</td>
                                    <td>{formatMemory(agent.memorybytes)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <StepTable steps={run.steps} reworks={run.reworks} />
                    <div className="text-muted">
                        {t(
                            "The cost is what the API would charge. On a plan you don't pay it; the plan percentages are what counts."
                        )}
                        {usage.noprice &&
                            ` ${t("Some tokens come from a model without a known price, so they aren't in it.")}`}
                    </div>
                    {!isFinished(run) && (
                        <label className="flex items-center gap-2">
                            <span className="shrink-0">{t("Agents working at the same time")}</span>
                            <ActivePicker
                                value={run.maxactive}
                                onChange={(maxactive) => model.act("setlimit", { maxactive })}
                            />
                        </label>
                    )}
                    {!isFinished(run) && <RunPlanLimit model={model} run={run} />}
                    {!isFinished(run) && (
                        <form
                            className="flex items-center gap-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                model.act("setlimit", { costlimit: limit }, () => setLimit(null));
                            }}
                        >
                            <span className="shrink-0">{t("Cost limit in US$ (optional)")}</span>
                            <div className="w-24">
                                <LimitInput value={limit ?? run.costlimit ?? 0} onChange={setLimit} />
                            </div>
                            <button className={cn(PlainButton, "py-1 text-xs")} disabled={busy || limit == null}>
                                {t("Save")}
                            </button>
                        </form>
                    )}
                </div>
            )}
        </div>
    );
};

// Everyone at a glance, below the room.
const TeamStrip = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [selected, setSelected] = jotai.useAtom(model.selectedAtom);
    return (
        <div className="grid max-h-[40%] shrink-0 grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1.5 overflow-y-auto border-t border-border p-2">
            {run.team.map((agent) => (
                <button
                    key={agent.id}
                    className={cn(
                        "flex min-w-0 cursor-pointer items-center gap-2 rounded border p-1.5 text-left text-xs",
                        selected === agent.id ? "border-accent bg-hoverbg" : "border-border hover:bg-hover"
                    )}
                    aria-pressed={selected === agent.id}
                    onClick={() => setSelected(agent.id)}
                    onDoubleClick={() => model.openTerminal(agent.id)}
                >
                    <Portrait look={getAgentLook(agent)} className="h-8 w-8" />
                    <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{agent.name}</span>
                        <span className="truncate text-secondary">{getStatusLabel(run, agent)}</span>
                        <span className="truncate text-muted">
                            {countTokens(agent.usage) === 0
                                ? t("Not used yet")
                                : `${formatCost(agent.usage)}, ${formatTokens(countTokens(agent.usage))}`}
                        </span>
                    </span>
                </button>
            ))}
        </div>
    );
};

const MonitorFrameMs = 250;

const AgentMonitor = ({ run, agent, visible }: { run: OfficeRun; agent: OfficeAgent; visible: boolean }) => {
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const frameRef = React.useRef(0);
    const tabActive = jotai.useAtomValue(staticTabActiveAtom);
    const shown = visible && tabActive;
    const language = jotai.useAtomValue(languageAtom);
    React.useEffect(() => {
        if (!shown) {
            return;
        }
        const info = getMonitorInfo(run, agent);
        const draw = () => {
            // React removes the canvas a moment before it stops the timer
            if (canvasRef.current != null) {
                drawMonitor(canvasRef.current, info, frameRef.current);
            }
        };
        draw();
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        // the numbers of a dashboard only change with the run
        if (info.pose !== "working" || info.kind === "dash" || still) {
            return;
        }
        const timer = setInterval(() => {
            frameRef.current += 2;
            draw();
        }, MonitorFrameMs);
        return () => clearInterval(timer);
    }, [run, agent, shown, language]);
    return (
        <canvas
            ref={canvasRef}
            width={MonitorWidth}
            height={MonitorHeight}
            className="aspect-[640/380] w-full shrink-0 rounded border border-border"
            role="img"
            aria-label={t("The screen of {0}", agent.name)}
        />
    );
};

const AgentTerminals = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const selected = jotai.useAtomValue(model.selectedAtom);
    const current = run.team.find((agent) => agent.id === selected);
    return (
        <div className="flex h-full flex-col">
            <div className="flex shrink-0 flex-wrap gap-1 border-b border-border p-1">
                {run.team.map((agent) => (
                    <button
                        key={agent.id}
                        className={cn(
                            "cursor-pointer rounded px-2 py-1 text-xs",
                            selected === agent.id ? "bg-hoverbg text-primary" : "text-secondary hover:bg-hover"
                        )}
                        onClick={() => model.openTerminal(agent.id)}
                    >
                        {agent.name} · {getStatusLabel(run, agent)}
                    </button>
                ))}
            </div>
            <div className="relative min-h-0 flex-1">
                {run.team
                    .filter((agent) => !isBlank(agent.blockid))
                    .map((agent) => (
                        <div
                            key={agent.blockid}
                            className={cn("absolute inset-0 flex flex-col", agent.id !== selected && HiddenPaneClass)}
                        >
                            <SubBlock nodeModel={model.getChildNodeModel(agent.id, agent.blockid)} />
                        </div>
                    ))}
                {isBlank(current?.blockid) && (
                    <div className="p-4 text-sm text-muted">
                        {t("{0} hasn't started yet. The terminal opens on their first task.", current?.name)}
                    </div>
                )}
            </div>
        </div>
    );
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-medium">{title}</h3>
        {children}
    </section>
);

// The hooks of the user that took part, so that a slow one or one that keeps objecting is easy to find.
const UserHooks = ({ run }: { run: OfficeRun }) => {
    if (!run.hooks?.length) {
        return null;
    }
    const hooks = run.hooks.toSorted((a, b) => b.blocks - a.blocks || b.ms - a.ms);
    return (
        <Section title={t("Your own hooks in this goal")}>
            <ul className="flex flex-col gap-1 text-xs">
                {hooks.map((hook) => (
                    <li key={hook.command}>
                        <code className="font-mono break-all">{hook.command}</code>
                        <div className="text-muted">
                            {[
                                hook.runs > 0 &&
                                    t("ran {0} times, {1} s each", hook.runs, (hook.ms / hook.runs / 1000).toFixed(1)),
                                hook.blocks > 0 && t("objected {0} times", hook.blocks),
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </div>
                    </li>
                ))}
            </ul>
        </Section>
    );
};

function getDiffLineClass(line: string): string {
    if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ")) {
        return "text-primary font-bold";
    }
    if (line.startsWith("+")) {
        return "text-[#76c266]";
    }
    if (line.startsWith("-")) {
        return "text-[#cc685c]";
    }
    return line.startsWith("@@") ? "text-accent-300" : "text-secondary";
}

const Opinions = ({ run }: { run: OfficeRun }) => {
    const opinions = (run.opinions ?? []).filter((opinion) => opinion.verdict !== "nothing");
    if (opinions.length === 0) {
        return null;
    }
    return (
        <Section title={t("From the specialists")}>
            {opinions.map((opinion, idx) => (
                <div key={idx} className="flex flex-col gap-1 text-secondary">
                    <div>
                        <span className="font-medium text-primary">{getSpeakerName(run, opinion.agentid)}</span>{" "}
                        <span className={cn("text-xs", opinion.verdict === "block" ? "text-warning" : "text-muted")}>
                            {t(MomentLabels[opinion.moment])}
                            {opinion.verdict === "block" &&
                                `, ${t(opinion.overruled ? "objection set aside" : "objects")}`}
                        </span>
                        <div className="whitespace-pre-wrap">{opinion.summary}</div>
                    </div>
                    {opinion.issues?.length > 0 && (
                        <ul className="list-disc pl-5">
                            {opinion.issues.map((issue, i) => (
                                <li key={i}>{issue}</li>
                            ))}
                        </ul>
                    )}
                    {!isBlank(opinion.document) && (
                        <div className="flex flex-col gap-1 rounded bg-black/30 p-2">
                            <div className="max-h-80 overflow-y-auto whitespace-pre-wrap">{opinion.document}</div>
                            <button
                                className={cn(PlainButton, "self-start py-0.5 text-xs")}
                                onClick={() => navigator.clipboard.writeText(opinion.document)}
                            >
                                {t("Copy")}
                            </button>
                        </div>
                    )}
                    {opinion.notes?.length > 0 && (
                        <details>
                            <summary className="cursor-pointer text-xs text-muted">{t("Notes to the team")}</summary>
                            <ul className="list-disc pl-5 text-xs">
                                {opinion.notes.map((note, i) => (
                                    <li key={i}>{note}</li>
                                ))}
                            </ul>
                        </details>
                    )}
                </div>
            ))}
        </Section>
    );
};

const CheckMarks: Record<string, { icon: string; color: string; label: string }> = {
    met: { icon: "fa-check", color: "text-[#76c266]", label: "Met" },
    notmet: { icon: "fa-xmark", color: "text-error", label: "Not met" },
    unsure: { icon: "fa-question", color: "text-warning", label: "Couldn't be checked" },
};

const CheckList = ({ run, checks }: { run: OfficeRun; checks: OfficeCheck[] }) => (
    <ul className="flex flex-col gap-1">
        {checks.map((check) => {
            const mark = CheckMarks[check.result];
            return (
                <li key={check.criterion} className="flex gap-2">
                    <i
                        role="img"
                        aria-label={t(mark.label)}
                        title={t(mark.label)}
                        className={cn("fa-solid mt-1 w-3 shrink-0 text-center text-xs", mark.icon, mark.color)}
                    />
                    <span className="flex min-w-0 flex-col">
                        {run.plan?.criteria?.[check.criterion - 1]}
                        <span className="text-xs text-muted">{check.evidence}</span>
                    </span>
                </li>
            );
        })}
    </ul>
);

const FindingLabels: Record<string, string> = {
    secret: "Looks like a password or key",
    testdeleted: "Test files deleted",
    testskipped: "Tests skipped or run alone",
    automation: "Runs on its own or instructs other agents",
    dependency: "Dependency files changed",
    bigfile: "Large files",
    document: "Documents that only you change",
};
const SeriousFindings = ["secret", "document", "testdeleted", "testskipped"];

const Findings = ({ run }: { run: OfficeRun }) => {
    if (!run.findings?.length) {
        return null;
    }
    return (
        <div className="flex flex-col gap-1">
            <div className="text-xs text-muted">
                {t("Worth a look before you approve. Found by the office, without using tokens:")}
            </div>
            <ul className="flex flex-col gap-1">
                {run.findings.map((finding) => (
                    <li key={finding.kind} className="flex gap-2">
                        <i
                            className={cn(
                                "fa-solid fa-triangle-exclamation mt-1 w-3 shrink-0 text-center text-xs",
                                SeriousFindings.includes(finding.kind) ? "text-warning" : "text-muted"
                            )}
                        />
                        <span className="flex min-w-0 flex-col">
                            {t(FindingLabels[finding.kind])}
                            <span className="font-mono text-xs break-all text-muted">
                                {finding.files.join(", ")}
                                {finding.more > 0 && ` ${t("and {0} more", finding.more)}`}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

const PlanTasks = ({ run }: { run: OfficeRun }) => (
    <ol className="list-decimal pl-5 text-secondary">
        {run.plan.tasks.map((task, idx) => (
            <li key={idx}>{task}</li>
        ))}
    </ol>
);

const PlanCriteria = ({ run }: { run: OfficeRun }) => (
    <ul className="list-disc pl-5 text-secondary">
        {run.plan.criteria.map((item, idx) => (
            <li key={idx}>
                {item}
                {run.plan.proofs
                    ?.filter((proof) => proof.criterion === idx + 1)
                    .map((proof) => (
                        <code key={proof.command} className="flex text-xs break-all text-muted">
                            {proof.command}
                        </code>
                    ))}
            </li>
        ))}
    </ul>
);

const PlanChanges = ({ run }: { run: OfficeRun }) => {
    if (!run.planchanges?.length) {
        return null;
    }
    return (
        <div className="flex flex-col gap-1">
            <div className="text-xs text-muted">{t("Changes to the plan along the way")}</div>
            <ul className="flex flex-col gap-1">
                {run.planchanges.map((item, idx) => (
                    <li key={idx} className="flex gap-2">
                        <i
                            className="fa-solid fa-shuffle mt-1 w-3 shrink-0 text-center text-xs text-warning"
                            aria-hidden
                        />
                        <span className="flex min-w-0 flex-col">
                            {item.change}
                            <span className="text-xs text-muted">
                                {item.reason}{" "}
                                {item.byuser
                                    ? t("You approved it.")
                                    : t("{0} decided, as you allowed.", getSpeakerName(run, item.agentid))}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

const Verdict = ({ run }: { run: OfficeRun }) => {
    const review = run.reviews?.at(-1);
    const checks = review?.checks ?? [];
    const met = checks.filter((check) => check.result === "met").length;
    const test = run.tests?.at(-1);
    const others = getLastChecks(run);
    const passed = others.filter((check) => check.passed).length;
    const wasTested = test != null && test.attempt > 0;
    const changes = run.planchanges?.length ?? 0;
    const rows = [
        checks.length > 0
            ? { ok: met === checks.length, text: t("{0} of {1} criteria met", met, checks.length) }
            : { ok: false, text: t("Nobody checked the criteria") },
        wasTested
            ? { ok: test.passed, text: t(test.passed ? "The tests pass" : "The tests fail") }
            : { ok: false, text: t("No test ran") },
        others.length > 0 && {
            ok: passed === others.length,
            text: t("{0} of {1} other checks pass", passed, others.length),
        },
        changes > 0
            ? { ok: false, text: t(changes === 1 ? "1 change to the plan" : "{0} changes to the plan", changes) }
            : { ok: true, text: t("No change to the plan") },
        run.asitis && { ok: false, text: t("You accepted it with open problems") },
    ].filter(Boolean);
    return (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label={t("The result at a glance")}>
            {rows.map((row) => (
                <li key={row.text} className="flex items-center gap-1.5">
                    <i
                        className={cn(
                            "fa-solid",
                            row.ok ? "fa-check text-[#76c266]" : "fa-triangle-exclamation text-warning"
                        )}
                        aria-hidden
                    />
                    {row.text}
                </li>
            ))}
        </ul>
    );
};

// Who does each task. What isn't in a part stays with the tech lead.
const PartList = ({ run }: { run: OfficeRun }) => {
    const parts = (run.parts ?? []).filter((part) => part.state !== "declined");
    if (parts.length === 0) {
        return null;
    }
    const lead = getLead(run);
    const manager = getMember(run, run.plan.coordinator);
    const taken = parts.flatMap((part) => part.tasks);
    const rest = run.plan.tasks.map((_, idx) => idx + 1).filter((number) => !taken.includes(number));
    const rows = [
        { agent: lead, tasks: rest },
        ...parts.map((part) => ({ agent: getMember(run, part.agentid), tasks: part.tasks })),
    ];
    return (
        <div className="flex flex-col gap-1">
            <div className="text-xs text-muted">{t("Who does what, at the same time")}</div>
            <ul className="flex flex-col gap-1">
                {rows.map(({ agent, tasks }) => (
                    <li key={agent.id} className="flex items-center gap-2">
                        <Portrait look={getAgentLook(agent)} className="h-6 w-6" />
                        <span className="min-w-0 flex-1">
                            {agent.name}: {t(tasks.length === 1 ? "task {0}" : "tasks {0}", tasks.join(", "))}
                        </span>
                    </li>
                ))}
            </ul>
            {!isBlank(parts[0].reason) && <div className="text-xs text-secondary">{parts[0].reason}</div>}
            {manager != null && (
                <div className="flex items-center gap-2">
                    <Portrait look={getAgentLook(manager)} className="h-6 w-6" />
                    <span className="min-w-0 flex-1">
                        {t("{0} joins to coordinate, because several parts go at the same time.", manager.name)}
                    </span>
                </div>
            )}
        </div>
    );
};

const Work = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const diff = jotai.useAtomValue(model.diffAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const lastChecks = getLastChecks(run);
    const diffLines = React.useMemo(() => (isBlank(diff) ? null : diff.split("\n")), [diff]);
    return (
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 text-sm select-text">
            {run.report != null && <Report run={run} />}
            <Section title={t("Goal")}>
                <p className="whitespace-pre-wrap text-secondary">{run.goal}</p>
            </Section>
            {run.plan != null && (
                <Section title={t("Plan")}>
                    <p className="whitespace-pre-wrap text-secondary">{run.plan.summary}</p>
                    <PlanTasks run={run} />
                    <PlanChanges run={run} />
                    <PartList run={run} />
                    <div className="mt-1 text-xs text-muted">{t("Done when")}</div>
                    <PlanCriteria run={run} />
                </Section>
            )}
            <Opinions run={run} />
            {run.tests?.length > 0 && (
                <Section title={t("Tests")}>
                    {run.tests.map((test, idx) => (
                        <details key={idx}>
                            <summary className="cursor-pointer text-secondary">
                                {test.attempt === 0 ? t("Before any change") : t("Round {0}", test.attempt)}:{" "}
                                <span className={test.passed ? "text-[#76c266]" : "text-error"}>
                                    {t(test.passed ? "passed" : "failed")}
                                </span>
                                , {formatDecimal(test.durationms / 1000, 1)} s
                            </summary>
                            <pre className="mt-1 max-h-60 overflow-auto rounded bg-black/30 p-2 font-mono text-xs whitespace-pre-wrap">
                                {test.output || t("(no output)")}
                            </pre>
                        </details>
                    ))}
                </Section>
            )}
            {lastChecks.length > 0 && (
                <Section title={t("Other checks")}>
                    <CheckResults run={run} />
                </Section>
            )}
            {run.reviews?.length > 0 && (
                <Section title={t("Reviews")}>
                    {run.reviews.map((review, idx) => (
                        <div key={idx} className="text-secondary">
                            <span className={review.approved ? "text-[#76c266]" : "text-warning"}>
                                {t(review.approved ? "Approved" : "Changes requested")}
                            </span>
                            : {review.summary}
                            {review.checks?.length > 0 && <CheckList run={run} checks={review.checks} />}
                            {review.issues?.length > 0 && (
                                <ul className="list-disc pl-5">
                                    {review.issues.map((issue, i) => (
                                        <li key={i}>{issue}</li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ))}
                </Section>
            )}
            <UserHooks run={run} />
            {!isBlank(run.diffstat) && (
                <Section title={t("Changes")}>
                    <Findings run={run} />
                    <pre className="overflow-x-auto font-mono text-xs text-secondary">{run.diffstat}</pre>
                    {diffLines == null ? (
                        <button
                            className={cn(PlainButton, "self-start")}
                            disabled={busy}
                            onClick={() => model.loadDiff()}
                        >
                            {t("Show the code")}
                        </button>
                    ) : (
                        <pre className="overflow-x-auto rounded bg-black/30 p-2 font-mono text-xs">
                            {diffLines.map((line, idx) => (
                                <div key={idx} className={getDiffLineClass(line)}>
                                    {line || " "}
                                </div>
                            ))}
                        </pre>
                    )}
                </Section>
            )}
        </div>
    );
};

const Stages = ({ run }: { run: OfficeRun }) => {
    const current = StageSteps.findIndex((step) => step.key === getStageStep(run));
    return (
        <div className="flex gap-1">
            {StageSteps.map((step, idx) => {
                const done = run.stage === "done" || idx < current;
                return (
                    <div
                        key={step.key}
                        className={cn(
                            "flex-1 border-t-2 pt-1 text-center text-xs",
                            done && "border-[#76c266] text-secondary",
                            !done && idx === current && "border-accent text-primary",
                            !done && idx !== current && "border-border text-muted"
                        )}
                    >
                        {t(step.label)}
                    </div>
                );
            })}
        </div>
    );
};

type AskProps = {
    key: string;
    agentId?: string;
    text: string;
    placeholder?: string;
    main?: { label: string; action: string; needsText?: boolean };
    other?: { label: string; action: string; needsText?: boolean };
    // a last way out, which is a smaller button
    extra?: { label: string; action: string; remember?: boolean; hint?: string };
    // what the agent's program or one of the user's own rules said, as it came
    question?: OfficeQuestion;
    needsLimit?: boolean;
    // the ones that the user can leave out
    agents?: string[];
    command?: string;
    change?: string;
    reason?: string;
    env?: OfficeEnvAsk;
};

function getStageAsk(run: OfficeRun): Omit<AskProps, "key"> {
    if (run.stage === "queued") {
        return {
            text: isBlank(run.interrupted)
                ? t("This goal starts by itself when nobody else works on the project.")
                : tMessage(run.interrupted),
            main: { label: "Start now", action: "startnow" },
            other: isBlank(run.interrupted) ? undefined : { label: "Go on with the queue", action: "resume" },
        };
    }
    if (run.stage === "baseline") {
        return {
            text: `${t("The tests of this project already fail, before the team changed anything. The team can work on your goal and only answer for new failures, or fix these too, which takes longer.")}\n\n${run.tests?.[0]?.output ?? ""}`,
            main: { label: "Go on and compare", action: "approve" },
            other: { label: "Fix them too", action: "reject" },
        };
    }
    if (run.stage === "hiring") {
        const hire = getHire(run);
        const tasks = hire.tasks.map((number) => `${number}. ${run.plan?.tasks?.[number - 1] ?? ""}`).join("\n");
        return {
            text: [
                t(
                    "{0} wants a third developer to work at the same time, on a separate copy of the project.",
                    getMainAgent(run).name
                ),
                hire.reason,
                `${t("For the third developer:")}\n${tasks}`,
            ].join("\n\n"),
            placeholder: "Something the developers should know (optional)",
            main: { label: "Bring the third developer", action: "approve" },
            other: { label: "Go on without", action: "reject" },
        };
    }
    if (run.stage === "teamapproval") {
        return {
            text: run.suggestion.reason,
            agents: run.suggestion.agents,
            main: { label: "Approve team", action: "approve" },
            other: { label: "Only the essential team", action: "reject" },
        };
    }
    if (run.stage === "planapproval") {
        return {
            text: run.plan?.summary,
            agents: (run.bench ?? []).filter((agent) => agent.temporary && !agent.asked).map((agent) => agent.id),
            placeholder: "What should change in the plan?",
            main: { label: "Approve plan", action: "approve" },
            other: { label: "Ask for changes", action: "reject", needsText: true },
            extra: getOtherPath(run),
        };
    }
    if (run.stage === "delivery") {
        return {
            text: isBlank(run.interrupted) ? (run.report?.summary ?? run.worksummary) : tMessage(run.interrupted),
            placeholder: "What should change in the work?",
            main: [run, ...(run.repos ?? [])].some((item) => item.pr?.state === "open")
                ? { label: "Approve and update the pull request", action: "approve" }
                : { label: "Approve delivery", action: "approve" },
            other: { label: "Ask for changes", action: "reject", needsText: true },
        };
    }
    if (run.stage === "blocked") {
        const advice = run.opinions?.findLast((opinion) => opinion.moment === "stuck")?.summary;
        return {
            text: isBlank(advice) ? tMessage(run.blocked) : `${tMessage(run.blocked)}\n\n${advice}`,
            placeholder: "Guidance for the developer (optional)",
            main: { label: "Try again", action: "continue" },
            other: run.canaccept ? { label: "Accept as it is", action: "accept" } : undefined,
        };
    }
    return null;
}

// The main agent speaks for everyone, and says who is waiting for the answer.
function getQuestionText(run: OfficeRun, question: OfficeQuestion): string {
    const main = getMainAgent(run);
    if (main == null || main.id === question.agentid) {
        return `${getSpeakerName(run, question.agentid)}: ${question.text}`;
    }
    if (!isBlank(question.told)) {
        return `${main.name}: ${question.told}\n\n${getSpeakerName(run, question.agentid)}: ${question.text}`;
    }
    return `${main.name}: ${t("{0} needs to know:", getSpeakerName(run, question.agentid))} ${question.text}`;
}

function getCommandAsk(run: OfficeRun, question: OfficeQuestion): AskProps {
    return {
        key: `command:${question.agentid}:${question.command}`,
        agentId: question.agentid,
        text: `${t("{0} asks to run a command.", getSpeakerName(run, question.agentid))} ${question.text}`,
        command: question.command,
        main: { label: "Allow in this goal", action: "allow" },
        other: { label: "Don't allow", action: "deny" },
    };
}

function getChangeAsk(run: OfficeRun, question: OfficeQuestion): AskProps {
    return {
        key: `change:${question.agentid}:${question.change}`,
        agentId: question.agentid,
        text: t("{0} asks to do something different from the plan:", getSpeakerName(run, question.agentid)),
        change: question.change,
        reason: question.text,
        placeholder: "Something the team should know (optional)",
        main: { label: "Approve the change", action: "allow" },
        other: { label: "Keep the plan", action: "deny" },
    };
}

const BlockTexts: Record<string, string> = {
    tool: "One of your own rules doesn't let {0} do a step. {0} already tried to do what it asks for.",
    end: "One of your own checks keeps sending {0} back before the work counts as done.",
    prompt: "One of your own rules refused the message that gives {0} the task.",
    commit: "A Git hook of the project refuses the commit of this work. Nobody here goes around it.",
};

// The main agent brings everything that needs the user, in its own words once it wrote them.
function getBlockAsk(run: OfficeRun, question: OfficeQuestion): AskProps {
    const ids = [question.agentid, ...(question.also ?? [])];
    const names = joinNames(ids.map((id) => getSpeakerName(run, id)));
    const told = isBlank(question.told) ? t(BlockTexts[question.block] ?? BlockTexts.tool, names) : question.told;
    const extras: Record<string, AskProps["extra"]> = {
        tool: { label: "Go on without this step", action: "deny" },
        end: ids.every((id) => getTurn(run, id)?.handed != null)
            ? { label: "Take the work as it is", action: "deny" }
            : undefined,
    };
    return {
        key: `block:${question.id}`,
        agentId: question.agentid,
        text: `${getMainAgent(run).name}: ${told}`,
        question,
        placeholder:
            question.block === "commit"
                ? "What the team should do about it"
                : "Your answer. It reaches the agent in your exact words",
        main: { label: "Send your answer", action: "answer", needsText: true },
        other: { label: "I took care of it, try again", action: "retry" },
        extra: extras[question.block],
    };
}

function getPermissionAsk(run: OfficeRun, question: OfficeQuestion): AskProps {
    const name = getSpeakerName(run, question.agentid);
    const isInTerminal = isBlank(question.tool);
    const text = isInTerminal
        ? t("{0} has a question in the terminal, and it can only be answered there.", name)
        : t("{0} wants to use a tool that isn't allowed yet. The answer also works in the terminal.", name);
    return {
        key: `permission:${question.id}`,
        agentId: question.agentid,
        text: `${getMainAgent(run).name}: ${text}`,
        question,
        main:
            isInTerminal || question.cut
                ? { label: "Open the terminal", action: "terminal" }
                : { label: "Allow once", action: "allow" },
        other: isInTerminal ? undefined : { label: "Don't allow", action: "deny" },
        extra: question.tool?.startsWith("mcp__")
            ? { label: "Allow in this goal", action: "allow", remember: true }
            : undefined,
    };
}

function getQuestionAsk(run: OfficeRun, question: OfficeQuestion): AskProps {
    if (question.kind === "block") {
        return getBlockAsk(run, question);
    }
    if (question.kind === "permission") {
        return getPermissionAsk(run, question);
    }
    if (!isBlank(question.command)) {
        return getCommandAsk(run, question);
    }
    if (!isBlank(question.change)) {
        return getChangeAsk(run, question);
    }
    return {
        key: `question:${question.agentid}:${question.text}`,
        agentId: question.agentid,
        question,
        text: getQuestionText(run, question),
        placeholder: "Your answer",
        main: { label: "Answer", action: "answer", needsText: true },
    };
}

function getEnvRequest(run: OfficeRun, env: OfficeEnvAsk): AskProps {
    return {
        key: `env:${env.id}`,
        text: `${t("{0} asks to change {1}, a file with passwords.", getMainAgent(run).name, env.file)} ${env.reason}`,
        env,
        main: { label: "Allow and save", action: "allow" },
        other: { label: "Don't allow", action: "deny" },
    };
}

// Several agents can wait for the user at the same time, each with a card.
function getAsks(run: OfficeRun): AskProps[] {
    if (!isBlank(run.interrupted) && canResume(run)) {
        return [getResumeAsk(run, run.interrupted)];
    }
    const asks = (run.questions ?? []).map((question) => getQuestionAsk(run, question));
    if (run.stage !== "cancelled") {
        asks.push(...(run.envasks ?? []).map((env) => getEnvRequest(run, env)));
    }
    asks.push(
        ...(run.bench ?? [])
            .filter((agent) => agent.asked)
            .map((agent) => ({
                key: `newagent:${agent.id}`,
                agentId: agent.id,
                text: `${t("{0} wants to bring {1}, {2}. The work goes on while you decide.", getMainAgent(run).name, agent.name, getAgentTitle(agent))} ${agent.why}`,
                main: { label: "Bring them", action: "allow" },
                other: { label: "Go on without", action: "deny" },
            }))
    );
    if (canResume(run)) {
        asks.push(getResumeAsk(run, getStoppedTurn(run).problem));
    }
    if (run.concern != null && isBlank(run.interrupted)) {
        asks.push({
            key: `concern:${run.concern.agentid}`,
            agentId: run.concern.agentid,
            text: `${tMessage(run.concern.text)} ${t("It can be a hard task, or it can be going around in circles. The work goes on while you decide.")}`,
            main: { label: "Give it more time", action: "wait" },
            other: { label: "Stop everything", action: "stop" },
        });
    }
    const stageAsk = getStageAsk(run);
    return stageAsk == null ? asks : [...asks, { ...stageAsk, key: run.stage }];
}

function describeRenewal(run: OfficeRun): string {
    if (run.resumets > 0) {
        return t("It goes on by itself {0}, if NyxTerm is open.", formatWhen(run.resumets));
    }
    return t(
        "The plan renews {0}. The work waits for you until then and after it.",
        formatWhen(run.planreached?.resetsts)
    );
}

function getResumeAsk(run: OfficeRun, text: string): AskProps {
    const overLimit = run.costlimit > 0 && getTotalUsage(run).costusd >= run.costlimit;
    const isPlan = run.stopped === "plan";
    const canTakePassed =
        run.stopped === "limit" && run.stage !== "planning" && !isBlank(run.passedtree) && !run.docsopen;
    return {
        key: "resume",
        agentId: getStoppedTurn(run)?.agentid ?? run.turns?.[0]?.agentid,
        text: [
            tMessage(text),
            isPlan ? describeRenewal(run) : null,
            canTakePassed ? t("A version that passed the tests is kept, although the work on it wasn't over.") : null,
        ]
            .filter((line) => line != null)
            .join("\n"),
        main: { label: isPlan ? "Go on anyway" : "Resume", action: "resume" },
        other: canTakePassed ? { label: "Take the version that passed the tests", action: "accept" } : undefined,
        needsLimit: overLimit,
    };
}

const SuggestedAgent = ({
    agent,
    checked,
    onChange,
}: {
    agent: OfficeAgent;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) => (
    <label className="flex cursor-pointer items-center gap-2">
        <input
            type="checkbox"
            className="shrink-0 cursor-pointer"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
        />
        <Portrait look={getAgentLook(agent)} className="h-8 w-8" />
        <span className="flex min-w-0 flex-col">
            {agent.name}
            <span className="text-xs text-secondary">{getAgentTitle(agent)}</span>
            {!isBlank(agent.why) && <span className="text-xs text-muted">{agent.why}</span>}
        </span>
    </label>
);

// Whoever was created for this goal only stays in the office when the user wants.
const KeepAgents = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const agents = getNewAgents(run);
    if (agents.length === 0) {
        return null;
    }
    return (
        <div className="flex flex-col gap-1.5 text-sm">
            <div className="text-xs text-muted">{t("They came for this goal. Keep who you want in the office:")}</div>
            {agents.map((agent) => (
                <div key={agent.id} className="flex items-center gap-2">
                    <Portrait look={getAgentLook(agent)} className="h-6 w-6" />
                    <span className="min-w-0 flex-1 truncate" title={agent.why}>
                        {agent.name} · {getAgentTitle(agent)}
                    </span>
                    <button
                        className={cn(PlainButton, "py-0.5 text-xs")}
                        disabled={busy}
                        onClick={() => model.act("keep", { agentid: agent.id })}
                    >
                        {t("Keep")}
                    </button>
                </div>
            ))}
        </div>
    );
};

const Diagnostics = ({ model }: { model: OfficeViewModel }) => {
    const path = jotai.useAtomValue(model.diagnosticsAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    if (!isBlank(path)) {
        return <div className="text-xs break-all text-secondary select-text">{t("Saved in {0}", path)}</div>;
    }
    return (
        <button
            className="cursor-pointer self-start text-left text-xs text-accent-300 hover:underline"
            disabled={busy}
            title={t("Versions, times and what the office noted. Without your goal, your code or passwords.")}
            onClick={() => model.saveDiagnostics()}
        >
            {t("Save a file about this problem")}
        </button>
    );
};

const EnvFields = ({
    env,
    values,
    onChange,
}: {
    env: OfficeEnvAsk;
    values: Record<string, string>;
    onChange: (values: Record<string, string>) => void;
}) => (
    <div className="flex flex-col gap-2">
        {env.set?.map((item) => (
            <Field
                key={item.name}
                label={item.name}
                hint={[item.about, item.exists && t("It is already in the file, and this replaces it.")]
                    .filter(Boolean)
                    .join(" ")}
            >
                <input
                    type={isBlank(item.value) ? "password" : "text"}
                    autoComplete="off"
                    spellCheck={false}
                    className={cn(InputClass, "font-mono")}
                    value={values[item.name] ?? item.value ?? ""}
                    onChange={(e) => onChange({ ...values, [item.name]: e.target.value })}
                />
            </Field>
        ))}
        {env.remove?.length > 0 && (
            <div className="text-xs text-secondary">{t("To take out: {0}", env.remove.join(", "))}</div>
        )}
        <div className="text-xs text-muted">
            {t("What you type goes straight into the file on this computer. The agents only get to know the names.")}
        </div>
    </div>
);

// "mcp__issues__create" is the tool "create" of the server "issues"
function getToolLabel(tool: string): string {
    const [, server, name] = tool.match(/^mcp__(.+?)__(.+)$/) ?? [];
    return server == null ? tool : `${server} · ${name}`;
}

const QuestionDetails = ({ question }: { question: OfficeQuestion }) => {
    const isPermission = question.kind === "permission";
    const said = question.kind === "block" ? question.text : getToolInput(question.input);
    if (isBlank(said) && isBlank(question.hook) && isBlank(question.tool)) {
        return isPermission && !isBlank(question.text) ? (
            <div className="text-xs text-secondary select-text">{question.text}</div>
        ) : null;
    }
    return (
        <div className="flex flex-col gap-1 text-xs select-text">
            {!isBlank(question.tool) && (
                <div className="text-secondary">{t("Tool: {0}", getToolLabel(question.tool))}</div>
            )}
            {isPermission && !isBlank(question.text) && <div className="text-secondary">{question.text}</div>}
            {!isBlank(question.hook) && (
                <div className="break-all text-secondary">{t("Your rule: {0}", question.hook)}</div>
            )}
            {!isBlank(said) && (
                <code className="max-h-60 overflow-y-auto rounded bg-black/30 p-1.5 font-mono break-words whitespace-pre-wrap">
                    {said}
                </code>
            )}
            {question.cut && (
                <div className="text-secondary">
                    {t("This is only the beginning. Look at all of it in the terminal before you allow it.")}
                </div>
            )}
        </div>
    );
};

const AskCard = ({ model, run, ask }: { model: OfficeViewModel; run: OfficeRun; ask: AskProps }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const setTab = jotai.useSetAtom(model.tabAtom);
    const [text, setText] = React.useState("");
    const [remember, setRemember] = React.useState(false);
    const [newModel, setNewModel] = React.useState<string>(null);
    const [newEngine, setNewEngine] = React.useState<string>(null);
    const [leftOut, setLeftOut] = React.useState<string[]>([]);
    const engines = jotai.useAtomValue(model.infoAtom)?.engines;
    const [newLimit, setNewLimit] = React.useState<number>(null);
    const [envValues, setEnvValues] = React.useState<Record<string, string>>({});
    const stoppedAgent = ask.main?.action === "resume" ? run.team.find((agent) => agent.id === ask.agentId) : null;
    const onSent = () => {
        setText("");
        if (remember) {
            setRemember(false);
            fireAndForget(() => model.loadProjectInfo());
        }
        setNewModel(null);
        setNewEngine(null);
        setEnvValues({});
    };
    const [planCmds, setPlanCmds] = React.useState<{ testcmd: string; setupcmd: string }>(null);
    const plan = ask.key === "planapproval" && isBlank(run.testcmd) ? run.plan : null;
    const missesValue =
        ask.env?.set?.some((item) => isBlank((envValues[item.name] ?? item.value ?? "").trim())) ?? false;
    const engine = newEngine ?? stoppedAgent?.engine;
    const isNewEngine = engine !== stoppedAgent?.engine;
    const limit = newLimit ?? run.costlimit * 2;
    const send = (action: string, isForGoal?: boolean) => {
        if (action === "terminal") {
            model.openTerminal(ask.agentId);
            return;
        }
        model.act(
            action,
            {
                text,
                remember: isForGoal || (action === "reject" && remember),
                agentid: ask.agentId,
                questionid: ask.question?.id,
                agents: ask.agents?.filter((id) => !leftOut.includes(id)),
                engine: isNewEngine ? engine : undefined,
                model: stoppedAgent != null && newModel != null ? newModel : undefined,
                costlimit: ask.needsLimit && action === "resume" ? limit : undefined,
                askid: ask.env?.id,
                ...(plan != null && action === "approve" ? planCmds : null),
                env: ask.env != null && action === "allow" ? envValues : undefined,
            },
            onSent
        );
    };
    const checks = run.reviews?.at(-1)?.checks;
    const hasWork = ["planapproval", "delivery", "blocked"].includes(ask.key);
    return (
        <div className="flex flex-col gap-2 rounded border border-warning bg-warning/10 p-2.5 text-sm">
            {ask.key === "delivery" && <Verdict run={run} />}
            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap select-text">{ask.text}</div>
            {ask.question != null && <QuestionDetails question={ask.question} />}
            {ask.change != null && (
                <div className="flex flex-col gap-1 select-text">
                    <div className="border-l-2 border-warning pl-2 break-words">{ask.change}</div>
                    <div className="text-xs break-words text-secondary">{t("Why: {0}", ask.reason)}</div>
                </div>
            )}
            {ask.key === "planapproval" && run.plan != null && (
                <div className="flex max-h-72 shrink-0 flex-col gap-1 overflow-y-auto select-text">
                    <div className="text-xs text-muted">{t("What will be done")}</div>
                    <PlanTasks run={run} />
                    <div className="mt-1 text-xs text-muted">{t("Done when")}</div>
                    <PlanCriteria run={run} />
                </div>
            )}
            {ask.key === "delivery" && <PlanChanges run={run} />}
            {ask.command != null && (
                <>
                    <code className="rounded bg-black/30 p-1.5 font-mono text-xs break-all whitespace-pre-wrap select-text">
                        {ask.command}
                    </code>
                    <div className="text-xs text-muted">
                        {t(
                            "It runs as if you had typed it, with access to the project's passwords and to your computer. The agent sees what it prints, with the passwords hidden."
                        )}
                    </div>
                </>
            )}
            {ask.env != null && <EnvFields env={ask.env} values={envValues} onChange={setEnvValues} />}
            {ask.agents?.length > 0 && (
                <ul className="flex flex-col gap-1.5" aria-label={t("Who comes")}>
                    {ask.key === "planapproval" && <li className="text-xs text-muted">{t("New in the team:")}</li>}
                    {ask.agents.map((id) => (
                        <li key={id}>
                            <SuggestedAgent
                                agent={getMember(run, id)}
                                checked={!leftOut.includes(id)}
                                onChange={(checked) =>
                                    setLeftOut(checked ? leftOut.filter((item) => item !== id) : [...leftOut, id])
                                }
                            />
                        </li>
                    ))}
                </ul>
            )}
            {ask.key === "planapproval" && <PartList run={run} />}
            {ask.key === "planapproval" && run.plan?.proofs?.length > 0 && (
                <div className="text-xs text-muted">
                    {t(
                        "The office runs the commands under the points after each round. They run as if you had typed them."
                    )}
                </div>
            )}
            {!isBlank(plan?.testcmd) && (
                <PlanCommands
                    testCmd={planCmds?.testcmd ?? plan.testcmd}
                    setupCmd={planCmds?.setupcmd ?? plan.setupcmd ?? ""}
                    onChange={(testcmd, setupcmd) => setPlanCmds({ testcmd, setupcmd })}
                />
            )}
            {ask.key === "delivery" && <NewerBase model={model} run={run} />}
            {ask.key === "delivery" && run.report != null && (
                <div className="flex max-h-72 shrink-0 flex-col gap-2 overflow-y-auto select-text">
                    <ReportSummary report={run.report} />
                </div>
            )}
            {ask.key === "delivery" && !checks?.length && run.plan?.criteria?.length > 0 && (
                <div className="flex flex-col gap-1 text-xs">
                    <div className="text-warning">
                        {t("Nobody in this office checked it. Please look at each point:")}
                    </div>
                    <PlanCriteria run={run} />
                </div>
            )}
            {ask.key === "delivery" && checks?.length > 0 && (
                <div className="max-h-60 shrink-0 overflow-y-auto select-text">
                    <CheckList run={run} checks={checks} />
                </div>
            )}
            {ask.key === "delivery" && <DocChanges run={run} />}
            {(ask.key === "delivery" || ask.key === "blocked") && <Findings run={run} />}
            {hasWork && (
                <button
                    className="cursor-pointer self-start text-left text-xs text-accent-300 hover:underline"
                    onClick={() => setTab("work")}
                >
                    {t(
                        run.stage === "planapproval"
                            ? "Read the full plan"
                            : run.stage === "delivery" && run.report != null
                              ? "Open the full report, with the changes and tests"
                              : "See the changes, tests and reviews"
                    )}
                </button>
            )}
            {ask.main?.action === "wait" && (
                <button
                    className="cursor-pointer self-start text-left text-xs text-accent-300 hover:underline"
                    onClick={() => model.openTerminal(ask.agentId)}
                >
                    {t("Open the terminal of {0}", getMember(run, ask.agentId).name)}
                </button>
            )}
            {stoppedAgent != null && (
                <>
                    <button
                        className="cursor-pointer self-start text-left text-xs text-accent-300 hover:underline"
                        onClick={() => model.openTerminal(stoppedAgent.id)}
                    >
                        {t("Open the terminal of {0}", stoppedAgent.name)}
                    </button>
                    <Diagnostics model={model} />
                    <Field
                        label={t("Program")}
                        hint={
                            isNewEngine
                                ? t(
                                      "Everyone who uses {0} changes, until the end of this goal.",
                                      EngineLabels[stoppedAgent.engine]
                                  )
                                : isPlanLimit(ask.text)
                                  ? t("The plan ran out. You can go on with another program, or resume when it renews.")
                                  : undefined
                        }
                    >
                        <select
                            className={cn(InputClass, "cursor-pointer")}
                            value={engine}
                            onChange={(e) => {
                                setNewEngine(e.target.value);
                                setNewModel(null);
                            }}
                        >
                            {Object.entries(EngineLabels)
                                .filter(([key]) => key === stoppedAgent.engine || engines?.[key])
                                .map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                        </select>
                    </Field>
                    <Field label={t("Model of {0}", stoppedAgent.name)}>
                        <ModelPicker
                            model={model}
                            engine={engine}
                            value={newModel ?? (isNewEngine ? "" : (stoppedAgent.model ?? ""))}
                            emptyLabel={isNewEngine ? t("Equivalent to the current one") : undefined}
                            onChange={setNewModel}
                        />
                    </Field>
                </>
            )}
            {ask.needsLimit && (
                <Field label={t("New cost limit in US$ (empty for none)")}>
                    <LimitInput value={limit} onChange={setNewLimit} />
                </Field>
            )}
            {ask.placeholder != null && (
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    placeholder={t(ask.placeholder)}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
            )}
            {ask.other?.action === "reject" && ask.other.needsText && !isBlank(text) && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-secondary">
                    <input
                        type="checkbox"
                        className="cursor-pointer"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                    />
                    {t("Remember this in the next goals of this project too")}
                </label>
            )}
            <div className="flex flex-wrap gap-2">
                <button
                    className={AccentButton}
                    disabled={busy || missesValue || (ask.main.needsText && isBlank(text))}
                    onClick={() => send(ask.main.action)}
                >
                    {t(ask.main.label)}
                </button>
                {ask.other != null && (
                    <button
                        className={PlainButton}
                        disabled={busy || (ask.other.needsText && isBlank(text))}
                        onClick={() => send(ask.other.action)}
                    >
                        {t(ask.other.label)}
                    </button>
                )}
                {ask.extra != null && (
                    <button
                        className="cursor-pointer text-xs text-accent-300 hover:underline"
                        disabled={busy}
                        title={ask.extra.hint}
                        onClick={() => send(ask.extra.action, ask.extra.remember)}
                    >
                        {t(ask.extra.label)}
                    </button>
                )}
            </div>
        </div>
    );
};

const Request = ({ model, run, index }: { model: OfficeViewModel; run: OfficeRun; index: number }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const request = getRequestAction(run, index);
    if (request == null) {
        return null;
    }
    const text = run.log[index].request;
    return (
        <div className="mt-1 flex flex-col gap-1">
            <button
                className={cn(PlainButton, "self-start py-0.5 text-xs")}
                title={text}
                disabled={busy}
                onClick={() =>
                    request.action === "newgoal" ? model.startNewGoal(text) : model.act(request.action, { text })
                }
            >
                {t(request.label)}
            </button>
            {request.hint != null && <div className="text-xs text-muted">{t(request.hint)}</div>}
        </div>
    );
};

// What the user and the agents wrote stays as it is, except what a button wrote for the user.
function getLogText(entry: OfficeLogEntry): string {
    if (entry.from === "office") {
        return tMessage(entry.text);
    }
    return entry.from === "user" ? t(entry.text) : entry.text;
}

const Log = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => (
    <>
        {(run.log ?? []).map(
            (entry, idx) =>
                !entry.internal && (
                    <div key={idx} className={cn(entry.from === "user" && "rounded bg-hoverbg px-2 py-1")}>
                        <span className="font-medium text-accent-300">{getSpeakerName(run, entry.from)}</span>{" "}
                        <span
                            className={cn(
                                "whitespace-pre-wrap text-secondary [overflow-wrap:anywhere]",
                                entry.kind === "good" && "text-[#76c266]",
                                entry.kind === "bad" && "text-warning"
                            )}
                        >
                            {!isBlank(entry.repo) && <span className="font-mono text-xs">[{entry.repo}] </span>}
                            {getLogText(entry)}
                        </span>
                        <Request model={model} run={run} index={idx} />
                    </div>
                )
        )}
    </>
);

const TeamNotes = ({ notes, run }: { notes: TeamNote[]; run: OfficeRun }) => {
    if (notes.length === 0) {
        return <div className="text-muted">{t("The agents haven't written to each other yet.")}</div>;
    }
    return (
        <>
            {notes.map((note, idx) => (
                <div key={idx}>
                    <span className="font-medium text-accent-300">{getSpeakerName(run, note.from)}</span>{" "}
                    <span className="text-xs text-muted">{t("to {0}", note.to)}</span>
                    <div className="whitespace-pre-wrap text-secondary [overflow-wrap:anywhere]">{note.text}</div>
                </div>
            ))}
        </>
    );
};

function getChatStatus(run: OfficeRun, leader: OfficeAgent): string {
    if (!(run.messages?.length > 0)) {
        return null;
    }
    if (isAnswering(run, leader)) {
        return t("{0} is answering…", leader.name);
    }
    if (!isBlank(run.interrupted)) {
        return t("{0} answers when you resume.", leader.name);
    }
    return t("{0} is busy with the work and answers along the way.", leader.name);
}

const ChatTabs: { key: ChatTab; label: string }[] = [
    { key: "you", label: "With you" },
    { key: "team", label: "Between agents" },
];

const Chat = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [tab, setTab] = jotai.useAtom(model.chatTabAtom);
    const [message, setMessage] = jotai.useAtom(model.messageAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const listRef = React.useRef<HTMLDivElement>(null);
    const notes = getTeamNotes(run);
    const leader = getMainAgent(run);
    const status = getChatStatus(run, leader);
    const count = tab === "you" ? (run.log?.length ?? 0) : notes.length;
    React.useEffect(() => {
        const list = listRef.current;
        list.scrollTop = list.scrollHeight;
    }, [count, tab, status, run.runid]);
    return (
        <div className="flex min-h-64 flex-1 flex-col gap-2">
            <div className="flex shrink-0 gap-1 text-xs">
                {ChatTabs.map((item) => (
                    <button
                        key={item.key}
                        className={cn(
                            "cursor-pointer rounded px-2 py-1",
                            tab === item.key ? "bg-hoverbg text-primary" : "text-secondary hover:bg-hover"
                        )}
                        aria-pressed={tab === item.key}
                        onClick={() => setTab(item.key)}
                    >
                        {t(item.label)}
                        {item.key === "team" && notes.length > 0 && ` (${notes.length})`}
                    </button>
                ))}
            </div>
            <div
                ref={listRef}
                className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto text-sm select-text"
                aria-label={t("Messages")}
            >
                {tab === "you" ? <Log model={model} run={run} /> : <TeamNotes notes={notes} run={run} />}
                {tab === "you" && status != null && <div className="text-xs text-muted">{status}</div>}
            </div>
            {tab === "you" && leader != null && run.stage !== "cancelled" && (
                <form
                    className="flex shrink-0 items-end gap-1.5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        model.sendMessage();
                    }}
                >
                    <textarea
                        className={cn(InputClass, "min-w-0 flex-1 resize-none")}
                        rows={2}
                        placeholder={t(
                            run.stage === "delivery" || run.stage === "done"
                                ? "Ask {0} anything about this work."
                                : "Write to the team. {0} answers.",
                            leader.name
                        )}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) {
                                return;
                            }
                            e.preventDefault();
                            model.sendMessage();
                        }}
                    />
                    <button type="submit" className={PlainButton} disabled={busy || isBlank(message)}>
                        {t("Send")}
                    </button>
                </form>
            )}
        </div>
    );
};

const SidePanel = ({ model, run, visible }: { model: OfficeViewModel; run: OfficeRun; visible: boolean }) => {
    const selected = jotai.useAtomValue(model.selectedAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const models = jotai.useAtomValue(model.modelsAtom);
    const agent = run.team.find((a) => a.id === selected) ?? run.team[0];
    const freedoms = getFreedoms(run);
    return (
        <aside className="flex min-h-0 flex-col border-t border-border @max-w600:flex-1 @w600:w-[300px] @w600:shrink-0 @w600:border-t-0 @w600:border-l">
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="min-w-0 flex-1">{getHeadline(run)}</span>
                    {run.path === "short" && (
                        <span
                            className="shrink-0 rounded bg-accent/20 px-1.5 text-xs text-accent-300"
                            title={t("One agent plans, does and reports. Another one reviews.")}
                        >
                            {t("Short path")}
                        </span>
                    )}
                    {freedoms.length > 0 && (
                        <span
                            className="shrink-0 rounded bg-warning/20 px-1.5 text-xs text-warning"
                            title={freedoms.join("\n")}
                        >
                            {t("Autonomous")}
                        </span>
                    )}
                </div>
                <Stages run={run} />
                {getAsks(run).map((ask) => (
                    <AskCard key={`${run.runid}:${ask.key}`} model={model} run={run} ask={ask} />
                ))}
                <Delivered model={model} run={run} />
                {["delivery", "done"].includes(run.stage) && <KeepAgents model={model} run={run} />}
                {["delivery", "done"].includes(run.stage) && <Proposals model={model} run={run} />}
                {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{tMessage(error)}</div>}
                <div className="flex items-center gap-2 text-xs text-secondary">
                    <Portrait look={getAgentLook(agent)} className="h-8 w-8" />
                    <div className="min-w-0 flex-1 truncate">
                        <span className="text-sm text-primary">{agent.name}</span> · {getAgentTitle(agent)} ·{" "}
                        {getStatusLabel(run, agent)}
                        <div className="truncate text-muted">{getModelLabel(models, agent)}</div>
                        {!isBlank(agent.why) && <div className="whitespace-normal text-muted">{agent.why}</div>}
                    </div>
                    {!isBlank(agent.blockid) && (
                        <button
                            className="cursor-pointer text-accent-300 hover:underline"
                            onClick={() => model.openTerminal(agent.id)}
                        >
                            Terminal
                        </button>
                    )}
                    {!isBlank(agent.why) && !agent.dismissed && !isFinished(run) && (
                        <button
                            className="cursor-pointer text-warning hover:underline"
                            disabled={busy}
                            onClick={() => model.confirmDismiss(agent)}
                        >
                            {t("Send away")}
                        </button>
                    )}
                </div>
                {getAgentPose(run, agent) === "working" && (
                    <div className="hidden shrink-0 @w600:flex">
                        <AgentMonitor run={run} agent={agent} visible={visible} />
                    </div>
                )}
                <Chat model={model} run={run} />
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 border-t border-border p-2 empty:hidden">
                {isBusy(run) && (
                    <button
                        className={StopButton}
                        title={t("Close every agent now. The work stays, and you can resume.")}
                        onClick={() => model.stopAll()}
                    >
                        {t("Stop everything")}
                    </button>
                )}
                <button
                    className={isFinished(run) ? AccentButton : PlainButton}
                    title={t(
                        "The team goes on with this goal, and you can start others. Open it again from the lobby."
                    )}
                    disabled={busy}
                    onClick={() => model.act("lobby")}
                >
                    {t("Back to lobby")}
                </button>
                {!isFinished(run) && (
                    <button className={PlainButton} onClick={() => model.confirmCancel()}>
                        {t("End goal")}
                    </button>
                )}
            </div>
        </aside>
    );
};

const RunView = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const tab = jotai.useAtomValue(model.tabAtom);
    const showForm = jotai.useAtomValue(model.showFormAtom);
    const paneClass = (key: OfficeTab) => cn("absolute inset-0", tab !== key && HiddenPaneClass);
    return (
        <div className={cn("absolute inset-0 flex flex-col", showForm && HiddenPaneClass)}>
            <div className="flex shrink-0 gap-1 border-b border-border p-1">
                {Tabs.map((item) => (
                    <button
                        key={item.key}
                        className={cn(
                            "cursor-pointer rounded px-3 py-1 text-sm",
                            tab === item.key ? "bg-hoverbg text-primary" : "text-secondary hover:bg-hover"
                        )}
                        aria-pressed={tab === item.key}
                        onClick={() => model.openTab(item.key)}
                    >
                        {t(item.label)}
                    </button>
                ))}
                <FindModels model={model} />
            </div>
            <Meter key={run.runid} model={model} run={run} />
            <div className="flex min-h-0 flex-1 flex-col @w600:flex-row">
                <div className="relative min-h-[45%] min-w-0 flex-1">
                    <div className={paneClass("room")}>
                        <div className="flex h-full flex-col">
                            <div className="min-h-0 flex-1">
                                <Room key={run.runid} model={model} run={run} visible={tab === "room" && !showForm} />
                            </div>
                            <TeamStrip model={model} run={run} />
                        </div>
                    </div>
                    <div className={paneClass("terminals")}>
                        <AgentTerminals model={model} run={run} />
                    </div>
                    {tab === "work" && (
                        <div className="absolute inset-0">
                            <Work model={model} run={run} />
                        </div>
                    )}
                </div>
                <SidePanel model={model} run={run} visible={!showForm} />
            </div>
        </div>
    );
};

export const OfficeView = ({ model }: ViewComponentProps<OfficeViewModel>) => {
    const loaded = jotai.useAtomValue(model.loadedAtom);
    const run = jotai.useAtomValue(model.runAtom);
    const showForm = jotai.useAtomValue(model.showFormAtom);
    // every part below is drawn again with it, so they can use t()
    jotai.useAtomValue(languageAtom);
    if (!loaded) {
        return (
            <div className="flex h-full w-full items-center justify-center text-muted">
                <i className={makeIconClass("building-user", true)} />
            </div>
        );
    }
    return (
        <div className="@container relative h-full w-full overflow-hidden text-primary">
            {run != null && <RunView model={model} run={run} />}
            {showForm && <Lobby model={model} />}
        </div>
    );
};
