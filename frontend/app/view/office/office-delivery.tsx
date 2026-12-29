// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t, tMessage } from "@/app/i18n/i18n";
import { getApi } from "@/app/store/global";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, PlainButton } from "./office-parts";
import { shellQuote } from "./office-util";

const LinkButton = "cursor-pointer self-start text-xs text-accent-300 hover:underline";

function openUrl(url: string) {
    if (/^https?:\/\//.test(url)) {
        getApi().openExternal(url);
    }
}

const FileNote = ({ text, files }: { text: string; files: string[] }) =>
    files?.length > 0 && (
        <details className="text-xs text-secondary">
            <summary className="cursor-pointer">{text}</summary>
            <ul className="max-h-32 list-disc overflow-y-auto pl-5 font-mono break-all select-text">
                {files.map((file) => (
                    <li key={file}>{file}</li>
                ))}
            </ul>
        </details>
    );

const StateNotes: Record<string, { label: string }> = {
    nogit: {
        label: "This folder has no Git yet. The office turns it on when it starts, and your files stay as they are.",
    },
    nocommit: {
        label: "This project has no commit yet. The team starts from the files as they are, and the first commit stays yours.",
    },
    changed: {
        label: "The team starts from your files as they are now, with the changes that have no commit yet. Nothing of yours is committed.",
    },
    group: {
        label: "This folder has several repositories, and one goal can change more than one. Each one that changes gets a branch and a commit of its own, with its own hooks.",
    },
};

export const Repositories = ({ model }: { model: OfficeViewModel }) => {
    const info = jotai.useAtomValue(model.infoAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const repos = info?.repos ?? [];
    if (repos.length === 0) {
        return null;
    }
    const toggle = (path: string) =>
        model.saveRepos(repos.filter((repo) => !!repo.skipped !== (repo.path === path)).map((repo) => repo.path));
    return (
        <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">{t("Repositories that the team works on")}</legend>
            {repos.map((repo) => (
                <label key={repo.path} className="flex cursor-pointer items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1 cursor-pointer"
                        disabled={busy}
                        checked={!repo.skipped}
                        onChange={() => toggle(repo.path)}
                    />
                    <span className="min-w-0">
                        <span className="font-mono text-xs break-all">{repo.path}</span>{" "}
                        <span className="text-xs text-muted">{repo.branch}</span>
                        {!isBlank(repo.error) && <Problem text={repo.error} />}
                    </span>
                </label>
            ))}
            <div className="text-xs text-muted">
                {t(
                    "The hooks and rules that a repository has for Claude Code count for the whole goal. Its servers (MCP), and its hooks for Codex, only run when they are in the folder that you chose."
                )}
            </div>
        </fieldset>
    );
};

// What the user should know about the folder before the team starts there.
export const ProjectNotes = ({ info }: { info: OfficeProjectInfo }) => {
    if (info == null || !isBlank(info.error)) {
        return null;
    }
    const stateNote = StateNotes[info.state]?.label;
    return (
        <div className="flex flex-col gap-1 empty:hidden">
            {stateNote != null && <div className="text-xs text-secondary">{t(stateNote)}</div>}
            <FileNote
                text={t("Left out, because they are packages or files with passwords ({0})", info.leftout?.length)}
                files={info.leftout}
            />
            <FileNote
                text={t(
                    "Instructions and skills that the team gets, although Git ignores them ({0})",
                    info.guides?.length
                )}
                files={info.guides}
            />
            <FileNote
                text={t("Ignored by the project, so the team doesn't have them ({0})", info.ignored?.length)}
                files={info.ignored}
            />
            <FileNote
                text={t("Large files, which the office keeps outside of Git ({0})", info.large?.length)}
                files={info.large}
            />
            <FileNote
                text={t(
                    "Submodules: the team can read them, but doesn't deliver changes there ({0})",
                    info.submodules?.length
                )}
                files={info.submodules}
            />
            <FileNote
                text={t("Other repositories in this folder, which stay out ({0})", info.nested?.length)}
                files={info.nested}
            />
        </div>
    );
};

export const PlanCommands = ({
    testCmd,
    setupCmd,
    onChange,
}: {
    testCmd: string;
    setupCmd: string;
    onChange: (testCmd: string, setupCmd: string) => void;
}) => (
    <div className="flex flex-col gap-2">
        <Field
            label={t("Test command")}
            hint={t("The team suggests it, and it runs after each round once you approve.")}
        >
            <input
                className={cn(InputClass, "font-mono")}
                value={testCmd}
                onChange={(e) => onChange(e.target.value, setupCmd)}
            />
        </Field>
        <Field label={t("Setup command")}>
            <input
                className={cn(InputClass, "font-mono")}
                placeholder={t("Optional")}
                value={setupCmd}
                onChange={(e) => onChange(testCmd, e.target.value)}
            />
        </Field>
    </div>
);

export const NewerBase = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    if (!run.newcommits) {
        return null;
    }
    return (
        <div className="flex flex-col gap-1.5 rounded bg-warning/10 p-2 text-xs">
            {t("Your branch has {0} new commits since the team started.", run.newcommits)}
            <button
                className={cn(PlainButton, "self-start py-1 text-xs")}
                disabled={busy}
                onClick={() => model.act("catchup")}
            >
                {t("Put the work on top of them and test again")}
            </button>
        </div>
    );
};

