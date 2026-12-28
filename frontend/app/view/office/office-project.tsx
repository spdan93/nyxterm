// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, PlainButton } from "./office-parts";

const SmallButton = cn(PlainButton, "px-2 py-0.5 text-xs");
const MaxRules = 4000;

const AccessLabels: Record<string, string> = {
    update: "Keeps it up to date",
    propose: "Only proposes changes",
    leave: "Leaves it alone",
};

const KeptLabels: Record<string, string> = {
    tracked: "The folder already is in this project's Git, so it goes along with the project.",
    ignored: "The .gitignore of this project leaves the folder out, so it stays on this computer.",
};

const NewRules = ({ model, memory }: { model: OfficeViewModel; memory: OfficeMemory }) => {
    const accepted = jotai.useAtomValue(model.acceptedRulesAtom);
    return (
        <div className="flex flex-col gap-2 rounded border border-warning bg-warning/10 p-2.5 text-sm">
            <div>
                {t(
                    memory.rulesstate === "new"
                        ? "This project came with rules that every agent follows. Read them before you start, because somebody else may have written them:"
                        : "The rules of this project changed since your last goal. Read them before you start:"
                )}
            </div>
            <div className="max-h-48 overflow-y-auto rounded bg-black/30 p-2 text-xs whitespace-pre-wrap select-text">
                {memory.rules}
            </div>
            <label className="flex cursor-pointer items-center gap-2">
                <input
                    type="checkbox"
                    className="cursor-pointer"
                    checked={accepted === memory.ruleshash}
                    onChange={(e) => model.acceptRules(e.target.checked)}
                />
                {t("I read them, and the team can follow them")}
            </label>
        </div>
    );
};

const Rules = ({ model, memory }: { model: OfficeViewModel; memory: OfficeMemory }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const [draft, setDraft] = React.useState<string>(null);
    const saved = memory.rules ?? "";
    const save = (rules: string) => model.saveMemory({ rules }, () => setDraft(null));
    const promote = () =>
        model.saveMemory({ rules: `${saved}\n${form.rules}`.trim() }, () => {
            setDraft(null);
            model.setText("rules", "");
        });
    return (
        <div className="flex flex-col gap-3">
            <Field
                label={t("Rules of this project, for everybody")}
                hint={t("They go along with the project. The office never writes here without your ok.")}
            >
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={3}
                    maxLength={MaxRules}
                    placeholder={t("Never change the database schema. Texts in Portuguese.")}
                    value={draft ?? saved}
                    onChange={(e) => setDraft(e.target.value)}
                />
            </Field>
            {draft != null && draft !== saved && (
                <div className="flex gap-2">
                    <button
                        type="button"
                        className={cn(AccentButton, "px-2 py-0.5 text-xs")}
                        disabled={busy}
                        onClick={() => save(draft)}
                    >
                        {t("Save rules")}
                    </button>
                    <button type="button" className={SmallButton} onClick={() => setDraft(null)}>
                        {t("Cancel")}
                    </button>
                </div>
            )}
            <Field
                label={t("Only for you, in this project")}
                hint={t("Stays on this computer. Where the two disagree, the rules of the project count.")}
            >
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    maxLength={MaxRules}
                    value={form.rules}
                    onChange={(e) => model.setText("rules", e.target.value)}
                />
            </Field>
            {!isBlank(form.rules) && draft == null && (
                <button
                    type="button"
                    className={cn(SmallButton, "self-start")}
                    disabled={busy || !isBlank(memory.rulesstate)}
                    onClick={promote}
                >
                    {t("Make them rules of the project")}
                </button>
            )}
            <Field label={t("Only for you, in every project")}>
                <textarea
                    className={cn(InputClass, "resize-y")}
                    rows={2}
                    maxLength={MaxRules}
                    placeholder={t("Simple words, without technical terms.")}
                    value={form.myrules}
                    onChange={(e) => model.setText("myrules", e.target.value)}
                />
            </Field>
        </div>
    );
};

