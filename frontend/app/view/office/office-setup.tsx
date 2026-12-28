// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, PlainButton, Portrait } from "./office-parts";
import { getOfficeTemplates, type OfficeTemplate } from "./office-templates";

const SmallButton = cn(PlainButton, "px-2 py-0.5 text-xs");
const MaxAbout = 2000;

const NewAgentChoices: Record<string, string> = {
    free: "Comes, within the limits",
    ask: "Asks me before",
    never: "Never comes",
};

const TemplateCard = ({ template, onChoose }: { template: OfficeTemplate; onChoose: () => void }) => (
    <button
        type="button"
        className="flex cursor-pointer flex-col gap-1.5 rounded border border-border p-2 text-left hover:border-accent"
        onClick={onChoose}
    >
        <span className="flex">
            {template.agents.map((agent) => (
                <Portrait key={agent.name} look={agent.look} className="h-8 w-8" />
            ))}
        </span>
        <span className="text-sm font-medium">{template.name}</span>
        <span className="text-xs text-muted">{template.hint}</span>
    </button>
);

// A few questions are enough, because the main agent asks the user for what is missing.
const FromScratch = ({ model, onCancel }: { model: OfficeViewModel; onCancel: () => void }) => {
    const [name, setName] = React.useState("");
    const [about, setAbout] = React.useState("");
    const [mainName, setMainName] = React.useState("");
    const [manner, setManner] = React.useState("");
    const [onlyMain, setOnlyMain] = React.useState(true);
    const ready = [name, about, mainName].every((text) => !isBlank(text.trim()));
    const create = () => {
        const main = model.makeAgent(
            {
                ...model.getMainModels()?.claude,
                name: mainName.trim(),
                title: t("Main agent"),
                look: "violet",
                persona: manner.trim(),
                duties: onlyMain ? [] : ["make"],
            },
            0
        );
        model.addOffice({
            name: name.trim(),
            about: about.trim(),
            coreid: main.id,
            newagents: "free",
            team: [main],
        });
        if (!onlyMain) {
            model.addAgent();
        }
    };
    return (
        <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
                <Field label={t("Name of the office")}>
                    <input
                        className={InputClass}
                        autoFocus
                        maxLength={40}
                        placeholder={t("Customer support")}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </Field>
                <Field label={t("Name of the main agent")} hint={t("Coordinates the work and is who talks to you.")}>
                    <input
                        className={InputClass}
                        maxLength={24}
                        value={mainName}
                        onChange={(e) => setMainName(e.target.value)}
                    />
                </Field>
            </div>
            <Field label={t("What kind of work is it for, and what does it hand in?")}>
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={3}
                    maxLength={MaxAbout}
                    placeholder={t("Answers to customers and help articles, as text files, in simple language.")}
                    value={about}
                    onChange={(e) => setAbout(e.target.value)}
                />
            </Field>
            <Field label={t("How should the main agent work? (optional)")}>
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    maxLength={MaxAbout}
                    placeholder={t("What they know, what they look at first and how they talk")}
                    value={manner}
                    onChange={(e) => setManner(e.target.value)}
                />
            </Field>
            <fieldset className="flex flex-col gap-1.5 text-sm">
                <legend className="mb-1 text-xs text-secondary">{t("Who creates the other agents")}</legend>
                <label className="flex cursor-pointer items-center gap-2">
                    <input
                        type="radio"
                        className="cursor-pointer"
                        checked={onlyMain}
                        onChange={() => setOnlyMain(true)}
                    />
                    {t("The main agent, in the first goal. You approve the team together with the plan.")}
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                    <input
                        type="radio"
                        className="cursor-pointer"
                        checked={!onlyMain}
                        onChange={() => setOnlyMain(false)}
                    />
                    {t("I create them now")}
                </label>
            </fieldset>
            <div className="flex gap-2">
                <button type="button" className={AccentButton} disabled={!ready} onClick={create}>
                    {t("Create office")}
                </button>
                <button type="button" className={PlainButton} onClick={onCancel}>
                    {t("Cancel")}
                </button>
            </div>
        </div>
    );
};

function addFromTemplate(model: OfficeViewModel, template: OfficeTemplate) {
    const team = template.agents.map((agent, idx) =>
        model.makeAgent(idx === 0 ? { ...model.getMainModels()?.claude, ...agent } : agent, idx)
    );
    model.addOffice({ name: template.name, about: template.about, coreid: team[0].id, newagents: "free", team });
}

