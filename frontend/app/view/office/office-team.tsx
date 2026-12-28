// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { CustomLooks } from "./characters";
import type { OfficeViewModel } from "./office-model";
import { EffortPicker, Field, InputClass, ModelPicker, PlainButton, Portrait } from "./office-parts";
import { OfficeSection } from "./office-setup";
import { getAgentTemplates } from "./office-templates";
import { AgentTools } from "./office-tools";
import {
    countTurns,
    EngineLabels,
    getAgentLook,
    getAgentTitle,
    getCostWarning,
    getMissingDuties,
    getModelLabel,
    getPresence,
    isOnCall,
    matchesPreset,
    MomentLabels,
    PresenceLabels,
    TeamPresets,
} from "./office-util";

const CustomMoments = ["beforeplan", "review", "delivery"];

const DutyLabels: Record<string, string> = {
    make: "Produces the work",
    check: "Checks the work of the others",
};

const MissingDutyHints: Record<string, string> = {
    make: "Nobody here produces, so {0} does it.",
    check: "Nobody here checks, so {0} hands in the evidence and you check.",
};

function getPresenceChoices(office: OfficeSetup, agent: OfficeAgent): string[] {
    if (agent.id === office.coreid || ["planner", "builder", "reviewer"].includes(agent.role)) {
        return [];
    }
    return isOnCall(agent) ? ["needed", "never"] : ["always", "needed", "never"];
}

const PresencePicker = ({
    model,
    office,
    agent,
}: {
    model: OfficeViewModel;
    office: OfficeSetup;
    agent: OfficeAgent;
}) => {
    const choices = getPresenceChoices(office, agent);
    if (choices.length === 0) {
        return (
            <span className="text-xs text-accent">
                {t(agent.id === office.coreid ? "Main agent" : PresenceLabels[getPresence(agent)])}
            </span>
        );
    }
    return (
        <select
            className="max-w-full cursor-pointer rounded border border-border bg-black/30 px-1 py-0.5 text-xs text-secondary outline-none focus:border-accent"
            aria-label={t("When {0} takes part", agent.name)}
            value={getPresence(agent)}
            onChange={(e) => model.updateAgent(agent.id, { presence: e.target.value })}
        >
            {choices.map((choice) => (
                <option key={choice} value={choice}>
                    {t(PresenceLabels[choice])}
                </option>
            ))}
        </select>
    );
};

const MemberCard = ({ model, office, agent }: { model: OfficeViewModel; office: OfficeSetup; agent: OfficeAgent }) => {
    const [edited, setEdited] = jotai.useAtom(model.editedAgentAtom);
    const models = jotai.useAtomValue(model.modelsAtom);
    const isEdited = edited === agent.id;
    const dimClass = getPresence(agent) === "never" && "opacity-50";
    const isCostly = getCostWarning(agent.model, agent.effort) != null;
    return (
        <li
            className={cn(
                "flex min-w-0 flex-col items-start gap-1.5 rounded border p-2",
                isEdited ? "border-accent" : "border-border"
            )}
        >
            <button
                type="button"
                className="flex w-full min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                aria-expanded={isEdited}
                onClick={() => setEdited(isEdited ? "" : agent.id)}
            >
                <Portrait look={getAgentLook(agent)} className={cn("h-11 w-11", dimClass)} />
                <span className="flex min-w-0 flex-1 flex-col text-xs text-muted">
                    <span className={cn("flex flex-col", dimClass)}>
                        <span className="truncate text-sm text-primary">{agent.name}</span>
                        <span className="truncate text-secondary">{getAgentTitle(agent)}</span>
                        <span className={cn(isCostly && "text-warning")}>{getModelLabel(models, agent)}</span>
                    </span>
                </span>
            </button>
            <PresencePicker model={model} office={office} agent={agent} />
        </li>
    );
};

const ProfileFacts = ({ profile }: { profile: OfficeProfile }) => (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-secondary">
        {[
            ["When", profile.when],
            ["Does", profile.does],
            ["Hands in", profile.gives],
            ["Never", profile.never],
        ].map(([label, text]) => (
            <React.Fragment key={label}>
                <dt className="text-muted">{t(label)}</dt>
                <dd>{t(text)}</dd>
            </React.Fragment>
        ))}
    </dl>
);

