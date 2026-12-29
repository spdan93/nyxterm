// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { formatLook, getReadyLooks, Hairs, Hats, Kinds, makeRandomLook, parseLook, Tops } from "./avatar";
import { drawHead, drawHeadBack, drawHeadRear, getCharacter, getStartingParts, OriginalLooks } from "./characters";
import { getSky } from "./officeroom";
import { getOfficeHour } from "./officescene";

// what the server accepts, in roster.go
const LookRe = /^[a-z0-9-]{1,100}$/;

function drawAll(look: string): number {
    let count = 0;
    const r = (color: string, ...box: number[]) => {
        expect(color).toMatch(/^#[0-9a-f]{3,8}$/i);
        expect(box.every(Number.isFinite)).toBe(true);
        count++;
    };
    const character = getCharacter(look);
    drawHeadBack(r, character);
    for (const turn of [-2, 0, 2]) {
        drawHead(r, character, { turn });
        drawHead(r, character, { turn, closed: true });
    }
    character.drawHood?.(r);
    character.drawBust?.(r);
    character.drawHeld?.(r);
    character.drawRoomBody(r, 10, 10);
    character.drawRoomHeld?.(r, 10, 10);
    drawHeadRear(r, character);
    return count;
}

describe("the looks of the agents", () => {
    it("survive being saved", () => {
        const looks = [...getReadyLooks(), ...OriginalLooks.map(getStartingParts)];
        for (const look of looks) {
            expect(look).toMatch(LookRe);
            expect(formatLook(parseLook(look))).toBe(look);
        }
        expect(new Set(looks).size).toBe(35);
        for (let i = 0; i < 200; i++) {
            const look = formatLook(makeRandomLook());
            expect(look).toMatch(LookRe);
            expect(formatLook(parseLook(look))).toBe(look);
            expect(drawAll(look)).toBeGreaterThan(5);
        }
    });

    it("have nothing in the hands of the original agents, also when somebody starts to change one", () => {
        for (const look of OriginalLooks) {
            expect(getCharacter(look).drawHeld).toBeUndefined();
            expect(getCharacter(look).drawRoomHeld).toBeUndefined();
            expect(parseLook(getStartingParts(look)).hand).toBe("none");
        }
    });

    it("draw with every part, on people and on the others", () => {
        const base = parseLook(getReadyLooks()[0]);
        for (const kind of Object.keys(Kinds)) {
            for (const hair of Object.keys(Hairs)) {
                drawAll(formatLook({ ...base, kind, hair }));
            }
            for (const hat of Object.keys(Hats)) {
                drawAll(formatLook({ ...base, kind, hat }));
            }
            for (const top of Object.keys(Tops)) {
                drawAll(formatLook({ ...base, kind, top }));
            }
        }
    });

    it("fall back to the usual part when one is unknown", () => {
        expect(parseLook("dragon-99-constructor").kind).toBe("person");
        expect(parseLook("dragon-99-constructor")).toMatchObject({ skin: 1, hair: "short", hand: "none" });
        expect(drawAll("-")).toBeGreaterThan(0);
    });
});

describe("the sky", () => {
    it("is dark at night and bright at noon, without a jump at midnight", () => {
        expect(getSky(12).dark).toBe(0);
        expect(getSky(0).dark).toBe(1);
        expect(getSky(23.99)).toMatchObject({ dark: 1, warm: 0 });
        expect(getSky(18).warm).toBeGreaterThan(0.7);
    });

    it("goes through a whole day in 30 minutes, 15 of them with the sun up", () => {
        const start = Date.UTC(2026, 0, 1);
        const hours = Array.from({ length: 30 }, (_, i) => getOfficeHour(new Date(start + (i + 0.5) * 60000), false));
        expect(hours.filter((hour) => hour >= 6 && hour < 18)).toHaveLength(15);
        expect(getOfficeHour(new Date(start + 30 * 60000), false)).toBe(getOfficeHour(new Date(start), false));
        expect(getOfficeHour(new Date(2026, 0, 1, 14, 30), true)).toBe(14.5);
    });
});
