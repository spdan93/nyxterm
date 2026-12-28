// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { SubBlock } from "@/app/block/block";
import { formatDecimal, languageAtom, t, tMessage } from "@/app/i18n/i18n";
import { staticTabActiveAtom } from "@/app/store/tabactive";
import { cn, fireAndForget, HiddenPaneClass, isBlank, makeIconClass } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { Delivered, NewerBase, PlanCommands, ProjectNotes } from "./office-delivery";
import type { ChatTab, OfficeTab, OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, ModelPicker, PlainButton, Portrait } from "./office-parts";
import { Report, ReportSummary } from "./office-report";
import { Storage } from "./office-storage";
import { TeamSection } from "./office-team";
import {
    canResume,
    countTokens,
    countWorking,
    EngineLabels,
    formatAgo,
    formatCost,
    formatDuration,
    formatMemory,
    formatTokens,
    getAgentBubble,
    getAgentLook,
    getAgentPose,
    getAgentScreen,
    getAgentTitle,
    getBoardTasks,
    getGoalState,
    getHeadline,
    getHire,
    getLead,
    getMainAgent,
    getMember,
    getModelErrors,
    getModelLabel,
    getMonitorInfo,
    getNewAgents,
    getNewerPrograms,
    getPresent,
    getRequestAction,
    getSpeakerName,
    getStageStep,
    getStatusLabel,
    getStoppedTurn,
    getTeamNotes,
    getTotalUsage,
    isAnswering,
    isBusy,
    isFinished,
    isGoalFinished,
    isPlanLimit,
    isWorking,
    MomentLabels,
    StageSteps,
    type TeamNote,
} from "./office-util";
import { OfficeScene, SceneHeight, SceneWidth, type ScenePosition } from "./officescene";
import { drawMonitor, MonitorHeight, MonitorWidth } from "./officescreens";

const StopButton =
    "rounded bg-error/80 hover:bg-error transition-colors cursor-pointer px-3 py-1.5 text-sm font-medium text-white";
const Tabs: { key: OfficeTab; label: string }[] = [
    { key: "room", label: "Office" },
    { key: "terminals", label: "Terminals" },
    { key: "work", label: "Work" },
];

const FindModels = ({ model }: { model: OfficeViewModel }) => {
    const models = jotai.useAtomValue(model.modelsAtom);
    const finding = jotai.useAtomValue(model.findingModelsAtom);
    const requestError = jotai.useAtomValue(model.modelsErrorAtom);
    const error = isBlank(requestError) ? getModelErrors(models) : tMessage(requestError);
    return (
        <div className="ml-auto flex min-w-0 items-center gap-2 text-xs text-muted">
            {!isBlank(error) ? (
                <span className="truncate text-warning" title={error}>
                    {error}
                </span>
            ) : (
                models?.updatedts > 0 && (
                    <span className="truncate">{t("Models updated {0}", formatAgo(models.updatedts))}</span>
                )
            )}
            <button
                type="button"
                className={cn(PlainButton, "shrink-0 px-2 py-0.5 text-xs text-secondary")}
                title={t("Ask the installed programs which models your accounts can use. Uses no tokens.")}
                disabled={finding}
                onClick={() => fireAndForget(() => model.findModels())}
            >
                {t(finding ? "Finding models…" : "Find models")}
            </button>
        </div>
    );
};

// An empty field means no limit, which is 0 for the office.
const LimitInput = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => {
    const [text, setText] = React.useState(value > 0 ? String(value) : "");
    const shown = (parseFloat(text) || 0) === (value || 0) ? text : value > 0 ? String(value) : "";
    return (
        <input
            type="number"
            min={0}
            step="any"
            className={InputClass}
            placeholder={t("No limit")}
            value={shown}
            onChange={(e) => {
                setText(e.target.value);
                onChange(e.target.valueAsNumber || 0);
            }}
        />
    );
};

const MaxActiveAgents = 8;

const ActivePicker = ({
    value,
    onChange,
    auto,
}: {
    value: number;
    onChange: (value: number) => void;
    auto?: number;
}) => (
    <select
        className={cn(InputClass, "w-auto cursor-pointer")}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
    >
        {auto != null && <option value={0}>{t("Automatic ({0} on this computer)", auto)}</option>}
        {Array.from({ length: MaxActiveAgents }, (_, i) => (
            <option key={i} value={i + 1}>
                {i + 1}
            </option>
        ))}
    </select>
);

