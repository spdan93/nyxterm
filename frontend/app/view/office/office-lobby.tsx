// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { formatDecimal, t, tMessage } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { AgentEditor } from "./office-agent";
import { Catalog } from "./office-catalog";
import { ProjectChecks } from "./office-checks";
import { ProjectNotes, Repositories } from "./office-delivery";
import { ProjectFolder } from "./office-folder";
import { GoalList, IssuePicker, useOfficeGoals } from "./office-goals";
import type { LobbyTab, OfficeForm, OfficeViewModel } from "./office-model";
import { Numbers } from "./office-numbers";
import {
    AccentButton,
    ActivePicker,
    CardClass,
    ChoiceMenu,
    Field,
    InputClass,
    LimitInput,
    LinkButton,
    PlainButton,
    Portrait,
} from "./office-parts";
import { PlanLimitChoice, PlanWarning } from "./office-plan";
import { NewRules, ProjectMemory } from "./office-project";
import { LobbyRoom } from "./office-room";
import { NewAgentChoices, NewOffice } from "./office-setup";
import { ProjectTeam } from "./office-share";
import { Storage } from "./office-storage";
import { TeamTab } from "./office-team";
import {
    EngineLabels,
    getAgentLook,
    getAgentTitle,
    getMainName,
    getModelErrors,
    getNewerPrograms,
    getPresence,
    getRoomSeed,
    hasShortPath,
    isGoalFinished,
    matchesPreset,
    PresenceLabels,
    TeamPresets,
} from "./office-util";

const LobbyTabs: { key: LobbyTab; label: string }[] = [
    { key: "home", label: "Home" },
    { key: "team", label: "Team" },
    { key: "project", label: "Project" },
];

const CostLimits = [0, 2, 5, 10, 25];

// The text is the start of a goal, which the user finishes.
const SoftwareStarters: { label: string; text: string }[] = [
    { label: "Fix an error", text: "Fix this error: " },
    { label: "Create a new screen", text: "Create a screen where people can " },
    { label: "Review the security", text: "Review the security of this project and fix what is wrong, starting with " },
];
const OwnStarters: { label: string; text: string }[] = [
    { label: "Make something new", text: "Make " },
    { label: "Improve what exists", text: "Improve " },
    { label: "Review the last work", text: "Review the last work and say what to change in " },
];

const OfficeSwitch = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const offices = jotai.useAtomValue(model.infoAtom)?.offices ?? [];
    const setPanel = jotai.useSetAtom(model.officePanelAtom);
    const choices = offices.map((item) => ({
        key: item.id,
        label: item.name,
        hint: item.team.length === 1 ? t("1 agent") : t("{0} agents", item.team.length),
    }));
    return (
        <ChoiceMenu
            label={t("Office")}
            value={office.id}
            shown={office.name}
            choices={[
                ...choices,
                { key: "new", label: t("New office"), hint: t("From a ready-made one, a copy or from scratch") },
            ]}
            onChoose={(key) => (key === "new" ? setPanel("new") : model.chooseOffice(key))}
        />
    );
};

const TeamChoice = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const mainName = getMainName(office);
    if (office.kind !== "software") {
        const count = office.team.filter((agent) => getPresence(agent) !== "never").length;
        return (
            <ChoiceMenu
                label={t("Team")}
                value=""
                shown={count === 1 ? t("{0} puts it together", mainName) : t("{0} agents", count)}
                choices={[
                    {
                        key: "team",
                        label: t("Organize the team"),
                        hint: t("Who takes part always, if needed or never"),
                    },
                ]}
                onChoose={() => model.openLobbyTab("team")}
            />
        );
    }
    const preset = TeamPresets.find((item) => matchesPreset(office, item));
    return (
        <ChoiceMenu
            label={t("Team")}
            value={matchesPreset(office, null) ? "main" : (preset?.label ?? "")}
            shown={t("Chosen by you")}
            choices={[
                {
                    key: "main",
                    label: t("{0} chooses", mainName),
                    hint: t("Calls the others when the goal needs them, and you confirm."),
                },
                ...TeamPresets.map((item) => ({ key: item.label, label: t(item.label), hint: t(item.hint) })),
            ]}
            onChoose={(key) => model.choosePreset(TeamPresets.find((item) => item.label === key) ?? null)}
        />
    );
};

