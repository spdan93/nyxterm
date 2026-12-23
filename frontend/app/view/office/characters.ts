// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export const PortraitSize = 32;

type Rect = (color: string, x: number, y: number, w: number, h: number) => void;

export type Character = {
    motto: string;
    shirt: string;
    hair: string;
    skin: string;
    backdrop: string;
    drawPortraitBack: (r: Rect) => void;
    drawPortraitFront: (r: Rect) => void;
    // details of the small figure in the room; x is its center and head and top are where its head and shirt start
    drawBody: (r: Rect, x: number, top: number) => void;
    drawHead: (r: Rect, x: number, head: number, look: number, back: boolean) => void;
};

const Planner: Character = {
    motto: "Thinks before anyone types",
    shirt: "#2e6fd6",
    hair: "#3a2618",
    skin: "#f0c39a",
    backdrop: "#24406b",
    drawPortraitBack: (r) => {
        r("#3a2618", 12, 1, 8, 6);
        r("#5a3d2a", 13, 2, 3, 2);
        r("#3a2618", 7, 6, 18, 14);
    },
    drawPortraitFront: (r) => {
        r("#3a2618", 8, 5, 16, 5);
        r("#5a3d2a", 10, 6, 6, 1);
        r("#3a2618", 8, 10, 3, 3);
        r("#3a2618", 21, 10, 3, 3);
        r("#f2f4fa", 9, 13, 6, 1);
        r("#f2f4fa", 17, 13, 6, 1);
        r("#f2f4fa", 9, 18, 6, 1);
        r("#f2f4fa", 17, 18, 6, 1);
        r("#f2f4fa", 9, 13, 1, 6);
        r("#f2f4fa", 14, 13, 1, 6);
        r("#f2f4fa", 17, 13, 1, 6);
        r("#f2f4fa", 22, 13, 1, 6);
        r("#f2f4fa", 15, 15, 2, 1);
        r("#f2f4fa", 13, 24, 6, 3);
        r("#f2f4fa", 14, 27, 4, 2);
        r("#1f4f9e", 11, 25, 2, 7);
        r("#1f4f9e", 19, 25, 2, 7);
        r("#f0b64a", 24, 9, 1, 6);
        r("#ff8f7d", 24, 8, 1, 1);
    },
    drawBody: (r, x, top) => {
        r("#f2f4fa", x - 1, top, 3, 4);
        r("#1f4f9e", x - 3, top, 1, 8);
        r("#1f4f9e", x + 3, top, 1, 8);
    },
    drawHead: (r, x, head, look, back) => {
        r("#3a2618", x - 3, head - 4, 6, 4);
        r("#5a3d2a", x - 2, head - 3, 2, 1);
        if (back) {
            return;
        }
        r("#f2f4fa", x - 5 + look, head + 6, 4, 1);
        r("#f2f4fa", x + 1 + look, head + 6, 4, 1);
        r("#f2f4fa", x - 1 + look, head + 7, 2, 1);
    },
};

const Developer: Character = {
    motto: "Small steps, working code",
    shirt: "#f07a3c",
    hair: "#16181d",
    skin: "#c98f62",
    backdrop: "#5b3324",
    drawPortraitBack: (r) => {
        r("#c95f28", 7, 21, 18, 5);
    },
    drawPortraitFront: (r) => {
        r("#16181d", 8, 5, 16, 5);
        r("#16181d", 10, 3, 11, 3);
        r("#2f343f", 12, 4, 6, 1);
        r("#16181d", 8, 10, 2, 3);
        r("#16181d", 22, 10, 2, 3);
        r("#14161a", 10, 12, 4, 1);
        r("#14161a", 18, 12, 4, 1);
        r("#8a5c3b", 9, 20, 14, 2);
        r("#8a5c3b", 11, 22, 10, 1);
        r("#f6e3d0", 13, 20, 6, 1);
        r("#cfd6e4", 7, 3, 2, 8);
        r("#cfd6e4", 23, 3, 2, 8);
        r("#cfd6e4", 8, 1, 16, 2);
        r("#2e9bff", 5, 10, 4, 8);
        r("#2e9bff", 23, 10, 4, 8);
        r("#8cc8ff", 5, 11, 1, 5);
        r("#8cc8ff", 26, 11, 1, 5);
        r("#f2f4fa", 13, 26, 1, 5);
        r("#f2f4fa", 18, 26, 1, 4);
    },
    drawBody: (r, x, top) => {
        r("#c95f28", x - 5, top, 10, 2);
        r("#f2f4fa", x - 2, top + 2, 1, 4);
        r("#f2f4fa", x + 1, top + 2, 1, 3);
        r("#c95f28", x - 3, top + 7, 6, 3);
    },
    drawHead: (r, x, head, look, back) => {
        r("#cfd6e4", x - 6, head - 2, 12, 2);
        r("#cfd6e4", x - 8, head - 1, 2, 6);
        r("#cfd6e4", x + 6, head - 1, 2, 6);
        r("#2e9bff", x - 9, head + 4, 3, 5);
        r("#2e9bff", x + 6, head + 4, 3, 5);
        if (back) {
            return;
        }
        r("#8a5c3b", x - 5, head + 11, 10, 2);
    },
};