const SavedGoals = ({ model }: { model: OfficeViewModel }) => {
    const goals = jotai.useAtomValue(model.goalsAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    if (goals.length === 0) {
        return null;
    }
    return (
        <section className="flex shrink-0 flex-col gap-1.5" aria-label={t("Saved goals")}>
            <h3 className="text-sm font-medium">{t("Saved goals")}</h3>
            <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                {goals.map((goal) => (
                    <li key={goal.runid} className="flex items-center gap-3 rounded border border-border px-3 py-2">
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-sm" title={goal.goal}>
                                {isBlank(goal.goal) ? t("A saved goal") : goal.goal}
                            </div>
                            {!isBlank(goal.error) && (
                                <div className="text-xs break-words text-warning select-text">
                                    {tMessage(goal.error)} {goal.dir}
                                </div>
                            )}
                            <div className="truncate text-xs text-muted" title={goal.dir}>
                                <span className={cn(!isGoalFinished(goal) && "text-warning")}>
                                    {getGoalState(goal)}
                                </span>{" "}
                                · {goal.dir.split("/").pop()} · US$ {formatDecimal(goal.costusd, 2)} ·{" "}
                                {formatAgo(goal.updatedts)}
                            </div>
                        </div>
                        {isBlank(goal.error) && (
                            <button
                                type="button"
                                className={cn(PlainButton, "shrink-0")}
                                disabled={busy}
                                onClick={() => model.openGoal(goal.runid)}
                            >
                                {t("Open")}
                            </button>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
};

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

const GoalForm = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    const run = jotai.useAtomValue(model.runAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const newer = getNewerPrograms(info);
    const ready = info != null && isBlank(info.error) && !isBlank(form.goal);
    return (
        <form
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
            onSubmit={(e) => {
                e.preventDefault();
                model.start();
            }}
        >
            <SavedGoals model={model} />
            <Field label={t("Goal")}>
                <textarea
                    className={cn(InputClass, "min-h-20 resize-y")}
                    autoFocus
                    placeholder={t("What should the team deliver? Say how you will know it is right.")}
                    value={form.goal}
                    onChange={(e) => model.updateForm({ goal: e.target.value })}
                />
            </Field>
            <Field label={t("Project folder")}>
                <input
                    className={cn(InputClass, "font-mono")}
                    placeholder={t("/path/to/project")}
                    value={form.dir}
                    onChange={(e) => model.setDir(e.target.value)}
                />
            </Field>
            {!isBlank(form.dir) && !isBlank(info?.error) && (
                <div className="text-xs text-warning">{tMessage(info.error)}</div>
            )}
            {!isBlank(form.dir) && <ProjectNotes info={info} />}
            <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
                <Field label={t("Test command")} hint={t("NyxTerm runs it before the work and after each round.")}>
                    <input
                        className={cn(InputClass, "font-mono")}
                        placeholder="npm test"
                        value={form.testcmd}
                        onChange={(e) => model.setCmd("testcmd", e.target.value)}
                    />
                </Field>
                <Field label={t("Setup command")} hint={t("Runs once in the team's separate copy of the project.")}>
                    <input
                        className={cn(InputClass, "font-mono")}
                        placeholder={t("Optional")}
                        value={form.setupcmd}
                        onChange={(e) => model.setCmd("setupcmd", e.target.value)}
                    />
                </Field>
            </div>
            <Field
                label={t("Rules of this project (optional)")}
                hint={t("The team reads them in every goal of this project. Only you write here.")}
            >
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    maxLength={3000}
                    placeholder={t("Never change the database schema. Texts in Portuguese.")}
                    value={form.rules}
                    onChange={(e) => model.setCmd("rules", e.target.value)}
                />
            </Field>
            <TeamSection model={model} />
            {!isBlank(newer) && (
                <div className="text-xs text-warning">
                    {t(
                        "{0} is newer than the version the office was tested with. It should work, but the office may not recognize an error or a login screen.",
                        newer
                    )}
                </div>
            )}
            {!isBlank(form.testcmd) && (
                <div className="max-w-80">
                    <Field
                        label={t("When the tests already fail before the work")}
                        hint={t(
                            "In autonomous mode nobody asks: the reviewer compares the failures from before and after."
                        )}
                    >
                        <select
                            className={cn(InputClass, "cursor-pointer")}
                            value={form.oldfailures}
                            onChange={(e) => model.updateForm({ oldfailures: e.target.value })}
                        >
                            <option value="">{t("Ask me")}</option>
                            <option value="compare">{t("Go on and compare before and after")}</option>
                            <option value="fix">{t("Fix them as part of the goal")}</option>
                        </select>
                    </Field>
                </div>
            )}
            <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                    type="checkbox"
                    className="mt-1 cursor-pointer"
                    checked={form.autonomous}
                    onChange={(e) => model.updateForm({ autonomous: e.target.checked })}
                />
                <span>
                    {t("Autonomous mode")}
                    <span className={cn("flex text-xs", form.autonomous ? "text-warning" : "text-muted")}>
                        {t(
                            "For this goal only, the agents run commands without asking you. Claude Code reviews each one before it runs, and Codex can't write outside the project's copy. OpenCode has neither protection. The work starts without waiting for your ok on the plan. You still approve the delivery."
                        )}
                    </span>
                </span>
            </label>
            <div className="max-w-80">
                <Field
                    label={t("Agents working at the same time")}
                    hint={t("More of them finish sooner and use more memory. The others wait for a free place.")}
                >
                    <ActivePicker
                        value={form.maxactive}
                        auto={info?.autoactive ?? 0}
                        onChange={(maxactive) => model.updateForm({ maxactive })}
                    />
                </Field>
            </div>
            <div className="max-w-80">
                <Field
                    label={t("When a program fails or its plan runs out")}
                    hint={t(
                        "The agent goes on with an equivalent model in another program, for that goal only. Never one of the most expensive models."
                    )}
                >
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={form.fallback}
                        onChange={(e) => model.updateForm({ fallback: e.target.value })}
                    >
                        <option value="">{t("Go on with an equivalent model")}</option>
                        <option value="ask">{t("Stop and ask me")}</option>
                        {Object.entries(EngineLabels)
                            .filter(([key]) => info?.engines?.[key])
                            .map(([key, label]) => (
                                <option key={key} value={key}>
                                    {t("Go on with {0}", label)}
                                </option>
                            ))}
                    </select>
                </Field>
            </div>
            <div className="max-w-80">
                <Field
                    label={t("Cost limit for this goal in US$ (optional)")}
                    hint={t(
                        "Leave it empty to work without a limit. With one, the office stops and asks you when what the API would charge gets there."
                    )}
                >
                    <LimitInput value={form.costlimit} onChange={(costlimit) => model.updateForm({ costlimit })} />
                </Field>
            </div>
            {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{tMessage(error)}</div>}
            <div className="flex items-center gap-2">
                <button type="submit" className={AccentButton} disabled={!ready || busy}>
                    {t(busy ? "Starting…" : "Start")}
                </button>
                {run != null && (
                    <button type="button" className={PlainButton} onClick={() => model.openGoal(run.runid)}>
                        {t("Back")}
                    </button>
                )}
                <span className="text-xs text-muted">
                    {t("The agents use the accounts already signed in on this computer.")}
                </span>
            </div>
            <Storage model={model} />
        </form>
    );
};

const Room = ({ model, run, visible }: { model: OfficeViewModel; run: OfficeRun; visible: boolean }) => {
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const tagRefs = React.useRef<Record<string, HTMLButtonElement>>({});
    const sceneRef = React.useRef<OfficeScene>(null);
    const prevTurnsRef = React.useRef<string[]>(null);
    const tabActive = jotai.useAtomValue(staticTabActiveAtom);
    const [selected, setSelected] = jotai.useAtom(model.selectedAtom);
    const [chat, setChat] = React.useState<{ id: string; text: string }>(null);

    React.useEffect(() => {
        const moveTags = (positions: ScenePosition[]) => {
            for (const { id, x, y, atDesk } of positions) {
                const tag = tagRefs.current[id];
                if (tag == null) {
                    continue;
                }
                tag.style.left = `${(x / SceneWidth) * 100}%`;
                tag.style.top = `${(y / SceneHeight) * 100}%`;
                // a balloon above someone at a desk would cover the monitor
                tag.dataset.below = String(atDesk && y < SceneHeight / 2);
                tag.dataset.side = x < 60 ? "left" : x > SceneWidth - 60 ? "right" : "middle";
            }
        };
        const onChat = (id: string, text: string) => setChat(id == null ? null : { id, text });
        const scene = new OfficeScene(canvasRef.current, moveTags, onChat);
        sceneRef.current = scene;
        return () => scene.dispose();
    }, []);
    React.useEffect(() => {
        const scene = sceneRef.current;
        scene.setState(
            getPresent(run).map((agent) => ({
                id: agent.id,
                look: getAgentLook(agent),
                screen: getAgentScreen(run, agent),
                pose: getAgentPose(run, agent),
                helpers: agent.helpers,
                isNew:
                    run.parts?.some((part) => part.agentid === agent.id) || run.suggestion?.agents?.includes(agent.id),
            })),
            getBoardTasks(run),
            canResume(run)
        );
        const turns = (run.turns ?? []).map((turn) => turn.agentid);
        if (turns.length > 0) {
            const prevTurns = prevTurnsRef.current ?? turns;
            const finished = prevTurns.find((id) => !turns.includes(id));
            const started = turns.find((id) => !prevTurns.includes(id));
            if (finished != null && started != null) {
                scene.visit(finished, started);
            }
            prevTurnsRef.current = turns;
        }
    }, [run]);
    React.useEffect(() => {
        sceneRef.current.setVisible(visible && tabActive);
    }, [visible, tabActive]);

    return (
        <div className="flex h-full items-center justify-center overflow-hidden bg-black/30 p-2 [container-type:size]">
            <div
                className="relative"
                style={{
                    width: `min(100cqw, calc(100cqh * ${SceneWidth} / ${SceneHeight}))`,
                    aspectRatio: `${SceneWidth} / ${SceneHeight}`,
                }}
            >
                <canvas
                    ref={canvasRef}
                    width={SceneWidth}
                    height={SceneHeight}
                    className="block h-full w-full rounded [image-rendering:pixelated]"
                    role="img"
                    aria-label={t("Office with the agents")}
                />
                {getPresent(run).map((agent) => {
                    const bubble =
                        getAgentBubble(run, agent) ?? (chat?.id === agent.id ? { text: t(chat.text) } : null);
                    return (
                        <button
                            key={agent.id}
                            ref={(elem) => {
                                tagRefs.current[agent.id] = elem;
                            }}
                            className="group absolute h-[17%] w-[7%] -translate-x-1/2 -translate-y-full cursor-pointer"
                            aria-label={`${agent.name}, ${getStatusLabel(run, agent)}`}
                            onClick={() => setSelected(agent.id)}
                            onDoubleClick={() => model.openTerminal(agent.id)}
                        >
                            <span
                                className={cn(
                                    "absolute top-full left-1/2 -translate-x-1/2 rounded px-1.5 text-xs whitespace-nowrap",
                                    selected === agent.id ? "bg-accent-600" : "bg-black/80"
                                )}
                            >
                                {agent.name}
                            </span>
                            {bubble != null && (
                                <span
                                    className={cn(
                                        "absolute bottom-full left-1/2 z-10 -translate-x-1/2 rounded-md px-2 py-1 text-xs whitespace-nowrap text-black",
                                        "group-data-[below=true]:top-[calc(100%+20px)] group-data-[below=true]:bottom-auto",
                                        "group-data-[side=left]:left-0 group-data-[side=left]:translate-x-0",
                                        "group-data-[side=right]:right-0 group-data-[side=right]:left-auto group-data-[side=right]:translate-x-0",
                                        bubble.ask ? "bg-warning font-medium" : "bg-white"
                                    )}
                                >
                                    {bubble.text}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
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
};
const SeriousFindings = ["secret", "testdeleted", "testskipped"];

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
                    <ol className="list-decimal pl-5 text-secondary">
                        {run.plan.tasks.map((task, idx) => (
                            <li key={idx}>{task}</li>
                        ))}
                    </ol>
                    <PartList run={run} />
                    <div className="mt-1 text-xs text-muted">{t("Done when")}</div>
                    <ul className="list-disc pl-5 text-secondary">
                        {run.plan.criteria.map((item, idx) => (
                            <li key={idx}>{item}</li>
                        ))}
                    </ul>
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
    needsLimit?: boolean;
    // the ones that the user can leave out
    agents?: string[];
    command?: string;
    env?: OfficeEnvAsk;
};

function getStageAsk(run: OfficeRun): Omit<AskProps, "key"> {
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
        };
    }
    if (run.stage === "delivery") {
        return {
            text: isBlank(run.interrupted) ? (run.report?.summary ?? run.worksummary) : tMessage(run.interrupted),
            placeholder: "What should change in the work?",
            main:
                run.pr?.state === "open"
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
    const asks: AskProps[] = (run.questions ?? []).map((question) =>
        isBlank(question.command)
            ? {
                  key: `question:${question.agentid}:${question.text}`,
                  agentId: question.agentid,
                  text: getQuestionText(run, question),
                  placeholder: "Your answer",
                  main: { label: "Answer", action: "answer", needsText: true },
              }
            : getCommandAsk(run, question)
    );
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

function getResumeAsk(run: OfficeRun, text: string): AskProps {
    const overLimit = run.costlimit > 0 && getTotalUsage(run).costusd >= run.costlimit;
    return {
        key: "resume",
        agentId: getStoppedTurn(run)?.agentid ?? run.turns?.[0]?.agentid,
        text: tMessage(text),
        main: { label: "Resume", action: "resume" },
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
            className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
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
    const send = (action: string) =>
        model.act(
            action,
            {
                text,
                remember: action === "reject" && remember,
                agentid: ask.agentId,
                agents: ask.agents?.filter((id) => !leftOut.includes(id)),
                engine: isNewEngine ? engine : undefined,
                model: stoppedAgent != null && newModel != null ? newModel : undefined,
                costlimit: ask.needsLimit ? limit : undefined,
                askid: ask.env?.id,
                ...(plan != null && action === "approve" ? planCmds : null),
                env: ask.env != null && action === "allow" ? envValues : undefined,
            },
            onSent
        );
    const checks = run.reviews?.at(-1)?.checks;
    const hasWork = ["planapproval", "delivery", "blocked"].includes(ask.key);
    return (
        <div className="flex flex-col gap-2 rounded border border-warning bg-warning/10 p-2.5 text-sm">
            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap select-text">{ask.text}</div>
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
                    <ul className="list-disc pl-4 text-secondary">
                        {run.plan.criteria.map((item, idx) => (
                            <li key={idx}>{item}</li>
                        ))}
                    </ul>
                </div>
            )}
            {ask.key === "delivery" && checks?.length > 0 && (
                <div className="max-h-60 shrink-0 overflow-y-auto select-text">
                    <CheckList run={run} checks={checks} />
                </div>
            )}
            {(ask.key === "delivery" || ask.key === "blocked") && <Findings run={run} />}
            {hasWork && (
                <button
                    className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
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
                    className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
                    onClick={() => model.openTerminal(ask.agentId)}
                >
                    {t("Open the terminal of {0}", getMember(run, ask.agentId).name)}
                </button>
            )}
            {stoppedAgent != null && (
                <>
                    <button
                        className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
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
    return (
        <aside className="flex min-h-0 flex-col border-t border-border @max-w600:flex-1 @w600:w-[300px] @w600:shrink-0 @w600:border-t-0 @w600:border-l">
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="min-w-0 flex-1">{getHeadline(run)}</span>
                    {run.autonomous && (
                        <span
                            className="shrink-0 rounded bg-warning/20 px-1.5 text-xs text-warning"
                            title={t("The agents don't ask before running commands")}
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
                {!isWorking(run) && (
                    <button
                        className={isFinished(run) ? AccentButton : PlainButton}
                        title={t("Close the agents and put this goal away. You can open it again from the lobby.")}
                        disabled={busy}
                        onClick={() => model.act("lobby")}
                    >
                        {t("Back to lobby")}
                    </button>
                )}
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
            {showForm && (
                <div className="absolute inset-0 flex flex-col">
                    <div className="flex shrink-0 items-center gap-2 border-b border-border p-1 pl-4 text-sm">
                        {t("Lobby")}
                        <FindModels model={model} />
                    </div>
                    <GoalForm model={model} />
                </div>
            )}
        </div>
    );
};