const Freedoms: { key: "autonomous" | "autoplan" | "autochange"; label: string; hint: string }[] = [
    {
        key: "autonomous",
        label: "Run commands without asking",
        hint: "Claude Code reviews each one before it runs, and Codex can't write outside the project's copy. OpenCode has neither protection.",
    },
    {
        key: "autoplan",
        label: "Start without my ok on the plan",
        hint: "You read the plan while the work goes on. A plan with a new command for the tests still waits for you.",
    },
    {
        key: "autochange",
        label: "Change the plan or the direction without asking",
        hint: "The team notes each change and why, and you see them all in the delivery. Otherwise it stops and asks you first.",
    },
];

const ApprovalChoice = ({ model, form }: { model: OfficeViewModel; form: OfficeForm }) => {
    const waits = [
        !form.autonomous && t("commands"),
        !form.autoplan && t("plan"),
        !form.autochange && t("plan changes"),
        t("delivery"),
    ].filter(Boolean);
    const isFree = form.autonomous || form.autoplan || form.autochange;
    const shown = waits.join(", ");
    return (
        <ChoiceMenu
            label={t("Waits for your ok")}
            value=""
            shown={shown.charAt(0).toUpperCase() + shown.slice(1)}
            // wide enough for the longest text, or the button would move to another line while its menu is open
            buttonClass={cn("w-76", isFree && "text-warning")}
            choices={[]}
            onChoose={() => {}}
        >
            <div className="flex flex-col gap-2.5 px-2.5 py-1.5">
                <div className="text-xs text-muted">{t("In this goal, the team may:")}</div>
                {Freedoms.map((item) => (
                    <label key={item.key} className="flex cursor-pointer gap-2 text-sm">
                        <input
                            type="checkbox"
                            className="mt-1 shrink-0 cursor-pointer"
                            checked={form[item.key]}
                            onChange={(e) => model.updateForm({ [item.key]: e.target.checked })}
                        />
                        <span className="flex min-w-0 flex-col">
                            {t(item.label)}
                            <span className="text-xs text-muted">{t(item.hint)}</span>
                        </span>
                    </label>
                ))}
                <div className="border-t border-border pt-2 text-xs text-secondary">
                    {t("The delivery always waits for your ok. The next goal starts with everything off again.")}
                </div>
            </div>
        </ChoiceMenu>
    );
};

const PathLabels: Record<string, string> = { "": "By the size of the goal", short: "Short", full: "Full" };

const Choices = ({ model, form }: { model: OfficeViewModel; form: OfficeForm }) => {
    const { office } = form;
    if (office == null) {
        return null;
    }
    const formatLimit = (limit: number) => (limit > 0 ? `US$ ${formatDecimal(limit, 2)}` : t("No limit"));
    return (
        <div className="-ml-2.5 flex flex-wrap items-center gap-1">
            <TeamChoice model={model} office={office} />
            {hasShortPath(office) && (
                <ChoiceMenu
                    label={t("Path")}
                    value={form.path}
                    shown={t(PathLabels[form.path])}
                    choices={[
                        {
                            key: "",
                            label: t("{0} chooses", getMainName(office)),
                            hint: t("By the size of the goal. You can change it when the plan arrives."),
                        },
                        {
                            key: "short",
                            label: t("Short"),
                            hint: t("One agent plans, does and reports, and another one reviews. For small requests."),
                        },
                        {
                            key: "full",
                            label: t("Full"),
                            hint: t("{0} plans with the specialists that the goal needs.", getMainName(office)),
                        },
                    ]}
                    onChoose={(path) => model.updateForm({ path })}
                />
            )}
            <ChoiceMenu
                label={t("New agents")}
                value={office.newagents ?? "free"}
                choices={[
                    {
                        key: "free",
                        label: t(NewAgentChoices.free),
                        hint: t("{0} creates one when nobody here can do it. You see the reason.", getMainName(office)),
                    },
                    { key: "ask", label: t(NewAgentChoices.ask) },
                    { key: "never", label: t(NewAgentChoices.never) },
                ]}
                onChoose={(newagents) => model.setOffice({ newagents })}
            />
            <ChoiceMenu
                label={t("Cost limit")}
                value={String(form.costlimit ?? 0)}
                shown={formatLimit(form.costlimit)}
                choices={CostLimits.map((limit) => ({ key: String(limit), label: formatLimit(limit) }))}
                onChoose={(key) => model.updateForm({ costlimit: Number(key) })}
            >
                <div className="px-2.5 py-1.5">
                    <Field
                        label={t("Another limit for this goal, in US$")}
                        hint={t("The office stops and asks you when what the API would charge gets there.")}
                    >
                        <LimitInput value={form.costlimit} onChange={(costlimit) => model.updateForm({ costlimit })} />
                    </Field>
                </div>
            </ChoiceMenu>
            <PlanLimitChoice model={model} form={form} />
            <ApprovalChoice model={model} form={form} />
        </div>
    );
};

