// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { drawPortrait, PortraitSize } from "./characters";
import type { OfficeViewModel } from "./office-model";
import { findModel } from "./office-util";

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
    onChange,
}: {
    model: OfficeViewModel;
    engine: string;
    value: string;
    onChange: (value: string) => void;
}) => {
    const engineModels = jotai.useAtomValue(model.modelsAtom)?.engines?.[engine];
    const finding = jotai.useAtomValue(model.findingModelsAtom);
    const current = findModel(engineModels, value);
    const defaultModel = findModel(engineModels, engineModels?.defaultmodel);
    return (
        <>
            <select
                className={cn(InputClass, "cursor-pointer")}
                value={current?.id ?? value}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">{defaultModel != null ? t("Default ({0})", defaultModel.label) : t("Default")}</option>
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
                {(current ?? (isBlank(value) ? defaultModel : null))?.description}
            </span>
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