const Documents = ({ model, docs }: { model: OfficeViewModel; docs: OfficeDoc[] }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    return (
        <div className="flex flex-col gap-1.5">
            <div className="text-xs text-secondary">
                {t("Documents of the project, and what the office does when a goal makes one outdated")}
            </div>
            <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
                {docs.map((doc) => (
                    <li key={doc.path} className="flex items-center gap-2 text-sm">
                        <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-mono text-xs" title={doc.path}>
                                {doc.path}
                            </span>
                            {!isBlank(doc.about) && (
                                <span className="truncate text-xs text-muted" title={doc.about}>
                                    {doc.about}
                                </span>
                            )}
                            {doc.gone && <span className="text-xs text-warning">{t("It isn't there anymore")}</span>}
                        </span>
                        <select
                            className={cn(InputClass, "w-44 shrink-0 cursor-pointer")}
                            aria-label={t("What the office does with {0}", doc.path)}
                            value={doc.access}
                            disabled={busy}
                            onChange={(e) => model.saveMemory({ docs: [{ ...doc, access: e.target.value }] })}
                        >
                            {Object.entries(AccessLabels).map(([access, label]) => (
                                <option key={access} value={access}>
                                    {t(label)}
                                </option>
                            ))}
                        </select>
                    </li>
                ))}
            </ul>
        </div>
    );
};

const KeepChoice = ({ model, memory }: { model: OfficeViewModel; memory: OfficeMemory }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    if (!isBlank(memory.kept)) {
        return <div className="text-xs text-muted">{t(KeptLabels[memory.kept])}</div>;
    }
    return (
        <Field
            label={t("Where this memory stays")}
            hint={t(
                memory.local
                    ? "Nobody else gets it, and it is lost if you delete the folder of the project."
                    : "Everybody who works on the project gets it. The folder changes with each delivery, so it shows up among the changes."
            )}
        >
            <select
                className={cn(InputClass, "cursor-pointer")}
                value={memory.local ? "local" : "git"}
                disabled={busy}
                onChange={(e) => model.saveMemory({ local: e.target.value === "local" })}
            >
                <option value="git">{t("In Git, together with the project")}</option>
                <option value="local">{t("Only on this computer")}</option>
            </select>
        </Field>
    );
};

const OtherProject = ({
    model,
    other,
    onDone,
}: {
    model: OfficeViewModel;
    other: OfficeOtherProject;
    onDone: () => void;
}) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const [rules, setRules] = React.useState(false);
    const [files, setFiles] = React.useState<string[]>([]);
    return (
        <div className="flex flex-col gap-1.5 text-sm">
            {!isBlank(other.rules) && (
                <label className="flex cursor-pointer items-start gap-2">
                    <input
                        type="checkbox"
                        className="mt-1 cursor-pointer"
                        checked={rules}
                        onChange={(e) => setRules(e.target.checked)}
                    />
                    <span className="flex min-w-0 flex-col">
                        {t("The rules, added to the ones that are here")}
                        <span className="text-xs whitespace-pre-wrap text-muted">{other.rules}</span>
                    </span>
                </label>
            )}
            {other.files?.map((file) => (
                <label key={file.path} className={cn("flex items-start gap-2", !file.exists && "cursor-pointer")}>
                    <input
                        type="checkbox"
                        className="mt-1 cursor-pointer disabled:cursor-default"
                        disabled={file.exists}
                        checked={files.includes(file.path)}
                        onChange={(e) =>
                            setFiles(
                                e.target.checked ? [...files, file.path] : files.filter((item) => item !== file.path)
                            )
                        }
                    />
                    <span className="flex min-w-0 flex-col">
                        {file.title || file.path}
                        <span className="truncate font-mono text-xs text-muted">
                            {file.exists ? t("{0}, which this project already has", file.path) : file.path}
                        </span>
                    </span>
                </label>
            ))}
            <button
                type="button"
                className={cn(AccentButton, "self-start")}
                disabled={busy || (!rules && files.length === 0)}
                onClick={() => model.bringMemory({ from: other.root, rules, files }, onDone)}
            >
                {t("Bring")}
            </button>
        </div>
    );
};

const BringFromOther = ({ model }: { model: OfficeViewModel }) => {
    const others = jotai.useAtomValue(model.otherProjectsAtom);
    const [root, setRoot] = React.useState("");
    if (others == null) {
        return (
            <button type="button" className={cn(SmallButton, "self-start")} onClick={() => model.loadOtherProjects()}>
                {t("Bring rules and notes from another project")}
            </button>
        );
    }
    const other = others.find((item) => item.root === root);
    const close = () => model.closeOtherProjects();
    return (
        <div className="flex flex-col gap-2 rounded border border-border p-2.5">
            {others.length === 0 ? (
                <div className="text-xs text-muted">{t("No other project has anything to bring yet.")}</div>
            ) : (
                <Field label={t("Bring from")}>
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={root}
                        onChange={(e) => setRoot(e.target.value)}
                    >
                        <option value="">{t("Choose a project")}</option>
                        {others.map((item) => (
                            <option key={item.root} value={item.root}>
                                {isBlank(item.remote) ? item.root : item.remote}
                            </option>
                        ))}
                    </select>
                </Field>
            )}
            {other != null && <OtherProject key={other.root} model={model} other={other} onDone={close} />}
            <button type="button" className={cn(SmallButton, "self-start")} onClick={close}>
                {t("Close")}
            </button>
        </div>
    );
};

