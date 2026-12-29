// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { formatDecimal, languageAtom, t, tMessage } from "@/app/i18n/i18n";
import { atoms, createBlock, getApi, globalStore } from "@/app/store/global";
import { WorkspaceService } from "@/app/store/services";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { cn, fireAndForget, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, InputClass, PlainButton } from "./office-parts";
import { formatAgo, getGoalState, getProjectName, goalNeedsUser, isGoalFinished, sortGoals } from "./office-util";

const RefreshDebounceMs = 300;
const ClockTickMs = 30000;
// a goal with fewer letters than this rarely says what it is about
const ShortGoalLen = 30;
const SmallButton = cn(PlainButton, "shrink-0 px-2 py-1 text-xs");

// Every goal of this computer, kept up to date while the component is on screen.
export function useOfficeGoals(): OfficeGoal[] {
    const [goals, setGoals] = React.useState<OfficeGoal[]>(null);
    React.useEffect(() => {
        let timer: ReturnType<typeof setTimeout> = null;
        let isGone = false;
        const load = async () => {
            const newGoals = await RpcApi.OfficeGoalsCommand(TabRpcClient);
            if (!isGone) {
                setGoals(newGoals ?? []);
            }
        };
        const unsubscribe = waveEventSubscribeSingle({
            eventType: "office:goals",
            handler: () => {
                clearTimeout(timer);
                timer = setTimeout(() => fireAndForget(load), RefreshDebounceMs);
            },
        });
        // costs and times move without an event
        const clock = setInterval(() => fireAndForget(load), ClockTickMs);
        fireAndForget(load);
        return () => {
            isGone = true;
            clearTimeout(timer);
            clearInterval(clock);
            unsubscribe();
        };
    }, []);
    return goals;
}

async function goToTab(tabId: string) {
    const workspace = globalStore.get(atoms.workspace);
    if (workspace?.tabids?.includes(tabId)) {
        getApi().setActiveTab(tabId);
        return;
    }
    for (const entry of (await WorkspaceService.ListWorkspaces()) ?? []) {
        const other = await WorkspaceService.GetWorkspace(entry.workspaceid);
        if (other?.tabids?.includes(tabId)) {
            await WorkspaceService.SetActiveTab(other.oid, tabId);
            getApi().switchWorkspace(other.oid);
            return;
        }
    }
}

// Shows a goal in the office where it is, or in a new one when that office was closed.
async function goToGoal(goal: OfficeGoal) {
    if (goal.hasoffice) {
        await RpcApi.OfficeOpenGoalCommand(TabRpcClient, {
            runid: goal.runid,
            blockid: goal.blockid,
            tabid: goal.tabid,
        });
        await goToTab(goal.tabid);
        return;
    }
    const blockId = await createBlock({ meta: { view: "office" } }, true);
    await RpcApi.OfficeOpenGoalCommand(TabRpcClient, {
        runid: goal.runid,
        blockid: blockId,
        tabid: globalStore.get(atoms.staticTabId),
    });
}

function getGoalTone(goal: OfficeGoal): string {
    if (goalNeedsUser(goal)) {
        return "text-warning";
    }
    return goal.working > 0 ? "text-accent-300" : "text-muted";
}