const TemplatePicker = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => (
    <div className="flex flex-col gap-1 text-xs text-secondary">
        {t("Start from a ready-made one, and change what you want:")}
        <div className="flex flex-wrap gap-1.5">
            {getAgentTemplates().map((template) => (
                <button
                    key={template.title}
                    type="button"
                    className={cn(PlainButton, "px-2 py-0.5 text-xs")}
                    onClick={() => model.updateAgent(agent.id, template)}
                >
                    {template.title}
                </button>
            ))}
        </div>
    </div>
);

const CheckboxList = ({
    values,
    labels,
    onChange,
}: {
    values: string[];
    labels: Record<string, string>;
    onChange: (values: string[]) => void;
}) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {Object.entries(labels).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-1.5">
                <input
                    type="checkbox"
                    className="cursor-pointer"
                    checked={values.includes(key)}
                    onChange={(e) =>
                        onChange(e.target.checked ? [...values, key] : values.filter((item) => item !== key))
                    }
                />
                {t(label)}
            </label>
        ))}
    </div>
);

const CustomFields = ({ model, agent, isMain }: { model: OfficeViewModel; agent: OfficeAgent; isMain: boolean }) => {
    const moments = agent.moments ?? [];
    const duties = agent.duties ?? [];
    return (
        <>
            <fieldset className="flex flex-col gap-1 text-xs text-secondary">
                <legend>{t(isMain ? "Besides coordinating" : "What they do")}</legend>
                <CheckboxList
                    values={duties}
                    labels={DutyLabels}
                    onChange={(values) => model.updateAgent(agent.id, { duties: values })}
                />
            </fieldset>
            {!isMain && (
                <fieldset className="flex flex-col gap-1 text-xs text-secondary">
                    <legend>{t("Gives an opinion")}</legend>
                    <CheckboxList
                        values={moments}
                        labels={Object.fromEntries(CustomMoments.map((moment) => [moment, MomentLabels[moment]]))}
                        onChange={(values) => model.updateAgent(agent.id, { moments: values })}
                    />
                    {moments.length === 0 && duties.length === 0 && (
                        <span className="text-warning">{t("Choose at least one, here or in what they do.")}</span>
                    )}
                </fieldset>
            )}
            <fieldset className="flex flex-col gap-1 text-xs text-secondary">
                <legend>{t("Look")}</legend>
                <div className="flex flex-wrap gap-1.5">
                    {Object.keys(CustomLooks).map((look) => (
                        <button
                            key={look}
                            type="button"
                            className={cn(
                                "cursor-pointer rounded border-2",
                                agent.look === look ? "border-accent" : "border-transparent hover:border-border"
                            )}
                            aria-label={t("Look {0}", look)}
                            aria-pressed={agent.look === look}
                            onClick={() => model.updateAgent(agent.id, { look })}
                        >
                            <Portrait look={look} className="h-10 w-10" />
                        </button>
                    ))}
                </div>
            </fieldset>
        </>
    );
};

