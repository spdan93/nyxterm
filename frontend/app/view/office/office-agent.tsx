// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { AvatarStudio } from "./office-avatar";
import type { EditorTab, OfficeViewModel } from "./office-model";
import { AccentButton, EffortPicker, Field, InputClass, ModelPicker, PlainButton } from "./office-parts";
import { getAgentTemplates } from "./office-templates";
import { AgentTools } from "./office-tools";
import { EngineLabels, getAgentLook, getAgentTitle, getModelLabel, MomentLabels } from "./office-util";

const CustomMoments = ["beforeplan", "review", "delivery"];

const DutyLabels: Record<string, string> = {
    make: "Produces the work",
    check: "Checks the work of the others",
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
            <fieldset className="flex min-w-0 flex-col gap-1 text-xs text-secondary">
                <legend>{t(isMain ? "Besides coordinating" : "What they do")}</legend>
                <CheckboxList
                    values={duties}
                    labels={DutyLabels}
                    onChange={(values) => model.updateAgent(agent.id, { duties: values })}
                />
            </fieldset>
            {!isMain && (
                <fieldset className="flex min-w-0 flex-col gap-1 text-xs text-secondary">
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
        </>
    );
};

const ProfileFields = ({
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
    const isCustom = profile == null;
    const models = jotai.useAtomValue(model.modelsAtom);
    const choices = isMain ? model.getMainModels() : isCustom ? info?.custommodels : profile.models;
    const suggested = choices?.[agent.engine];
    const original = isCustom ? null : { engine: profile.engine, ...profile.models?.[profile.engine] };
    const isOriginal =
        (isBlank(agent.look) || agent.look === agent.role) &&
        agent.persona === profile?.persona &&
        agent.name === profile?.name &&
        agent.engine === original?.engine &&
        agent.model === original?.model &&
        agent.effort === original?.effort;
    return (
        <>
            <div>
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
            {!isCustom && !isOriginal && (
                <button
                    type="button"
                    className={cn(PlainButton, "self-start")}
                    onClick={() =>
                        model.updateAgent(agent.id, {
                            persona: profile.persona,
                            name: profile.name,
                            look: "",
                            ...original,
                        })
                    }
                >
                    {t("Restore original")}
                </button>
            )}
        </>
    );
};

const EditorTabs: { key: EditorTab; label: string }[] = [
    { key: "look", label: "Look" },
    { key: "profile", label: "Profile" },
];

// Covers the lobby, and not the whole window, because the other blocks go on.
export const AgentEditor = ({ model, seed }: { model: OfficeViewModel; seed: number }) => {
    const { office } = jotai.useAtomValue(model.formAtom);
    const profiles = jotai.useAtomValue(model.infoAtom)?.profiles;
    const editedId = jotai.useAtomValue(model.editedAgentAtom);
    const [tab, setTab] = jotai.useAtom(model.editorTabAtom);
    const panelRef = React.useRef<HTMLDivElement>(null);
    const agent = office?.team.find((item) => item.id === editedId);
    React.useEffect(() => {
        panelRef.current?.focus();
    }, [agent?.id]);
    if (agent == null) {
        return null;
    }
    const isMain = agent.id === office.coreid;
    const isCustom = agent.role === "custom";
    const canBeMain = !isMain && (isCustom || agent.role === "planner");
    return (
        <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-3"
            onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                    model.closeEditor();
                }
            }}
        >
            <div
                ref={panelRef}
                className="flex max-h-full w-full max-w-190 flex-col rounded-xl border border-border bg-background shadow-2xl outline-none"
                role="dialog"
                aria-label={t("Settings of {0}", agent.name)}
                tabIndex={-1}
                onKeyDown={(e) => {
                    if (e.key === "Escape") {
                        e.stopPropagation();
                        model.closeEditor();
                    }
                }}
            >
                <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{agent.name}</div>
                        <div className="truncate text-xs text-muted">{getAgentTitle(agent)}</div>
                    </div>
                    <nav className="flex gap-1">
                        {EditorTabs.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                className={cn(
                                    "cursor-pointer rounded px-3 py-1 text-sm",
                                    tab === item.key ? "bg-hoverbg text-primary" : "text-secondary hover:bg-hover"
                                )}
                                aria-pressed={tab === item.key}
                                onClick={() => setTab(item.key)}
                            >
                                {t(item.label)}
                            </button>
                        ))}
                    </nav>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                    {tab === "look" ? (
                        <AvatarStudio
                            look={getAgentLook(agent)}
                            name={agent.name}
                            seed={seed}
                            onChange={(look) => model.updateAgent(agent.id, { look })}
                        />
                    ) : (
                        <ProfileFields
                            model={model}
                            office={office}
                            agent={agent}
                            profile={profiles?.find((item) => item.role === agent.role)}
                        />
                    )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2 border-t border-border px-4 py-2.5">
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
                    <button
                        type="button"
                        className={cn(AccentButton, "ml-auto")}
                        disabled={isBlank(agent.name)}
                        onClick={() => model.closeEditor()}
                    >
                        {t("Ready")}
                    </button>
                </div>
            </div>
        </div>
    );
};
