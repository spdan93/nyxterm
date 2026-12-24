// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { CustomLooks } from "./characters";
import type { OfficeViewModel } from "./office-model";
import { EffortPicker, Field, InputClass, ModelPicker, PlainButton, Portrait } from "./office-parts";
import { getAgentTemplates } from "./office-templates";
import {
    countTurns,
    EngineLabels,
    getAgentLook,
    getAgentTitle,
    getCostWarning,
    getModelLabel,
    isCore,
    isOnCall,
    matchesPreset,
    MomentLabels,
    TeamPresets,
} from "./office-util";

const CustomMoments = ["beforeplan", "review", "delivery"];

function isLeftOut(agent: OfficeAgent, isSuggested: boolean): boolean {
    return (isSuggested ? agent.blocked : agent.out) ?? false;
}

function getPresence(agent: OfficeAgent, isSuggested: boolean, mainName: string): string {
    if (isCore(agent)) {
        return t("Always");
    }
    if (isLeftOut(agent, isSuggested)) {
        return t("Never");
    }
    if (isSuggested) {
        return t("{0} decides", mainName);
    }
    return t(isOnCall(agent) ? "If needed" : "Always");
}

const MemberCard = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => {
    const [edited, setEdited] = jotai.useAtom(model.editedAgentAtom);
    const models = jotai.useAtomValue(model.modelsAtom);
    const { suggestteam, team } = jotai.useAtomValue(model.formAtom);
    const isEdited = edited === agent.id;
    const presence = getPresence(agent, suggestteam, team.find((item) => item.role === "planner")?.name);
    const dimClass = !isCore(agent) && isLeftOut(agent, suggestteam) && "opacity-50";
    const isCostly = getCostWarning(agent.model, agent.effort) != null;
    return (
        <li
            className={cn(
                "flex min-w-0 items-center gap-2 rounded border p-2",
                isEdited ? "border-accent" : "border-border"
            )}
        >
            {!suggestteam && !isCore(agent) && (
                <input
                    type="checkbox"
                    className="shrink-0 cursor-pointer"
                    aria-label={t("{0} is in the team", agent.name)}
                    checked={!agent.out}
                    onChange={(e) => model.updateAgent(agent.id, { out: !e.target.checked })}
                />
            )}
            <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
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
                    <span className="truncate text-accent">{presence}</span>
                </span>
            </button>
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

const CustomFields = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => {
    const moments = agent.moments ?? [];
    return (
        <>
            <fieldset className="flex flex-col gap-1 text-xs text-secondary">
                <legend>{t("Takes part")}</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {CustomMoments.map((moment) => (
                        <label key={moment} className="flex cursor-pointer items-center gap-1.5">
                            <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={moments.includes(moment)}
                                onChange={(e) =>
                                    model.updateAgent(agent.id, {
                                        moments: e.target.checked
                                            ? [...moments, moment]
                                            : moments.filter((item) => item !== moment),
                                    })
                                }
                            />
                            {t(MomentLabels[moment])}
                        </label>
                    ))}
                </div>
                {moments.length === 0 && <span className="text-warning">{t("Choose at least one.")}</span>}
            </fieldset>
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
    agent,
    profile,
}: {
    model: OfficeViewModel;
    agent: OfficeAgent;
    profile: OfficeProfile;
}) => {
    const info = jotai.useAtomValue(model.infoAtom);
    const { suggestteam } = jotai.useAtomValue(model.formAtom);
    const isCustom = profile == null;
    const models = jotai.useAtomValue(model.modelsAtom);
    const choices = isCustom ? info?.custommodels : profile.models;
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
                                "Made by you. Gives an opinion on their own subject and never edits files."
                        )}
                    </div>
                    {!isCustom && <ProfileFacts profile={profile} />}
                </div>
            </div>
            {isCustom && isBlank(agent.persona) && <TemplatePicker model={model} agent={agent} />}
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
            {isCustom && <CustomFields model={model} agent={agent} />}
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
            {suggestteam && !isCore(agent) && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="cursor-pointer"
                        checked={!agent.blocked}
                        onChange={(e) => model.updateAgent(agent.id, { blocked: !e.target.checked })}
                    />
                    {t("Can be called when the goal needs it")}
                </label>
            )}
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
                {isCustom && (
                    <button type="button" className={PlainButton} onClick={() => model.confirmDeleteAgent(agent)}>
                        {t("Delete agent")}
                    </button>
                )}
            </div>
        </section>
    );
};

export const TeamSection = ({ model }: { model: OfficeViewModel }) => {
    const { team, suggestteam } = jotai.useAtomValue(model.formAtom);
    const profiles = jotai.useAtomValue(model.infoAtom)?.profiles;
    const editedId = jotai.useAtomValue(model.editedAgentAtom);
    if (team.length === 0) {
        return null;
    }
    const getProfile = (agent: OfficeAgent) => profiles?.find((item) => item.role === agent.role);
    const edited = team.find((agent) => agent.id === editedId);
    const preset = suggestteam ? null : TeamPresets.find((item) => matchesPreset(team, item));
    const mainName = team.find((agent) => agent.role === "planner")?.name;
    const members = team.filter((agent) => !agent.out && !isOnCall(agent));
    return (
        <section className="flex flex-col gap-2" aria-label={t("Team")}>
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-1 text-sm font-medium">{t("Team")}</h3>
                <button
                    type="button"
                    className={cn(PlainButton, "px-2 py-0.5 text-xs", suggestteam && "border-accent")}
                    aria-pressed={suggestteam}
                    onClick={() => model.updateForm({ suggestteam: true })}
                >
                    {t("{0} suggests", mainName)}
                </button>
                {TeamPresets.map((item) => (
                    <button
                        key={item.label}
                        type="button"
                        className={cn(PlainButton, "px-2 py-0.5 text-xs", item === preset && "border-accent")}
                        aria-pressed={item === preset}
                        title={t(item.hint)}
                        onClick={() => model.choosePreset(item.roles)}
                    >
                        {t(item.label)}
                    </button>
                ))}
                <button
                    type="button"
                    className={cn(PlainButton, "ml-auto px-2 py-0.5 text-xs")}
                    onClick={() => model.addAgent()}
                >
                    {t("New agent")}
                </button>
            </div>
            <div className="text-xs text-muted">
                {suggestteam
                    ? t(
                          "{0} looks at the goal and suggests who else takes part. You confirm before anyone comes, except in autonomous mode.",
                          mainName
                      )
                    : t(
                          "{0} agents, up to {1} turns when nothing has to be corrected. More agents check more, and use more tokens.",
                          members.length,
                          countTurns(members, profiles)
                      )}
                {preset != null && ` ${t(preset.hint)}`}
            </div>
            <ul className="grid grid-cols-1 gap-2 @w600:grid-cols-3">
                {team.map((agent) => (
                    <MemberCard key={agent.id} model={model} agent={agent} />
                ))}
            </ul>
            {edited != null && (
                <MemberEditor key={edited.id} model={model} agent={edited} profile={getProfile(edited)} />
            )}
        </section>
    );
};