const ProjectLine = ({ model, info }: { model: OfficeViewModel; info: OfficeProjectInfo }) => (
    <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
        <i className="fa-regular fa-folder" aria-hidden />
        <span className="shrink-0 text-secondary">{model.getProjectName()}</span>
        <span className="min-w-0 truncate">{isBlank(info.remote) ? info.root : t("On the server")}</span>
        <button
            type="button"
            className={cn(LinkButton, "ml-auto shrink-0 text-xs")}
            onClick={() => model.openLobbyTab("project")}
        >
            {t("Another project")}
        </button>
    </div>
);

const Composer = ({ model, hasOthers }: { model: OfficeViewModel; hasOthers: boolean }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    const run = jotai.useAtomValue(model.runAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const notice = jotai.useAtomValue(model.noticeAtom);
    const goalRef = React.useRef<HTMLTextAreaElement>(null);
    const hasProject = !isBlank(info?.root) && isBlank(info.error);
    const ready = hasProject && !isBlank(form.goal);
    const starters = form.office?.kind === "own" ? OwnStarters : SoftwareStarters;
    const mainName = form.office == null ? "" : getMainName(form.office);
    return (
        <form
            className={cn(CardClass, "flex flex-col gap-3 p-4 focus-within:border-accent")}
            onSubmit={(e) => {
                e.preventDefault();
                model.start();
            }}
        >
            <label className="flex flex-col gap-2">
                <span className="text-lg font-semibold">{t("What will the team do?")}</span>
                <textarea
                    ref={goalRef}
                    className="field-sizing-content max-h-60 min-h-14 resize-none bg-transparent text-base text-primary outline-none placeholder:text-muted"
                    autoFocus
                    placeholder={t("Write as you would to a person. {0} asks for what is missing.", mainName)}
                    value={form.goal}
                    onChange={(e) => model.updateForm({ goal: e.target.value })}
                />
            </label>
            {isBlank(form.goal) && (
                <div className="flex flex-wrap gap-1.5">
                    {starters.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            className="cursor-pointer rounded-full border border-border px-3 py-1 text-xs text-secondary hover:bg-hover hover:text-primary"
                            onClick={() => {
                                model.updateForm({ goal: t(item.text) });
                                goalRef.current?.focus();
                            }}
                        >
                            {t(item.label)}
                        </button>
                    ))}
                </div>
            )}
            {hasProject && <IssuePicker model={model} />}
            {hasProject ? <ProjectLine model={model} info={info} /> : <ProjectFolder model={model} />}
            <PlanWarning model={model} />
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <div className="min-w-0 flex-1 basis-full @min-[860px]:basis-80">
                    <Choices model={model} form={form} />
                </div>
                <div className="ml-auto flex items-center gap-2">
                    {run != null && (
                        <button type="button" className={PlainButton} onClick={() => model.openGoal(run.runid)}>
                            {t("Back")}
                        </button>
                    )}
                    <button
                        type="button"
                        className={PlainButton}
                        disabled={!ready || busy}
                        title={t("It starts by itself when nobody else works on this project.")}
                        onClick={() => model.addToQueue()}
                    >
                        {t("Add to the queue")}
                    </button>
                    <button
                        type="submit"
                        className={cn(AccentButton, "px-4")}
                        disabled={!ready || busy}
                        title={t("Each goal works in a copy of its own, so it can go on next to others.")}
                    >
                        {t(busy ? "Starting…" : "Start")}
                    </button>
                </div>
            </div>
            {hasOthers && (
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1 cursor-pointer"
                        checked={form.afterlast}
                        onChange={(e) => model.updateForm({ afterlast: e.target.checked })}
                    />
                    <span>
                        {t("In the queue, wait for the result of the goal before")}
                        <span className="flex text-xs text-muted">
                            {t(
                                "This goal then starts once you have that result in your folder, and goes on from there. Without this it starts from your folder as it is, when nobody else works on the project."
                            )}
                        </span>
                    </span>
                </label>
            )}
            {!isBlank(error) && <div className="text-sm whitespace-pre-wrap text-error">{tMessage(error)}</div>}
            {!isBlank(notice) && <div className="text-sm text-success">{notice}</div>}
        </form>
    );
};