const MemberEditor = ({
    model,
    office,
    agent,
    profile,
}: {
    model: OfficeViewModel;
    office: OfficeSetup;
    agent: OfficeAgent;
    profile: OfficeProfile;
}) => {
    const info = jotai.useAtomValue(model.infoAtom);
    const isMain = agent.id === office.coreid;
    const canBeMain = !isMain && (agent.role === "custom" || agent.role === "planner");
    const isCustom = profile == null;
    const models = jotai.useAtomValue(model.modelsAtom);
    const choices = isMain ? model.getMainModels() : isCustom ? info?.custommodels : profile.models;
    const suggested = choices?.[agent.engine];
    const original = isCustom ? null : { engine: profile.engine, ...profile.models?.[profile.engine] };
    const isOriginal =
        agent.persona === profile?.persona &&
        agent.name === profile?.name &&
        agent.engine === original?.engine &&
        agent.model === original?.model &&
        agent.effort === original?.effort;
    return (
        <section
            className="flex flex-col gap-3 rounded border border-accent p-3"
            aria-label={t("Settings of {0}", agent.name)}
        >
            <div className="flex gap-3">
                <Portrait look={getAgentLook(agent)} className="h-18 w-18" />
                <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{getAgentTitle(agent)}</div>
                    <div className="mb-2 text-xs text-muted">
                        {t(
                            profile?.motto ??
                                (isMain
                                    ? "Coordinates the work, answers to you and is the only one who can create other agents."
                                    : "Made by you. Only who produces the work can edit files.")
                        )}
                    </div>
                    {!isCustom && <ProfileFacts profile={profile} />}
                </div>
            </div>
            {isCustom && !isMain && isBlank(agent.persona) && <TemplatePicker model={model} agent={agent} />}
            <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
                <Field label={t("Name")}>
                    <input
                        className={InputClass}
                        maxLength={24}
                        value={agent.name}
                        onChange={(e) => model.updateAgent(agent.id, { name: e.target.value })}
                    />
                </Field>
                {isCustom && (
                    <Field label={t("Role")}>
                        <input
                            className={InputClass}
                            maxLength={40}
                            placeholder={t("Report specialist")}
                            value={agent.title ?? ""}
                            onChange={(e) => model.updateAgent(agent.id, { title: e.target.value })}
                        />
                    </Field>
                )}
                <Field label={t("Program")}>
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={agent.engine}
                        onChange={(e) =>
                            model.updateAgent(agent.id, {
                                engine: e.target.value,
                                model: "",
                                effort: "",
                                ...choices?.[e.target.value],
                            })
                        }
                    >
                        {Object.entries(EngineLabels).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                                {info?.engines != null && !info.engines[key] ? ` (${t("not installed")})` : ""}
                            </option>
                        ))}
                    </select>
                </Field>
                <Field label={t("Model")}>
                    <ModelPicker
                        model={model}
                        engine={agent.engine}
                        value={agent.model ?? ""}
                        onChange={(value) => model.updateAgent(agent.id, { model: value })}
                    />
                </Field>
                {(agent.engine !== "opencode" || !isBlank(agent.model)) && (
                    <Field
                        label={t("Effort")}
                        hint={
                            isBlank(suggested?.model)
                                ? undefined
                                : t("Suggested for this role: {0}", getModelLabel(models, { ...agent, ...suggested }))
                        }
                    >
                        <EffortPicker
                            model={model}
                            agent={agent}
                            onChange={(effort) => model.updateAgent(agent.id, { effort })}
                        />
                    </Field>
                )}
            </div>
            {isCustom && <CustomFields model={model} agent={agent} isMain={isMain} />}
            <Field label={t("Personality and expertise")}>
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={4}
                    maxLength={2000}
                    placeholder={isCustom ? t("What they know, what they look at first and how they talk") : undefined}
                    value={isCustom ? (agent.persona ?? "") : t(agent.persona)}
                    onChange={(e) => model.updateAgent(agent.id, { persona: e.target.value })}
                />
            </Field>
            <AgentTools model={model} agent={agent} />
            {agent.engine !== "codex" && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="cursor-pointer"
                        checked={agent.skills ?? false}
                        onChange={(e) => model.updateAgent(agent.id, { skills: e.target.checked })}
                    />
                    {t("Can use the skills installed on this computer. Uses more tokens.")}
                </label>
            )}
            <div className="flex flex-wrap gap-2">
                <button type="button" className={PlainButton} onClick={() => model.closeEditor()}>
                    {t("Close")}
                </button>
                {!isCustom && (
                    <button
                        type="button"
                        className={PlainButton}
                        disabled={isOriginal}
                        onClick={() =>
                            model.updateAgent(agent.id, { persona: profile.persona, name: profile.name, ...original })
                        }
                    >
                        {t("Restore original")}
                    </button>
                )}
                {canBeMain && (
                    <button type="button" className={PlainButton} onClick={() => model.chooseMainAgent(agent.id)}>
                        {t("Make the main agent")}
                    </button>
                )}
                {isCustom && !isMain && (
                    <button type="button" className={PlainButton} onClick={() => model.confirmDeleteAgent(agent)}>
                        {t("Delete agent")}
                    </button>
                )}
            </div>
        </section>
    );
};

