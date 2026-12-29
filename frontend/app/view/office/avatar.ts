// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { Character, Rect } from "./characters";

// Avatars built from parts. Each part draws itself twice: in the 32 px portrait (back and front) and on the small figure
// in the room (body and head).

export type AvatarLook = {
    kind: string;
    skin: number;
    hair: string;
    haircolor: number;
    face: string;
    glasses: string;
    hat: string;
    top: string;
    color: number;
    hand: string;
    backdrop: number;
};

// s is the skin, h the hair, hl its light, c the clothes and cd their shadow
type Colors = { s: string; h: string; hl: string; c: string; cd: string };
type DrawPart = (r: Rect, l: Colors) => void;
type DrawBody = (r: Rect, x: number, t: number, l: Colors) => void;
type DrawHead = (r: Rect, x: number, h: number, k: number, back: boolean, l: Colors) => void;
export type AvatarPart = {
    label: string;
    thin?: boolean;
    back?: DrawPart;
    front?: DrawPart;
    body?: DrawBody;
    head?: DrawHead;
};

export const Skins = ["#f7d7bd", "#f0c39a", "#e0a878", "#c98f62", "#a86f48", "#8d5a3b", "#6b4129", "#4b2d1e"];
export const HairColors = [
    "#16181d",
    "#3a2618",
    "#6f4a30",
    "#8a4b20",
    "#c96a2e",
    "#dba544",
    "#efe0b0",
    "#c3c9d4",
    "#ee6fae",
    "#6a55c9",
    "#2f8fd0",
    "#3aa77a",
];
export const Clothes = [
    "#2e6fd6",
    "#24304a",
    "#4b5568",
    "#f2f4fa",
    "#d63a4a",
    "#f07a3c",
    "#e0a93c",
    "#3faa6b",
    "#1fa39a",
    "#8a63d2",
    "#e86fa4",
    "#7a5230",
];
export const Backdrops = ["#24406b", "#17505c", "#1f4a37", "#5a4417", "#5b3324", "#5e2038", "#462c63", "#35424f"];
const White = "#f2f4fa";
const Ink = "#14161a";
const Steel = "#cfd6e4";

function shade(hex: string, k: number): string {
    const light = k > 1 ? (k - 1) * 40 : 0;
    const channels = [1, 3, 5].map((i) => {
        const value = Math.round(parseInt(hex.slice(i, i + 2), 16) * k + light);
        return Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0");
    });
    return "#" + channels.join("");
}

