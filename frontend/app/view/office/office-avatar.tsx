// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn } from "@/util/util";
import * as React from "react";
import {
    Backdrops,
    Clothes,
    Faces,
    formatLook,
    getReadyLooks,
    Glasses,
    HairColors,
    Hairs,
    Hands,
    Hats,
    isPartsLook,
    Kinds,
    KindTones,
    makeRandomLook,
    parseLook,
    Skins,
    Tops,
    type AvatarLook,
    type AvatarPart,
} from "./avatar";
import { getStartingParts, OriginalLooks } from "./characters";
import { PlainButton, Portrait } from "./office-parts";
import { Themes } from "./officeroom";
import { drawFigure } from "./officescene";

const DollWidth = 64;
const DollHeight = 48;
const DollFrameMs = 125;
const DollFrames = 96;
const StandingFrames = 56;

type Group = { key: string; label: string; onlyPeople?: boolean };
const Groups: Group[] = [
    { key: "ready", label: "Ready-made" },
    { key: "kind", label: "Kind" },
    { key: "hair", label: "Hair", onlyPeople: true },
    { key: "face", label: "Face", onlyPeople: true },
    { key: "hat", label: "On the head" },
    { key: "top", label: "Clothes" },
    { key: "hand", label: "In the hand" },
    { key: "backdrop", label: "Background" },
];

// Stands for a while, then walks to one side and to the other.
function getDollPose(frame: number): { x: number; dir: "d" | "l" | "r" } {
    const k = frame % DollFrames;
    if (k < StandingFrames) {
        return { x: 20, dir: "d" };
    }
    if (k < 66) {
        return { x: 20 + k - StandingFrames, dir: "r" };
    }
    return k < 86 ? { x: 30 - (k - 66), dir: "l" } : { x: 10 + k - 86, dir: "r" };
}

// The figure as it appears in the room.
const Doll = ({ look, seed, name }: { look: string; seed: number; name: string }) => {
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const frameRef = React.useRef(0);
    React.useEffect(() => {
        const theme = Themes[seed % Themes.length];
        const draw = () => {
            const ctx = canvasRef.current?.getContext("2d");
            if (ctx == null) {
                return;
            }
            const r = (color: string, x: number, y: number, w: number, h: number) => {
                ctx.fillStyle = color;
                ctx.fillRect(Math.round(x), Math.round(y), w, h);
            };
            r(theme.wall[0], 0, 0, DollWidth, 32);
            r(theme.wall[2], 0, 29, DollWidth, 3);
            r(theme.floor[0], 0, 32, DollWidth, 16);
            for (let i = 0; i < 4; i++) {
                r(theme.floor[2], i * 16 + (i % 2) * 3, 32, 1, 16);
            }
            r(theme.floor[2], 0, 40, DollWidth, 1);
            const { x, dir } = getDollPose(frameRef.current);
            const moving = dir !== "d";
            drawFigure(r, { x, y: 43, look, dir, offset: 0, frame: frameRef.current, place: "", moving });
        };
        draw();
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return;
        }
        const timer = setInterval(() => {
            frameRef.current++;
            draw();
        }, DollFrameMs);
        return () => clearInterval(timer);
    }, [look, seed]);
    return (
        <canvas
            ref={canvasRef}
            width={DollWidth}
            height={DollHeight}
            className="w-48 rounded-lg [image-rendering:pixelated]"
            role="img"
            aria-label={t("{0} in the room", name)}
        />
    );
};

const Thumb = ({
    look,
    label,
    chosen,
    onClick,
}: {
    look: string;
    label: string;
    chosen: boolean;
    onClick: () => void;
}) => (
    <button
        type="button"
        className={cn(
            "cursor-pointer rounded-lg border-2 p-0.5",
            chosen ? "border-accent" : "border-transparent hover:border-border"
        )}
        title={label}
        aria-label={label}
        aria-pressed={chosen}
        onClick={onClick}
    >
        <Portrait look={look} className="h-12 w-12" />
    </button>
);

const Swatches = ({
    label,
    colors,
    value,
    onChange,
}: {
    label: string;
    colors: string[];
    value: number;
    onChange: (value: number) => void;
}) => (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
        <span className="mr-1 text-xs text-secondary">{label}</span>
        {colors.map((color, idx) => (
            <button
                key={color}
                type="button"
                className={cn(
                    "h-6 w-6 cursor-pointer rounded-full border-2",
                    value === idx ? "border-white" : "border-transparent hover:border-border"
                )}
                style={{ backgroundColor: color }}
                aria-label={`${label} ${idx + 1}`}
                aria-pressed={value === idx}
                onClick={() => onChange(idx)}
            />
        ))}
    </div>
);