const GoalRow = ({ goal, goals, children }: { goal: OfficeGoal; goals: OfficeGoal[]; children?: React.ReactNode }) => {
    const before = goals.find((item) => item.runid === goal.after);
    const details = [
        isBlank(goal.dir) ? null : getProjectName(goal.dir, goal.remote),
        goal.officename,
        goal.costusd > 0 ? `US$ ${formatDecimal(goal.costusd, 2)}` : null,
        formatAgo(goal.updatedts),
    ];
    return (
        <li
            className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded border px-3 py-2",
                goalNeedsUser(goal) ? "border-warning/60 bg-warning/5" : "border-border"
            )}
        >
            <div className="min-w-0 flex-1 basis-40">
                <div
                    className={cn("text-xs font-medium break-words", getGoalTone(goal))}
                    title={tMessage(goal.interrupted ?? "")}
                >
                    {getGoalState(goal)}
                </div>
                <div className="line-clamp-3 text-sm break-words" title={goal.goal}>
                    {isBlank(goal.goal) ? t("A saved goal") : goal.goal}
                </div>
                {(goal.goal ?? "").length < ShortGoalLen && !isBlank(goal.about) && (
                    <div className="line-clamp-2 text-xs break-words text-secondary" title={goal.about}>
                        {goal.about}
                    </div>
                )}
                {!isBlank(goal.error) && (
                    <div className="text-xs break-words text-warning select-text">
                        {tMessage(goal.error)} {goal.dir}
                    </div>
                )}
                {goal.stage === "queued" && before != null && (
                    <div className="line-clamp-2 text-xs break-words text-muted">
                        {t("Starts when this one is in your folder: {0}", before.goal)}
                    </div>
                )}
                <div className="truncate text-xs text-muted" title={isBlank(goal.remote) ? goal.dir : goal.remote}>
                    {details.filter((item) => !isBlank(item)).join(" · ")}
                </div>
            </div>
            {children}
        </li>
    );
};

