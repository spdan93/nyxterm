// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t, tMessage } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, CardClass, LinkButton, PlainButton, Portrait } from "./office-parts";
import { getAgentLook, getAgentTitle } from "./office-util";

const SmallButton = cn(PlainButton, "px-2 py-0.5 text-xs");

function isSameTool(a: OfficeExtraTool, b: OfficeExtraTool): boolean {
    return (a.command ?? "") === (b.command ?? "") && (a.url ?? "") === (b.url ?? "");
}

const SharedTool = ({
    tool,
    own,
    checked,
    onChange,
}: {
    tool: OfficeExtraTool;
    own: OfficeExtraTool;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) => {
    const text = (
        <code className="break-all text-muted select-text">{isBlank(tool.command) ? tool.url : tool.command}</code>
    );
    if (own != null) {
        return (
            <li className="flex flex-col text-xs">
                <span>{tool.name}</span>
                <span className="text-muted">
                    {t(
                        isSameTool(tool, own)
                            ? "You already have it."
                            : "You have another tool with this name, so the team comes without it."
                    )}
                </span>
            </li>
        );
    }
    return (
        <li className="text-xs">
            <label className="flex cursor-pointer gap-2">
                <input
                    type="checkbox"
                    className="mt-0.5 cursor-pointer"
                    checked={checked}
                    onChange={(e) => onChange(e.target.checked)}
                />
                <span className="flex min-w-0 flex-col">
                    {tool.name}
                    {text}
                    {tool.secrets?.length > 0 && (
                        <span className="text-muted">
                            {t("You type this later, in the tools of an agent: {0}", tool.secrets.join(", "))}
                        </span>
                    )}
                </span>
            </label>
        </li>
    );
};

// Somebody else wrote it, so the instructions and the commands can be read before the user takes anything.
const TeamPreview = ({
    model,
    shared,
    onTake,
    children,
}: {
    model: OfficeViewModel;
    shared: OfficeSharedTeam;
    onTake: (tools: string[]) => void;
    children?: React.ReactNode;
}) => {
    const [tools, setTools] = React.useState<string[]>([]);
    const info = jotai.useAtomValue(model.infoAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const hasOld = info?.offices?.some((office) => office.id === shared.officeid) ?? false;
    return (
        <div className="flex flex-col gap-3">
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-4 gap-y-2">
                {shared.office.team.map((agent) => (
                    <li key={agent.id} className="flex items-center gap-2 text-xs">
                        <Portrait look={getAgentLook(agent)} className="h-9 w-9 rounded-lg" />
                        <span className="flex flex-col">
                            <span className="text-sm">{agent.name}</span>
                            <span className="text-muted">{getAgentTitle(agent)}</span>
                        </span>
                    </li>
                ))}
            </ul>
            <details className="text-xs">
                <summary className="cursor-pointer text-accent-300">{t("Read the instructions of each one")}</summary>
                <div className="mt-2 flex max-h-60 flex-col gap-2 overflow-y-auto rounded bg-black/30 p-2 whitespace-pre-wrap select-text">
                    {!isBlank(shared.office.about) && <div>{shared.office.about}</div>}
                    {shared.office.team.map((agent) => (
                        <div key={agent.id}>
                            <div className="font-medium">{agent.name}</div>
                            <div className="text-secondary">{agent.persona}</div>
                        </div>
                    ))}
                </div>
            </details>
            {shared.tools?.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    <div className="text-xs text-secondary">
                        {t("This team also uses tools that run on your computer. Choose the ones that you trust:")}
                    </div>
                    <ul className="flex flex-col gap-1.5">
                        {shared.tools.map((tool) => (
                            <SharedTool
                                key={tool.id}
                                tool={tool}
                                own={info?.tools?.find((item) => item.id === tool.id)}
                                checked={tools.includes(tool.id)}
                                onChange={(checked) =>
                                    setTools(checked ? [...tools, tool.id] : tools.filter((id) => id !== tool.id))
                                }
                            />
                        ))}
                    </ul>
                </div>
            )}
            {hasOld && (
                <div className="text-xs text-warning">
                    {t("This takes the place of the version that you have, together with what you changed in it.")}
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={AccentButton} disabled={busy} onClick={() => onTake(tools)}>
                    {t(hasOld ? "Use the new version" : "Use this team")}
                </button>
                {children}
            </div>
        </div>
    );
};

export const ProjectTeam = ({ model }: { model: OfficeViewModel }) => {
    const team = jotai.useAtomValue(model.infoAtom)?.memory?.team;
    const [open, setOpen] = React.useState(false);
    const busy = jotai.useAtomValue(model.busyAtom);
    if (isBlank(team?.state)) {
        return null;
    }
    return (
        <section className={cn(CardClass, "flex flex-col gap-3 p-4")} aria-label={t("Team of this project")}>
            <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-60">
                    <h3 className="text-sm font-medium">
                        {t(
                            team.state === "new"
                                ? "This project suggests a team: {0}"
                                : "The team that this project suggests changed: {0}",
                            team.office.name
                        )}
                    </h3>
                    <p className="text-xs text-muted">
                        {t("You get a copy of your own to change as you want. You can also go on with your agents.")}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        className={SmallButton}
                        disabled={busy}
                        onClick={() => model.saveMemory({ teamseen: team.hash })}
                    >
                        {t("No, thanks")}
                    </button>
                    {!open && (
                        <button type="button" className={SmallButton} onClick={() => setOpen(true)}>
                            {t("See the team")}
                        </button>
                    )}
                </div>
            </div>
            {open && (
                <TeamPreview
                    key={team.hash}
                    model={model}
                    shared={team}
                    onTake={(tools) => model.takeProjectTeam(team, tools)}
                />
            )}
        </section>
    );
};

// The file input stays empty after each choice, so that the same file can be chosen again.
export const ImportTeam = ({ model }: { model: OfficeViewModel }) => {
    const [file, setFile] = React.useState<{ text: string; shared: OfficeSharedTeam }>(null);
    const error = jotai.useAtomValue(model.errorAtom);
    const inputRef = React.useRef<HTMLInputElement>(null);
    const cardRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        // scrollIntoView would also move the block itself, which hides what is outside of it
        const box = cardRef.current?.closest(".overflow-y-auto");
        if (box != null) {
            box.scrollTop += cardRef.current.getBoundingClientRect().top - box.getBoundingClientRect().top - 60;
        }
    }, [file]);
    const choose = async (chosen: File) => {
        inputRef.current.value = "";
        if (chosen != null) {
            model.readTeam(await chosen.text(), (text, shared) => setFile({ text, shared }));
        }
    };
    return (
        <section className="flex flex-col gap-3" aria-label={t("From a file")}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>{t("Did somebody send you a team?")}</span>
                <button type="button" className={cn(LinkButton, "text-xs")} onClick={() => inputRef.current.click()}>
                    {t("Open the file")}
                </button>
                <input
                    ref={inputRef}
                    type="file"
                    accept=".json"
                    className="hidden"
                    aria-label={t("File with a team")}
                    onChange={(e) => choose(e.target.files[0])}
                />
            </div>
            {!isBlank(error) && <div className="text-xs text-error">{tMessage(error)}</div>}
            {file != null && (
                <div ref={cardRef} className={cn(CardClass, "flex flex-col gap-3 p-4")}>
                    <h3 className="text-sm font-medium">{file.shared.office.name}</h3>
                    <TeamPreview
                        key={file.shared.hash}
                        model={model}
                        shared={file.shared}
                        onTake={(tools) => model.takeTeam({ text: file.text, hash: file.shared.hash, tools })}
                    >
                        <button type="button" className={PlainButton} onClick={() => setFile(null)}>
                            {t("Cancel")}
                        </button>
                    </TeamPreview>
                </div>
            )}
        </section>
    );
};

export const ShareTeam = ({ model, office }: { model: OfficeViewModel; office: OfficeSetup }) => {
    const info = jotai.useAtomValue(model.infoAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const memory = info?.memory;
    const hasProject = memory != null && isBlank(info.error);
    return (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
            <h4 className="text-xs font-medium">{t("Share this team")}</h4>
            <p className="text-xs text-muted">
                {t(
                    "Agents, instructions and tools go along, without passwords. Whoever gets it decides if they use it, and their other agents stay as they are."
                )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
                {hasProject && (
                    <button
                        type="button"
                        className={SmallButton}
                        disabled={busy}
                        onClick={() => model.shareWithProject(office)}
                    >
                        {t(
                            memory.team == null ? "Suggest it in this project" : "Update the suggestion of this project"
                        )}
                    </button>
                )}
                {hasProject && memory.team != null && (
                    <button
                        type="button"
                        className={SmallButton}
                        disabled={busy}
                        onClick={() => model.saveMemory({ shareteam: "" })}
                    >
                        {t("Stop suggesting")}
                    </button>
                )}
                <button type="button" className={SmallButton} disabled={busy} onClick={() => model.exportTeam(office)}>
                    {t("Save as a file")}
                </button>
            </div>
            {hasProject && memory.team != null && (
                <div className={cn("text-xs", isBlank(memory.team.error) ? "text-muted" : "text-warning")}>
                    {isBlank(memory.team.error)
                        ? t("This project suggests: {0}. It is in .office/team.json.", memory.team.office.name)
                        : t("The file .office/team.json can't be used: {0}", tMessage(memory.team.error))}
                </div>
            )}
            {hasProject && memory.local && (
                <div className="text-xs text-warning">
                    {t("The notes of this project stay only on this computer, so use a file to send the team.")}
                </div>
            )}
            {!isBlank(error) && <div className="text-xs text-error">{tMessage(error)}</div>}
        </div>
    );
};