const Crew = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const present = office.team.filter((agent) => getPresence(agent) !== "never");
    const outside = office.team.length - present.length;
    const tileClass =
        "flex min-w-0 cursor-pointer flex-col items-start rounded-xl p-2 text-left text-xs hover:bg-hover";
    return (
        <section className="flex flex-col gap-2" aria-label={t("Who is in the office")}>
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">{t("Who is in the office")}</h3>
                <button type="button" className={LinkButton} onClick={() => model.openLobbyTab("team")}>
                    {t("Organize the team")}
                </button>
            </div>
            <div className="-mx-2 grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-1">
                {present.map((agent) => {
                    const isMain = agent.id === office.coreid;
                    const isOnCall = getPresence(agent) === "needed";
                    return (
                        <button
                            key={agent.id}
                            type="button"
                            className={tileClass}
                            aria-label={t("Settings of {0}", agent.name)}
                            onClick={() => model.editAgent(agent.id)}
                        >
                            <Portrait
                                look={getAgentLook(agent)}
                                className={cn("mb-1.5 h-14 w-14 rounded-xl", isOnCall && "opacity-60")}
                            />
                            <span className="max-w-full truncate text-sm font-medium">{agent.name}</span>
                            <span className="line-clamp-2 text-muted">{getAgentTitle(agent)}</span>
                            <span className={isOnCall ? "text-muted" : "text-accent-300"}>
                                {t(isMain ? "Leads" : PresenceLabels[getPresence(agent)])}
                            </span>
                        </button>
                    );
                })}
                <button type="button" className={tileClass} onClick={() => model.addAgent()}>
                    <span className="mb-1.5 flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-border text-muted">
                        <i className="fa-solid fa-plus" aria-hidden />
                    </span>
                    <span className="text-sm font-medium">{t("New agent")}</span>
                    <span className="text-muted">{t("Look, role and manner")}</span>
                </button>
            </div>
            {office.team.length === 1 && (
                <p className="text-xs text-muted">
                    {t(
                        "In the first goal, {0} shows you the team that the work needs, together with the plan. Whoever you approve stays in this office.",
                        getMainName(office)
                    )}
                </p>
            )}
            {outside > 0 && (
                <p className="text-xs text-muted">{t("Out for now: {0}. You can call them in Team.", outside)}</p>
            )}
        </section>
    );
};

type ReadyState = "ok" | "later" | "none" | "missing";

const ReadyIcons: Record<ReadyState, string> = {
    ok: "fa-solid fa-check text-success",
    later: "fa-regular fa-clock text-secondary",
    none: "fa-solid fa-minus text-muted",
    missing: "fa-solid fa-triangle-exclamation text-warning",
};

const ReadyItem = ({ state, title, children }: { state: ReadyState; title: string; children?: React.ReactNode }) => (
    <li className="flex gap-2 text-sm">
        <i className={cn("mt-1 w-4 text-xs", ReadyIcons[state])} aria-hidden />
        <div className="min-w-0 flex-1">
            {title}
            <div className="text-xs break-words text-muted">{children}</div>
        </div>
    </li>
);

const SkillsItem = ({ model, count, team }: { model: OfficeViewModel; count: number; team: OfficeAgent[] }) => {
    // Codex finds its skills by itself, so there is nothing to turn on
    const able = team.filter((agent) => agent.engine !== "codex");
    const others = able.filter((agent) => agent.noskills);
    return (
        <ReadyItem state="ok" title={t("Skills of the project: {0}", count)}>
            {others.length === 0 ? (
                t("Everyone can use them, and those of your account.")
            ) : (
                <>
                    {t("Turned off for: {0}.", others.map((agent) => agent.name).join(", "))}{" "}
                    <button type="button" className={cn(LinkButton, "text-xs")} onClick={() => model.allowSkills()}>
                        {t("Turn on for the team")}
                    </button>
                </>
            )}
        </ReadyItem>
    );
};

