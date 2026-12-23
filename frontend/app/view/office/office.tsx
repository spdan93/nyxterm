// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { SubBlock } from "@/app/block/block";
import { staticTabActiveAtom } from "@/app/store/tabactive";
import { cn, fireAndForget, formatRelativeTime, HiddenPaneClass, isBlank, makeIconClass } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { ChatTab, OfficeTab, OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, ModelPicker, PlainButton, Portrait } from "./office-parts";
import { TeamSection } from "./office-team";
import {
    canResume,
    countTokens,
    countWorking,
    EngineLabels,
    formatCost,
    formatDuration,
    formatMemory,
    formatTokens,
    getAgentBubble,
    getAgentLook,
    getAgentPose,
    getAgentTitle,
    getBoardTasks,
    getGoalState,
    getHeadline,
    getLeader,
    getMonitorInfo,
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
    shellQuote,
    StageSteps,
    type TeamNote,
} from "./office-util";
import { OfficeScene, SceneHeight, SceneWidth, type ScenePosition } from "./officescene";
import { drawMonitor, getScreenKind, MonitorHeight, MonitorWidth } from "./officescreens";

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
    const error = jotai.useAtomValue(model.modelsErrorAtom);
    return (
        <div className="ml-auto flex min-w-0 items-center gap-2 text-xs text-muted">
            {!isBlank(error) ? (
                <span className="truncate text-warning" title={error}>
                    {error}
                </span>
            ) : (
                models?.updatedts > 0 && (
                    <span className="truncate">
                        Models updated {formatRelativeTime(models.updatedts).toLowerCase()}
                    </span>
                )
            )}
            <button
                type="button"
                className={cn(PlainButton, "shrink-0 px-2 py-0.5 text-xs text-secondary")}
                title="Ask the installed programs which models your accounts can use. Uses no tokens."
                disabled={finding}
                onClick={() => fireAndForget(() => model.findModels())}
            >
                {finding ? "Finding models…" : "Find models"}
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
            placeholder="No limit"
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
        {auto != null && <option value={0}>Automatic ({auto} on this computer)</option>}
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
        <section className="flex shrink-0 flex-col gap-1.5" aria-label="Saved goals">
            <h3 className="text-sm font-medium">Saved goals</h3>
            <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                {goals.map((goal) => (
                    <li key={goal.runid} className="flex items-center gap-3 rounded border border-border px-3 py-2">
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-sm" title={goal.goal}>
                                {goal.goal}
                            </div>
                            <div className="truncate text-xs text-muted" title={goal.dir}>
                                <span className={cn(!isGoalFinished(goal) && "text-warning")}>
                                    {getGoalState(goal)}
                                </span>{" "}
                                · {goal.dir.split("/").pop()} · US$ {goal.costusd.toFixed(2)} ·{" "}
                                {formatRelativeTime(goal.updatedts)}
                            </div>
                        </div>
                        <button
                            type="button"
                            className={cn(PlainButton, "shrink-0")}
                            disabled={busy}
                            onClick={() => model.openGoal(goal.runid)}
                        >
                            Open
                        </button>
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
                    {formatCost(usage)}
                    {run.costlimit > 0 && ` of ${run.costlimit.toFixed(2)}`}
                </span>
                <span>{formatTokens(countTokens(usage))} tokens</span>
                <span>{formatDuration(run.activems)}</span>
                <span>{formatMemory(memory)}</span>
                <span title="Agents working now, and how many can work at the same time">
                    {countWorking(run)} of {run.maxactive} working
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
                                <th className="font-normal">Agent</th>
                                <th className="font-normal">Cost</th>
                                <th className="font-normal">New</th>
                                <th className="font-normal">From cache</th>
                                <th className="font-normal">Written</th>
                                <th className="font-normal">Memory</th>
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
                        The cost is what the API would charge. On a plan you don&apos;t pay it; the plan percentages are
                        what counts.
                        {usage.noprice && " Some tokens come from a model without a known price, so they aren't in it."}
                    </div>
                    {!isFinished(run) && (
                        <label className="flex items-center gap-2">
                            <span className="shrink-0">Agents working at the same time</span>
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
                            <span className="shrink-0">Cost limit in US$ (optional)</span>
                            <div className="w-24">
                                <LimitInput value={limit ?? run.costlimit ?? 0} onChange={setLimit} />
                            </div>
                            <button className={cn(PlainButton, "py-1 text-xs")} disabled={busy || limit == null}>
                                Save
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
            <Field label="Goal">
                <textarea
                    className={cn(InputClass, "min-h-20 resize-y")}
                    autoFocus
                    placeholder="What should the team deliver? Say how you will know it is right."
                    value={form.goal}
                    onChange={(e) => model.updateForm({ goal: e.target.value })}
                />
            </Field>
            <Field label="Project folder">
                <input
                    className={cn(InputClass, "font-mono")}
                    placeholder="/path/to/project"
                    value={form.dir}
                    onChange={(e) => model.setDir(e.target.value)}
                />
            </Field>
            {!isBlank(form.dir) && !isBlank(info?.error) && <div className="text-xs text-warning">{info.error}</div>}
            {info?.isrepo && info.dirty && (
                <div className="text-xs text-warning">
                    This project has uncommitted changes. The team starts from the last commit and won't see them.
                </div>
            )}
            <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
                <Field
                    label="Test command"
                    hint="NyxTerm runs it after each round. The work only moves on when it passes."
                >
                    <input
                        className={cn(InputClass, "font-mono")}
                        placeholder="npm test"
                        value={form.testcmd}
                        onChange={(e) => model.setCmd("testcmd", e.target.value)}
                    />
                </Field>
                <Field label="Setup command" hint="Runs once in the team's separate copy of the project.">
                    <input
                        className={cn(InputClass, "font-mono")}
                        placeholder="Optional"
                        value={form.setupcmd}
                        onChange={(e) => model.setCmd("setupcmd", e.target.value)}
                    />
                </Field>
            </div>
            <TeamSection model={model} />
            <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                    type="checkbox"
                    className="mt-1 cursor-pointer"
                    checked={form.autonomous}
                    onChange={(e) => model.updateForm({ autonomous: e.target.checked })}
                />
                <span>
                    Autonomous mode
                    <span className={cn("block text-xs", form.autonomous ? "text-warning" : "text-muted")}>
                        The agents run any command without asking you, with the same access to this computer that you
                        have. You still approve the plan and the delivery.
                    </span>
                </span>
            </label>
            <div className="max-w-80">
                <Field
                    label="Agents working at the same time"
                    hint="More of them finish sooner and use more memory. The others wait for a free place."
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
                    label="When the plan of a program runs out"
                    hint="Everyone who used it goes on with the program you choose, for that goal only."
                >
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={form.fallback}
                        onChange={(e) => model.updateForm({ fallback: e.target.value })}
                    >
                        <option value="">Stop and ask me</option>
                        {Object.entries(EngineLabels)
                            .filter(([key]) => info?.engines?.[key])
                            .map(([key, label]) => (
                                <option key={key} value={key}>
                                    Go on with {label}
                                </option>
                            ))}
                    </select>
                </Field>
            </div>
            <div className="max-w-80">
                <Field
                    label="Cost limit for this goal in US$ (optional)"
                    hint="Leave it empty to work without a limit. With one, the office stops and asks you when what the API would charge gets there."
                >
                    <LimitInput value={form.costlimit} onChange={(costlimit) => model.updateForm({ costlimit })} />
                </Field>
            </div>
            {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{error}</div>}
            <div className="flex items-center gap-2">
                <button type="submit" className={AccentButton} disabled={!ready || busy}>
                    {busy ? "Starting…" : "Start"}
                </button>
                {run != null && (
                    <button type="button" className={PlainButton} onClick={() => model.openGoal(run.runid)}>
                        Back
                    </button>
                )}
                <span className="text-xs text-muted">
                    The agents use the accounts already signed in on this computer.
                </span>
            </div>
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
            run.team.map((agent) => ({
                id: agent.id,
                look: getAgentLook(agent),
                screen: getScreenKind(agent.role),
                pose: getAgentPose(run, agent),
                helpers: agent.helpers,
                isNew: agent.id === run.hire?.agentid,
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
                    aria-label="Office with the agents"
                />
                {run.team.map((agent) => {
                    const bubble = getAgentBubble(run, agent) ?? (chat?.id === agent.id ? { text: chat.text } : null);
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
                                ? "Not used yet"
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
    React.useEffect(() => {
        if (!shown) {
            return;
        }
        const info = getMonitorInfo(run, agent);
        const draw = () => drawMonitor(canvasRef.current, info, frameRef.current);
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
    }, [run, agent, shown]);
    return (
        <canvas
            ref={canvasRef}
            width={MonitorWidth}
            height={MonitorHeight}
            className="aspect-[640/380] w-full shrink-0 rounded border border-border"
            role="img"
            aria-label={`The screen of ${agent.name}`}
        />
    );
};

const AgentTerminals = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [selected, setSelected] = jotai.useAtom(model.selectedAtom);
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
                        onClick={() => setSelected(agent.id)}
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
                        {current?.name} hasn't started yet. The terminal opens on their first task.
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
        <Section title="From the specialists">
            {opinions.map((opinion, idx) => (
                <div key={idx} className="flex flex-col gap-1 text-secondary">
                    <div>
                        <span className="font-medium text-primary">{getSpeakerName(run, opinion.agentid)}</span>{" "}
                        <span className={cn("text-xs", opinion.verdict === "block" ? "text-warning" : "text-muted")}>
                            {MomentLabels[opinion.moment]}
                            {opinion.verdict === "block" && (opinion.overruled ? ", objection set aside" : ", objects")}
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
                                Copy
                            </button>
                        </div>
                    )}
                    {opinion.notes?.length > 0 && (
                        <details>
                            <summary className="cursor-pointer text-xs text-muted">Notes to the team</summary>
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

const Work = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const diff = jotai.useAtomValue(model.diffAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const diffLines = React.useMemo(() => (isBlank(diff) ? null : diff.split("\n")), [diff]);
    return (
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 text-sm select-text">
            <Section title="Goal">
                <p className="whitespace-pre-wrap text-secondary">{run.goal}</p>
            </Section>
            {run.plan != null && (
                <Section title="Plan">
                    <p className="whitespace-pre-wrap text-secondary">{run.plan.summary}</p>
                    <ol className="list-decimal pl-5 text-secondary">
                        {run.plan.tasks.map((task, idx) => (
                            <li key={idx}>{task}</li>
                        ))}
                    </ol>
                    <div className="mt-1 text-xs text-muted">Done when</div>
                    <ul className="list-disc pl-5 text-secondary">
                        {run.plan.criteria.map((item, idx) => (
                            <li key={idx}>{item}</li>
                        ))}
                    </ul>
                </Section>
            )}
            <Opinions run={run} />
            {run.tests?.length > 0 && (
                <Section title="Tests">
                    {run.tests.map((test, idx) => (
                        <details key={idx}>
                            <summary className="cursor-pointer text-secondary">
                                {test.attempt === 0 ? "Before any change" : `Round ${test.attempt}`}:{" "}
                                <span className={test.passed ? "text-[#76c266]" : "text-error"}>
                                    {test.passed ? "passed" : "failed"}
                                </span>{" "}
                                in {(test.durationms / 1000).toFixed(1)} s
                            </summary>
                            <pre className="mt-1 max-h-60 overflow-auto rounded bg-black/30 p-2 font-mono text-xs whitespace-pre-wrap">
                                {test.output || "(no output)"}
                            </pre>
                        </details>
                    ))}
                </Section>
            )}
            {run.reviews?.length > 0 && (
                <Section title="Reviews">
                    {run.reviews.map((review, idx) => (
                        <div key={idx} className="text-secondary">
                            <span className={review.approved ? "text-[#76c266]" : "text-warning"}>
                                {review.approved ? "Approved" : "Changes requested"}
                            </span>
                            : {review.summary}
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
                <Section title="Changes">
                    <pre className="overflow-x-auto font-mono text-xs text-secondary">{run.diffstat}</pre>
                    {diffLines == null ? (
                        <button
                            className={cn(PlainButton, "self-start")}
                            disabled={busy}
                            onClick={() => model.loadDiff()}
                        >
                            Show the code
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
                        {step.label}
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
};

function getStageAsk(run: OfficeRun): Omit<AskProps, "key"> {
    if (run.stage === "hiring") {
        const tasks = run.hire.tasks.map((number) => `${number}. ${run.plan?.tasks?.[number - 1] ?? ""}`).join("\n");
        return {
            text: `${getSpeakerName(run, run.hire.askedby)} wants a second developer to work at the same time, on a separate copy of the project.\n\n${run.hire.reason}\n\nFor the second developer:\n${tasks}`,
            placeholder: "Something the developers should know (optional)",
            main: { label: "Bring the second developer", action: "approve" },
            other: { label: "Go on without", action: "reject" },
        };
    }
    if (run.stage === "planapproval") {
        return {
            text: run.plan?.summary,
            placeholder: "What should change in the plan?",
            main: { label: "Approve plan", action: "approve" },
            other: { label: "Ask for changes", action: "reject", needsText: true },
        };
    }
    if (run.stage === "delivery") {
        return {
            text: isBlank(run.interrupted) ? run.worksummary : run.interrupted,
            placeholder: "What should change in the work?",
            main: { label: "Approve delivery", action: "approve" },
            other: { label: "Ask for changes", action: "reject", needsText: true },
        };
    }
    if (run.stage === "blocked") {
        const advice = run.opinions?.findLast((opinion) => opinion.moment === "stuck")?.summary;
        return {
            text: isBlank(advice) ? run.blocked : `${run.blocked}\n\n${advice}`,
            placeholder: "Guidance for the developer (optional)",
            main: { label: "Try again", action: "continue" },
            other: run.canaccept ? { label: "Accept as it is", action: "accept" } : undefined,
        };
    }
    return null;
}

// Several agents can wait for the user at the same time, each with a card.
function getAsks(run: OfficeRun): AskProps[] {
    if (!isBlank(run.interrupted) && canResume(run)) {
        return [getResumeAsk(run, run.interrupted)];
    }
    const asks: AskProps[] = (run.questions ?? []).map((question) => ({
        key: `question:${question.agentid}:${question.text}`,
        agentId: question.agentid,
        text: `${getSpeakerName(run, question.agentid)}: ${question.text}`,
        placeholder: "Your answer",
        main: { label: "Answer", action: "answer", needsText: true },
    }));
    if (canResume(run)) {
        asks.push(getResumeAsk(run, getStoppedTurn(run).problem));
    }
    const stageAsk = getStageAsk(run);
    return stageAsk == null ? asks : [...asks, { ...stageAsk, key: run.stage }];
}

function getResumeAsk(run: OfficeRun, text: string): AskProps {
    const overLimit = run.costlimit > 0 && getTotalUsage(run).costusd >= run.costlimit;
    return {
        key: "resume",
        agentId: getStoppedTurn(run)?.agentid ?? run.turns?.[0]?.agentid,
        text,
        main: { label: "Resume", action: "resume" },
        needsLimit: overLimit,
    };
}

const AskCard = ({ model, run, ask }: { model: OfficeViewModel; run: OfficeRun; ask: AskProps }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const setTab = jotai.useSetAtom(model.tabAtom);
    const [text, setText] = React.useState("");
    const [newModel, setNewModel] = React.useState<string>(null);
    const [newEngine, setNewEngine] = React.useState<string>(null);
    const engines = jotai.useAtomValue(model.infoAtom)?.engines;
    const [newLimit, setNewLimit] = React.useState<number>(null);
    const stoppedAgent = ask.main?.action === "resume" ? run.team.find((agent) => agent.id === ask.agentId) : null;
    const onSent = () => {
        setText("");
        setNewModel(null);
        setNewEngine(null);
    };
    const engine = newEngine ?? stoppedAgent?.engine;
    const isNewEngine = engine !== stoppedAgent?.engine;
    const limit = newLimit ?? run.costlimit * 2;
    const send = (action: string) =>
        model.act(
            action,
            {
                text,
                agentid: ask.agentId,
                engine: isNewEngine ? engine : undefined,
                model: stoppedAgent != null && newModel != null ? newModel : undefined,
                costlimit: ask.needsLimit ? limit : undefined,
            },
            onSent
        );
    const hasWork = run.stage === "planapproval" || run.stage === "delivery" || run.stage === "blocked";
    return (
        <div className="flex flex-col gap-2 rounded border border-warning bg-warning/10 p-2.5 text-sm">
            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap select-text">{ask.text}</div>
            {hasWork && (
                <button
                    className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
                    onClick={() => setTab("work")}
                >
                    {run.stage === "planapproval" ? "Read the full plan" : "See the changes, tests and reviews"}
                </button>
            )}
            {stoppedAgent != null && (
                <>
                    <button
                        className="cursor-pointer self-start text-xs text-accent-300 hover:underline"
                        onClick={() => model.openTerminal(stoppedAgent.id)}
                    >
                        Open the terminal of {stoppedAgent.name}
                    </button>
                    <Field
                        label="Program"
                        hint={
                            isNewEngine
                                ? `Everyone who uses ${EngineLabels[stoppedAgent.engine]} changes, until the end of this goal.`
                                : isPlanLimit(ask.text)
                                  ? "The plan ran out. You can go on with another program, or resume when it renews."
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
                    <Field label={`Model of ${stoppedAgent.name}`}>
                        <ModelPicker
                            model={model}
                            engine={engine}
                            value={newModel ?? (isNewEngine ? "" : (stoppedAgent.model ?? ""))}
                            onChange={setNewModel}
                        />
                    </Field>
                </>
            )}
            {ask.needsLimit && (
                <Field label="New cost limit in US$ (empty for none)">
                    <LimitInput value={limit} onChange={setNewLimit} />
                </Field>
            )}
            {ask.placeholder != null && (
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    placeholder={ask.placeholder}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
            )}
            <div className="flex flex-wrap gap-2">
                <button
                    className={AccentButton}
                    disabled={busy || (ask.main.needsText && isBlank(text))}
                    onClick={() => send(ask.main.action)}
                >
                    {ask.main.label}
                </button>
                {ask.other != null && (
                    <button
                        className={PlainButton}
                        disabled={busy || (ask.other.needsText && isBlank(text))}
                        onClick={() => send(ask.other.action)}
                    >
                        {ask.other.label}
                    </button>
                )}
            </div>
        </div>
    );
};

const Delivered = ({ run }: { run: OfficeRun }) => {
    const cmd = `git -C ${shellQuote(run.dir)} merge ${run.branch}`;
    if (run.stage !== "done") {
        return null;
    }
    return (
        <div className="flex flex-col gap-1.5 rounded border border-border p-2.5 text-sm">
            <div>
                The work is on branch <code className="font-mono text-xs break-all select-text">{run.branch}</code>.
                Nothing was merged or pushed. To bring it in:
            </div>
            <code className="rounded bg-black/30 p-1.5 font-mono text-xs break-all select-text">{cmd}</code>
            <button className={cn(PlainButton, "self-start")} onClick={() => navigator.clipboard.writeText(cmd)}>
                Copy
            </button>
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
                {request.label}
            </button>
            {request.hint != null && <div className="text-xs text-muted">{request.hint}</div>}
        </div>
    );
};

const Log = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => (
    <>
        {(run.log ?? []).map((entry, idx) => (
            <div key={idx} className={cn(entry.from === "user" && "rounded bg-hoverbg px-2 py-1")}>
                <span className="font-medium text-accent-300">{getSpeakerName(run, entry.from)}</span>{" "}
                <span
                    className={cn(
                        "whitespace-pre-wrap text-secondary [overflow-wrap:anywhere]",
                        entry.kind === "good" && "text-[#76c266]",
                        entry.kind === "bad" && "text-warning"
                    )}
                >
                    {entry.text}
                </span>
                <Request model={model} run={run} index={idx} />
            </div>
        ))}
    </>
);

const TeamNotes = ({ notes, run }: { notes: TeamNote[]; run: OfficeRun }) => {
    if (notes.length === 0) {
        return <div className="text-muted">The agents haven&apos;t written to each other yet.</div>;
    }
    return (
        <>
            {notes.map((note, idx) => (
                <div key={idx}>
                    <span className="font-medium text-accent-300">{getSpeakerName(run, note.from)}</span>{" "}
                    <span className="text-xs text-muted">to {note.to}</span>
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
        return `${leader.name} is answering…`;
    }
    if (!isBlank(run.interrupted)) {
        return `${leader.name} answers when you resume.`;
    }
    return `${leader.name} is busy with the work and answers along the way.`;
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
    const leader = getLeader(run);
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
                        {item.label}
                        {item.key === "team" && notes.length > 0 && ` (${notes.length})`}
                    </button>
                ))}
            </div>
            <div
                ref={listRef}
                className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto text-sm select-text"
                aria-label="Messages"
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
                        placeholder={`Write to the team. ${leader.name} answers.`}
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
                        Send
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
    const agent = run.team.find((a) => a.id === selected) ?? run.team[0];
    return (
        <aside className="flex min-h-0 flex-col border-t border-border @max-w600:flex-1 @w600:w-[300px] @w600:shrink-0 @w600:border-t-0 @w600:border-l">
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="min-w-0 flex-1">{getHeadline(run)}</span>
                    {run.autonomous && (
                        <span
                            className="shrink-0 rounded bg-warning/20 px-1.5 text-xs text-warning"
                            title="The agents don't ask before running commands"
                        >
                            Autonomous
                        </span>
                    )}
                </div>
                <Stages run={run} />
                {getAsks(run).map((ask) => (
                    <AskCard key={`${run.runid}:${ask.key}`} model={model} run={run} ask={ask} />
                ))}
                <Delivered run={run} />
                {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{error}</div>}
                <div className="flex items-center gap-2 text-xs text-secondary">
                    <Portrait look={getAgentLook(agent)} className="h-8 w-8" />
                    <div className="min-w-0 flex-1 truncate">
                        <span className="text-sm text-primary">{agent.name}</span> · {getAgentTitle(agent)} ·{" "}
                        {EngineLabels[agent.engine]} · {getStatusLabel(run, agent)}
                    </div>
                    {!isBlank(agent.blockid) && (
                        <button
                            className="cursor-pointer text-accent-300 hover:underline"
                            onClick={() => model.openTerminal(agent.id)}
                        >
                            Terminal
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
                        title="Close every agent now. The work stays, and you can resume."
                        onClick={() => model.stopAll()}
                    >
                        Stop everything
                    </button>
                )}
                {!isWorking(run) && (
                    <button
                        className={isFinished(run) ? AccentButton : PlainButton}
                        title="Close the agents and put this goal away. You can open it again from the lobby."
                        disabled={busy}
                        onClick={() => model.act("lobby")}
                    >
                        Back to lobby
                    </button>
                )}
                {!isFinished(run) && (
                    <button className={PlainButton} onClick={() => model.confirmCancel()}>
                        End goal
                    </button>
                )}
            </div>
        </aside>
    );
};

const RunView = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [tab, setTab] = jotai.useAtom(model.tabAtom);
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
                        onClick={() => setTab(item.key)}
                    >
                        {item.label}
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
                        Lobby
                        <FindModels model={model} />
                    </div>
                    <GoalForm model={model} />
                </div>
            )}
        </div>
    );
};