export const Kinds: Record<string, AvatarPart> = {
    person: { label: "Person" },
    robot: {
        label: "Robot",
        front(r, l) {
            r(l.s, 8, 6, 16, 16);
            r(shade(l.s, 0.78), 8, 20, 16, 2);
            r(shade(l.s, 1.15), 9, 7, 14, 1);
            r("#101722", 10, 11, 12, 8);
            r("#6fe3ff", 12, 13, 2, 3);
            r("#6fe3ff", 18, 13, 2, 3);
            r("#6fe3ff", 14, 17, 4, 1);
            r(Steel, 15, 2, 2, 4);
            r(l.h, 14, 0, 4, 3);
            r(shade(l.s, 0.7), 6, 12, 2, 5);
            r(shade(l.s, 0.7), 24, 12, 2, 5);
        },
        head(r, x, h, look, back, l) {
            r(l.s, x - 7, h + 1, 14, 12);
            r(shade(l.s, 0.75), x - 7, h + 11, 14, 2);
            r(Steel, x - 1, h - 3, 2, 4);
            r(l.h, x - 2, h - 5, 4, 3);
            if (back) {
                r(shade(l.s, 0.75), x - 3, h + 5, 6, 3);
                return;
            }
            r("#101722", x - 5, h + 4, 10, 6);
            r("#6fe3ff", x - 3 + look, h + 6, 2, 2);
            r("#6fe3ff", x + 1 + look, h + 6, 2, 2);
        },
    },
    cat: {
        label: "Cat",
        front(r, l) {
            r(l.s, 7, 7, 18, 14);
            r(l.s, 7, 2, 5, 6);
            r(l.s, 20, 2, 5, 6);
            r("#f2a0a8", 9, 4, 2, 3);
            r("#f2a0a8", 21, 4, 2, 3);
            r(l.h, 14, 7, 4, 4);
            r(l.h, 10, 7, 2, 2);
            r(l.h, 20, 7, 2, 2);
            r(shade(l.s, 1.2), 12, 16, 8, 5);
            r("#e2f27a", 10, 12, 4, 4);
            r("#e2f27a", 18, 12, 4, 4);
            r(Ink, 12, 12, 1, 4);
            r(Ink, 19, 12, 1, 4);
            r("#d6707c", 15, 16, 2, 1);
            r(Ink, 14, 18, 4, 1);
            r(White, 4, 16, 5, 1);
            r(White, 23, 16, 5, 1);
            r(White, 5, 19, 4, 1);
            r(White, 23, 19, 4, 1);
        },
        head(r, x, h, look, back, l) {
            r(l.s, x - 7, h + 2, 14, 11);
            r(l.s, x - 7, h - 2, 4, 5);
            r(l.s, x + 3, h - 2, 4, 5);
            r(l.h, x - 1, h + 2, 2, 3);
            if (back) return;
            r("#e2f27a", x - 5 + look, h + 6, 3, 3);
            r("#e2f27a", x + 2 + look, h + 6, 3, 3);
            r(Ink, x - 4 + look, h + 6, 1, 3);
            r(Ink, x + 3 + look, h + 6, 1, 3);
            r("#d6707c", x - 1 + look, h + 9, 2, 1);
        },
    },
    fox: {
        label: "Fox",
        front(r, l) {
            r(l.s, 7, 8, 18, 13);
            r(l.s, 6, 1, 5, 8);
            r(l.s, 21, 1, 5, 8);
            r(Ink, 6, 1, 3, 3);
            r(Ink, 23, 1, 3, 3);
            r(White, 7, 15, 6, 6);
            r(White, 19, 15, 6, 6);
            r(White, 13, 18, 6, 4);
            r(Ink, 11, 12, 2, 3);
            r(Ink, 19, 12, 2, 3);
            r("#fff", 11, 12, 1, 1);
            r("#fff", 19, 12, 1, 1);
            r(Ink, 15, 17, 2, 2);
            r(l.h, 14, 7, 4, 3);
        },
        head(r, x, h, look, back, l) {
            r(l.s, x - 7, h + 2, 14, 10);
            r(l.s, x - 8, h - 3, 4, 6);
            r(l.s, x + 4, h - 3, 4, 6);
            r(Ink, x - 8, h - 3, 2, 2);
            r(Ink, x + 6, h - 3, 2, 2);
            if (back) return;
            r(White, x - 7, h + 8, 4, 4);
            r(White, x + 3, h + 8, 4, 4);
            r(White, x - 2 + look, h + 10, 4, 2);
            r(Ink, x - 4 + look, h + 6, 2, 2);
            r(Ink, x + 2 + look, h + 6, 2, 2);
            r(Ink, x - 1 + look, h + 9, 2, 1);
        },
    },
    alien: {
        label: "Alien",
        front(r, l) {
            r(l.s, 8, 3, 16, 17);
            r(l.s, 6, 5, 20, 10);
            r(l.s, 11, 20, 10, 2);
            r(shade(l.s, 1.15), 10, 4, 9, 1);
            r(Ink, 9, 11, 5, 5);
            r(Ink, 18, 11, 5, 5);
            r("#fff", 10, 12, 2, 1);
            r("#fff", 19, 12, 2, 1);
            r(shade(l.s, 0.6), 14, 18, 4, 1);
            r(l.s, 10, 0, 1, 3);
            r(l.s, 21, 0, 1, 3);
            r(l.h, 9, 0, 3, 1);
            r(l.h, 20, 0, 3, 1);
        },
        head(r, x, h, look, back, l) {
            r(l.s, x - 8, h, 16, 9);
            r(l.s, x - 6, h + 9, 12, 4);
            r(l.s, x - 5, h - 3, 1, 3);
            r(l.s, x + 4, h - 3, 1, 3);
            r(l.h, x - 6, h - 4, 3, 2);
            r(l.h, x + 3, h - 4, 3, 2);
            if (back) return;
            r(Ink, x - 6 + look, h + 5, 4, 4);
            r(Ink, x + 2 + look, h + 5, 4, 4);
            r("#fff", x - 5 + look, h + 5, 1, 1);
            r("#fff", x + 3 + look, h + 5, 1, 1);
        },
    },
};

export const KindTones: Record<string, string[]> = {
    robot: ["#aeb8c9", "#e6eaf2", "#5b9bd8", "#e0b04a", "#d9705c", "#5fb98a", "#8f7bd6", "#3c4454"],
    cat: ["#e39a4a", "#8a8f9c", "#2b2e38", "#f1e6d4", "#b07a4c", "#c9c3b8", "#5d6373", "#d8b48a"],
    fox: ["#e2703a", "#c9552c", "#8f97a8", "#f0e8dc", "#a8512e", "#5a4640", "#d98a4e", "#343844"],
    alien: ["#7fd08a", "#6cc5c0", "#a68be0", "#e58ab4", "#d9c95c", "#7aa7e6", "#5fa06b", "#c0c8d4"],
};

const drawCap: DrawPart = (r, l) => {
    r(l.h, 8, 4, 16, 6);
    r(l.hl, 10, 5, 6, 1);
    r(l.h, 8, 10, 2, 3);
    r(l.h, 22, 10, 2, 3);
};