const Problem = ({ text }: { text: string }) =>
    !isBlank(text) && (
        <div className="max-h-32 overflow-y-auto text-xs whitespace-pre-wrap text-error select-text">
            {tMessage(text)}
        </div>
    );

const BringState = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const { bring } = run;
    if (isBrought(run)) {
        return (
            <div className="text-[#76c266]">
                {t("The work is in your folder, as changes without a commit. Look at them and commit when you want.")}
            </div>
        );
    }
    if (bring?.state === "conflict") {
        return (
            <div className="flex flex-col gap-1.5">
                <div className="text-warning">
                    {t("You and the team changed the same files, so your folder stays as it was.")}
                </div>
                <FileNote text={t("Files that both changed ({0})", bring.files?.length)} files={bring.files} />
                <button className={cn(PlainButton, "self-start")} disabled={busy} onClick={() => model.act("catchup")}>
                    {t("Let the team put both together")}
                </button>
            </div>
        );
    }
    return bring?.state === "failed" && <Problem text={bring.error} />;
};

function isBrought(run: OfficeRun): boolean {
    return run.bring?.state === "done" && run.bring.commit === run.commit;
}

function hasSentPr(pr: OfficePr): boolean {
    return ["open", "link", "merged", "closed"].includes(pr?.state);
}

function isBusyOutside(run: OfficeRun): boolean {
    return [run.bring, run.pr, ...(run.repos ?? []).map((repo) => repo.pr)].some((item) => item?.state === "busy");
}

const PrStateLabels: Record<string, string> = {
    open: "Pull request open",
    link: "The branch is on the server. Open the pull request there.",
    merged: "Pull request merged",
    closed: "Pull request closed without merging",
};

const PullRequest = ({ model, pr, repo }: { model: OfficeViewModel; pr: OfficePr; repo?: string }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    if (pr == null || pr.state === "busy") {
        return null;
    }
    const stateLabel = PrStateLabels[pr.state];
    return (
        <div className="flex flex-col gap-1.5 border-t border-border pt-2">
            {stateLabel != null && (
                <div>
                    {t(stateLabel)}
                    {pr.number > 0 && ` #${pr.number}`}
                </div>
            )}
            {!isBlank(pr.url) && (
                <button className={LinkButton} onClick={() => openUrl(pr.url)}>
                    {t("Open in the browser")}
                </button>
            )}
            {pr.state === "failed" && <Problem text={pr.error} />}
            {pr.state === "link" && !isBlank(pr.error) && (
                <div className="text-xs text-muted">
                    {t(
                        "With the program gh installed and signed in, the office opens it for you and follows its checks."
                    )}
                </div>
            )}
            {pr.state === "open" && pr.checks === "pending" && (
                <div className="text-secondary">{t("The checks are running.")}</div>
            )}
            {pr.state === "open" && pr.checks === "passed" && (
                <div className="text-[#76c266]">{t("The checks passed.")}</div>
            )}
            {pr.state === "open" && pr.conflicts && (
                <div className="flex flex-col gap-1.5 text-warning">
                    {t("It has conflicts with the target branch.")}
                    <button
                        className={cn(PlainButton, "self-start")}
                        disabled={busy}
                        onClick={() => model.act("catchup")}
                    >
                        {t("Let the team put both together")}
                    </button>
                </div>
            )}
            {pr.state === "open" && pr.failed?.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    <div className="text-error">{t("Checks that failed:")}</div>
                    <ul className="list-disc pl-5 text-xs">
                        {pr.failed.map((check) => (
                            <li key={check.name + check.url}>
                                <button
                                    className="cursor-pointer text-left hover:underline"
                                    onClick={() => openUrl(check.url)}
                                >
                                    {check.name}
                                </button>
                            </li>
                        ))}
                    </ul>
                    <button
                        className={cn(AccentButton, "self-start")}
                        disabled={busy}
                        onClick={() => model.act("fixchecks", { repo })}
                    >
                        {t("Ask the team to fix them")}
                    </button>
                </div>
            )}
        </div>
    );
};