const PresetPicker = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const mainName = office.team.find((agent) => agent.id === office.coreid)?.name;
    const isMainChoice = matchesPreset(office, null);
    return (
        <>
            <button
                type="button"
                className={cn(PlainButton, "px-2 py-0.5 text-xs", isMainChoice && "border-accent")}
                aria-pressed={isMainChoice}
                onClick={() => model.choosePreset(null)}
            >
                {t("{0} suggests", mainName)}
            </button>
            {TeamPresets.map((item) => {
                const isChosen = matchesPreset(office, item);
                return (
                    <button
                        key={item.label}
                        type="button"
                        className={cn(PlainButton, "px-2 py-0.5 text-xs", isChosen && "border-accent")}
                        aria-pressed={isChosen}
                        title={t(item.hint)}
                        onClick={() => model.choosePreset(item)}
                    >
                        {t(item.label)}
                    </button>
                );
            })}
        </>
    );
};

const TeamHints = ({ office, profiles }: { office: OfficeSetup; profiles: OfficeProfile[] }) => {
    const mainName = office.team.find((agent) => agent.id === office.coreid)?.name;
    const members = office.team.filter((agent) => getPresence(agent) === "always");
    const isSoftware = office.kind === "software";
    const preset = isSoftware ? TeamPresets.find((item) => matchesPreset(office, item)) : null;
    if (office.team.length === 1) {
        return (
            <div className="text-xs text-muted">
                {t(
                    "In the first goal, {0} shows you the team that the work needs, together with the plan. Whoever you approve stays in this office.",
                    mainName
                )}
            </div>
        );
    }
    return (
        <div className="flex flex-col text-xs text-muted">
            <span>
                {t(
                    "{0} agents in every goal, up to {1} turns when nothing has to be corrected. More agents check more, and use more tokens.",
                    members.length,
                    countTurns(members, profiles)
                )}
                {preset != null && ` ${t(preset.hint)}`}
            </span>
            {office.team.some((agent) => getPresence(agent) === "needed") && (
                <span>
                    {t(
                        "{0} calls the others when the goal needs them. You confirm before they come, except in autonomous mode.",
                        mainName
                    )}
                </span>
            )}
            {getMissingDuties(office).map((duty) => (
                <span key={duty} className="text-warning">
                    {t(MissingDutyHints[duty], mainName)}
                </span>
            ))}
        </div>
    );
};

export const TeamSection = ({ model }: { model: OfficeViewModel }) => {
    const { office } = jotai.useAtomValue(model.formAtom);
    const profiles = jotai.useAtomValue(model.infoAtom)?.profiles;
    const editedId = jotai.useAtomValue(model.editedAgentAtom);
    if (office == null) {
        return null;
    }
    const edited = office.team.find((agent) => agent.id === editedId);
    return (
        <>
            <OfficeSection model={model} />
            <section className="flex flex-col gap-2" aria-label={t("Team")}>
                <div className="flex flex-wrap items-center gap-2">
                    <h3 className="mr-1 text-sm font-medium">{t("Team")}</h3>
                    {office.kind === "software" && <PresetPicker model={model} office={office} />}
                    <button
                        type="button"
                        className={cn(PlainButton, "ml-auto px-2 py-0.5 text-xs")}
                        onClick={() => model.addAgent()}
                    >
                        {t("New agent")}
                    </button>
                </div>
                <TeamHints office={office} profiles={profiles} />
                <ul className="grid grid-cols-1 gap-2 @w600:grid-cols-3">
                    {office.team.map((agent) => (
                        <MemberCard key={agent.id} model={model} office={office} agent={agent} />
                    ))}
                </ul>
                {edited != null && (
                    <MemberEditor
                        key={edited.id}
                        model={model}
                        office={office}
                        agent={edited}
                        profile={profiles?.find((item) => item.role === edited.role)}
                    />
                )}
            </section>
        </>
    );
};