export const Hairs: Record<string, AvatarPart> = {
    short: { label: "Short", front: drawCap },
    shaved: {
        label: "Shaved",
        thin: true,
        front(r, l) {
            r(l.h, 9, 6, 14, 2);
            r(l.h, 8, 8, 1, 4);
            r(l.h, 23, 8, 1, 4);
        },
        head(r, x, h, k, back, l) {
            r(l.h, x - 6, h + 1, 12, back ? 7 : 2);
        },
    },
    bald: {
        label: "Bald",
        thin: true,
        front(r, l) {
            r(l.s, 10, 5, 12, 2);
            r(shade(l.s, 1.15), 12, 6, 4, 1);
        },
        head(r, x, h, k, back, l) {
            r(l.s, x - 5, h, 10, 2);
            r(shade(l.s, 1.15), x - 3, h + 1, 3, 1);
        },
    },
    quiff: {
        label: "Quiff",
        front(r, l) {
            drawCap(r, l);
            r(l.h, 10, 2, 14, 3);
            r(l.h, 14, 0, 11, 3);
            r(l.hl, 15, 1, 7, 1);
        },
        head(r, x, h, k, b, l) {
            r(l.h, x - 5, h - 3, 12, 4);
            r(l.hl, x, h - 2, 5, 1);
        },
    },
    side: {
        label: "Side fringe",
        front(r, l) {
            drawCap(r, l);
            r(l.h, 8, 9, 10, 3);
            r(l.h, 8, 12, 5, 1);
            r(l.hl, 11, 8, 6, 1);
        },
        head(r, x, h, k, b, l) {
            r(l.h, x - 7, h - 1, 14, 3);
            if (!b) r(l.h, x - 6, h + 5, 7, 2);
        },
    },
    bob: {
        label: "Bob",
        back(r, l) {
            r(l.h, 6, 4, 20, 17);
        },
        front(r, l) {
            drawCap(r, l);
            r(l.h, 6, 8, 3, 13);
            r(l.h, 23, 8, 3, 13);
            r(l.h, 9, 9, 14, 2);
            r(l.hl, 6, 11, 1, 6);
        },
        head(r, x, h, k, b, l) {
            r(l.h, x - 8, h + 1, 3, 11);
            r(l.h, x + 5, h + 1, 3, 11);
            if (b) r(l.h, x - 7, h + 8, 14, 4);
        },
    },
    long: {
        label: "Long",
        back(r, l) {
            r(l.h, 6, 3, 20, 25);
        },
        front(r, l) {
            drawCap(r, l);
            r(l.h, 6, 8, 3, 19);
            r(l.h, 23, 8, 3, 19);
            r(l.hl, 24, 12, 1, 10);
        },
        head(r, x, h, k, b, l) {
            r(l.h, x - 8, h + 1, 3, 16);
            r(l.h, x + 5, h + 1, 3, 16);
            if (b) {
                r(l.h, x - 7, h + 8, 14, 9);
                r(l.hl, x - 3, h + 5, 1, 10);
            }
        },
    },
    wavy: {
        label: "Wavy",
        back(r, l) {
            r(l.h, 4, 6, 24, 20);
            r(l.h, 7, 2, 18, 5);
            r(l.hl, 5, 10, 2, 11);
            r(l.hl, 25, 13, 2, 8);
        },
        front(r, l) {
            drawCap(r, l);
            r(l.h, 8, 9, 7, 2);
        },
        head(r, x, h, k, b, l) {
            r(l.h, x - 9, h + 1, 4, 14);
            r(l.h, x + 5, h + 1, 4, 14);
            r(l.hl, x - 8, h + 4, 1, 8);
            if (b) r(l.h, x - 8, h + 8, 16, 7);
        },
    },
    bun: {
        label: "Bun",
        back(r, l) {
            r(l.h, 12, 0, 8, 6);
            r(l.hl, 13, 1, 3, 1);
        },
        front: drawCap,
        head(r, x, h, k, b, l) {
            r(l.h, x - 3, h - 5, 6, 5);
            r(l.hl, x - 2, h - 4, 2, 1);
        },
    },
    buns: {
        label: "Two buns",
        back(r, l) {
            r(l.h, 4, 1, 8, 8);
            r(l.h, 20, 1, 8, 8);
            r(l.hl, 5, 2, 3, 2);
            r(l.hl, 21, 2, 3, 2);
        },
        front: drawCap,
        head(r, x, h, k, b, l) {
            r(l.h, x - 9, h - 4, 5, 5);
            r(l.h, x + 4, h - 4, 5, 5);
            r(l.hl, x - 8, h - 3, 2, 1);
            r(l.hl, x + 5, h - 3, 2, 1);
        },
    },
    ponytail: {
        label: "Ponytail",
        back(r, l) {
            r(l.h, 23, 4, 5, 6);
            r(l.h, 25, 8, 4, 15);
            r(l.hl, 26, 10, 1, 9);
        },
        front(r, l) {
            drawCap(r, l);
            r("#ff8f7d", 23, 6, 2, 3);
        },
        head(r, x, h, k, b, l) {
            if (b) {
                r("#ff8f7d", x - 1, h + 3, 3, 1);
                r(l.h, x - 1, h + 4, 3, 14);
            } else {
                r(l.h, x + 7, h + 1, 3, 11);
            }
        },
    },
    afro: {
        label: "Afro",
        back(r, l) {
            r(l.h, 5, 3, 22, 16);
            r(l.h, 7, 0, 18, 4);
            r(l.h, 3, 6, 26, 10);
            for (const [x, y] of [
                [6, 5],
                [11, 1],
                [17, 2],
                [23, 5],
                [4, 11],
                [26, 11],
                [6, 16],
                [24, 16],
            ])
                r(l.hl, x, y, 2, 2);
        },
        front(r, l) {
            r(l.h, 8, 4, 16, 6);
            r(l.hl, 10, 6, 2, 2);
            r(l.hl, 15, 7, 2, 2);
            r(l.hl, 20, 6, 2, 2);
        },
        head(r, x, h, k, b, l) {
            r(l.h, x - 7, h - 4, 14, 5);
            r(l.h, x - 9, h - 1, 3, 10);
            r(l.h, x + 6, h - 1, 3, 10);
            r(l.hl, x - 5, h - 2, 2, 2);
            r(l.hl, x + 2, h - 1, 2, 2);
        },
    },
    curls: {
        label: "Curls",
        front(r, l) {
            drawCap(r, l);
            for (const [x, y] of [
                [7, 3],
                [11, 1],
                [15, 2],
                [19, 1],
                [23, 4],
            ]) {
                r(l.h, x, y, 4, 4);
                r(l.hl, x + 1, y + 1, 1, 1);
            }
            r(l.h, 7, 9, 3, 6);
            r(l.h, 22, 9, 3, 6);
        },
        head(r, x, h, k, b, l) {
            for (const d of [-8, -4, 0, 4]) {
                r(l.h, x + d, h - 3, 4, 4);
                r(l.hl, x + d + 1, h - 2, 1, 1);
            }
            r(l.h, x - 8, h + 2, 2, 6);
            r(l.h, x + 6, h + 2, 2, 6);
        },
    },
    braids: {
        label: "Braids",
        back(r, l) {
            for (let i = 0; i < 6; i++) {
                r(i % 2 ? l.h : l.hl, 5, 8 + i * 3, 4, 3);
                r(i % 2 ? l.h : l.hl, 23, 8 + i * 3, 4, 3);
            }
        },
        front: drawCap,
        head(r, x, h, k, b, l) {
            for (let i = 0; i < 5; i++) {
                r(i % 2 ? l.h : l.hl, x - 9, h + 3 + i * 3, 3, 3);
                r(i % 2 ? l.h : l.hl, x + 6, h + 3 + i * 3, 3, 3);
            }
        },
    },
    dreads: {
        label: "Dreadlocks",
        back(r, l) {
            r(l.h, 6, 3, 20, 8);
            for (let i = 0; i < 7; i++) r(i % 2 ? l.h : l.hl, 5 + i * 3 + (i > 3 ? 1 : 0), 8, 2, 17 - (i % 3) * 2);
        },
        front: drawCap,
        head(r, x, h, k, b, l) {
            for (const d of [-9, -7, 5, 7]) r(d % 3 ? l.h : l.hl, x + d, h + 1, 2, 13 + (d % 2));
            if (b) for (let d = -5; d < 5; d += 2) r(d % 3 ? l.h : l.hl, x + d, h + 6, 2, 10);
        },
    },
    mohawk: {
        label: "Mohawk",
        thin: true,
        front(r, l) {
            r(shade(l.s, 0.85), 9, 6, 14, 2);
            r(l.h, 13, 0, 6, 9);
            r(l.hl, 15, 0, 2, 5);
        },
        head(r, x, h, k, b, l) {
            r(l.s, x - 5, h + 1, 10, 2);
            r(l.h, x - 2, h - 5, 4, b ? 15 : 8);
            r(l.hl, x - 1, h - 4, 1, 4);
        },
    },
};

