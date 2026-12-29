// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t, tMessage } from "@/app/i18n/i18n";
import { cn, fireAndForget, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { drawPortrait, PortraitSize } from "./characters";
import type { OfficeViewModel } from "./office-model";
import { EffortLabels, findModel, formatAgo, getCostWarning, getModelErrors } from "./office-util";

export const AccentButton =
    "bg-accent/80 text-primary rounded hover:bg-accent transition-colors cursor-pointer px-3 py-1.5 text-sm font-medium disabled:opacity-50 disabled:cursor-default";
export const PlainButton =
    "border border-border rounded hover:bg-hoverbg transition-colors cursor-pointer px-3 py-1.5 text-sm disabled:opacity-50 disabled:cursor-default";
export const InputClass =
    "w-full rounded border border-border bg-black/30 px-2 py-1.5 text-sm text-primary outline-none focus:border-accent placeholder:text-muted";
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
    <label className="flex flex-col gap-1 text-xs text-secondary">
        <span>{label}</span>
        {children}
        {hint && <span className="text-muted">{hint}</span>}
    </label>
);

export const ModelPicker = ({
    model,
    engine,
    value,
    emptyLabel,
    onChange,
}: {
    model: OfficeViewModel;
    engine: string;
    value: string;
    emptyLabel?: string;
    onChange: (value: string) => void;
}) => {
    const engineModels = jotai.useAtomValue(model.modelsAtom)?.engines?.[engine];
    const finding = jotai.useAtomValue(model.findingModelsAtom);
    const current = findModel(engineModels, value);
    return (
        <>
            <select
                className={cn(InputClass, "cursor-pointer")}
                value={current?.id ?? value}
                onChange={(e) => onChange(e.target.value)}
            >
                {emptyLabel != null && <option value="">{emptyLabel}</option>}
                {emptyLabel == null && engine === "opencode" && <option value="">{t("Default")}</option>}
                {engineModels?.models?.map((item) => (
                    <option key={item.id} value={item.id}>
                        {item.label}
                    </option>
                ))}
                {!isBlank(value) && current == null && (
                    <option value={value}>{t("{0} (not in the list)", value)}</option>
                )}
            </select>
            <span className="text-muted">
                {isBlank(engineModels?.models?.[0]?.id) &&
                    t(finding ? "Finding models…" : "Use Find models to see more.")}
                {current?.description}
            </span>
            <CostWarning model={value} />
        </>
    );
};

const CostWarning = ({ model, effort }: { model?: string; effort?: string }) => {
    const warning = getCostWarning(model, effort);
    return warning && <span className="text-warning">{t(warning)}</span>;
};

const DefaultEfforts = ["low", "medium", "high", "xhigh", "max"];

export const EffortPicker = ({
    model,
    agent,
    onChange,
}: {
    model: OfficeViewModel;
    agent: OfficeAgent;
    onChange: (value: string) => void;
}) => {
    const engineModels = jotai.useAtomValue(model.modelsAtom)?.engines?.[agent.engine];
    const current = findModel(engineModels, agent.model);
    const efforts = current == null ? DefaultEfforts : (current.efforts ?? []);
    const value = agent.effort ?? "";
    if (efforts.length === 0) {
        return <span className="py-1.5 text-muted">{t("This model has no effort setting.")}</span>;
    }
    return (
        <>
            <select
                className={cn(InputClass, "cursor-pointer")}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            >
                {!efforts.includes(value) && <option value={value}>{t(EffortLabels[value] ?? value)}</option>}
                {efforts.map((effort) => (
                    <option key={effort} value={effort}>
                        {t(EffortLabels[effort] ?? effort)}
                    </option>
                ))}
            </select>
            <CostWarning effort={value} />
        </>
    );
};

export const Portrait = ({ look, className }: { look: string; className?: string }) => {
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    React.useEffect(() => drawPortrait(canvasRef.current, look), [look]);
    return (
        <canvas
            ref={canvasRef}
            width={PortraitSize}
            height={PortraitSize}
            className={cn("shrink-0 rounded [image-rendering:pixelated]", className)}
            aria-hidden
        />
    );
};

export const FindModels = ({ model }: { model: OfficeViewModel }) => {
    const models = jotai.useAtomValue(model.modelsAtom);
    const finding = jotai.useAtomValue(model.findingModelsAtom);
    const requestError = jotai.useAtomValue(model.modelsErrorAtom);
    const error = isBlank(requestError) ? getModelErrors(models) : tMessage(requestError);
    return (
        <div className="ml-auto flex min-w-0 items-center gap-2 text-xs text-muted">
            {!isBlank(error) ? (
                <span className="truncate text-warning" title={error}>
                    {error}
                </span>
            ) : (
                models?.updatedts > 0 && (
                    <span className="truncate">{t("Models updated {0}", formatAgo(models.updatedts))}</span>
                )
            )}
            <button
                type="button"
                className={cn(PlainButton, "shrink-0 px-2 py-0.5 text-xs text-secondary")}
                title={t("Ask the installed programs which models your accounts can use. Uses no tokens.")}
                disabled={finding}
                onClick={() => fireAndForget(() => model.findModels())}
            >
                {t(finding ? "Finding models…" : "Find models")}
            </button>
        </div>
    );
};