function getNoteCount(memory: OfficeMemory): string {
    return t("{0} notes and {1} deliveries kept", memory.files?.length ?? 0, memory.deliveries ?? 0);
}

export const ProjectMemory = ({ model }: { model: OfficeViewModel }) => {
    const memory = jotai.useAtomValue(model.infoAtom)?.memory;
    if (memory == null) {
        return null;
    }
    return (
        <>
            {!isBlank(memory.rulesstate) && <NewRules model={model} memory={memory} />}
            <details className="rounded border border-border p-2.5">
                <summary className="cursor-pointer text-sm">
                    {t("Rules and memory of this project")}{" "}
                    <span className="text-xs text-muted">{getNoteCount(memory)}</span>
                </summary>
                <div className="mt-3 flex flex-col gap-4">
                    <Rules key={memory.ruleshash} model={model} memory={memory} />
                    {memory.docs?.length > 0 && <Documents model={model} docs={memory.docs} />}
                    <KeepChoice model={model} memory={memory} />
                    <div className="text-xs text-muted">
                        {t(
                            "The office keeps short notes in the folder .office of the project, so that the next team doesn't start from zero. You can read and change them like any other file."
                        )}
                    </div>
                    <BringFromOther model={model} />
                </div>
            </details>
        </>
    );
};

const ChoiceLabels: Record<string, string> = {
    project: "Now a rule of the project",
    mine: "Now a rule only for you",
    write: "The team writes it",
    drop: "Left out",
};

const Proposal = ({ model, run, item }: { model: OfficeViewModel; run: OfficeRun; item: OfficeProposal }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const decide = (choice: string) => model.decideProposal(item.id, choice);
    const makeButton = (choice: string, label: string) => (
        <button className={SmallButton} disabled={busy} onClick={() => decide(choice)}>
            {label}
        </button>
    );
    const isWritten = item.kind === "doc" && (run.docchanges?.includes(item.path) ?? false);
    return (
        <li className="flex flex-col gap-1 text-sm">
            {item.kind === "doc" && <span className="font-mono text-xs break-all">{item.path}</span>}
            <span className="whitespace-pre-wrap text-secondary select-text">{item.text}</span>
            {!isBlank(item.choice) ? (
                <span className="text-xs text-muted">
                    {isWritten ? t("The team wrote it") : t(ChoiceLabels[item.choice])}
                </span>
            ) : (
                <span className="flex flex-wrap gap-1.5">
                    {item.kind === "rule" && makeButton("project", t("For everybody in the project"))}
                    {item.kind === "rule" && makeButton("mine", t("Only for me"))}
                    {item.kind === "doc" && run.stage === "delivery" && makeButton("write", t("Write it"))}
                    {makeButton("drop", t("No"))}
                </span>
            )}
        </li>
    );
};

export const Proposals = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    if (!run.proposals?.length) {
        return null;
    }
    return (
        <div className="flex flex-col gap-2 rounded border border-border p-2.5">
            <div className="text-xs text-muted">{t("For the next goals, the main agent proposes:")}</div>
            <ul className="flex flex-col gap-3">
                {run.proposals.map((item) => (
                    <Proposal key={item.id} model={model} run={run} item={item} />
                ))}
            </ul>
        </div>
    );
};

export const DocChanges = ({ run }: { run: OfficeRun }) => {
    if (!run.docchanges?.length && isBlank(run.docsobjection)) {
        return null;
    }
    return (
        <div className="flex flex-col gap-1 text-xs">
            {run.docchanges?.length > 0 && (
                <>
                    <div className="text-muted">{t("Documents and notes that were brought up to date:")}</div>
                    <div className="font-mono break-all text-secondary">{run.docchanges.join(", ")}</div>
                </>
            )}
            {!isBlank(run.docsobjection) && (
                <div className="whitespace-pre-wrap text-warning">
                    {t("The reviewer still sees a problem in the documents:")} {run.docsobjection}
                </div>
            )}
        </div>
    );
};