export const Glasses: Record<string, AvatarPart> = {
    none: { label: "No glasses" },
    thin: {
        label: "Thin glasses",
        front(r) {
            for (const x of [9, 17]) {
                r(White, x, 13, 6, 1);
                r(White, x, 18, 6, 1);
                r(White, x, 13, 1, 6);
                r(White, x + 5, 13, 1, 6);
            }
            r(White, 15, 15, 2, 1);
        },
        head(r, x, h, k) {
            r(White, x - 5 + k, h + 6, 4, 1);
            r(White, x + 1 + k, h + 6, 4, 1);
            r(White, x - 1 + k, h + 7, 2, 1);
        },
    },
    thick: {
        label: "Thick glasses",
        front(r) {
            for (const x of [9, 17]) {
                r(Ink, x, 12, 6, 1);
                r(Ink, x, 18, 6, 1);
                r(Ink, x, 12, 1, 7);
                r(Ink, x + 5, 12, 1, 7);
            }
            r(Ink, 15, 14, 2, 1);
        },
        head(r, x, h, k) {
            r(Ink, x - 5 + k, h + 5, 4, 1);
            r(Ink, x + 1 + k, h + 5, 4, 1);
            r(Ink, x - 1 + k, h + 6, 2, 1);
        },
    },
    dark: {
        label: "Sunglasses",
        front(r) {
            r(Ink, 9, 13, 6, 4);
            r(Ink, 17, 13, 6, 4);
            r(Ink, 7, 13, 18, 1);
            r("#5d6b85", 10, 14, 2, 1);
            r("#5d6b85", 18, 14, 2, 1);
        },
        head(r, x, h, k) {
            r(Ink, x - 6 + k, h + 6, 5, 3);
            r(Ink, x + 1 + k, h + 6, 5, 3);
            r(Ink, x - 1 + k, h + 6, 2, 1);
        },
    },
    colorful: {
        label: "Colorful glasses",
        front(r) {
            for (const x of [9, 17]) {
                r("#ff7a66", x, 12, 6, 1);
                r("#ff7a66", x, 18, 6, 1);
                r("#ff7a66", x, 13, 1, 5);
                r("#ff7a66", x + 5, 13, 1, 5);
            }
            r("#ff7a66", 15, 14, 2, 1);
        },
        head(r, x, h, k) {
            r("#ff7a66", x - 5 + k, h + 5, 4, 1);
            r("#ff7a66", x + 1 + k, h + 5, 4, 1);
            r("#ff7a66", x - 1 + k, h + 6, 2, 1);
        },
    },
};

