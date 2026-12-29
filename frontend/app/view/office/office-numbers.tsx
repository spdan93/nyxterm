// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { formatDecimal, t, tMessage } from "@/app/i18n/i18n";
import { modalsModel } from "@/app/store/modalmodel";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { getRounds, summarize } from "./numbers";
import type { OfficeViewModel } from "./office-model";
import { PlainButton } from "./office-parts";
import { countTokens, formatAgo, formatCost, formatDuration, formatTokens } from "./office-util";

const SmallButton = cn(PlainButton, "px-2 py-0.5 text-xs");
const ShownRecords = 10;

const ReworkLabels: Record<string, string> = {
    tests: "The tests failed",
    checks: "Another check failed",
    review: "The reviewer asked for changes",
    advice: "A specialist asked for changes",
    hook: "A hook of the project refused the commit",
    secret: "A password was in the work",
    empty: "Nothing was changed",
    user: "You asked for changes",
    plan: "You asked for another plan",
    server: "The checks of the pull request failed",
    conflict: "You changed the same lines",
};

const formatShort = (ms: number) => (ms < 60000 ? `${Math.round(ms / 1000)} s` : formatDuration(ms));

export const StepTable = ({ steps, reworks }: { steps: OfficeStep[]; reworks: OfficeRework[] }) => {
    const rounds = getRounds(steps, reworks);
    if (rounds.length === 0) {
        return null;
    }
    return (
        <table className="w-full text-left text-xs">
            <thead className="text-muted">
                <tr>
                    <th className="font-normal">{t("Step")}</th>
                    <th className="font-normal">{t("Time")}</th>
                    <th className="font-normal">{t("Tokens")}</th>
                    <th className="font-normal">{t("Cost")}</th>
                </tr>
            </thead>
            {rounds.map(({ round, rework, phases }) => (
                <tbody key={round}>
                    {rework != null && (
                        <tr>
                            <td colSpan={4} className="pt-1.5 break-words text-warning">
                                {t("Round {0}", round)}: {t(ReworkLabels[rework.kind])}
                                {!isBlank(rework.text) && (
                                    <span className="text-muted"> ({tMessage(rework.text)})</span>
                                )}
                            </td>
                        </tr>
                    )}
                    {phases.map(({ key, ms, usage }) => (
                        <tr key={key}>
                            <td>{t(key)}</td>
                            <td>{formatShort(ms)}</td>
                            <td>{formatTokens(countTokens(usage))}</td>
                            <td>{formatCost(usage)}</td>
                        </tr>
                    ))}
                </tbody>
            ))}
        </table>
    );
};

const RecordItem = ({ record }: { record: OfficeRecord }) => {
    const facts = [
        t(record.delivered ? "Delivered" : "Cancelled"),
        formatDuration(record.ms),
        formatCost(record),
        record.rounds === 1 ? t("1 round") : t("{0} rounds", record.rounds),
        record.criteria > 0 && t("{0} of {1} criteria", record.criteriamet ?? 0, record.criteria),
        record.blocks > 0 && t("Blocks: {0}", record.blocks),
    ].filter(Boolean);
    return (
        <li>
            <details className="rounded-lg bg-white/4 px-3 py-2 text-xs">
                <summary className="cursor-pointer">
                    <span className="text-sm">{record.goal}</span>
                    <span className="ml-2 text-muted">{formatAgo(record.endedts)}</span>
                    <div className="mt-0.5 pl-3 text-secondary">{facts.join(" · ")}</div>
                </summary>
                <div className="mt-2 flex flex-col gap-2 pl-3">
                    <StepTable steps={record.steps} reworks={record.reworks} />
                    <div className="text-muted">
                        {record.officename}
                        {": "}
                        {(record.agents ?? [])
                            .map(
                                (agent) =>
                                    `${agent.name} (${isBlank(agent.model) ? agent.engine : agent.model}, ${formatCost(agent)})`
                            )
                            .join(", ")}
                    </div>
                </div>
            </details>
        </li>
    );
};

const Summary = ({ records }: { records: OfficeRecord[] }) => {
    const sum = summarize(records);
    const boxes: [string, string][] = [
        [
            t("Goals delivered"),
            sum.cancelled > 0 ? t("{0}, and {1} cancelled", sum.delivered, sum.cancelled) : String(sum.delivered),
        ],
        [t("Without corrections"), t("{0} of {1}", sum.firstRound, sum.delivered)],
        [t("Usual time"), formatDuration(sum.ms)],
        [t("Usual cost"), `US$ ${formatDecimal(sum.costusd, 2)}`],
    ];
    return (
        <>
            <dl className="grid grid-cols-2 gap-0.5 overflow-hidden rounded-xl @w600:grid-cols-4">
                {boxes.map(([label, value]) => (
                    <div key={label} className="bg-white/4 px-3 py-2">
                        <dt className="text-xs text-muted">{label}</dt>
                        <dd className="text-sm font-medium">{value}</dd>
                    </div>
                ))}
            </dl>
            {sum.reworks.length > 0 && (
                <div className="flex flex-col gap-1 text-xs">
                    <div className="text-secondary">{t("Why the work went back")}</div>
                    <ul className="flex flex-col gap-0.5">
                        {sum.reworks.map(([kind, count]) => (
                            <li key={kind} className="flex gap-2">
                                <span className="w-6 text-right">{count}</span>
                                <span className="text-muted">{t(ReworkLabels[kind])}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    );
};

export const Numbers = ({ model }: { model: OfficeViewModel }) => {
    const root = jotai.useAtomValue(model.infoAtom)?.root;
    const loaded = jotai.useAtomValue(model.recordsAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const [showAll, setShowAll] = React.useState(false);
    React.useEffect(() => model.loadRecords(root), [root]);
    if (isBlank(root) || loaded?.root !== root) {
        return null;
    }
    const { records } = loaded;
    const confirmDelete = () =>
        modalsModel.pushModal("ConfirmModal", {
            message: t("Delete the numbers of this project? The goals and their work stay."),
            okLabel: t("Delete"),
            cancelLabel: t("Cancel"),
            onOk: () => model.deleteRecords(root),
        });
    return (
        <section className="flex flex-col gap-3" aria-label={t("Numbers of the goals")}>
            <div>
                <h3 className="text-sm font-medium">{t("Numbers of the goals")}</h3>
                <p className="text-xs text-muted">
                    {t(
                        "What each goal took, to compare teams, models and ways of working. It stays on this computer and isn't sent to anybody."
                    )}
                </p>
            </div>
            {!isBlank(loaded.error) && <div className="text-xs text-error">{tMessage(loaded.error)}</div>}
            {records.length === 0 ? (
                <div className="text-xs text-muted">{t("The first numbers come when a goal ends.")}</div>
            ) : (
                <>
                    <Summary records={records} />
                    <ul className="flex flex-col gap-1">
                        {(showAll ? records : records.slice(0, ShownRecords)).map((record) => (
                            <RecordItem key={record.runid} record={record} />
                        ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                        {!showAll && records.length > ShownRecords && (
                            <button type="button" className={SmallButton} onClick={() => setShowAll(true)}>
                                {t("Show the {0} goals", records.length)}
                            </button>
                        )}
                        <button type="button" className={SmallButton} onClick={() => model.exportRecords()}>
                            {t("Save as a spreadsheet")}
                        </button>
                        <button type="button" className={SmallButton} disabled={busy} onClick={confirmDelete}>
                            {t("Delete the numbers")}
                        </button>
                    </div>
                </>
            )}
        </section>
    );
};
