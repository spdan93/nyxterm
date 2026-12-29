// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn } from "@/util/util";
import * as jotai from "jotai";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, CardClass, FindModels, Portrait } from "./office-parts";
import { OfficeSettings } from "./office-setup";
import {
    countTurns,
    getAgentLook,
    getAgentTitle,
    getCostWarning,
    getMainName,
    getMissingDuties,
    getModelLabel,
    getPresence,
    hasDuty,
    isOnCall,
    matchesPreset,
    PresenceLabels,
    TeamPresets,
} from "./office-util";

const MissingDutyHints: Record<string, string> = {
    make: "Nobody here produces, so {0} does it.",
    check: "Nobody here checks, so {0} hands in the evidence and you check.",
};

const DutyBoxes: { duty: string; label: string; hint: string }[] = [
    { duty: "make", label: "Produces", hint: "Does the work" },
    { duty: "check", label: "Checks", hint: "Goes over what the others did" },
];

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
    const presence = getPresence(agent);
    if (choices.length === 0) {
        return (
            <p className="px-1 py-1.5 text-xs text-accent-300">
                {t(agent.id === office.coreid ? "Leads, and answers to you" : PresenceLabels[presence])}
            </p>
        );
    }
    return (
        <div
            className="flex gap-0.5 rounded-lg bg-black/40 p-0.5"
            role="group"
            aria-label={t("When {0} takes part", agent.name)}
        >
            {choices.map((choice) => (
                <button
                    key={choice}
                    type="button"
                    className={cn(
                        "min-w-0 flex-1 cursor-pointer truncate rounded-md px-1.5 py-1 text-xs",
                        choice === presence ? "bg-white/15 text-primary" : "text-secondary hover:text-primary"
                    )}
                    aria-pressed={choice === presence}
                    onClick={() => model.updateAgent(agent.id, { presence: choice })}
                >
                    {t(PresenceLabels[choice])}
                </button>
            ))}
        </div>
    );
};

const MemberCard = ({ model, office, agent }: { model: OfficeViewModel; office: OfficeSetup; agent: OfficeAgent }) => {
    const models = jotai.useAtomValue(model.modelsAtom);
    const dimClass = getPresence(agent) === "never" && "opacity-50";
    const isCostly = getCostWarning(agent.model, agent.effort) != null;
    return (
        <li className={cn(CardClass, "flex min-w-0 flex-col justify-between gap-2 p-2.5")}>
            <button
                type="button"
                className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg p-1 text-left hover:bg-hover"
                aria-label={t("Settings of {0}", agent.name)}
                onClick={() => model.editAgent(agent.id)}
            >
                <Portrait look={getAgentLook(agent)} className={cn("h-16 w-16 rounded-xl", dimClass)} />
                <span className={cn("flex min-w-0 flex-1 flex-col text-xs text-muted", dimClass)}>
                    <span className="truncate text-sm font-medium text-primary">{agent.name}</span>
                    <span className="truncate text-secondary">{getAgentTitle(agent)}</span>
                    <span className={cn(isCostly && "text-warning")}>{getModelLabel(models, agent)}</span>
                </span>
            </button>
            <PresencePicker model={model} office={office} agent={agent} />
        </li>
    );
};

const PresetPicker = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const buttonClass = "cursor-pointer rounded-full border px-3 py-1 text-xs";
    const isMainChoice = matchesPreset(office, null);
    return (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Ready-made teams")}>
            <button
                type="button"
                className={cn(
                    buttonClass,
                    isMainChoice ? "border-accent bg-accent/15" : "border-border hover:bg-hover"
                )}
                aria-pressed={isMainChoice}
                onClick={() => model.choosePreset(null)}
            >
                {t("{0} chooses", getMainName(office))}
            </button>
            {TeamPresets.map((item) => {
                const isChosen = matchesPreset(office, item);
                return (
                    <button
                        key={item.label}
                        type="button"
                        className={cn(
                            buttonClass,
                            isChosen ? "border-accent bg-accent/15" : "border-border hover:bg-hover"
                        )}
                        aria-pressed={isChosen}
                        title={t(item.hint)}
                        onClick={() => model.choosePreset(item)}
                    >
                        {t(item.label)}
                    </button>
                );
            })}
        </div>
    );
};

const TeamHints = ({ office, profiles }: { office: OfficeSetup; profiles: OfficeProfile[] }) => {
    const mainName = getMainName(office);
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
                        "{0} calls the others when the goal needs them. You confirm before they come, unless you let the work start without your ok.",
                        mainName
                    )}
                </span>
            )}
        </div>
    );
};

// Who takes care of each of the three things that every goal needs.
const DutyCover = ({ office }: { office: OfficeSetup }) => {
    const missing = getMissingDuties(office);
    const present = office.team.filter((agent) => getPresence(agent) !== "never");
    const mainName = getMainName(office);
    const boxClass = "min-w-0 flex-1 bg-white/4 px-3 py-2 text-xs";
    return (
        <div className="flex shrink-0 gap-0.5 overflow-hidden rounded-xl text-left">
            <div className={boxClass} title={t("Leads and divides the work")}>
                <div className="font-medium text-success">{t("Coordinates")}</div>
                {mainName}
            </div>
            {DutyBoxes.map(({ duty, label, hint }) => (
                <div key={duty} className={boxClass} title={t(hint)}>
                    <div className={cn("font-medium", missing.includes(duty) ? "text-warning" : "text-success")}>
                        {t(label)}
                    </div>
                    {missing.includes(duty)
                        ? t(MissingDutyHints[duty], mainName)
                        : present
                              .filter((agent) => hasDuty(agent, duty))
                              .map((agent) => agent.name)
                              .join(", ")}
                </div>
            ))}
        </div>
    );
};

export const TeamTab = ({ model }: { model: OfficeViewModel }) => {
    const { office } = jotai.useAtomValue(model.formAtom);
    const profiles = jotai.useAtomValue(model.infoAtom)?.profiles;
    if (office == null) {
        return null;
    }
    return (
        <div className="mx-auto flex w-full max-w-270 flex-col gap-4 p-4">
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold">{t("Team")}</h2>
                    <p className="text-xs text-muted">
                        {t("Click on somebody to change the look, the role and the way of working.")}
                    </p>
                </div>
                <button type="button" className={AccentButton} onClick={() => model.addAgent()}>
                    {t("New agent")}
                </button>
            </div>
            {office.kind === "software" && <PresetPicker model={model} office={office} />}
            <TeamHints office={office} profiles={profiles} />
            <DutyCover office={office} />
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2.5">
                {office.team.map((agent) => (
                    <MemberCard key={agent.id} model={model} office={office} agent={agent} />
                ))}
            </ul>
            <FindModels model={model} />
            <section className={cn(CardClass, "flex flex-col gap-3 p-4")} aria-label={t("Office settings")}>
                <h3 className="text-sm font-medium">{t("Office settings")}</h3>
                <OfficeSettings model={model} office={office} />
            </section>
        </div>
    );
};