export const Faces: Record<string, AvatarPart> = {
    plain: { label: "Plain face" },
    freckles: {
        label: "Freckles",
        front(r, l) {
            const c = shade(l.s, 0.78);
            for (const [x, y] of [
                [10, 17],
                [12, 18],
                [21, 17],
                [19, 18],
            ])
                r(c, x, y, 1, 1);
        },
    },
    lipstick: {
        label: "Lipstick",
        front(r) {
            r("#d2204b", 14, 20, 4, 1);
            r("#d2204b", 15, 21, 2, 1);
        },
        head(r, x, h, k) {
            r("#d2204b", x - 1 + k, h + 11, 2, 1);
        },
    },
    mustache: {
        label: "Mustache",
        front(r, l) {
            r(l.h, 11, 18, 10, 2);
            r(l.h, 10, 19, 2, 2);
            r(l.h, 20, 19, 2, 2);
        },
        head(r, x, h, k, back, l) {
            r(l.h, x - 4 + k, h + 10, 8, 2);
        },
    },
    beard: {
        label: "Short beard",
        front(r, l) {
            r(shade(l.h, 1.05), 9, 19, 14, 3);
            r(l.s, 13, 19, 6, 1);
            r("#7a3b34", 14, 20, 4, 1);
        },
        head(r, x, h, k, back, l) {
            r(l.h, x - 6, h + 11, 12, 2);
        },
    },
    fullbeard: {
        label: "Full beard",
        front(r, l) {
            r(l.h, 9, 17, 2, 6);
            r(l.h, 21, 17, 2, 6);
            r(l.h, 9, 18, 14, 7);
            r(l.hl, 12, 23, 8, 1);
            r("#7a3b34", 14, 20, 4, 1);
        },
        head(r, x, h, k, back, l) {
            r(l.h, x - 6, h + 10, 12, 5);
        },
    },
};

export const Tops: Record<string, AvatarPart> = {
    tshirt: {
        label: "T-shirt",
        front(r, l) {
            r(l.s, 12, 25, 8, 1);
        },
    },
    print: {
        label: "Print T-shirt",
        front(r) {
            r("#ffe08a", 14, 27, 4, 4);
            r("#ffe08a", 13, 28, 6, 2);
        },
        body(r, x, t) {
            r("#ffe08a", x - 2, t + 3, 4, 3);
        },
    },
    stripes: {
        label: "Stripes",
        front(r) {
            r(White, 5, 27, 22, 1);
            r(White, 3, 30, 26, 1);
        },
        body(r, x, t) {
            for (const y of [2, 5, 8]) r(White, x - 6, t + y, 12, 1);
        },
    },
    hoodie: {
        label: "Hoodie",
        back(r, l) {
            r(l.cd, 7, 21, 18, 5);
        },
        front(r) {
            r(White, 13, 26, 1, 5);
            r(White, 18, 26, 1, 4);
        },
        body(r, x, t, l) {
            r(l.cd, x - 5, t, 10, 2);
            r(White, x - 2, t + 2, 1, 4);
            r(White, x + 1, t + 2, 1, 3);
            r(l.cd, x - 3, t + 7, 6, 3);
        },
    },
    blazer: {
        label: "Blazer",
        front(r, l) {
            r(White, 13, 25, 6, 7);
            r(l.cd, 11, 25, 2, 7);
            r(l.cd, 19, 25, 2, 7);
        },
        body(r, x, t, l) {
            r(White, x - 2, t, 4, 7);
            r(l.cd, x - 3, t, 1, 10);
            r(l.cd, x + 2, t, 1, 10);
        },
    },
    tie: {
        label: "Tie",
        front(r) {
            r(White, 12, 25, 8, 2);
            r("#c7443a", 15, 26, 2, 6);
            r("#c7443a", 14, 25, 4, 1);
        },
        body(r, x, t) {
            r(White, x - 3, t, 6, 2);
            r("#c7443a", x - 1, t + 1, 2, 7);
        },
    },
    overalls: {
        label: "Overalls",
        front(r) {
            r("#3f5f94", 10, 28, 12, 4);
            r("#3f5f94", 10, 25, 2, 4);
            r("#3f5f94", 20, 25, 2, 4);
            r("#ffd57d", 10, 28, 1, 1);
            r("#ffd57d", 21, 28, 1, 1);
        },
        body(r, x, t) {
            r("#3f5f94", x - 4, t + 4, 8, 7);
            r("#3f5f94", x - 4, t, 2, 4);
            r("#3f5f94", x + 2, t, 2, 4);
        },
    },
    labcoat: {
        label: "Lab coat",
        front(r) {
            r("#e9edf5", 3, 25, 9, 7);
            r("#e9edf5", 20, 25, 9, 7);
            r("#c3cad8", 12, 25, 1, 7);
            r("#c3cad8", 19, 25, 1, 7);
            r("#2e9bff", 23, 28, 3, 1);
        },
        body(r, x, t) {
            r("#e9edf5", x - 6, t, 4, 11);
            r("#e9edf5", x + 2, t, 4, 11);
        },
    },
};