// An empty field means no limit, which is 0 for the office.
export const LimitInput = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => {
    const [text, setText] = React.useState(value > 0 ? String(value) : "");
    const shown = (parseFloat(text) || 0) === (value || 0) ? text : value > 0 ? String(value) : "";
    return (
        <input
            type="number"
            min={0}
            step="any"
            className={InputClass}
            placeholder={t("No limit")}
            value={shown}
            onChange={(e) => {
                setText(e.target.value);
                onChange(e.target.valueAsNumber || 0);
            }}
        />
    );
};

const MaxActiveAgents = 8;

export const ActivePicker = ({
    value,
    onChange,
    auto,
}: {
    value: number;
    onChange: (value: number) => void;
    auto?: number;
}) => (
    <select
        className={cn(InputClass, "w-auto cursor-pointer")}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
    >
        {auto != null && <option value={0}>{t("Automatic ({0} on this computer)", auto)}</option>}
        {Array.from({ length: MaxActiveAgents }, (_, i) => (
            <option key={i} value={i + 1}>
                {i + 1}
            </option>
        ))}
    </select>
);

export const LinkButton = "cursor-pointer text-sm text-accent-300 hover:underline disabled:opacity-50";
export const CardClass = "rounded-xl border border-border bg-white/3";

const MenuMargin = 16;

export type MenuChoice = { key: string; label: string; hint?: string };

function findClippingParent(element: HTMLElement): HTMLElement {
    let parent = element.parentElement;
    while (parent != null && getComputedStyle(parent).overflowX === "visible") {
        parent = parent.parentElement;
    }
    return parent ?? document.body;
}

// A small button that shows what is chosen, and opens the choices with what each one means.
export const ChoiceMenu = ({
    label,
    value,
    shown,
    choices,
    alignRight,
    buttonClass,
    children,
    onChoose,
}: {
    label: string;
    value: string;
    // when what is chosen isn't one of the choices
    shown?: string;
    choices: MenuChoice[];
    alignRight?: boolean;
    buttonClass?: string;
    children?: React.ReactNode;
    onChoose: (key: string) => void;
}) => {
    const [open, setOpen] = React.useState(false);
    const boxRef = React.useRef<HTMLDivElement>(null);
    const menuRef = React.useRef<HTMLDivElement>(null);
    // in a narrow block the menu would be cut on the right. The button can move while it is open, so there are no deps
    React.useLayoutEffect(() => {
        if (!open || alignRight) {
            return;
        }
        const menu = menuRef.current;
        const parent = findClippingParent(boxRef.current).getBoundingClientRect();
        const box = boxRef.current.getBoundingClientRect();
        const space = parent.right - MenuMargin - (box.left + menu.offsetWidth);
        menu.style.left = `${Math.max(Math.min(space, 0), parent.left + MenuMargin - box.left)}px`;
    });
    React.useEffect(() => {
        if (!open) {
            return;
        }
        const onPointerDown = (e: PointerEvent) => {
            if (!boxRef.current?.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener("pointerdown", onPointerDown, true);
        return () => document.removeEventListener("pointerdown", onPointerDown, true);
    }, [open]);
    const current = choices.find((item) => item.key === value)?.label ?? shown ?? "";
    return (
        <div
            ref={boxRef}
            className="relative min-w-0"
            onKeyDown={(e) => {
                if (e.key === "Escape" && open) {
                    e.stopPropagation();
                    setOpen(false);
                }
            }}
        >
            <button
                type="button"
                className={cn(
                    "flex max-w-full cursor-pointer flex-col rounded-lg px-2.5 py-1 text-left hover:bg-hover",
                    open && "bg-hover",
                    buttonClass
                )}
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                <span className="text-xs text-muted">{label}</span>
                <span className="flex max-w-full items-center gap-1.5 text-sm">
                    <span className="truncate">{current}</span>
                    <i className="fa-solid fa-chevron-down text-[9px] text-secondary" aria-hidden />
                </span>
            </button>
            {open && (
                <div
                    ref={menuRef}
                    className={cn(
                        "absolute top-full z-20 mt-1 flex max-h-96 w-76 flex-col gap-0.5 overflow-y-auto rounded-xl border border-border bg-modalbg p-1.5 shadow-2xl",
                        alignRight ? "right-0" : "left-0"
                    )}
                    role="group"
                    aria-label={label}
                >
                    {choices.map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            className={cn(
                                "flex cursor-pointer flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-hover",
                                item.key === value && "bg-accent/20"
                            )}
                            aria-pressed={item.key === value}
                            onClick={() => {
                                setOpen(false);
                                onChoose(item.key);
                            }}
                        >
                            <span className="text-sm">{item.label}</span>
                            {!isBlank(item.hint) && <span className="text-xs text-muted">{item.hint}</span>}
                        </button>
                    ))}
                    {children}
                </div>
            )}
        </div>
    );
};
