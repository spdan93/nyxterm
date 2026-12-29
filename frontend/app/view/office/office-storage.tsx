// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t, tMessage } from "@/app/i18n/i18n";
import { modalsModel } from "@/app/store/modalmodel";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, PlainButton } from "./office-parts";
import { formatAgo, formatMemory } from "./office-util";

const Groups: { kind: string; label: string; hint: string }[] = [
    {
        kind: "branch",
        label: "Branches of finished goals",
        hint: "The ones that you already have in your folder or branch are selected.",
    },
    {
        kind: "copy",
        label: "Copies of projects",
        hint: "The team works in them. The next goal of the project makes a new one, which takes a bit longer.",
    },
    {
        kind: "mirror",
        label: "Copies of projects on servers",
        hint: "They hold the branches of the goals of these projects. The next goal reads the whole project again.",
    },
    {
        kind: "folder",
        label: "Folders with several repositories",
        hint: "What the office needs to look at them as one project. Your repositories keep the branches of the goals, and the changes of each goal can't be shown any more.",
    },
    { kind: "versions", label: "Old versions of large files", hint: "No goal needs them any more." },
];

// Lists what the office keeps on this computer. What the user has nowhere else is never selected by itself.
export const Storage = ({ model }: { model: OfficeViewModel }) => {
    const storage = jotai.useAtomValue(model.storageAtom);
    const busy = jotai.useAtomValue(model.busyAtom);
    const [toggled, setToggled] = React.useState<string[]>([]);
    const items = storage?.items ?? [];
    const isChosen = (item: OfficeStorageItem) =>
        !item.inuse && (["branch", "versions"].includes(item.kind) && !item.haswork) !== toggled.includes(item.id);
    const chosen = items.filter(isChosen);
    const withWork = chosen.filter((item) => item.haswork);
    const toggle = (id: string) =>
        setToggled(toggled.includes(id) ? toggled.filter((item) => item !== id) : [...toggled, id]);
    const clean = () => {
        const run = () =>
            model.cleanStorage(
                chosen.map((item) => item.id),
                withWork.map((item) => item.id)
            );
        setToggled([]);
        if (withWork.length === 0) {
            run();
            return;
        }
        modalsModel.pushModal("ConfirmModal", {
            message: t(
                "{0} of the selected items have work that you have nowhere else. Deleting them can't be undone.",
                withWork.length
            ),
            okLabel: t("Delete"),
            cancelLabel: t("Cancel"),
            onOk: run,
        });
    };
    return (
        <details
            className="shrink-0 rounded border border-border px-3 py-2 text-sm"
            onToggle={(e) => e.currentTarget.open && model.loadStorage()}
        >
            <summary className="cursor-pointer">{t("Free up space")}</summary>
            <div className="mt-2 flex flex-col gap-3">
                {storage == null && <div className="text-xs text-muted">{t("Looking…")}</div>}
                {storage != null && items.length === 0 && (
                    <div className="text-xs text-muted">{t("There is nothing to clean up.")}</div>
                )}
                {Groups.map(({ kind, label, hint }) => {
                    const group = items.filter((item) => item.kind === kind);
                    if (group.length === 0) {
                        return null;
                    }
                    return (
                        <fieldset key={kind} className="flex min-w-0 flex-col gap-1">
                            <legend className="font-medium">{t(label)}</legend>
                            <div className="text-xs text-muted">{t(hint)}</div>
                            {group.map((item) => (
                                <label
                                    key={item.id}
                                    className={cn("flex items-start gap-2 text-xs", !item.inuse && "cursor-pointer")}
                                >
                                    <input
                                        type="checkbox"
                                        className={cn("mt-0.5 shrink-0", !item.inuse && "cursor-pointer")}
                                        disabled={item.inuse}
                                        checked={isChosen(item)}
                                        onChange={() => toggle(item.id)}
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="break-words text-secondary" title={item.detail || item.dir}>
                                            {isBlank(item.name) ? t(label) : item.name}
                                        </div>
                                        <span className="text-muted">
                                            {[
                                                !["mirror", "folder"].includes(item.kind) && item.dir?.split("/").pop(),
                                                item.size > 0 && formatMemory(item.size),
                                                item.ts > 0 && formatAgo(item.ts),
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </span>
                                        {item.inuse && <div className="text-muted">{t("In use")}</div>}
                                        {item.haswork && (
                                            <div className="text-warning">
                                                {t("It has work that you have nowhere else")}
                                            </div>
                                        )}
                                    </div>
                                </label>
                            ))}
                        </fieldset>
                    );
                })}
                {!isBlank(storage?.error) && (
                    <div className="text-xs whitespace-pre-wrap text-error">{tMessage(storage.error)}</div>
                )}
                {items.length > 0 && (
                    <div className="flex gap-2">
                        <button
                            type="button"
                            className={AccentButton}
                            disabled={busy || chosen.length === 0}
                            onClick={clean}
                        >
                            {t("Delete the selected ones ({0})", chosen.length)}
                        </button>
                        <button
                            type="button"
                            className={PlainButton}
                            disabled={busy}
                            onClick={() => model.loadStorage()}
                        >
                            {t("Refresh")}
                        </button>
                    </div>
                )}
            </div>
        </details>
    );
};