export const Hats: Record<string, AvatarPart> = {
    none: { label: "Nothing" },
    headphones: {
        label: "Headphones",
        front(r) {
            r(Steel, 7, 3, 2, 8);
            r(Steel, 23, 3, 2, 8);
            r(Steel, 8, 1, 16, 2);
            r("#2e9bff", 5, 10, 4, 8);
            r("#2e9bff", 23, 10, 4, 8);
            r("#8cc8ff", 5, 11, 1, 5);
            r("#8cc8ff", 26, 11, 1, 5);
        },
        head(r, x, h) {
            r(Steel, x - 6, h - 2, 12, 2);
            r(Steel, x - 8, h - 1, 2, 6);
            r(Steel, x + 6, h - 1, 2, 6);
            r("#2e9bff", x - 9, h + 4, 3, 5);
            r("#2e9bff", x + 6, h + 4, 3, 5);
        },
    },
    cap: {
        label: "Cap",
        front(r, l) {
            r(l.c, 8, 2, 16, 7);
            r(shade(l.c, 1.2), 10, 3, 6, 1);
            r(l.cd, 6, 8, 20, 2);
        },
        head(r, x, h, k, b, l) {
            r(l.c, x - 7, h - 2, 14, 5);
            r(l.cd, x - 7 + k * 2, h + 3, b ? 14 : 15, 1);
        },
    },
    beanie: {
        label: "Beanie",
        front(r, l) {
            r(l.c, 8, 2, 16, 7);
            r(l.cd, 7, 8, 18, 3);
            r(White, 14, 0, 4, 3);
        },
        head(r, x, h, k, b, l) {
            r(l.c, x - 7, h - 2, 14, 6);
            r(l.cd, x - 8, h + 3, 16, 2);
            r(White, x - 2, h - 4, 4, 2);
        },
    },
    beret: {
        label: "Beret",
        front(r, l) {
            r(l.c, 6, 3, 19, 5);
            r(l.c, 9, 1, 13, 3);
            r(l.cd, 8, 8, 16, 1);
            r(l.cd, 14, 0, 2, 1);
        },
        head(r, x, h, k, b, l) {
            r(l.c, x - 9, h - 1, 16, 4);
            r(l.c, x - 6, h - 3, 11, 2);
            r(l.cd, x - 1, h - 4, 2, 1);
        },
    },
    straw: {
        label: "Straw hat",
        front(r) {
            r("#e2c27c", 9, 1, 14, 7);
            r("#b8453a", 9, 6, 14, 2);
            r("#d2b06a", 3, 8, 26, 2);
        },
        head(r, x, h) {
            r("#e2c27c", x - 6, h - 4, 12, 5);
            r("#b8453a", x - 6, h, 12, 1);
            r("#d2b06a", x - 10, h + 1, 20, 2);
        },
    },
    hijab: {
        label: "Hijab",
        back(r, l) {
            r(l.c, 5, 3, 22, 25);
        },
        front(r, l) {
            r(l.c, 7, 3, 18, 6);
            r(l.c, 6, 8, 4, 16);
            r(l.c, 22, 8, 4, 16);
            r(l.c, 8, 21, 16, 6);
            r(l.cd, 10, 23, 12, 1);
            r(shade(l.c, 1.2), 10, 4, 9, 1);
        },
        head(r, x, h, k, b, l) {
            r(l.c, x - 8, h - 1, 16, 5);
            r(l.c, x - 8, h + 3, 3, 12);
            r(l.c, x + 5, h + 3, 3, 12);
            r(l.c, x - 7, h + 12, 14, 4);
            if (b) r(l.c, x - 7, h + 2, 14, 13);
        },
    },
    flower: {
        label: "Flower",
        front(r) {
            r("#ff8fb8", 21, 5, 5, 5);
            r("#ff8fb8", 22, 4, 3, 7);
            r("#ffe08a", 22, 6, 3, 3);
        },
        head(r, x, h) {
            r("#ff8fb8", x + 3, h - 1, 5, 4);
            r("#ffe08a", x + 5, h, 1, 2);
        },
    },
    crown: {
        label: "Crown",
        front(r) {
            r("#f0c04a", 9, 3, 14, 4);
            for (const x of [9, 13, 17, 21]) r("#f0c04a", x, 0, 2, 3);
            r("#d63a4a", 15, 4, 2, 2);
        },
        head(r, x, h) {
            r("#f0c04a", x - 6, h - 2, 12, 3);
            for (const d of [-6, -2, 1, 4]) r("#f0c04a", x + d, h - 4, 2, 2);
        },
    },
};

