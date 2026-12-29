// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { formatDecimal, t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { InputClass, PlainButton } from "./office-parts";

const MaxChecks = 8;

const KindLabels: Record<string, string> = {
    types: "types",
    lint: "code style and common mistakes",
    build: "build",
};

// The commands that also have to pass. The ones that the project defines are there to choose from.
export const ProjectChecks = ({ model }: { model: OfficeViewModel }) => {
    const { checks } = jotai.useAtomValue(model.formAtom);
    const found = jotai.useAtomValue(model.infoAtom)?.foundchecks ?? [];
    const [text, setText] = React.useState("");
    const own = checks.filter((command) => !found.some((item) => item.command === command));
    const rows = [...found, ...own.map((command) => ({ command, kind: "" }))];
    const isFull = checks.length >= MaxChecks;
    const add = () => {
        const command = text.trim();
        if (isBlank(command) || isFull) {
            return;
        }
        if (!checks.includes(command)) {
            model.setChecks([...checks, command]);
        }
        setText("");
    };
    return (
        <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">{t("What else has to pass?")}</h3>
            <p className="text-xs text-muted">
                {t(
                    "NyxTerm runs these after the tests of each round, without using tokens. One that already fails before the work doesn't stop the team, and the reviewer compares it."
                )}
            </p>
            {rows.length > 0 && (
                <ul className="flex flex-col gap-1">
                    {rows.map((item) => (
                        <li key={item.command}>
                            <label className="flex cursor-pointer items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    className="cursor-pointer"
                                    checked={checks.includes(item.command)}
                                    disabled={isFull && !checks.includes(item.command)}
                                    onChange={(e) =>
                                        model.setChecks(
                                            e.target.checked
                                                ? [...checks, item.command]
                                                : checks.filter((command) => command !== item.command)
                                        )
                                    }
                                />
                                <code className="min-w-0 break-all">{item.command}</code>
                                {!isBlank(item.kind) && (
                                    <span className="text-xs text-muted">{t(KindLabels[item.kind])}</span>
                                )}
                            </label>
                        </li>
                    ))}
                </ul>
            )}
            {!isFull && (
                <div className="flex gap-2">
                    <input
                        className={cn(InputClass, "min-w-0 flex-1 font-mono")}
                        aria-label={t("Another command")}
                        placeholder={t("Another command")}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                add();
                            }
                        }}
                    />
                    <button type="button" className={PlainButton} disabled={isBlank(text.trim())} onClick={add}>
                        {t("Add")}
                    </button>
                </div>
            )}
        </section>
    );
};

export function getLastChecks(run: OfficeRun): OfficeCheckResult[] {
    const last = run.checkresults?.at(-1);
    if (last == null || last.attempt === 0) {
        return [];
    }
    return run.checkresults.filter((item) => item.attempt === last.attempt);
}

function getCheckState(check: OfficeCheckResult): { label: string; className: string } {
    if (check.passed) {
        return { label: "passed", className: "text-[#76c266]" };
    }
    if (check.old) {
        return { label: "failed, as before the work", className: "text-warning" };
    }
    return { label: "failed", className: "text-error" };
}

export const CheckResults = ({ run }: { run: OfficeRun }) => (
    <>
        {getLastChecks(run).map((check) => {
            const state = getCheckState(check);
            return (
                <details key={`${check.command}:${check.criterion}`}>
                    <summary className="cursor-pointer break-words text-secondary">
                        <code>{check.command}</code>
                        {check.criterion > 0 && <> ({t("criterion {0}", check.criterion)})</>}:{" "}
                        <span className={state.className}>{t(state.label)}</span>,{" "}
                        {formatDecimal(check.durationms / 1000, 1)} s
                    </summary>
                    <pre className="mt-1 max-h-60 overflow-auto rounded bg-black/30 p-2 font-mono text-xs whitespace-pre-wrap">
                        {check.output || t("(no output)")}
                    </pre>
                </details>
            );
        })}
    </>
);