export const AvatarStudio = ({
    look,
    name,
    seed,
    onChange,
}: {
    look: string;
    name: string;
    seed: number;
    onChange: (look: string) => void;
}) => {
    const [chosenGroup, setGroup] = React.useState("ready");
    const isParts = isPartsLook(look);
    const parts = parseLook(isParts ? look : getStartingParts(look));
    const isPerson = parts.kind === "person";
    const groups = Groups.filter((group) => isPerson || !group.onlyPeople);
    const group = groups.some((item) => item.key === chosenGroup) ? chosenGroup : "ready";
    const change = (changes: Partial<AvatarLook>) => onChange(formatLook({ ...parts, ...changes }));

    // hidden is what would cover the part, so it stays out of the small pictures
    const thumbs = (key: keyof AvatarLook, list: Record<string, AvatarPart>, hidden: Partial<AvatarLook> = {}) => (
        <div className="flex flex-wrap gap-1">
            {Object.entries(list).map(([value, part]) => (
                <Thumb
                    key={value}
                    look={formatLook({ ...parts, ...hidden, [key]: value })}
                    label={t(part.label)}
                    chosen={isParts && parts[key] === value}
                    onClick={() => change({ [key]: value })}
                />
            ))}
        </div>
    );
    const swatches = (key: keyof AvatarLook, colors: string[], label: string) => (
        <Swatches
            label={t(label)}
            colors={colors}
            value={isParts ? (parts[key] as number) : -1}
            onChange={(value) => change({ [key]: value })}
        />
    );
    const contents: Record<string, () => React.ReactNode> = {
        ready: () => (
            <div className="flex flex-wrap gap-1">
                {[...OriginalLooks, ...getReadyLooks()].map((item, idx) => (
                    <Thumb
                        key={item}
                        look={item}
                        label={t("Ready-made look {0}", idx + 1)}
                        chosen={item === look}
                        onClick={() => onChange(item)}
                    />
                ))}
            </div>
        ),
        kind: () => (
            <>
                {thumbs("kind", Kinds)}
                {swatches("skin", KindTones[parts.kind] ?? Skins, isPerson ? "Skin" : "Color")}
            </>
        ),
        hair: () => (
            <>
                {thumbs("hair", Hairs, { hat: "none" })}
                {swatches("haircolor", HairColors, "Color")}
            </>
        ),
        face: () => (
            <>
                {thumbs("face", Faces)}
                {thumbs("glasses", Glasses)}
            </>
        ),
        hat: () => thumbs("hat", Hats),
        top: () => (
            <>
                {thumbs("top", Tops, { hand: "none" })}
                {swatches("color", Clothes, "Color")}
            </>
        ),
        hand: () => thumbs("hand", Hands),
        backdrop: () => (
            <>
                {swatches("backdrop", Backdrops, "Background")}
                {!isPerson && swatches("haircolor", HairColors, "Detail")}
            </>
        ),
    };
    return (
        <div className="flex flex-col gap-4 @w600:flex-row">
            <div className="flex shrink-0 flex-row items-end gap-3 @w600:flex-col @w600:items-stretch">
                <Doll look={look} seed={seed} name={name} />
                <div className="flex items-center gap-3">
                    <Portrait look={look} className="h-16 w-16" />
                    <button
                        type="button"
                        className={cn(PlainButton, "flex items-center gap-2")}
                        onClick={() => onChange(formatLook(makeRandomLook()))}
                    >
                        <i className="fa-solid fa-dice" aria-hidden />
                        {t("Surprise me")}
                    </button>
                </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
                <nav className="flex flex-wrap gap-1" aria-label={t("Parts of the look")}>
                    {groups.map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            className={cn(
                                "cursor-pointer rounded px-2 py-1 text-xs",
                                item.key === group ? "bg-hoverbg text-primary" : "text-secondary hover:bg-hover"
                            )}
                            aria-pressed={item.key === group}
                            onClick={() => setGroup(item.key)}
                        >
                            {t(item.label)}
                        </button>
                    ))}
                </nav>
                <div className="flex h-60 flex-col gap-3 overflow-y-auto">{contents[group]()}</div>
            </div>
        </div>
    );
};
