// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { SubBlock } from "@/app/block/block";
import { staticTabActiveAtom } from "@/app/store/tabactive";
import { cn, fireAndForget, formatRelativeTime, isBlank, makeIconClass } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { drawPortrait, getCharacter, PortraitSize } from "./characters";
import type { OfficeTab, OfficeViewModel } from "./office-model";
import {
    canResume,
    EngineLabels,
    findModel,
    getAgentBubble,
    getAgentPose,
    getBoardTasks,
    getHeadline,
    getSpeakerName,
    getStatusLabel,
    isFinished,
    RoleLabels,
    shellQuote,
    StageSteps,
} from "./office-util";
import { OfficeScene, SceneHeight, ScenePosition, SceneWidth } from "./officescene";

const AccentButton =
    "bg-accent/80 text-primary rounded hover:bg-accent transition-colors cursor-pointer px-3 py-1.5 text-sm font-medium disabled:opacity-50 disabled:cursor-default";
const PlainButton =
    "border border-border rounded hover:bg-hoverbg transition-colors cursor-pointer px-3 py-1.5 text-sm disabled:opacity-50 disabled:cursor-default";
const InputClass =
    "w-full rounded border border-border bg-black/30 px-2 py-1.5 text-sm text-primary outline-none focus:border-accent placeholder:text-muted";
const Tabs: { key: OfficeTab; label: string }[] = [
    { key: "room", label: "Office" },
    { key: "terminals", label: "Terminals" },
    { key: "work", label: "Work" },
];

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
    <label className="flex flex-col gap-1 text-xs text-secondary">
        <span>{label}</span>
        {children}
        {hint && <span className="text-muted">{hint}</span>}
    </label>
);

const ModelPicker = ({
    model,
    engine,
    value,
    onChange,
}: {
    model: OfficeViewModel;
    engine: string;
    value: string;
    onChange: (value: string) => void;
}) => {
    const engineModels = jotai.useAtomValue(model.modelsAtom)?.engines?.[engine];
    const finding = jotai.useAtomValue(model.findingModelsAtom);
    const current = findModel(engineModels, value);
    const defaultModel = findModel(engineModels, engineModels?.defaultmodel);
    return (
        <>
            <select
                className={cn(InputClass, "cursor-pointer")}
                value={current?.id ?? value}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">{defaultModel != null ? `Default (${defaultModel.label})` : "Default"}</option>
                {engineModels?.models?.map((item) => (
                    <option key={item.id} value={item.id}>
                        {item.label}
                    </option>
                ))}
                {!isBlank(value) && current == null && <option value={value}>{value} (not in the list)</option>}
            </select>
            <span className="text-muted">
                {isBlank(engineModels?.models?.[0]?.id) &&
                    (finding ? "Finding models…" : "Use Find models to see more.")}
                {(current ?? (isBlank(value) ? defaultModel : null))?.description}
            </span>
        </>
    );
};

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
                title="Ask Claude Code and Codex which models your accounts can use. Uses no tokens."
                disabled={finding}
                onClick={() => fireAndForget(() => model.findModels())}
            >
                {finding ? "Finding models…" : "Find models"}
            </button>
        </div>
    );
};

const Portrait = ({ role, className }: { role: string; className?: string }) => {
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    React.useEffect(() => drawPortrait(canvasRef.current, role), [role]);
    return (
        <canvas
            ref={canvasRef}
            width={PortraitSize}
            height={PortraitSize}
            className={cn("shrink-0 rounded [image-rendering:pixelated]", className)}
            aria-hidden
        />
    );
};

const TeamMemberForm = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => {
    const info = jotai.useAtomValue(model.infoAtom);
    return (
        <fieldset className="flex min-w-0 flex-col gap-2 rounded border border-border p-3">
            <legend className="px-1 text-sm font-medium">{RoleLabels[agent.role]}</legend>
            <div className="flex gap-3">
                <Portrait role={agent.role} className="h-18 w-18" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Field label="Name">
                        <input
                            className={InputClass}
                            maxLength={24}
                            value={agent.name}
                            onChange={(e) => model.updateAgent(agent.id, { name: e.target.value })}
                        />
                    </Field>
                    <div className="text-xs text-muted">{getCharacter(agent.role).motto}</div>
                </div>
            </div>
            <div className="flex flex-col gap-2">
                <Field label="Program">
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={agent.engine}
                        onChange={(e) => model.updateAgent(agent.id, { engine: e.target.value, model: "" })}
                    >
                        {Object.entries(EngineLabels).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                                {info?.engines != null && !info.engines[key] ? " (not installed)" : ""}
                            </option>
                        ))}
                    </select>
                </Field>
                <Field label="Model">
                    <ModelPicker
                        model={model}
                        engine={agent.engine}
                        value={agent.model ?? ""}
                        onChange={(value) => model.updateAgent(agent.id, { model: value })}
                    />
                </Field>
            </div>
            <Field label="Personality and expertise">
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={5}
                    placeholder="Optional"
                    value={agent.persona ?? ""}
                    onChange={(e) => model.updateAgent(agent.id, { persona: e.target.value })}
                />
            </Field>
        </fieldset>
    );
};