// What the office found by itself, so the user only opens the project's settings when something is wrong.
const Readiness = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    const modelErrors = getModelErrors(jotai.useAtomValue(model.modelsAtom));
    if (isBlank(info?.root) || !isBlank(info.error) || form.office == null) {
        return null;
    }
    const present = form.office.team.filter((agent) => getPresence(agent) !== "never");
    const engines = [...new Set(present.map((agent) => agent.engine))];
    const missing = engines.filter((engine) => info.engines != null && !info.engines[engine]);
    const getLabels = (keys: string[]) => keys.map((key) => EngineLabels[key]).join(", ");
    const rules = info.memory?.rules?.split("\n").filter((line) => line.trim().startsWith("-")).length ?? 0;
    const docs = info.memory?.docs?.length ?? 0;
    const newer = getNewerPrograms(info);
    return (
        <section className="flex flex-col gap-2.5" aria-label={t("What the office found here")}>
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">{t("What the office found here")}</h3>
                <button type="button" className={LinkButton} onClick={() => model.openLobbyTab("project")}>
                    {t("Adjust")}
                </button>
            </div>
            <ul className="flex flex-col gap-2.5">
                {isBlank(form.testcmd) ? (
                    <ReadyItem state="none" title={t("No test command")}>
                        {t("The team suggests one in the plan when the project has a way to test.")}
                    </ReadyItem>
                ) : (
                    <ReadyItem state="later" title={t("Tests that run before and after the work")}>
                        <code>{form.testcmd}</code>
                        {form.checks.length > 0 && (
                            <span className="flex">
                                {t(
                                    form.checks.length === 1 ? "and 1 other check" : "and {0} other checks",
                                    form.checks.length
                                )}
                            </span>
                        )}
                    </ReadyItem>
                )}
                <ReadyItem
                    state={missing.length === 0 ? "ok" : "missing"}
                    title={t(missing.length === 0 ? "Programs installed" : "A program is missing")}
                >
                    {missing.length === 0 ? (
                        getLabels(engines)
                    ) : (
                        <span className="text-warning">
                            {t("Not on this computer: {0}. Another program can take over.", getLabels(missing))}
                        </span>
                    )}
                </ReadyItem>
                {rules + docs > 0 ? (
                    <ReadyItem state="ok" title={t("Rules: {0}. Documents: {1}.", rules, docs)}>
                        {t("The team reads them before it plans.")}
                    </ReadyItem>
                ) : (
                    <ReadyItem state="none" title={t("No rules and no documents yet")}>
                        {t("The team learns the project from its files. You can write rules in Project.")}
                    </ReadyItem>
                )}
                {info.skills > 0 && <SkillsItem model={model} count={info.skills} team={present} />}
            </ul>
            <ProjectNotes info={info} />
            {!isBlank(modelErrors) && <div className="text-xs text-warning">{modelErrors}</div>}
            {!isBlank(newer) && (
                <div className="text-xs text-warning">
                    {t(
                        "{0} is newer than the version the office was tested with. It should work, but the office may not recognize an error or a login screen.",
                        newer
                    )}
                </div>
            )}
            <div className="text-xs text-muted">
                {t("The agents use the accounts already signed in on this computer.")}
            </div>
        </section>
    );
};

const HomeTab = ({ model }: { model: OfficeViewModel }) => {
    const { office } = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    const goals = useOfficeGoals();
    const hasOthers = goals?.some((goal) => goal.dir === info?.root && !isGoalFinished(goal)) ?? false;
    // one column in a narrow block, where the open goals come before the team
    const columnClass = "contents @min-[860px]:flex @min-[860px]:min-w-0 @min-[860px]:flex-col @min-[860px]:gap-6";
    return (
        <div className="mx-auto flex max-w-300 flex-col gap-6 p-4 @min-[860px]:grid @min-[860px]:grid-cols-[minmax(0,1fr)_300px]">
            <div className={columnClass}>
                <div className="order-1 flex flex-col gap-3 @min-[860px]:order-none">
                    {!isBlank(info?.memory?.rulesstate) && <NewRules model={model} memory={info.memory} />}
                    <ProjectTeam model={model} />
                    <Composer model={model} hasOthers={hasOthers} />
                </div>
                {office != null && (
                    <div className="order-3 @min-[860px]:order-none">
                        <Crew model={model} office={office} />
                    </div>
                )}
            </div>
            <div className={columnClass}>
                <div className="order-2 empty:hidden @min-[860px]:order-none">
                    <GoalList model={model} goals={goals} />
                </div>
                <div className="order-4 empty:hidden @min-[860px]:order-none">
                    <Readiness model={model} />
                </div>
            </div>
        </div>
    );
};