export const GoalList = ({ model, goals }: { model: OfficeViewModel; goals: OfficeGoal[] }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    if (goals == null || goals.length === 0) {
        return null;
    }
    const show = (goal: OfficeGoal) => {
        const isElsewhere = goal.hasoffice && goal.blockid !== model.blockId;
        if (isElsewhere) {
            fireAndForget(() => model.runBusy(() => goToGoal(goal)));
            return;
        }
        model.openGoal(goal.runid);
    };
    const sorted = sortGoals(goals);
    const open = sorted.filter((goal) => !isGoalFinished(goal));
    const finished = sorted.filter(isGoalFinished);
    const makeRow = (goal: OfficeGoal) => (
        <GoalRow key={goal.runid} goal={goal} goals={goals}>
            {goal.stage === "queued" && !isBlank(goal.interrupted) && (
                <button
                    type="button"
                    className={SmallButton}
                    disabled={busy}
                    title={t("Every goal in the queue of this project starts in its turn again.")}
                    onClick={() => model.actOnGoal(goal.runid, "resume")}
                >
                    {t("Go on with the queue")}
                </button>
            )}
            {goal.stage === "queued" && (
                <button
                    type="button"
                    className={SmallButton}
                    disabled={busy}
                    title={t("Doesn't wait for its turn. It works in a copy of its own, next to the others.")}
                    onClick={() => model.actOnGoal(goal.runid, "startnow")}
                >
                    {t("Start now")}
                </button>
            )}
            {goal.stage === "queued" && (
                <button
                    type="button"
                    className={SmallButton}
                    disabled={busy}
                    onClick={() => model.actOnGoal(goal.runid, "cancel")}
                >
                    {t("Remove")}
                </button>
            )}
            {isBlank(goal.error) && goal.stage !== "queued" && (
                <button type="button" className={SmallButton} disabled={busy} onClick={() => show(goal)}>
                    {isGoalFinished(goal) ? t("View") : t("Open")}
                </button>
            )}
        </GoalRow>
    );
    return (
        <section className="flex shrink-0 flex-col gap-1.5" aria-label={t("Goals")}>
            <h3 className="text-sm font-medium">{t("Goals")}</h3>
            {open.length > 0 && <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">{open.map(makeRow)}</ul>}
            {finished.length > 0 && (
                <details open={open.length === 0}>
                    <summary className="cursor-pointer py-1 text-xs text-secondary">
                        {t("Finished ({0})", finished.length)}
                    </summary>
                    <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">{finished.map(makeRow)}</ul>
                </details>
            )}
        </section>
    );
};

export const GoalsPanel = () => {
    const goals = useOfficeGoals();
    const [error, setError] = React.useState("");
    jotai.useAtomValue(languageAtom);
    const shown = sortGoals(goals).filter((goal) => isBlank(goal.error) && !isGoalFinished(goal));
    if (shown.length === 0) {
        return null;
    }
    const open = async (goal: OfficeGoal) => {
        setError("");
        try {
            await goToGoal(goal);
        } catch (e) {
            setError(String(e?.message ?? e));
        }
    };
    return (
        <section className="flex shrink-0 flex-col gap-1.5 border-b border-border p-3" aria-label={t("Goals")}>
            <h3 className="text-xs font-medium text-secondary">{t("Goals of the Office")}</h3>
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                {shown.map((goal) => (
                    <GoalRow key={goal.runid} goal={goal} goals={goals}>
                        <button type="button" className={SmallButton} onClick={() => fireAndForget(() => open(goal))}>
                            {t("Open")}
                        </button>
                    </GoalRow>
                ))}
            </ul>
            {!isBlank(error) && <div className="text-xs text-error">{tMessage(error)}</div>}
        </section>
    );
};

export const IssuePicker = ({ model }: { model: OfficeViewModel }) => {
    const issues = jotai.useAtomValue(model.issuesAtom);
    const error = jotai.useAtomValue(model.issuesErrorAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const { issue } = jotai.useAtomValue(model.formAtom);
    const [search, setSearch] = React.useState("");
    const [chosen, setChosen] = React.useState<string[]>([]);
    if (issue != null) {
        return (
            <div className="flex items-center gap-2 text-xs text-secondary">
                <span className="min-w-0 truncate" title={issue.url}>
                    {t("From issue #{0} of GitHub. The pull request closes it.", issue.number)}
                </span>
                <button
                    type="button"
                    className="shrink-0 cursor-pointer text-accent-300 hover:underline"
                    onClick={() => model.updateForm({ issue: null })}
                >
                    {t("Unlink")}
                </button>
            </div>
        );
    }
    if (issues == null) {
        return (
            <button
                type="button"
                className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
                disabled={busy}
                onClick={() => {
                    setChosen([]);
                    model.findIssues("");
                }}
            >
                {t("Choose from the issues on GitHub")}
            </button>
        );
    }
    const picked = issues.filter((item) => chosen.includes(item.url));
    return (
        <div className="flex flex-col gap-2 rounded border border-border p-3">
            <div className="flex gap-2">
                <input
                    className={InputClass}
                    placeholder={t("Search the open issues")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            model.findIssues(search);
                        }
                    }}
                />
                <button type="button" className={SmallButton} disabled={busy} onClick={() => model.findIssues(search)}>
                    {t("Search")}
                </button>
                <button type="button" className={SmallButton} onClick={() => model.closeIssues()}>
                    {t("Close")}
                </button>
            </div>
            {!isBlank(error) && <div className="text-xs whitespace-pre-wrap text-warning">{tMessage(error)}</div>}
            {isBlank(error) && issues.length === 0 && (
                <div className="text-xs text-muted">{t("No open issue was found.")}</div>
            )}
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                {issues.map((item) => (
                    <li key={item.url}>
                        <label className="flex cursor-pointer items-start gap-2 text-sm">
                            <input
                                type="checkbox"
                                className="mt-1 cursor-pointer"
                                checked={chosen.includes(item.url)}
                                onChange={(e) =>
                                    setChosen(
                                        e.target.checked
                                            ? [...chosen, item.url]
                                            : chosen.filter((url) => url !== item.url)
                                    )
                                }
                            />
                            <span className="min-w-0">
                                <span className="text-muted">
                                    {item.repo}#{item.number}
                                </span>{" "}
                                {item.title} <span className="text-xs text-muted">{item.labels?.join(", ")}</span>
                            </span>
                        </label>
                    </li>
                ))}
            </ul>
            {picked.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {picked.length === 1 && (
                        <button type="button" className={AccentButton} onClick={() => model.chooseIssue(picked[0])}>
                            {t("Use as the goal")}
                        </button>
                    )}
                    <button
                        type="button"
                        className={PlainButton}
                        disabled={busy}
                        onClick={() => model.queueIssues(picked)}
                    >
                        {t("Put in the queue, one goal for each: {0}", picked.length)}
                    </button>
                </div>
            )}
        </div>
    );
};