export const Hands: Record<string, AvatarPart> = {
    none: { label: "Nothing" },
    coffee: {
        label: "Coffee",
        front(r) {
            r(White, 22, 23, 7, 8);
            r("#d6604d", 22, 26, 7, 2);
            r(White, 29, 25, 2, 4);
            r("#ffffff88", 24, 19, 1, 3);
            r("#ffffff88", 27, 18, 1, 3);
        },
        body(r, x, t) {
            r(White, x + 7, t + 3, 4, 4);
            r("#d6604d", x + 7, t + 5, 4, 1);
        },
    },
    clipboard: {
        label: "Clipboard",
        front(r) {
            r("#8a5a34", 21, 20, 10, 12);
            r("#f4f1e6", 22, 22, 8, 10);
            r("#4a505c", 24, 19, 4, 2);
            for (const y of [24, 27, 30]) {
                r("#3faa6b", 23, y, 1, 1);
                r("#8a93a5", 25, y, 4, 1);
            }
        },
        body(r, x, t) {
            r("#8a5a34", x + 5, t + 2, 5, 7);
            r("#f4f1e6", x + 6, t + 3, 3, 5);
        },
    },
    camera: {
        label: "Camera",
        front(r) {
            r("#2b2f37", 19, 22, 12, 9);
            r("#2b2f37", 22, 20, 5, 2);
            r("#5d6b85", 22, 24, 6, 5);
            r("#8cc8ff", 23, 25, 2, 2);
            r("#ff4d3d", 29, 23, 1, 1);
        },
        body(r, x, t) {
            r("#2b2f37", x + 5, t + 2, 7, 5);
            r("#8cc8ff", x + 7, t + 3, 3, 3);
        },
    },
    brush: {
        label: "Brush",
        front(r) {
            r("#a9774a", 25, 20, 2, 12);
            r(Steel, 25, 17, 2, 3);
            r("#ee6fae", 24, 13, 4, 4);
        },
        body(r, x, t) {
            r("#a9774a", x + 7, t - 1, 1, 8);
            r("#ee6fae", x + 6, t - 4, 3, 3);
        },
    },
    megaphone: {
        label: "Megaphone",
        front(r) {
            r(White, 20, 24, 4, 5);
            r("#f0b64a", 24, 22, 4, 9);
            r("#ffd57d", 28, 20, 2, 13);
        },
        body(r, x, t) {
            r(White, x + 5, t + 2, 2, 3);
            r("#f0b64a", x + 7, t + 1, 3, 5);
        },
    },
    tablet: {
        label: "Tablet",
        front(r) {
            r(Ink, 20, 21, 11, 11);
            r("#2e9bff", 21, 22, 9, 9);
            r(White, 22, 24, 5, 1);
            r(White, 22, 26, 7, 1);
        },
        body(r, x, t) {
            r(Ink, x + 4, t + 2, 6, 7);
            r("#2e9bff", x + 5, t + 3, 4, 5);
        },
    },
    book: {
        label: "Book",
        front(r) {
            r("#b8453a", 20, 22, 11, 10);
            r("#f4f1e6", 29, 23, 2, 8);
            r("#ffd57d", 22, 25, 5, 1);
        },
        body(r, x, t) {
            r("#b8453a", x + 4, t + 3, 6, 6);
            r("#f4f1e6", x + 9, t + 4, 1, 4);
        },
    },
    magnifier: {
        label: "Magnifying glass",
        front(r) {
            r(White, 22, 19, 7, 7);
            r("#a9dcff", 23, 20, 5, 5);
            r("#fff", 24, 21, 2, 1);
            r("#a9774a", 21, 26, 2, 5);
        },
        body(r, x, t) {
            r(White, x + 6, t, 5, 5);
            r("#a9dcff", x + 7, t + 1, 3, 3);
            r("#a9774a", x + 6, t + 5, 1, 3);
        },
    },
};

const ReadyLooks = [
    "person-1-long-0-plain-thick-none-blazer-8-tablet-1",
    "person-5-dreads-1-beard-none-none-tshirt-6-none-2",
    "person-2-quiff-0-plain-none-none-tie-1-coffee-7",
    "person-6-braids-0-lipstick-none-flower-stripes-4-none-6",
    "person-0-bob-8-freckles-colorful-none-hoodie-9-brush-5",
    "person-3-short-1-mustache-none-beret-tshirt-11-camera-3",
    "person-2-short-1-plain-none-hijab-blazer-8-book-0",
    "person-7-bald-0-fullbeard-thin-none-blazer-2-none-4",
    "person-1-curls-4-freckles-none-headphones-hoodie-7-none-0",
    "person-4-bun-0-plain-thin-none-labcoat-0-magnifier-1",
    "person-0-mohawk-11-plain-dark-none-print-2-none-6",
    "person-5-afro-0-lipstick-colorful-none-overalls-6-none-5",
    "person-1-side-5-plain-none-none-tshirt-0-megaphone-4",
    "person-0-wavy-7-lipstick-thin-none-tie-9-clipboard-7",
    "person-3-ponytail-1-plain-none-cap-stripes-0-none-3",
    "person-6-shaved-0-beard-none-beanie-hoodie-5-coffee-2",
    "person-2-buns-10-plain-thick-none-overalls-10-none-6",
    "person-1-braids-4-freckles-none-straw-overalls-7-none-2",
    "robot-0-short-4-plain-none-none-tshirt-0-none-0",
    "robot-5-short-5-plain-none-headphones-tie-2-clipboard-3",
    "cat-0-short-3-plain-none-none-hoodie-8-coffee-1",
    "cat-2-short-7-plain-thin-none-blazer-4-none-6",
    "fox-0-short-3-plain-none-beanie-hoodie-7-camera-2",
    "alien-0-short-8-plain-none-none-labcoat-9-tablet-5",
];