const CommandQuestion = ({
    title,
    hint,
    placeholder,
    value,
    found,
    onChange,
}: {
    title: string;
    hint: string;
    placeholder: string;
    value: string;
    found: string;
    onChange: (value: string) => void;
}) => (
    <section className="flex flex-col gap-1.5">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-xs text-muted">{hint}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <input
                className={cn(InputClass, "min-w-0 flex-1 basis-60 font-mono")}
                aria-label={title}
                placeholder={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
            {!isBlank(value) && value === found && (
                <span className="flex items-center gap-1.5 text-xs text-success">
                    <i className="fa-solid fa-check" aria-hidden />
                    {t("Found by the office")}
                </span>
            )}
        </div>
    </section>
);

const Defaults = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    return (
        <section className="flex flex-col gap-3">
            <h3 className="text-sm font-medium">{t("How the team works")}</h3>
            <div className="grid grid-cols-1 gap-4 @w600:grid-cols-2">
                <Field
                    label={t("When the tests already fail before the work")}
                    hint={t(
                        "When the work starts without your ok on the plan, nobody asks: the reviewer compares the failures from before and after."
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
        </section>
    );
};

const ProjectTab = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    return (
        <div className="mx-auto flex max-w-190 flex-col gap-7 p-4">
            <div>
                <h2 className="text-lg font-semibold">{t("Project")}</h2>
                <p className="text-xs text-muted">
                    {t("The office fills in what it can find out. Change only what is wrong.")}
                </p>
            </div>
            <section className="flex flex-col gap-3">
                <ProjectFolder model={model} />
                {!isBlank(info?.root) && <ProjectNotes info={info} />}
                <Repositories model={model} />
            </section>
            <CommandQuestion
                title={t("Which command shows that it works?")}
                hint={t("NyxTerm runs it before the work and after each round. The work only goes on when it passes.")}
                placeholder="npm test"
                value={form.testcmd}
                found={info?.testcmd}
                onChange={(value) => model.setText("testcmd", value)}
            />
            <CommandQuestion
                title={t("What has to be installed before the work?")}
                hint={t("Runs once in the team's separate copy of the project.")}
                placeholder={t("Optional")}
                value={form.setupcmd}
                found={info?.setupcmd}
                onChange={(value) => model.setText("setupcmd", value)}
            />
            <ProjectChecks model={model} />
            <ProjectMemory model={model} />
            <Catalog model={model} />
            <Defaults model={model} />
            <Numbers model={model} />
            <Storage model={model} />
        </div>
    );
};

export const Lobby = ({ model }: { model: OfficeViewModel }) => {
    const { office } = jotai.useAtomValue(model.formAtom);
    const tab = jotai.useAtomValue(model.lobbyTabAtom);
    const panel = jotai.useAtomValue(model.officePanelAtom);
    // the name of the project, which is part of the seed
    jotai.useAtomValue(model.infoAtom);
    const scrollRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        scrollRef.current?.scrollTo({ top: 0 });
    }, [tab]);
    if (panel === "new") {
        return (
            <div className="absolute inset-0 flex flex-col">
                <NewOffice model={model} />
            </div>
        );
    }
    const seed = getRoomSeed(office?.id ?? "", model.getProjectName());
    return (
        <div className="absolute inset-0 flex flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1 text-sm">
                {office == null ? t("Lobby") : <OfficeSwitch model={model} office={office} />}
                <nav className="ml-auto flex shrink-0 gap-1" aria-label={t("Lobby")}>
                    {LobbyTabs.map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            className={cn(
                                "cursor-pointer rounded-lg px-3 py-1.5 text-sm",
                                tab === item.key ? "bg-hoverbg text-primary" : "text-secondary hover:bg-hover"
                            )}
                            aria-current={tab === item.key ? "page" : undefined}
                            onClick={() => model.openLobbyTab(item.key)}
                        >
                            {t(item.label)}
                        </button>
                    ))}
                </nav>
            </div>
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                {office != null && <LobbyRoom team={office.team} seed={seed} onSelect={(id) => model.editAgent(id)} />}
                {tab === "home" && <HomeTab model={model} />}
                {tab === "team" && <TeamTab model={model} />}
                {tab === "project" && <ProjectTab model={model} />}
            </div>
            <AgentEditor model={model} seed={seed} />
        </div>
    );
};