const GoalForm = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    const run = jotai.useAtomValue(model.runAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const setComposing = jotai.useSetAtom(model.composingAtom);
    const ready = info != null && isBlank(info.error) && !isBlank(form.goal);
    return (
        <form
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
            onSubmit={(e) => {
                e.preventDefault();
                model.start();
            }}
        >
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
            <div className="grid grid-cols-1 gap-3 @w600:grid-cols-3">
                {form.team.map((agent) => (
                    <TeamMemberForm key={agent.id} model={model} agent={agent} />
                ))}
            </div>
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
            {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{error}</div>}
            <div className="flex items-center gap-2">
                <button type="submit" className={AccentButton} disabled={!ready || busy}>
                    {busy ? "Starting…" : "Start"}
                </button>
                {run != null && (
                    <button type="button" className={PlainButton} onClick={() => setComposing(false)}>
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
    const prevTurnRef = React.useRef<string>(run.turnagentid);
    const tabActive = jotai.useAtomValue(staticTabActiveAtom);
    const [selected, setSelected] = jotai.useAtom(model.selectedAtom);

    React.useEffect(() => {
        const scene = new OfficeScene(canvasRef.current, (positions: ScenePosition[]) => {
            for (const { id, x, y } of positions) {
                const tag = tagRefs.current[id];
                if (tag != null) {
                    tag.style.left = `${(x / SceneWidth) * 100}%`;
                    tag.style.top = `${(y / SceneHeight) * 100}%`;
                }
            }
        });
        sceneRef.current = scene;
        return () => scene.dispose();
    }, []);
    React.useEffect(() => {
        const scene = sceneRef.current;
        scene.setState(
            run.team.map((agent) => ({ id: agent.id, role: agent.role, pose: getAgentPose(run, agent) })),
            getBoardTasks(run)
        );
        const prevTurn = prevTurnRef.current;
        if (!isBlank(run.turnagentid) && run.turnagentid !== prevTurn) {
            if (!isBlank(prevTurn)) {
                scene.visit(prevTurn, run.turnagentid);
            }
            prevTurnRef.current = run.turnagentid;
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
                    const bubble = getAgentBubble(run, agent);
                    return (
                        <button
                            key={agent.id}
                            ref={(elem) => {
                                tagRefs.current[agent.id] = elem;
                            }}
                            className="absolute h-[22%] w-[12%] -translate-x-1/2 -translate-y-full cursor-pointer"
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
                                        "absolute bottom-full left-1/2 -translate-x-1/2 rounded-md px-2 py-1 text-xs whitespace-nowrap text-black",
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

const AgentTerminals = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [selected, setSelected] = jotai.useAtom(model.selectedAtom);
    const current = run.team.find((agent) => agent.id === selected);
    return (
        <div className="flex h-full flex-col">
            <div className="flex shrink-0 gap-1 border-b border-border p-1">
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
                            className={cn(
                                "absolute inset-0 flex flex-col",
                                agent.id !== selected && "invisible pointer-events-none"
                            )}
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
    const current = StageSteps.findIndex((step) => step.stages.includes(run.stage));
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
    text: React.ReactNode;
    placeholder?: string;
    main?: { label: string; action: string; needsText?: boolean };
    other?: { label: string; action: string };
};

function getAsk(run: OfficeRun): AskProps {
    if (canResume(run)) {
        return { text: run.interrupted, main: { label: "Resume", action: "resume" } };
    }
    if (run.question != null) {
        return {
            text: run.question.text,
            placeholder: "Your answer",
            main: { label: "Answer", action: "answer", needsText: true },
        };
    }
    if (run.stage === "planapproval") {
        return {
            text: run.plan?.summary,
            placeholder: "What should change in the plan?",
            main: { label: "Approve plan", action: "approve" },
            other: { label: "Ask for changes", action: "reject" },
        };
    }
    if (run.stage === "delivery") {
        return {
            text: isBlank(run.interrupted) ? run.worksummary : run.interrupted,
            placeholder: "What should change in the work?",
            main: { label: "Approve delivery", action: "approve" },
            other: { label: "Ask for changes", action: "reject" },
        };
    }
    if (run.stage === "blocked") {
        return {
            text: run.blocked,
            placeholder: "Guidance for the developer (optional)",
            main: { label: "Try again", action: "continue" },
        };
    }
    return null;
}

const AskCard = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const setTab = jotai.useSetAtom(model.tabAtom);
    const [text, setText] = React.useState("");
    const [newModel, setNewModel] = React.useState<string>(null);
    const ask = getAsk(run);
    if (ask == null) {
        return null;
    }
    const stoppedAgent = canResume(run) ? run.team.find((agent) => agent.id === run.turnagentid) : null;
    const onSent = () => {
        setText("");
        setNewModel(null);
    };
    const send = (action: string) =>
        model.act(action, text, onSent, stoppedAgent != null && newModel != null ? newModel : undefined);
    const hasWork = run.stage === "planapproval" || run.stage === "delivery" || run.stage === "blocked";
    return (
        <div className="flex flex-col gap-2 rounded border border-warning bg-warning/10 p-2.5 text-sm">
            <div className="max-h-40 overflow-y-auto whitespace-pre-wrap select-text">{ask.text}</div>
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
                    <Field label={`Model of ${stoppedAgent.name}`}>
                        <ModelPicker
                            model={model}
                            engine={stoppedAgent.engine}
                            value={newModel ?? stoppedAgent.model ?? ""}
                            onChange={setNewModel}
                        />
                    </Field>
                </>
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
                        disabled={busy || isBlank(text)}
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

const Log = ({ run }: { run: OfficeRun }) => {
    const bottomRef = React.useRef<HTMLDivElement>(null);
    const count = run.log?.length ?? 0;
    React.useEffect(() => {
        bottomRef.current?.scrollIntoView({ block: "nearest" });
    }, [count, run.stage, run.question]);
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto text-sm select-text" aria-label="Messages">
            {(run.log ?? []).map((entry, idx) => (
                <div key={idx}>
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
                </div>
            ))}
            <div ref={bottomRef} />
        </div>
    );
};

const SidePanel = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const selected = jotai.useAtomValue(model.selectedAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const setComposing = jotai.useSetAtom(model.composingAtom);
    const agent = run.team.find((a) => a.id === selected) ?? run.team[0];
    return (
        <aside className="flex min-h-0 flex-col gap-3 border-t border-border p-3 @max-w600:flex-1 @w600:w-[300px] @w600:shrink-0 @w600:border-t-0 @w600:border-l">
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
            <AskCard key={`${run.runid}:${run.stage}:${run.question?.text ?? ""}`} model={model} run={run} />
            <Delivered run={run} />
            {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{error}</div>}
            <div className="flex items-center gap-2 text-xs text-secondary">
                <Portrait role={agent.role} className="h-8 w-8" />
                <div className="min-w-0 flex-1 truncate">
                    <span className="text-sm text-primary">{agent.name}</span> · {RoleLabels[agent.role]} ·{" "}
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
            <Log run={run} />
            <div className="flex">
                {isFinished(run) ? (
                    <button className={AccentButton} onClick={() => setComposing(true)}>
                        New goal
                    </button>
                ) : (
                    <button className={PlainButton} onClick={() => model.confirmCancel()}>
                        Stop
                    </button>
                )}
            </div>
        </aside>
    );
};

const RunView = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [tab, setTab] = jotai.useAtom(model.tabAtom);
    const showForm = jotai.useAtomValue(model.showFormAtom);
    const paneClass = (key: OfficeTab) => cn("absolute inset-0", tab !== key && "invisible pointer-events-none");
    return (
        <div className={cn("absolute inset-0 flex flex-col", showForm && "invisible pointer-events-none")}>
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
            <div className="flex min-h-0 flex-1 flex-col @w600:flex-row">
                <div className="relative min-h-[45%] min-w-0 flex-1">
                    <div className={paneClass("room")}>
                        <Room key={run.runid} model={model} run={run} visible={tab === "room" && !showForm} />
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
                <SidePanel model={model} run={run} />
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
                        New goal
                        <FindModels model={model} />
                    </div>
                    <GoalForm model={model} />
                </div>
            )}
        </div>
    );
};
