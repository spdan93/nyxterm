// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { isPartsLook, makeAvatar, parseLook } from "./avatar";

export const PortraitSize = 32;

export type Rect = (color: string, x: number, y: number, w: number, h: number) => void;

export type Character = {
    shirt: string;
    hair: string;
    skin: string;
    backdrop: string;
    // the portrait, from the back to the front
    drawHood?: (r: Rect) => void;
    drawHairBack?: (r: Rect) => void;
    drawBust?: (r: Rect) => void;
    drawHair?: (r: Rect) => void;
    drawFace?: (r: Rect) => void;
    drawHat?: (r: Rect) => void;
    drawHeld?: (r: Rect) => void;
    // from behind, where a plain block of hair or the same hat isn't enough
    drawHairRear?: (r: Rect) => void;
    drawHatRear?: (r: Rect) => void;
    // a robot or an animal, which has no skin, hair and eyes like the others
    drawOwnHead?: (r: Rect, closed: boolean) => void;
    drawOwnHeadRear?: (r: Rect) => void;
    // the body in the room; x is its center and top is where its shirt starts
    drawRoomBody: (r: Rect, x: number, top: number) => void;
    drawRoomHeld?: (r: Rect, x: number, top: number) => void;
};

const Planner: Character = {
    shirt: "#2e6fd6",
    hair: "#3a2618",
    skin: "#f0c39a",
    backdrop: "#24406b",
    drawHairBack: (r) => {
        r("#3a2618", 12, 1, 8, 6);
        r("#5a3d2a", 13, 2, 3, 2);
        r("#3a2618", 7, 6, 18, 14);
    },
    drawHair: (r) => {
        r("#3a2618", 8, 5, 16, 5);
        r("#5a3d2a", 10, 6, 6, 1);
        r("#3a2618", 8, 10, 3, 3);
        r("#3a2618", 21, 10, 3, 3);
        r("#f0b64a", 24, 9, 1, 6);
        r("#ff8f7d", 24, 8, 1, 1);
    },
    drawFace: (r) => {
        r("#f2f4fa", 9, 13, 6, 1);
        r("#f2f4fa", 17, 13, 6, 1);
        r("#f2f4fa", 9, 18, 6, 1);
        r("#f2f4fa", 17, 18, 6, 1);
        r("#f2f4fa", 9, 13, 1, 6);
        r("#f2f4fa", 14, 13, 1, 6);
        r("#f2f4fa", 17, 13, 1, 6);
        r("#f2f4fa", 22, 13, 1, 6);
        r("#f2f4fa", 15, 15, 2, 1);
    },
    drawBust: (r) => {
        r("#f2f4fa", 13, 24, 6, 3);
        r("#f2f4fa", 14, 27, 4, 2);
        r("#1f4f9e", 11, 25, 2, 7);
        r("#1f4f9e", 19, 25, 2, 7);
    },
    drawRoomBody: (r, x, top) => {
        r("#f2f4fa", x - 1, top, 3, 4);
        r("#1f4f9e", x - 3, top, 1, 8);
        r("#1f4f9e", x + 3, top, 1, 8);
    },
};

