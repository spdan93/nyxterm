// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { getReadyLooks } from "./avatar";
import { AvatarStudio } from "./office-avatar";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, CardClass, Field, InputClass, LinkButton, PlainButton, Portrait } from "./office-parts";
import { LobbyRoom } from "./office-room";
import { ImportTeam, ShareTeam } from "./office-share";
import { getOfficeTemplates, type OfficeTemplate } from "./office-templates";
import { getAgentLook, getMainName, getRoomSeed } from "./office-util";

const SmallButton = cn(PlainButton, "px-2 py-0.5 text-xs");
const MaxAbout = 2000;
const MaxAnswer = 800;

export const NewAgentChoices: Record<string, string> = {
    free: "Comes, within the limits",
    ask: "Asks me before",
    never: "Never comes",
};

const StartCard = ({
    title,
    hint,
    looks,
    onChoose,
}: {
    title: string;
    hint: string;
    looks: string[];
    onChoose: () => void;
}) => (
    <button
        type="button"
        className={cn(CardClass, "flex cursor-pointer flex-col gap-2 p-3 text-left hover:border-accent")}
        onClick={onChoose}
    >
        <span className="flex h-10 gap-1">
            {looks.map((look, idx) =>
                look === "" ? (
                    <span key={idx} className="h-10 w-10 rounded-lg border border-dashed border-border" />
                ) : (
                    <Portrait key={idx} look={look} className="h-10 w-10 rounded-lg" />
                )
            )}
        </span>
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted">{hint}</span>
    </button>
);

function addFromTemplate(model: OfficeViewModel, template: OfficeTemplate) {
    const team = template.agents.map((agent, idx) =>
        model.makeAgent(idx === 0 ? { ...model.getMainModels()?.claude, ...agent } : agent, idx)
    );
    model.addOffice({ name: template.name, about: template.about, coreid: team[0].id, newagents: "free", team });
}

const StartingPoint = ({ model, onFromScratch }: { model: OfficeViewModel; onFromScratch: () => void }) => {
    const offices = jotai.useAtomValue(model.infoAtom)?.offices ?? [];
    const own = offices.filter((office) => office.kind === "own");
    return (
        <>
            <h2 className="text-lg font-semibold">{t("New office")}</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
                <StartCard
                    title={t("From scratch")}
                    hint={t("For any other work, with the agents you want.")}
                    looks={["", "", "", ""]}
                    onChoose={onFromScratch}
                />
                {getOfficeTemplates().map((template) => (
                    <StartCard
                        key={template.name}
                        title={template.name}
                        hint={template.hint}
                        looks={template.agents.map((agent) => agent.look)}
                        onChoose={() => addFromTemplate(model, template)}
                    />
                ))}
                {own.map((office) => (
                    <StartCard
                        key={office.id}
                        title={t("Like {0}", office.name)}
                        hint={t("Copies the team and how it works. What a project remembers stays there.")}
                        looks={office.team.slice(0, 4).map(getAgentLook)}
                        onChoose={() => model.copyOffice(office)}
                    />
                ))}
            </div>
            <ImportTeam model={model} />
        </>
    );
};

type Leader = { office: string; name: string; look: string; work: string; good: string; never: string };

function makeLeaderPersona({ good, never }: Leader): string {
    return [
        isBlank(good.trim()) ? null : t("A good result: {0}", good.trim()),
        isBlank(never.trim()) ? null : t("Never without asking the user: {0}", never.trim()),
    ]
        .filter((line) => line != null)
        .join("\n");
}

const LeaderFields = ({
    leader,
    seed,
    onChange,
}: {
    leader: Leader;
    seed: number;
    onChange: (changes: Partial<Leader>) => void;
}) => (
    <>
        <h2 className="text-lg font-semibold">{t("Who leads this office?")}</h2>
        <p className="text-xs text-muted">
            {t(
                "Every office has somebody who coordinates the work and talks to you. That one is always yours to create."
            )}
        </p>
        <div className={cn(CardClass, "p-4")}>
            <AvatarStudio
                look={leader.look}
                name={isBlank(leader.name) ? t("Main agent") : leader.name}
                seed={seed}
                onChange={(look) => onChange({ look })}
            />
        </div>
        <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
            <Field label={t("Name of the main agent")}>
                <input
                    className={InputClass}
                    maxLength={24}
                    value={leader.name}
                    onChange={(e) => onChange({ name: e.target.value })}
                />
            </Field>
            <Field label={t("Name of the office")}>
                <input
                    className={InputClass}
                    maxLength={40}
                    placeholder={t("Customer support")}
                    value={leader.office}
                    onChange={(e) => onChange({ office: e.target.value })}
                />
            </Field>
        </div>
        <Field label={t("What kind of work is it for, and what does it hand in?")}>
            <textarea
                className={cn(InputClass, "resize-y")}
                rows={2}
                maxLength={MaxAbout}
                placeholder={t("Answers to customers and help articles, as text files, in simple language.")}
                value={leader.work}
                onChange={(e) => onChange({ work: e.target.value })}
            />
        </Field>
        <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
            <Field label={t("What is a good result? (optional)")}>
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    maxLength={MaxAnswer}
                    value={leader.good}
                    onChange={(e) => onChange({ good: e.target.value })}
                />
            </Field>
            <Field label={t("What should never be done without you? (optional)")}>
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    maxLength={MaxAnswer}
                    value={leader.never}
                    onChange={(e) => onChange({ never: e.target.value })}
                />
            </Field>
        </div>
    </>
);