const NewOffice = ({ model }: { model: OfficeViewModel }) => {
    const [fromScratch, setFromScratch] = React.useState(false);
    const setPanel = jotai.useSetAtom(model.officePanelAtom);
    if (fromScratch) {
        return <FromScratch model={model} onCancel={() => setFromScratch(false)} />;
    }
    return (
        <div className="flex flex-col gap-2">
            <div className="text-xs text-secondary">{t("Start from a ready-made one, and change what you want:")}</div>
            <div className="grid grid-cols-1 gap-2 @w600:grid-cols-4">
                {getOfficeTemplates().map((template) => (
                    <TemplateCard
                        key={template.name}
                        template={template}
                        onChoose={() => addFromTemplate(model, template)}
                    />
                ))}
                <button
                    type="button"
                    className="flex cursor-pointer flex-col gap-1.5 rounded border border-dashed border-border p-2 text-left hover:border-accent"
                    onClick={() => setFromScratch(true)}
                >
                    <i className="fa-solid fa-plus flex h-8 items-center text-muted" aria-hidden />
                    <span className="text-sm font-medium">{t("From scratch")}</span>
                    <span className="text-xs text-muted">{t("For any other work, with the agents you want.")}</span>
                </button>
            </div>
            <button type="button" className={cn(SmallButton, "self-start")} onClick={() => setPanel("")}>
                {t("Cancel")}
            </button>
        </div>
    );
};

const OfficeSettings = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const isOwn = office.kind === "own";
    const mainName = office.team.find((agent) => agent.id === office.coreid)?.name;
    return (
        <div className="flex flex-col gap-3">
            {isOwn && (
                <>
                    <Field label={t("Name of the office")}>
                        <input
                            className={InputClass}
                            maxLength={40}
                            value={office.name}
                            onChange={(e) => model.setOffice({ name: e.target.value })}
                        />
                    </Field>
                    <Field label={t("What kind of work is it for, and what does it hand in?")}>
                        <textarea
                            className={cn(InputClass, "resize-y")}
                            rows={3}
                            maxLength={MaxAbout}
                            value={office.about ?? ""}
                            onChange={(e) => model.setOffice({ about: e.target.value })}
                        />
                    </Field>
                </>
            )}
            <div className="max-w-80">
                <Field
                    label={t("When {0} needs an agent that isn't here", mainName)}
                    hint={t(
                        "Whoever comes stays for one goal, with the same limits as the others. You see the reason and can send them away."
                    )}
                >
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={office.newagents ?? "free"}
                        onChange={(e) => model.setOffice({ newagents: e.target.value })}
                    >
                        {Object.entries(NewAgentChoices).map(([key, label]) => (
                            <option key={key} value={key}>
                                {t(label)}
                            </option>
                        ))}
                    </select>
                </Field>
            </div>
            {isOwn && (
                <button
                    type="button"
                    className={cn(SmallButton, "self-start")}
                    onClick={() => model.confirmDeleteOffice(office)}
                >
                    {t("Delete office")}
                </button>
            )}
        </div>
    );
};

export const OfficeSection = ({ model }: { model: OfficeViewModel }) => {
    const { office } = jotai.useAtomValue(model.formAtom);
    const offices = jotai.useAtomValue(model.infoAtom)?.offices ?? [];
    const [panel, setPanel] = jotai.useAtom(model.officePanelAtom);
    if (office == null) {
        return null;
    }
    return (
        <section className="flex flex-col gap-2" aria-label={t("Office")}>
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-1 text-sm font-medium">{t("Office")}</h3>
                {offices.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        className={cn(SmallButton, item.id === office.id && "border-accent")}
                        aria-pressed={item.id === office.id}
                        onClick={() => model.chooseOffice(item.id)}
                    >
                        {item.name}
                    </button>
                ))}
                <button
                    type="button"
                    className={cn(SmallButton, "ml-auto")}
                    aria-expanded={panel === "settings"}
                    onClick={() => setPanel(panel === "settings" ? "" : "settings")}
                >
                    {t("Office settings")}
                </button>
                <button
                    type="button"
                    className={SmallButton}
                    aria-expanded={panel === "new"}
                    onClick={() => setPanel(panel === "new" ? "" : "new")}
                >
                    {t("New office")}
                </button>
            </div>
            {office.kind === "own" && panel === "" && !isBlank(office.about) && (
                <div className="line-clamp-2 text-xs text-muted">{office.about}</div>
            )}
            {panel !== "" && (
                <div className="rounded border border-border p-3">
                    {panel === "new" ? <NewOffice model={model} /> : <OfficeSettings model={model} office={office} />}
                </div>
            )}
        </section>
    );
};
