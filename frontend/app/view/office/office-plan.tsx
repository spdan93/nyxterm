// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeForm, OfficeViewModel } from "./office-model";
import { ChoiceMenu, Field, InputClass } from "./office-parts";
import { EngineLabels, formatWhen, getPresence } from "./office-util";

const PlanLimits = [0, 80, 90, 95];
const WarnFrom = 80;
const RefreshMs = 60000;

const PercentInput = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => (
    <input
        type="number"
        min={1}
        max={100}
        className={InputClass}
        placeholder={t("Never")}
        value={value > 0 ? value : ""}
        onChange={(e) => onChange(Math.min(Math.max(Math.round(e.target.valueAsNumber) || 0, 0), 100))}
    />
);

const ResumeChoice = ({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) => (
    <label className="flex cursor-pointer gap-2">
        <input
            type="checkbox"
            className="mt-0.5 shrink-0 cursor-pointer"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
        />
        <span className="flex min-w-0 flex-col">
            {t("Go on by itself when the plan renews")}
            <span className="text-xs text-muted">
                {t("Only while NyxTerm is open, and when it renews within a day. Otherwise it waits for you.")}
            </span>
        </span>
    </label>
);

export const PlanLimitChoice = ({ model, form }: { model: OfficeViewModel; form: OfficeForm }) => {
    const format = (limit: number) => (limit > 0 ? t("At {0}% of the plan", limit) : t("Never"));
    return (
        <ChoiceMenu
            label={t("Pause to save the plan")}
            value={String(form.planlimit)}
            shown={format(form.planlimit)}
            choices={PlanLimits.map((limit) => ({ key: String(limit), label: format(limit) }))}
            onChoose={(key) => model.updateForm({ planlimit: Number(key) })}
        >
            <div className="flex flex-col gap-2.5 px-2.5 py-1.5 text-sm">
                <Field
                    label={t("Another percentage")}
                    hint={t(
                        "The plan of your account is shared by every goal and by what you do outside of the office. Works with Claude Code and Codex, which tell how much of it is gone."
                    )}
                >
                    <PercentInput value={form.planlimit} onChange={(planlimit) => model.updateForm({ planlimit })} />
                </Field>
                <ResumeChoice checked={form.planresume} onChange={(planresume) => model.updateForm({ planresume })} />
            </div>
        </ChoiceMenu>
    );
};

// For a goal that already started.
export const RunPlanLimit = ({ model, run }: { model: OfficeViewModel; run: OfficeRun }) => {
    const [draft, setDraft] = React.useState<number>(null);
    const save = () => {
        if (draft != null) {
            model.act("setlimit", { planlimit: draft }, () => setDraft(null));
        }
    };
    return (
        <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2">
                <span className="shrink-0">{t("Pause at this percentage of the plan")}</span>
                <span className="w-24" onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()}>
                    <PercentInput value={draft ?? run.planlimit ?? 0} onChange={setDraft} />
                </span>
            </label>
            {run.planlimit > 0 && (
                <ResumeChoice
                    checked={run.planresume ?? false}
                    onChange={(planresume) => model.act("setlimit", { planresume })}
                />
            )}
        </div>
    );
};

export const PlanWarning = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const limits = jotai.useAtomValue(model.planLimitsAtom);
    React.useEffect(() => {
        model.loadPlanLimits();
        const timer = setInterval(() => model.loadPlanLimits(), RefreshMs);
        return () => clearInterval(timer);
    }, []);
    const engines = new Set(
        form.office?.team.filter((agent) => getPresence(agent) !== "never").map((agent) => agent.engine)
    );
    const isReached = (limit: OfficePlanLimit) => form.planlimit > 0 && limit.usedpct >= form.planlimit;
    const near = limits.filter((limit) => engines.has(limit.engine) && (limit.usedpct >= WarnFrom || isReached(limit)));
    if (near.length === 0) {
        return null;
    }
    return (
        <ul className="flex flex-col gap-1 text-sm" aria-label={t("Usage of your plan")}>
            {near.map((limit) => (
                <li key={limit.engine + limit.window} className="flex gap-2 text-warning">
                    <i className="fa-solid fa-triangle-exclamation mt-1 text-xs" aria-hidden />
                    <span>
                        {t(
                            "{0} already used {1}% of the plan ({2}). It renews {3}.",
                            EngineLabels[limit.engine],
                            Math.round(limit.usedpct),
                            limit.window,
                            formatWhen(limit.resetsts)
                        )}{" "}
                        {isReached(limit) &&
                            t("With your limit of {0}%, the goal pauses as soon as it needs it.", form.planlimit)}
                    </span>
                </li>
            ))}
        </ul>
    );
};