const OwnMerge = ({ cmd }: { cmd: string }) => (
    <details className="text-xs text-secondary">
        <summary className="cursor-pointer">{t("Or merge it yourself")}</summary>
        <div className="mt-1 flex items-start gap-2">
            <code className="min-w-0 flex-1 rounded bg-black/30 p-1.5 font-mono break-all select-text">{cmd}</code>
            <button className={cn(PlainButton, "py-1 text-xs")} onClick={() => navigator.clipboard.writeText(cmd)}>
                {t("Copy")}
            </button>
        </div>
    </details>
);

// In a folder with several repositories, each one that changed goes out by itself.
const DeliveredRepo = ({ model, run, repo }: { model: OfficeViewModel; run: OfficeRun; repo: OfficeRepo }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const isOpeningPr = repo.pr?.state === "busy";
    const canDeliver = !repo.merged && !hasSentPr(repo.pr) && !isBlank(repo.basehead);
    return (
        <li className="flex flex-col gap-1.5 border-t border-border pt-2">
            <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 font-mono text-xs break-all">{repo.path}</span>
                {canDeliver && (
                    <button
                        className={cn(PlainButton, "py-1 text-xs")}
                        disabled={busy || isBusyOutside(run)}
                        title={t("Sends the branch to the server and opens a pull request with the report.")}
                        onClick={() => model.act("openpr", { repo: repo.path })}
                    >
                        {t(isOpeningPr ? "Opening…" : "Open a pull request")}
                    </button>
                )}
            </div>
            {repo.merged && <div className="text-[#76c266]">{t("It is already in your branch.")}</div>}
            <PullRequest model={model} pr={repo.pr} repo={repo.path} />
            {canDeliver && !isBrought(run) && (
                <OwnMerge cmd={`git -C ${shellQuote(`${run.dir}/${repo.path}`)} merge ${run.branch}`} />
            )}
        </li>
    );
};

export const Delivered = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    if (run.stage !== "done") {
        return null;
    }
    if (run.cleaned) {
        return (
            <div className="rounded border border-border p-2.5 text-sm text-secondary">
                {t("You deleted the branch of this goal.")}
            </div>
        );
    }
    const repos = (run.repos ?? []).filter((repo) => !isBlank(repo.commit));
    const isGroup = run.repos?.length > 0;
    const isBringing = run.bring?.state === "busy";
    const isOpeningPr = run.pr?.state === "busy";
    const hasPr = hasSentPr(run.pr);
    const canDeliver = !run.merged && !hasPr && !isBlank(run.basehead) && !isGroup;
    const hasOwnLarge = run.large?.some((file) => file.hash !== file.base);
    return (
        <div className="flex flex-col gap-2 rounded border border-border p-2.5 text-sm">
            <div>
                {t(
                    isGroup && repos.length > 0
                        ? "The work is on this branch, in each repository that changed:"
                        : "The work is on this branch:"
                )}{" "}
                <code className="font-mono text-xs break-all select-text">{run.branch}</code>
            </div>
            {run.merged && <div className="text-[#76c266]">{t("It is already in your branch.")}</div>}
            {!run.merged && <NewerBase model={model} run={run} />}
            <BringState model={model} run={run} />
            <div className="flex flex-wrap gap-2 empty:hidden">
                {!run.merged && !isBrought(run) && (
                    <button
                        className={AccentButton}
                        disabled={busy || isBusyOutside(run)}
                        title={t(
                            "Puts the changes into your folder, without a commit. Files that you changed too stay yours."
                        )}
                        onClick={() => model.act("bring")}
                    >
                        {t(isBringing ? "Bringing…" : "Bring to my folder")}
                    </button>
                )}
                {canDeliver && (
                    <button
                        className={PlainButton}
                        disabled={busy || isBusyOutside(run)}
                        title={t("Sends the branch to the server and opens a pull request with the report.")}
                        onClick={() => model.act("openpr")}
                    >
                        {t(isOpeningPr ? "Opening…" : "Open a pull request")}
                    </button>
                )}
                {run.report != null && (
                    <button className={PlainButton} onClick={() => model.openTab("work")}>
                        {t("Open the report")}
                    </button>
                )}
            </div>
            {hasOwnLarge && (
                <div className="text-xs text-muted">
                    {t(
                        "Large files aren't on the branch or in a pull request. Bring the work to your folder to get them."
                    )}
                </div>
            )}
            <PullRequest model={model} pr={run.pr} />
            {repos.length > 0 && (
                <ul className="flex flex-col gap-2">
                    {repos.map((repo) => (
                        <DeliveredRepo key={repo.path} model={model} run={run} repo={repo} />
                    ))}
                </ul>
            )}
            {canDeliver && !isBrought(run) && isBlank(run.remote) && (
                <OwnMerge cmd={`git -C ${shellQuote(run.dir)} merge ${run.branch}`} />
            )}
        </div>
    );
};