const Developer: Character = {
    shirt: "#f07a3c",
    hair: "#16181d",
    skin: "#c98f62",
    backdrop: "#5b3324",
    drawHood: (r) => {
        r("#c95f28", 7, 21, 18, 5);
    },
    drawHair: (r) => {
        r("#16181d", 8, 5, 16, 5);
        r("#16181d", 10, 3, 11, 3);
        r("#2f343f", 12, 4, 6, 1);
        r("#16181d", 8, 10, 2, 3);
        r("#16181d", 22, 10, 2, 3);
    },
    drawFace: (r) => {
        r("#14161a", 10, 12, 4, 1);
        r("#14161a", 18, 12, 4, 1);
        r("#8a5c3b", 9, 20, 14, 2);
        r("#8a5c3b", 11, 22, 10, 1);
        r("#f6e3d0", 13, 20, 6, 1);
    },
    drawHat: (r) => {
        r("#cfd6e4", 7, 3, 2, 8);
        r("#cfd6e4", 23, 3, 2, 8);
        r("#cfd6e4", 8, 1, 16, 2);
        r("#2e9bff", 5, 10, 4, 8);
        r("#2e9bff", 23, 10, 4, 8);
        r("#8cc8ff", 5, 11, 1, 5);
        r("#8cc8ff", 26, 11, 1, 5);
    },
    drawBust: (r) => {
        r("#f2f4fa", 13, 26, 1, 5);
        r("#f2f4fa", 18, 26, 1, 4);
    },
    drawRoomBody: (r, x, top) => {
        r("#c95f28", x - 5, top, 10, 2);
        r("#f2f4fa", x - 2, top + 2, 1, 4);
        r("#f2f4fa", x + 1, top + 2, 1, 3);
        r("#c95f28", x - 3, top + 7, 6, 3);
    },
};