const DefaultLook: AvatarLook = {
    kind: "person",
    skin: 1,
    hair: "short",
    haircolor: 1,
    face: "plain",
    glasses: "none",
    hat: "none",
    top: "tshirt",
    color: 0,
    hand: "none",
    backdrop: 0,
};
const LookKeys = Object.keys(DefaultLook) as (keyof AvatarLook)[];
const PartLists: Partial<Record<keyof AvatarLook, Record<string, AvatarPart>>> = {
    kind: Kinds,
    hair: Hairs,
    face: Faces,
    glasses: Glasses,
    hat: Hats,
    top: Tops,
    hand: Hands,
};
const ColorLists: Partial<Record<keyof AvatarLook, string[]>> = {
    skin: Skins,
    haircolor: HairColors,
    color: Clothes,
    backdrop: Backdrops,
};

// An agent keeps its look as one short text, which is the name of a character or the parts in this order.
export function formatLook(look: AvatarLook): string {
    return LookKeys.map((key) => look[key]).join("-");
}

export function isPartsLook(text: string): boolean {
    return text?.includes("-") ?? false;
}

// A part that this version doesn't know is drawn as the usual one.
export function parseLook(text: string): AvatarLook {
    const items = text.split("-");
    const entries = LookKeys.map((key, idx) => {
        const colors = ColorLists[key];
        if (colors != null) {
            return [key, colors[Number(items[idx])] != null ? Number(items[idx]) : DefaultLook[key]];
        }
        return [key, Object.hasOwn(PartLists[key], items[idx] ?? "") ? items[idx] : DefaultLook[key]];
    });
    return Object.fromEntries(entries);
}

function pick<T>(list: T[]): T {
    return list[Math.floor(Math.random() * list.length)];
}

function pickPart(key: keyof AvatarLook, plainChance: number): string {
    return Math.random() < plainChance ? String(DefaultLook[key]) : pick(Object.keys(PartLists[key]));
}

export function makeRandomLook(): AvatarLook {
    const pickColor = (key: keyof AvatarLook) => pick(ColorLists[key].map((_, idx) => idx));
    return {
        kind: pickPart("kind", 0.7),
        skin: pickColor("skin"),
        hair: pickPart("hair", 0),
        haircolor: pickColor("haircolor"),
        face: pickPart("face", 0.4),
        glasses: pickPart("glasses", 0.5),
        hat: pickPart("hat", 0.55),
        top: pickPart("top", 0),
        color: pickColor("color"),
        hand: pickPart("hand", 0.45),
        backdrop: pickColor("backdrop"),
    };
}

export function getReadyLooks(): string[] {
    return ReadyLooks;
}

export function makeAvatar(look: AvatarLook): Character {
    const isPerson = look.kind === "person";
    const kind = Kinds[look.kind];
    const hair = Hairs[look.hair];
    const glasses = look.kind === "robot" ? Glasses.none : Glasses[look.glasses];
    const face = Faces[look.face];
    const top = Tops[look.top];
    const hat = Hats[look.hat];
    const hand = Hands[look.hand];
    const showsHair = isPerson && look.hat !== "hijab";
    const base = {
        s: (KindTones[look.kind] ?? Skins)[look.skin],
        h: HairColors[look.haircolor],
        c: Clothes[look.color],
    };
    const l: Colors = { ...base, hl: shade(base.h, 1.35), cd: shade(base.c, 0.74) };
    return {
        shirt: l.c,
        skin: l.s,
        hair: !isPerson || hair.thin ? l.s : l.h,
        backdrop: Backdrops[look.backdrop],
        ownHead: !isPerson,
        drawPortraitBack: (r) => {
            top.back?.(r, l);
            if (showsHair) {
                hair.back?.(r, l);
            }
            hat.back?.(r, l);
        },
        drawPortraitFront: (r) => {
            if (isPerson) {
                face.front?.(r, l);
                hair.front?.(r, l);
            } else {
                kind.front(r, l);
            }
            top.front?.(r, l);
            glasses.front?.(r, l);
            hat.front?.(r, l);
            hand.front?.(r, l);
        },
        drawBody: (r, x, bodyTop) => {
            top.body?.(r, x, bodyTop, l);
            hand.body?.(r, x, bodyTop, l);
        },
        drawHead: (r, x, head, turn, back) => {
            if (!isPerson) {
                kind.head(r, x, head, turn, back, l);
            } else if (showsHair) {
                hair.head?.(r, x, head, turn, back, l);
            }
            if (!back) {
                if (isPerson) {
                    face.head?.(r, x, head, turn, back, l);
                }
                glasses.head?.(r, x, head, turn, back, l);
            }
            hat.head?.(r, x, head, turn, back, l);
        },
    };
}