const Steps = ["Starting point", "Team", "Who leads"];

// A few questions are enough, because the main agent asks the user for what is missing.
export const NewOffice = ({ model }: { model: OfficeViewModel }) => {
    const [step, setStep] = React.useState(0);
    const [onlyMain, setOnlyMain] = React.useState(true);
    const [officeId] = React.useState(() => crypto.randomUUID());
    const [leader, setLeader] = React.useState<Leader>(() => ({
        office: "",
        name: "",
        look: getReadyLooks()[0],
        work: "",
        good: "",
        never: "",
    }));
    const setPanel = jotai.useSetAtom(model.officePanelAtom);
    const seed = getRoomSeed(officeId, model.getProjectName());
    const main = model.makeAgent(
        {
            ...model.getMainModels()?.claude,
            name: leader.name.trim(),
            title: t("Main agent"),
            look: leader.look,
            persona: makeLeaderPersona(leader),
            duties: onlyMain ? [] : ["make"],
        },
        0,
        "custom-" + officeId
    );
    const ready = [leader.office, leader.work, leader.name].every((text) => !isBlank(text.trim()));
    const create = () => {
        model.addOffice(
            {
                name: leader.office.trim(),
                about: leader.work.trim(),
                coreid: main.id,
                newagents: "free",
                team: [main],
            },
            officeId
        );
        if (!onlyMain) {
            model.openLobbyTab("team");
            model.addAgent();
        }
    };
    const chooseBuilder = (isOnlyMain: boolean) => {
        setOnlyMain(isOnlyMain);
        setStep(2);
    };
    return (
        <>
            <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5 text-sm">
                <button
                    type="button"
                    className={LinkButton}
                    onClick={() => (step === 0 ? setPanel("") : setStep(step - 1))}
                >
                    {t(step === 0 ? "Cancel" : "Back")}
                </button>
                <ol className="ml-auto flex gap-3 text-xs">
                    {Steps.map((label, idx) => (
                        <li
                            key={label}
                            className={cn(idx === step ? "text-primary" : "text-muted")}
                            aria-current={idx === step ? "step" : undefined}
                        >
                            {idx + 1}. {t(label)}
                        </li>
                    ))}
                </ol>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
                <LobbyRoom
                    team={step === 2 ? [{ ...main, name: isBlank(main.name) ? t("Main agent") : main.name }] : []}
                    seed={seed}
                />
                <div className="mx-auto flex max-w-200 flex-col gap-3 p-4">
                    {step === 0 && <StartingPoint model={model} onFromScratch={() => setStep(1)} />}
                    {step === 1 && (
                        <>
                            <h2 className="text-lg font-semibold">{t("Who creates the other agents")}</h2>
                            <div className="grid grid-cols-1 gap-2.5 @w600:grid-cols-2">
                                <StartCard
                                    title={t("The main agent creates them")}
                                    hint={t(
                                        "You create only the one who leads. In the first goal they propose the team, with the reason for each one, and you approve it together with the plan."
                                    )}
                                    looks={[leader.look, "", "", ""]}
                                    onChoose={() => chooseBuilder(true)}
                                />
                                <StartCard
                                    title={t("I create them now")}
                                    hint={t("You create the one who leads and everybody else.")}
                                    looks={[leader.look, ...getReadyLooks().slice(3, 6)]}
                                    onChoose={() => chooseBuilder(false)}
                                />
                            </div>
                        </>
                    )}
                    {step === 2 && (
                        <>
                            <LeaderFields
                                leader={leader}
                                seed={seed}
                                onChange={(changes) => setLeader({ ...leader, ...changes })}
                            />
                            <button
                                type="button"
                                className={cn(AccentButton, "self-end")}
                                disabled={!ready}
                                onClick={create}
                            >
                                {t("Open the office")}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </>
    );
};

export const OfficeSettings = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const isOwn = office.id !== "software";
    const mainName = getMainName(office);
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
            <ShareTeam model={model} office={office} />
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