const Reviewer: Character = {
    shirt: "#3faa6b",
    hair: "#8a4b20",
    skin: "#8d5a3b",
    backdrop: "#1f4a37",
    drawHairBack: (r) => {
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
    drawHair: (r) => {
        r("#8a4b20", 8, 5, 16, 5);
        r("#b56a34", 10, 6, 2, 2);
        r("#b56a34", 15, 7, 2, 2);
        r("#b56a34", 20, 6, 2, 2);
        r("#8a4b20", 8, 10, 2, 2);
        r("#8a4b20", 22, 10, 2, 2);
        r("#f0b64a", 7, 18, 1, 2);
        r("#f0b64a", 24, 18, 1, 2);
    },
    drawBust: (r) => {
        r("#ffe08a", 13, 25, 6, 7);
        r("#2f8553", 11, 25, 2, 7);
        r("#2f8553", 19, 25, 2, 7);
    },
    drawHeld: (r) => {
        r("#f2f4fa", 23, 19, 6, 1);
        r("#f2f4fa", 22, 20, 1, 5);
        r("#f2f4fa", 29, 20, 1, 5);
        r("#f2f4fa", 23, 25, 6, 1);
        r("#a9dcff", 23, 20, 6, 5);
        r("#ffffff", 24, 21, 2, 1);
        r("#c96f4a", 22, 26, 2, 2);
        r("#c96f4a", 21, 28, 2, 3);
    },
    drawRoomBody: (r, x, top) => {
        r("#ffe08a", x - 2, top, 4, 9);
        r("#2f8553", x - 3, top, 1, 10);
        r("#2f8553", x + 2, top, 1, 10);
    },
    drawRoomHeld: (r, x, top) => {
        r("#f2f4fa", x + 6, top, 5, 5);
        r("#a9dcff", x + 7, top + 1, 3, 3);
        r("#c96f4a", x + 6, top + 5, 1, 3);
    },
};

const Manager: Character = {
    shirt: "#e0a93c",
    hair: "#7a2e2e",
    skin: "#eab48a",
    backdrop: "#5a4417",
    drawHairBack: (r) => {
        r("#7a2e2e", 7, 4, 18, 17);
        r("#7a2e2e", 6, 8, 20, 12);
        r("#963c3a", 7, 6, 2, 10);
    },
    drawHair: (r) => {
        r("#7a2e2e", 8, 4, 16, 6);
        r("#963c3a", 11, 5, 7, 1);
        r("#7a2e2e", 8, 10, 6, 2);
        r("#7a2e2e", 7, 10, 2, 10);
        r("#7a2e2e", 23, 10, 2, 10);
    },
    drawBust: (r) => {
        r("#2b2f37", 12, 25, 1, 7);
        r("#2b2f37", 19, 25, 1, 7);
        r("#f2f4fa", 14, 29, 4, 3);
    },
    drawHeld: (r) => {
        r("#8a5a34", 22, 20, 9, 12);
        r("#f4f1e6", 23, 22, 7, 10);
        r("#4a505c", 25, 19, 3, 2);
        for (const y of [24, 27, 30]) {
            r("#3faa6b", 24, y, 1, 1);
            r("#8a93a5", 26, y, 3, 1);
        }
    },
    drawRoomBody: (r, x, top) => {
        r("#2b2f37", x - 2, top, 1, 5);
        r("#2b2f37", x + 1, top, 1, 5);
        r("#f2f4fa", x - 1, top + 5, 2, 3);
    },
    drawRoomHeld: (r, x, top) => {
        r("#8a5a34", x + 5, top + 2, 5, 7);
        r("#f4f1e6", x + 6, top + 3, 3, 5);
    },
};
const Architect: Character = {
    shirt: "#2d3340",
    hair: "#c3c9d4",
    skin: "#f0c8a6",
    backdrop: "#2f5266",
    drawHairBack: (r) => {
        r("#c3c9d4", 8, 3, 16, 5);
    },
    drawHair: (r) => {
        r("#c3c9d4", 8, 4, 16, 4);
        r("#e3e7ee", 11, 4, 8, 1);
        r("#c3c9d4", 8, 8, 2, 5);
        r("#c3c9d4", 22, 8, 2, 5);
    },
    drawFace: (r) => {
        r("#c3c9d4", 9, 18, 14, 5);
        r("#e3e7ee", 12, 22, 8, 1);
        r("#8b4a3f", 14, 20, 4, 1);
        for (const x of [9, 17]) {
            r("#14161a", x, 12, 6, 1);
            r("#14161a", x, 17, 6, 1);
            r("#14161a", x, 12, 1, 6);
            r("#14161a", x + 5, 12, 1, 6);
        }
        r("#14161a", 15, 14, 2, 1);
    },
    drawBust: (r) => {
        r("#3b4352", 11, 23, 10, 3);
    },
    drawHeld: (r) => {
        r("#2e6fd6", 23, 18, 5, 14);
        r("#5c96ee", 24, 18, 1, 14);
        r("#cfe2ff", 23, 17, 5, 2);
        r("#2e6fd6", 25, 17, 1, 1);
    },
    drawRoomBody: (r, x, top) => {
        r("#3b4352", x - 3, top - 1, 6, 3);
    },
    drawRoomHeld: (r, x, top) => {
        r("#2e6fd6", x + 6, top - 1, 3, 11);
        r("#cfe2ff", x + 6, top - 2, 3, 1);
    },
};
const Designer: Character = {
    shirt: "#8a63d2",
    hair: "#ee6fae",
    skin: "#d9a075",
    backdrop: "#462c63",
    drawHairBack: (r) => {
        r("#ee6fae", 4, 2, 8, 8);
        r("#ee6fae", 20, 2, 8, 8);
        r("#ff9ccb", 5, 3, 3, 2);
        r("#ff9ccb", 21, 3, 3, 2);
        r("#ee6fae", 7, 5, 18, 10);
    },
    drawHair: (r) => {
        r("#ee6fae", 8, 4, 16, 6);
        r("#ff9ccb", 11, 5, 5, 1);
        r("#ee6fae", 8, 10, 4, 2);
        r("#ee6fae", 20, 10, 4, 2);
        r("#6bd6c9", 24, 9, 1, 8);
        r("#f2f4fa", 24, 17, 1, 2);
    },
    drawBust: (r) => {
        r("#5f3fa3", 11, 25, 10, 2);
    },
    drawHeld: (r) => {
        r("#f4f1e6", 21, 25, 10, 7);
        r("#ee6fae", 22, 26, 3, 3);
        r("#2e9bff", 26, 26, 3, 2);
        r("#f0b64a", 26, 29, 4, 2);
        r("#6bd6c9", 22, 30, 3, 1);
    },
    drawRoomBody: (r, x, top) => {
        r("#5f3fa3", x - 3, top, 6, 2);
    },
    drawRoomHeld: (r, x, top) => {
        r("#f4f1e6", x + 4, top + 4, 7, 5);
        r("#ee6fae", x + 5, top + 5, 2, 2);
        r("#2e9bff", x + 8, top + 5, 2, 1);
        r("#f0b64a", x + 8, top + 7, 2, 1);
    },
};
const Cto: Character = {
    shirt: "#24304a",
    hair: "#1c1f2b",
    skin: "#e8b48c",
    backdrop: "#17505c",
    drawHairBack: (r) => {
        r("#1c1f2b", 6, 3, 20, 24);
        r("#e6e9f0", 7, 6, 2, 20);
    },
    drawHair: (r) => {
        r("#1c1f2b", 8, 3, 16, 6);
        r("#1c1f2b", 7, 8, 2, 14);
        r("#1c1f2b", 23, 8, 2, 14);
        r("#e6e9f0", 10, 3, 3, 6);
        r("#e6e9f0", 8, 9, 1, 8);
    },
    drawFace: (r) => {
        r("#14161a", 10, 12, 4, 1);
        r("#14161a", 18, 12, 4, 1);
        r("#a83b4c", 14, 20, 4, 1);
    },
    drawBust: (r) => {
        r("#35d0d6", 13, 25, 6, 7);
        r("#182138", 11, 25, 2, 7);
        r("#182138", 19, 25, 2, 7);
        r("#35d0d6", 24, 27, 2, 2);
    },
    drawRoomBody: (r, x, top) => {
        r("#35d0d6", x - 2, top, 4, 7);
        r("#182138", x - 3, top, 1, 10);
        r("#182138", x + 2, top, 1, 10);
    },
};
const Cpo: Character = {
    shirt: "#1fa39a",
    hair: "#dba544",
    skin: "#f3cda9",
    backdrop: "#12524c",
    drawHairBack: (r) => {
        r("#dba544", 6, 3, 20, 10);
        r("#dba544", 9, 1, 14, 3);
    },
    drawHair: (r) => {
        r("#dba544", 8, 3, 16, 6);
        for (const [x, y] of [
            [8, 3],
            [12, 2],
            [17, 4],
            [21, 3],
            [14, 6],
        ])
            r("#f3c76d", x, y, 2, 2);
        r("#dba544", 8, 9, 3, 2);
        r("#dba544", 21, 9, 3, 2);
    },
    drawFace: (r) => {
        r("#c78f36", 10, 21, 12, 1);
        r("#fff", 14, 20, 4, 1);
    },
    drawBust: (r) => {
        r("#167a73", 11, 25, 10, 2);
        r("#f2f4fa", 13, 24, 6, 2);
    },
    drawHeld: (r) => {
        r("#ffe08a", 24, 18, 6, 6);
        r("#fff6cf", 25, 19, 2, 2);
        r("#ffe08a", 25, 24, 4, 1);
        r("#8a93a5", 25, 25, 4, 3);
        r("#f3cda9", 24, 28, 6, 2);
    },
    drawRoomBody: (r, x, top) => {
        r("#f2f4fa", x - 2, top, 4, 2);
        r("#167a73", x - 6, top + 5, 12, 2);
    },
    drawRoomHeld: (r, x, top) => {
        r("#ffe08a", x + 6, top - 1, 4, 4);
        r("#8a93a5", x + 7, top + 3, 2, 2);
    },
};
const Cmo: Character = {
    shirt: "#d63a6a",
    hair: "#d0552f",
    skin: "#f5cfb3",
    backdrop: "#5e2038",
    drawHairBack: (r) => {
        r("#d0552f", 4, 6, 24, 20);
        r("#d0552f", 7, 3, 18, 5);
        r("#ee7a4c", 5, 9, 2, 12);
        r("#ee7a4c", 25, 12, 2, 9);
    },
    drawHair: (r) => {
        r("#d0552f", 8, 4, 16, 5);
        r("#ee7a4c", 10, 5, 8, 1);
        r("#d0552f", 8, 9, 7, 2);
        r("#d0552f", 22, 9, 2, 4);
        r("#f0b64a", 6, 17, 2, 4);
        r("#f0b64a", 24, 17, 2, 4);
    },
    drawFace: (r) => {
        r("#d2204b", 14, 20, 4, 1);
    },
    drawBust: (r) => {
        r("#f2f4fa", 13, 25, 6, 5);
    },
    drawHeld: (r) => {
        r("#f2f4fa", 21, 24, 3, 5);
        r("#f0b64a", 24, 22, 4, 9);
        r("#ffd57d", 28, 21, 2, 11);
    },
    drawRoomBody: (r, x, top) => {
        r("#f2f4fa", x - 2, top, 4, 5);
    },
    drawRoomHeld: (r, x, top) => {
        r("#f0b64a", x + 7, top + 1, 3, 5);
        r("#f2f4fa", x + 5, top + 2, 2, 3);
    },
};
const Coo: Character = {
    shirt: "#5d7a9c",
    hair: "#2a1c14",
    skin: "#7d4f34",
    backdrop: "#35424f",
    drawHair: (r) => {
        r("#7d4f34", 9, 5, 14, 3);
        r("#9a6848", 11, 6, 5, 2);
        r("#2a1c14", 8, 10, 2, 5);
        r("#2a1c14", 22, 10, 2, 5);
    },
    drawFace: (r) => {
        r("#2a1c14", 10, 12, 4, 1);
        r("#2a1c14", 18, 12, 4, 1);
        r("#2a1c14", 11, 18, 10, 2);
        r("#2a1c14", 10, 19, 2, 2);
        r("#2a1c14", 20, 19, 2, 2);
    },
    drawHairRear: (r) => {
        r("#2a1c14", 8, 11, 16, 5);
    },
    drawBust: (r) => {
        r("#f2f4fa", 12, 25, 8, 2);
        r("#c7443a", 15, 26, 2, 6);
        r("#c7443a", 14, 25, 4, 1);
    },
    drawHeld: (r) => {
        r("#cfd6e4", 24, 20, 2, 12);
        r("#cfd6e4", 22, 17, 2, 4);
        r("#cfd6e4", 26, 17, 2, 4);
        r("#cfd6e4", 23, 20, 4, 2);
    },
    drawRoomBody: (r, x, top) => {
        r("#f2f4fa", x - 3, top, 6, 2);
        r("#c7443a", x - 1, top + 1, 2, 7);
    },
    drawRoomHeld: (r, x, top) => {
        r("#cfd6e4", x + 7, top + 1, 1, 8);
        r("#cfd6e4", x + 6, top - 1, 1, 2);
        r("#cfd6e4", x + 8, top - 1, 1, 2);
    },
};
function makeCasual(
    shirt: string,
    hood: string,
    [hair, dark, light]: string[],
    skin: string,
    backdrop: string
): Character {
    return {
        shirt,
        hair,
        skin,
        backdrop,
        drawHood: (r) => {
            r(hood, 7, 21, 18, 5);
        },
        drawHair: (r) => {
            r(dark, 8, 11, 2, 2);
            r(dark, 22, 11, 2, 2);
        },
        drawHat: (r) => {
            r(hair, 8, 2, 16, 7);
            r(dark, 7, 8, 18, 3);
            r(light, 10, 3, 5, 1);
            r(light, 14, 0, 4, 2);
        },
        drawBust: (r) => {
            r("#f2f4fa", 13, 26, 1, 4);
            r("#f2f4fa", 18, 26, 1, 5);
            r("#5fd08a", 22, 27, 4, 4);
            r("#d7ffe5", 23, 28, 2, 1);
        },
        drawRoomBody: (r, x, top) => {
            r(hood, x - 5, top, 10, 2);
            r("#f2f4fa", x - 2, top + 2, 1, 3);
            r("#f2f4fa", x + 1, top + 2, 1, 4);
            r("#5fd08a", x + 3, top + 4, 2, 2);
        },
    };
}

const Violet = makeCasual("#4b5568", "#3b4454", ["#6a55c9", "#5341a8", "#8672e0"], "#f0c39a", "#2c3b52");

const Characters: Record<string, Character> = {
    planner: Planner,
    builder: Developer,
    reviewer: Reviewer,
    manager: Manager,
    architect: Architect,
    designer: Designer,
    cto: Cto,
    developer: Cpo,
    thirddev: Violet,
    // goals from before the CPO became a developer
    cpo: Cpo,
    cmo: Cmo,
    coo: Coo,
};

// The app's own characters, which any agent can look like.
export const OriginalLooks = [
    "planner",
    "builder",
    "reviewer",
    "developer",
    "violet",
    "manager",
    "architect",
    "designer",
    "cto",
    "cmo",
    "coo",
];

// The looks of the agents from before avatars had parts.
const CustomLooks: Record<string, Character> = {
    violet: Violet,
    red: makeCasual("#c7443a", "#9c332b", ["#2b2f37", "#1a1c21", "#4a505c"], "#c98f62", "#4a2320"),
    green: makeCasual("#3f8f5b", "#2f6f46", ["#a8622e", "#824a20", "#c98246"], "#f3cda9", "#1f3f2c"),
    gold: makeCasual("#d99a2b", "#b07a1c", ["#1fa39a", "#167a73", "#4cc4bb"], "#8d5a3b", "#4a3714"),
    blue: makeCasual("#2e9bff", "#1f73c4", ["#e8dcc0", "#c9ba94", "#fff6df"], "#d9a075", "#173a5c"),
    pink: makeCasual("#ee6fae", "#c04f88", ["#3a2618", "#281910", "#5a3d2a"], "#7d4f34", "#4f2440"),
};

// The parts that come closest to each character, for when somebody changes only some of them.
const StartingParts: Record<string, string> = {
    planner: "person-1-bun-1-plain-thin-none-blazer-0-none-0",
    builder: "person-3-short-0-beard-none-headphones-hoodie-5-none-4",
    reviewer: "person-5-afro-3-plain-none-none-blazer-7-magnifier-2",
    developer: "person-0-curls-5-plain-none-none-tshirt-8-none-1",
    violet: "person-1-short-1-freckles-none-beanie-hoodie-2-none-7",
    manager: "person-1-long-3-plain-none-none-overalls-6-clipboard-3",
    architect: "person-0-short-7-fullbeard-thick-none-tshirt-1-none-7",
    designer: "person-2-buns-8-plain-none-none-tshirt-9-brush-6",
    cto: "person-1-long-0-lipstick-none-none-blazer-1-none-1",
    cmo: "person-0-wavy-4-lipstick-none-none-blazer-4-megaphone-5",
    coo: "person-6-bald-0-mustache-none-none-tie-2-none-7",
};

export function getStartingParts(look: string): string {
    return StartingParts[look === "thirddev" ? "violet" : look] ?? StartingParts.violet;
}

const Avatars = new Map<string, Character>();

function getAvatar(look: string): Character {
    if (!Avatars.has(look)) {
        Avatars.set(look, makeAvatar(parseLook(look)));
    }
    return Avatars.get(look);
}

export function getCharacter(look: string): Character {
    if (isPartsLook(look)) {
        return getAvatar(look);
    }
    return Characters[look] ?? CustomLooks[look] ?? CustomLooks.violet;
}

// The head is one drawing on the portrait's grid of 32 by 32, both for the portrait and for the figure in the room, where
// it can turn, close its eyes or show its back.
export type HeadView = { turn?: number; closed?: boolean };

const FaceLeft = 9;
const FaceRight = 23;

export function drawHeadBack(r: Rect, c: Character) {
    c.drawHairBack?.(r);
}

function drawSkin(r: Rect, c: Character, turn = 0) {
    r(c.skin, FaceLeft, 7, FaceRight - FaceLeft, 15);
    if (turn <= 0) {
        r(c.skin, 23, 13, 2, 4);
    }
    if (turn >= 0) {
        r(c.skin, 7, 13, 2, 4);
    }
}

// sideways, the hair comes forward to an ear that is now on the cheek
function drawTemple(r: Rect, c: Character, turn: number) {
    if (turn === 0) {
        return;
    }
    const left = turn > 0 ? 7 : 22;
    if (c.hair !== c.skin) {
        r(c.hair, left, 8, 3, 9);
    }
    const ear = turn > 0 ? 9 : 21;
    r(c.skin, ear, 13, 2, 4);
    r("#0003", turn > 0 ? 9 : 22, 14, 1, 2);
}

function drawFeatures(r: Rect, c: Character, closed: boolean) {
    for (const x of [11, 19]) {
        r("#14161a", x, closed ? 16 : 14, 2, closed ? 1 : 3);
        if (!closed) {
            r("#fff", x, 14, 1, 1);
        }
    }
    r("#e8837a", 10, 18, 2, 1);
    r("#e8837a", 20, 18, 2, 1);
    r("#7a3b34", 14, 20, 4, 1);
    c.drawFace?.(r);
}

export function drawHead(r: Rect, c: Character, { turn = 0, closed = false }: HeadView = {}) {
    if (c.drawOwnHead != null) {
        const turned: Rect = (color, x, y, w, h) => r(color, x + Math.sign(turn), y, w, h);
        c.drawOwnHead(turned, closed);
        c.drawFace?.(turned);
        c.drawHat?.(turned);
        return;
    }
    // what is on the face slides to the side and disappears behind its edge
    const onFace: Rect = (color, x, y, w, h) => {
        const left = Math.max(x + turn, FaceLeft);
        const right = Math.min(x + turn + w, FaceRight);
        if (right > left) {
            r(color, left, y, right - left, h);
        }
    };
    drawSkin(r, c, turn);
    c.drawHair?.(r);
    drawFeatures(turn === 0 ? r : onFace, c, closed);
    drawTemple(r, c, turn);
    c.drawHat?.(r);
}

export function drawHeadRear(r: Rect, c: Character) {
    // from behind, left and right trade places
    const mirrored: Rect = (color, x, y, w, h) => r(color, PortraitSize - x - w, y, w, h);
    if (c.drawOwnHeadRear != null) {
        c.drawOwnHeadRear(r);
    } else {
        drawSkin(r, c);
        if (c.drawHairRear != null) {
            c.drawHairRear(r);
        } else {
            r(c.hair, 8, 5, 16, 15);
        }
        c.drawHairBack?.(mirrored);
        r("#ffffff24", 10, 7, 7, 1);
        r("#0002", 9, 18, 14, 2);
    }
    (c.drawHatRear ?? c.drawHat)?.(mirrored);
}

export function drawPortrait(canvas: HTMLCanvasElement, look: string) {
    const ctx = canvas.getContext("2d");
    const character = getCharacter(look);
    const r: Rect = (color, x, y, w, h) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    };
    r(character.backdrop, 0, 0, PortraitSize, PortraitSize);
    r("#ffffff14", 0, 0, PortraitSize, 12);
    character.drawHood?.(r);
    drawHeadBack(r, character);
    r(character.shirt, 5, 25, 22, 7);
    r(character.shirt, 3, 28, 26, 4);
    r(character.skin, 13, 21, 6, 5);
    r("#0003", 13, 22, 6, 1);
    character.drawBust?.(r);
    drawHead(r, character);
    character.drawHeld?.(r);
}