const Reviewer: Character = {
    motto: "Asks what happens if it breaks",
    shirt: "#3faa6b",
    hair: "#8a4b20",
    skin: "#8d5a3b",
    backdrop: "#1f4a37",
    drawPortraitBack: (r) => {
        r("#8a4b20", 5, 3, 22, 17);
        r("#8a4b20", 7, 1, 18, 3);
        r("#8a4b20", 3, 7, 26, 9);
        for (const [x, y] of [
            [6, 5],
            [11, 2],
            [17, 3],
            [23, 5],
            [4, 11],
            [26, 11],
            [6, 17],
            [24, 17],
        ]) {
            r("#b56a34", x, y, 2, 2);
        }
    },
    drawPortraitFront: (r) => {
        r("#8a4b20", 8, 5, 16, 5);
        r("#b56a34", 10, 6, 2, 2);
        r("#b56a34", 15, 7, 2, 2);
        r("#b56a34", 20, 6, 2, 2);
        r("#8a4b20", 8, 10, 2, 2);
        r("#8a4b20", 22, 10, 2, 2);
        r("#f0b64a", 7, 18, 1, 2);
        r("#f0b64a", 24, 18, 1, 2);
        r("#ffe08a", 13, 25, 6, 7);
        r("#2f8553", 11, 25, 2, 7);
        r("#2f8553", 19, 25, 2, 7);
        r("#f2f4fa", 23, 19, 6, 1);
        r("#f2f4fa", 22, 20, 1, 5);
        r("#f2f4fa", 29, 20, 1, 5);
        r("#f2f4fa", 23, 25, 6, 1);
        r("#a9dcff", 23, 20, 6, 5);
        r("#ffffff", 24, 21, 2, 1);
        r("#c96f4a", 22, 26, 2, 2);
        r("#c96f4a", 21, 28, 2, 3);
    },
    drawBody: (r, x, top) => {
        r("#ffe08a", x - 2, top, 4, 9);
        r("#2f8553", x - 3, top, 1, 10);
        r("#2f8553", x + 2, top, 1, 10);
    },
    drawHead: (r, x, head, look, back) => {
        r("#8a4b20", x - 7, head - 3, 14, 4);
        r("#8a4b20", x - 9, head, 3, 9);
        r("#8a4b20", x + 6, head, 3, 9);
        r("#b56a34", x - 5, head - 2, 2, 2);
        r("#b56a34", x + 2, head - 1, 2, 2);
        r("#b56a34", x - 8, head + 4, 1, 2);
        r("#b56a34", x + 7, head + 2, 1, 2);
        if (back) {
            r("#b56a34", x - 1, head + 4, 2, 2);
        }
    },
};

const Characters: Record<string, Character> = { planner: Planner, builder: Developer, reviewer: Reviewer };

export function getCharacter(role: string): Character {
    return Characters[role] ?? Planner;
}

export function drawPortrait(canvas: HTMLCanvasElement, role: string) {
    const ctx = canvas.getContext("2d");
    const character = getCharacter(role);
    const r: Rect = (color, x, y, w, h) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    };
    r(character.backdrop, 0, 0, PortraitSize, PortraitSize);
    r("#ffffff14", 0, 0, PortraitSize, 12);
    character.drawPortraitBack(r);
    r(character.shirt, 5, 25, 22, 7);
    r(character.shirt, 3, 28, 26, 4);
    r(character.skin, 13, 21, 6, 5);
    r("#0003", 13, 22, 6, 1);
    r(character.skin, 9, 7, 14, 15);
    r(character.skin, 7, 13, 2, 4);
    r(character.skin, 23, 13, 2, 4);
    r("#14161a", 11, 14, 2, 3);
    r("#14161a", 19, 14, 2, 3);
    r("#fff", 11, 14, 1, 1);
    r("#fff", 19, 14, 1, 1);
    r("#e8837a", 10, 18, 2, 1);
    r("#e8837a", 20, 18, 2, 1);
    r("#7a3b34", 14, 20, 4, 1);
    character.drawPortraitFront(r);
}
