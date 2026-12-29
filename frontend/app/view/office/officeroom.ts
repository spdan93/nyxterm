// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { Rect } from "./characters";

export const WorkWidth = 400;
export const WorkHeight = 270;
export const LobbyHeight = 150;
const NightShade = 0.42;
// people stay easy to recognize at night
const PeopleLight = 0.55;
const SunUp = 5.8;
const SunDown = 18.6;

export type RoomKind = "lobby" | "work";
export type RoomTask = "todo" | "doing" | "done" | "bad";
type Box = [number, number, number, number];
type RoomTheme = {
    wall: string[];
    floor: string[];
    kind: "plank" | "herring" | "tile" | "carpet";
    rug: string[];
    sofa: string[];
    desk: string[];
    chair: string[];
    frame: string;
    pot: string;
};
// dark is how dark the room is at that hour, and warm how orange its light is
type SkyHour = { hour: number; top: string; low: string; dark: number; warm: number };

export const Themes: RoomTheme[] = [
    {
        wall: ["#6b7fa8", "#5f729b", "#4d5f86"],
        floor: ["#caa57a", "#c39c70", "#b48c62"],
        kind: "plank",
        rug: ["#38598f", "#4a6fab", "#5579b6"],
        sofa: ["#b84a39", "#d6604d", "#c95543"],
        desk: ["#a9774a", "#7c5232"],
        chair: ["#262c38", "#39445a", "#4c5a75"],
        frame: "#e8edf7",
        pot: "#c96f4a",
    },
    {
        wall: ["#7f9a86", "#738e7a", "#5a7362"],
        floor: ["#9a6f4c", "#926846", "#7e5838"],
        kind: "herring",
        rug: ["#8a6a3a", "#c79a52", "#d8b06a"],
        sofa: ["#2f5a4c", "#3f7a66", "#376c5a"],
        desk: ["#c9a06c", "#8d6a42"],
        chair: ["#3a2c22", "#5a4433", "#765a44"],
        frame: "#f3ead8",
        pot: "#e8e2d4",
    },
    {
        wall: ["#c98b6b", "#bd7f60", "#9c6448"],
        floor: ["#d9ccb6", "#d1c3ab", "#beaf96"],
        kind: "tile",
        rug: ["#3f5566", "#557488", "#64879d"],
        sofa: ["#c08a2e", "#dca545", "#ce9738"],
        desk: ["#f0eadd", "#c9bfab"],
        chair: ["#2c3f4d", "#3f5a6d", "#527389"],
        frame: "#fff6e8",
        pot: "#4a6474",
    },
    {
        wall: ["#5a5870", "#504e65", "#3f3d52"],
        floor: ["#7c8291", "#767c8b", "#6a7080"],
        kind: "carpet",
        rug: ["#5b4a86", "#7560a8", "#8570ba"],
        sofa: ["#3f4658", "#59627a", "#4c5468"],
        desk: ["#e3e6ee", "#a9afbf"],
        chair: ["#4a3a72", "#6a55a0", "#8570ba"],
        frame: "#d9dce8",
        pot: "#d9dce8",
    },
];

const SkyHours: SkyHour[] = [
    { hour: 0, top: "#0a1030", low: "#1c2856", dark: 1, warm: 0 },
    { hour: 4.8, top: "#111a42", low: "#333a74", dark: 1, warm: 0 },
    { hour: 6, top: "#4b5c9e", low: "#f0a07c", dark: 0.55, warm: 0.7 },
    { hour: 7.4, top: "#6fb0e8", low: "#ffdcae", dark: 0.1, warm: 0.5 },
    { hour: 9.5, top: "#4fa3ea", low: "#bfe4fb", dark: 0, warm: 0 },
    { hour: 15.5, top: "#4a9ce6", low: "#c6e7fa", dark: 0, warm: 0 },
    { hour: 17.3, top: "#6a90d2", low: "#ffc684", dark: 0.08, warm: 0.7 },
    { hour: 18.4, top: "#5c4c94", low: "#f5835c", dark: 0.45, warm: 1 },
    { hour: 19.4, top: "#262b64", low: "#70508c", dark: 0.85, warm: 0.3 },
    { hour: 21, top: "#0d1436", low: "#1f2c5c", dark: 1, warm: 0 },
    { hour: 24, top: "#0a1030", low: "#1c2856", dark: 1, warm: 0 },
];

export function makeRandom(seed: number): () => number {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let v = Math.imul(a ^ (a >>> 15), 1 | a);
        v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
        return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
}

export function hashText(text: string): number {
    return [...text].reduce((sum, char) => Math.imul(sum ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261);
}

function mix(a: string, b: string, k: number): string {
    const channels = [1, 3, 5].map((i) => {
        const from = parseInt(a.slice(i, i + 2), 16);
        const to = parseInt(b.slice(i, i + 2), 16);
        return Math.round(from + (to - from) * k)
            .toString(16)
            .padStart(2, "0");
    });
    return "#" + channels.join("");
}

export function getSky(hour: number): SkyHour {
    const next = Math.max(
        1,
        SkyHours.findIndex((item) => item.hour >= hour)
    );
    const a = SkyHours[next - 1];
    const b = SkyHours[next];
    const k = (hour - a.hour) / (b.hour - a.hour);
    return {
        hour,
        top: mix(a.top, b.top, k),
        low: mix(a.low, b.low, k),
        dark: a.dark + (b.dark - a.dark) * k,
        warm: a.warm + (b.warm - a.warm) * k,
    };
}

// Draws the lobby, which fills whatever width it gets, and the work room. One sky runs behind every window. Everything
// that varies between offices comes from the seed, so the same office always looks the same.
export class RoomPainter {
    ctx: CanvasRenderingContext2D;
    kind: RoomKind;
    W = WorkWidth;
    H = WorkHeight;
    // where the floor starts
    FY = 66;
    f = 0;
    hour = 12;
    seed = 0;
    t: RoomTheme = Themes[0];
    sky: SkyHour = getSky(12);
    still = false;
    halted = false;
    windows: Box[] = [];
    plants: number[] = [];
    extra = "";
    front = "";
    furr = "";
    clouds: { x: number; y: number; speed: number; size: number }[] = [];
    stars: number[][] = [];
    // lights that are on in this frame: x, y, radius and color
    lamps: [number, number, number, string][] = [];
    shell: HTMLCanvasElement = null;
    shellKey = "";

    r: Rect = (color, x, y, w, h) => {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
    };

    dress(seed: number) {
        const next = makeRandom(hashText("office" + seed));
        const pick = (count: number) => Math.floor(next() * count);
        this.seed = seed;
        this.t = Themes[seed % Themes.length];
        this.plants = Array.from({ length: 8 }, () => pick(6));
        this.extra = ["aquarium", "arcade", "vending", "turntable"][(seed + pick(2)) % 4];
        this.front = ["meeting", "pingpong"][seed % 2];
        this.furr = ["#e39a4a", "#3a3f4c", "#e9e2d6"][seed % 4 === 3 ? 0 : pick(3)];
        this.clouds = Array.from({ length: 9 }, (_, i) => ({
            x: i * 97 + pick(50),
            y: 5 + pick(22),
            speed: 0.12 + next() * 0.16,
            size: pick(3),
        }));
        this.stars = Array.from({ length: 90 }, () => [next(), next() * 0.7, pick(40), pick(5)]);
    }

    // The floor and the walls only change with the light, so they are drawn once every few minutes of the day.
    drawShell(tasks: RoomTask[]) {
        const key = [this.kind, this.W, this.seed, Math.floor(this.hour * 20)].join();
        if (key !== this.shellKey) {
            this.shellKey = key;
            this.shell = document.createElement("canvas");
            this.shell.width = this.W;
            this.shell.height = this.H;
            const ctx = this.ctx;
            this.ctx = this.shell.getContext("2d");
            this.floor();
            this.sunlight();
            this.wall();
            this.ctx = ctx;
        }
        this.ctx.drawImage(this.shell, 0, 0);
        if (this.kind === "work") {
            this.board(258, 8, tasks);
        }
        this.view();
    }

    view() {
        const { ctx, r, W, sky, hour: h, f } = this,
            [, wy, , wh] = this.windows[0],
            bottom = wy + wh;
        ctx.save();
        ctx.beginPath();
        for (const w of this.windows) ctx.rect(...w);
        ctx.clip();
        const bands = 9;
        for (let i = 0; i < bands; i++)
            r(
                mix(sky.top, sky.low, i / (bands - 1)),
                0,
                wy + Math.floor((i * wh) / bands),
                W,
                Math.ceil(wh / bands) + 1
            );
        const night = Math.max(0, (sky.dark - 0.45) / 0.55);
        if (night > 0)
            for (const [sx, sy, ph, big] of this.stars) {
                const tw = (f + ph * 3) % 40;
                if (tw < 5) continue;
                ctx.globalAlpha = night * (tw < 12 ? 0.45 : 1);
                const x = sx * W,
                    y = wy + sy * wh;
                r("#dfe7ff", x, y, 1, 1);
                if (big === 0 && tw > 24 && tw < 32) {
                    r("#9fb3ea", x - 1, y, 3, 1);
                    r("#9fb3ea", x, y - 1, 1, 3);
                }
            }
        ctx.globalAlpha = 1;
        // Sun and moon always sit inside one window: they jump from one to the next instead of hiding behind the wall.
        const day = h >= SunUp && h <= SunDown,
            p = day ? (h - SunUp) / (SunDown - SunUp) : ((h - SunDown + 24) % 24) / (24 - SunDown + SunUp);
        const n = this.windows.length,
            i = Math.min(n - 1, Math.floor(p * n)),
            win = this.windows[i],
            q = p * n - i,
            bx = win[0] + 10 + q * (win[2] - 20),
            by = wy + wh * 0.72 - Math.sin(p * Math.PI) * wh * 0.5;
        ctx.save();
        ctx.beginPath();
        ctx.rect(...win);
        ctx.clip();
        const disc = (c: string, R: number, a = 1) => {
            ctx.globalAlpha = a;
            for (let y = -R; y <= R; y++) {
                const w = Math.floor(Math.sqrt(R * R - y * y + R * 0.6));
                r(c, bx - w, by + y, w * 2 + 1, 1);
            }
            ctx.globalAlpha = 1;
        };
        if (day) {
            const low = 1 - Math.sin(p * Math.PI),
                c = mix("#fff3b8", "#ff9a5a", low);
            disc(c, 13 + (f % 24 < 12 ? 1 : 0), 0.16);
            disc(c, 9, 0.3);
            disc(c, 6);
            disc(mix("#ffffff", "#ffd08a", low), 4, 0.7);
        } else {
            disc("#c9d6ff", 11, 0.12);
            disc("#eef1fb", 6);
            r("#cdd5ea", bx - 3, by - 2, 2, 2);
            r("#cdd5ea", bx + 1, by + 1, 3, 2);
            r("#cdd5ea", bx, by - 4, 1, 1);
        }
        ctx.restore();
        if (night > 0.8 && f % 260 < 9) {
            const k = f % 260,
                x = W * 0.25 + k * 7;
            for (let j = 0; j < 6; j++)
                r(`rgba(255,255,255,${0.9 - j * 0.15})`, x - j * 2, wy + 6 + k * 1.5 - j * 0.5, 2, 1);
        }
        const cl = mix("#ffffff", mix(sky.low, "#2a3566", sky.dark), Math.min(0.86, sky.dark * 0.8 + sky.warm * 0.35)),
            cd = mix(cl, sky.top, 0.3);
        for (const c of this.clouds) {
            const x = ((c.x + (this.still ? 0 : f * c.speed)) % (W + 90)) - 50,
                y = wy + c.y,
                s = [
                    [26, 5, 12, 4],
                    [36, 6, 18, 5],
                    [18, 4, 8, 3],
                ][c.size];
            ctx.globalAlpha = 0.92;
            r(cl, x, y, s[0], s[1]);
            r(cl, x + s[0] * 0.22, y - s[3], s[2], s[3]);
            r(cl, x + s[0] * 0.5, y - s[3] + 2, s[2] * 0.7, s[3]);
            r(cl, x - 3, y + 2, s[0] + 6, s[1] - 3);
            r(cd, x - 1, y + s[1] - 1, s[0] + 2, 1);
        }
        ctx.globalAlpha = 1;
        if (day && sky.dark < 0.2)
            for (let b = 0; b < 3; b++) {
                const x = ((f * 0.7 + b * 9) % (W * 2)) - 20,
                    y = wy + 13 + b * 4 + Math.sin(f / 14 + b) * 2,
                    up = (f + b * 2) % 6 < 3;
                r("#3a4a66", x, y, 1, 1);
                r("#3a4a66", x - 2, y - (up ? 1 : 0), 2, 1);
                r("#3a4a66", x + 1, y - (up ? 1 : 0), 2, 1);
            }
        const far = mix(mix(sky.low, "#5b7aa6", 0.45), "#1a2450", sky.dark * 0.7),
            near = mix(mix("#48607f", sky.low, 0.15), "#0b1230", sky.dark * 0.9),
            rnd = makeRandom(this.seed + 7),
            rowH = wh * 0.34;
        for (let x = 0; x < W; ) {
            const w = 9 + Math.floor(rnd() * 12),
                bh = 6 + rnd() * rowH;
            r(far, x, bottom - bh - 4, w, bh + 4);
            x += w;
        }
        for (let x = -4; x < W; ) {
            const w = 11 + Math.floor(rnd() * 13),
                bh = Math.round(4 + rnd() * rowH * 0.85),
                y = bottom - bh;
            r(near, x, y, w, bh);
            if (rnd() > 0.7) r(near, x + 4, y - 4, 1, 4);
            for (let a = x + 2; a < x + w - 2; a += 3)
                for (let b = y + 2; b < bottom - 1; b += 3) {
                    const v = rnd();
                    if (v < sky.dark * 0.62) r(v < 0.1 ? "#9fd0ff" : "#ffd98a", a, b, 1, 1);
                }
            x += w + Math.floor(rnd() * 5);
        }
        ctx.restore();
        const c = this.t.frame,
            cs = mix(c, "#5b6785", 0.35);
        for (const [x, y, w, hh] of this.windows) {
            r(c, x - 2, y - 2, w + 4, 2);
            r(c, x - 2, y, 2, hh);
            r(c, x + w, y, 2, hh);
            r(cs, x + Math.floor(w / 2), y, 1, hh);
            r(c, x - 4, y + hh, w + 8, 3);
            r(cs, x - 4, y + hh + 3, w + 8, 1);
            r("#ffffff18", x + 5, y, 6, hh);
            r("#ffffff10", x + 14, y, 2, hh);
        }
    }
    sunlight() {
        const { sky, ctx, FY } = this,
            p = (this.hour - SunUp) / (SunDown - SunUp),
            k = 1 - sky.dark;
        if (p < 0 || p > 1 || k < 0.3) return;
        const lean = (0.5 - p) * 90,
            len = this.kind === "lobby" ? 50 : 74;
        ctx.fillStyle = mix("#fff6d6", "#ffb066", sky.warm);
        for (const [x, , w] of this.windows)
            for (const [a, b] of [
                [2, w / 2 - 2],
                [w / 2 + 2, w - 2],
            ])
                for (let y = 0; y < len; y += 2) {
                    ctx.globalAlpha = 0.24 * k * (1 - y / len);
                    ctx.fillRect(Math.round(x + a + lean * -(y / len)), FY + 4 + y, Math.round(b - a), 2);
                }
        ctx.globalAlpha = 1;
    }
    light(people: HTMLCanvasElement) {
        const { ctx, W, H, sky, r } = this;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        for (const w of this.windows) ctx.rect(...w);
        ctx.clip("evenodd");
        if (sky.warm) r(`rgba(255,138,60,${0.1 * sky.warm})`, 0, 0, W, H);
        if (sky.dark) r(`rgba(14,17,54,${NightShade * sky.dark})`, 0, 0, W, H);
        if (people != null) {
            ctx.globalAlpha = PeopleLight;
            ctx.drawImage(people, 0, 0);
            ctx.globalAlpha = 1;
        }
        ctx.globalCompositeOperation = "lighter";
        if (sky.dark > 0.2 && !this.halted)
            for (const [x, y, R, c] of this.lamps)
                for (const [k, a] of [
                    [1, 0.07],
                    [0.7, 0.08],
                    [0.4, 0.1],
                ]) {
                    ctx.fillStyle = c;
                    ctx.globalAlpha = a * sky.dark;
                    const q = R * k;
                    for (let dy = -q * 0.7; dy < q * 0.7; dy += 2) {
                        const w = Math.sqrt(1 - (dy / (q * 0.7)) ** 2) * q;
                        ctx.fillRect(Math.round(x - w), Math.round(y + dy), Math.round(w * 2), 2);
                    }
                }
        ctx.restore();
        if (this.halted) {
            r("#050914a6", 0, 0, W, H);
            r(this.f % 10 < 5 ? "#ff4d3d" : "#7a241c", W / 2 - 7, 2, 14, 4);
        }
    }

    floor() {
        const { r, W, H, FY } = this,
            [a, b, line] = this.t.floor,
            k = this.t.kind;
        if (k === "carpet") {
            r(a, 0, FY, W, H);
            for (let y = FY; y < H; y += 3)
                for (let x = (y % 2) * 3; x < W; x += 7) r((x + y) % 2 ? b : line, x, y, 1, 1);
            for (let x = 0; x < W; x += 40) r(line, x, FY, 1, H);
            for (let y = FY + 28; y < H; y += 40) r(line, 0, y, W, 1);
            return;
        }
        if (k === "tile") {
            for (let y = FY; y < H; y += 16)
                for (let x = 0; x < W; x += 16) {
                    r((x / 16 + (y - FY) / 16) % 2 ? a : b, x, y, 16, 16);
                    r(line, x, y + 15, 16, 1);
                    r(line, x + 15, y, 1, 16);
                }
            return;
        }
        if (k === "herring") {
            r(a, 0, FY, W, H);
            for (let y = FY; y < H; y += 6)
                for (let x = 0; x < W; x += 12) {
                    const o = Math.floor((y - FY) / 6) % 2;
                    r(o ? b : a, x + (o ? 6 : 0), y, 6, 6);
                    r(line, x + (o ? 6 : 0), y + 5, 9, 1);
                    r(line, x + (o ? 6 : 0), y, 1, 6);
                }
            return;
        }
        for (let y = FY; y < H; y += 10)
            for (let x = -((y - FY) % 20) * 1.3, i = 0; x < W; x += 34, i++) {
                r((i + (y - FY) / 10) % 2 ? a : b, x, y, 34, 10);
                r(line, x, y + 9, 34, 1);
                r(line, x + 33, y, 1, 10);
            }
    }
    wall() {
        const { r, W, FY } = this,
            [a, hi, lo] = this.t.wall;
        r(a, 0, 0, W, FY);
        r(hi, 0, 0, W, 3);
        for (let x = 12; x < W; x += 24) r(hi, x, 3, 1, FY - 9);
        r(lo, 0, FY - 6, W, 6);
        r(mix(lo, "#ffffff", 0.18), 0, FY - 6, W, 1);
        r("#0003", 0, FY, W, 3);
        const dy = FY - 48;
        r("#3b2a1d", 4, dy, 26, 48);
        r("#8a5a34", 6, dy + 2, 22, 46);
        r("#a9774a", 9, dy + 6, 16, 14);
        r("#a9774a", 9, dy + 24, 16, 16);
        r("#f0b64a", 24, dy + 24, 2, 3);
        r("#5fd08a", 11, dy - 7, 12, 4);
        this.clock(this.kind === "work" ? 246 : W - 12, this.kind === "work" ? 20 : 14);
    }
    clock(x: number, y: number) {
        const r = this.r,
            h = this.hour;
        r("#2b2f37", x - 5, y - 6, 11, 13);
        r("#2b2f37", x - 6, y - 5, 13, 11);
        r("#f7f8fb", x - 4, y - 5, 9, 11);
        r("#f7f8fb", x - 5, y - 4, 11, 9);
        const hand = (ang: number, len: number, c: string) => {
            for (let i = 0; i <= len; i++) r(c, x + Math.sin(ang) * i, y - Math.cos(ang) * i, 1, 1);
        };
        hand((h % 1) * 2 * Math.PI, 4, "#5a6270");
        hand(((h % 12) / 12) * 2 * Math.PI, 3, "#14161a");
        r("#e54d2e", x, y, 1, 1);
    }
    board(x: number, y: number, tasks: RoomTask[]) {
        const r = this.r,
            cols = { todo: "#f0b64a", doing: "#2e9bff", done: "#5fd08a", bad: "#ff7a66" };
        r("#5a3d27", x, y, 74, 38);
        r("#f7f5ec", x + 2, y + 2, 70, 34);
        for (const c of [0, 1, 2]) {
            r("#c9cdd6", x + 6 + c * 22, y + 5, 14, 1);
            if (c > 0) r("#e2e0d6", x + 2 + c * 22, y + 4, 1, 30);
        }
        const n = [0, 0, 0];
        tasks.slice(0, 18).forEach((t) => {
            const c = t === "todo" ? 0 : t === "done" ? 2 : 1,
                k = n[c]++;
            r(cols[t], x + 5 + c * 22 + (k % 2) * 8, y + 9 + Math.floor(k / 2) * 9, 7, 7);
            r("#0002", x + 6 + c * 22 + (k % 2) * 8, y + 12 + Math.floor(k / 2) * 9, 4, 1);
        });
    }

    plant(x: number, y: number, k: number, s = 0) {
        const r = this.r,
            p = this.t.pot,
            pd = mix(p, "#000000", 0.25),
            w = this.still ? 0 : Math.floor((this.f + s * 17) / 16) % 4 === 0 ? 1 : 0,
            A = "#2f7a4a",
            B = "#3f9c60",
            C = "#63bd7c";
        const pot = (w2: number, h: number) => {
            r("#0003", x - w2 / 2 - 1, y - 1, w2 + 3, 2);
            r(p, x - w2 / 2, y - h, w2, h);
            r(pd, x + w2 / 2 - 2, y - h, 2, h);
            r(mix(p, "#ffffff", 0.25), x - w2 / 2 - 1, y - h, w2 + 2, 2);
        };
        if (k === 0) {
            for (const [dx, dy, c] of <[number, number, string][]>[
                [-9, -22, A],
                [4, -24, A],
                [-4, -29, B],
                [-11, -15, B],
                [6, -16, B],
            ]) {
                r(c, x + dx + w * (dy < -20 ? 1 : 0), y + dy, 8, 6);
                r(C, x + dx + 2 + w * (dy < -20 ? 1 : 0), y + dy + 1, 4, 1);
                r(this.t.floor[0], x + dx + 5, y + dy + 3, 1, 2);
            }
            r(A, x - 1, y - 24, 2, 16);
            pot(10, 9);
        }
        if (k === 1) {
            for (const [dx, h] of [
                [-5, 18],
                [-2, 26],
                [1, 22],
                [4, 16],
            ]) {
                r(A, x + dx, y - 7 - h, 3, h);
                r("#d9d77a", x + dx, y - 7 - h, 1, h);
            }
            pot(12, 8);
        }
        if (k === 2) {
            r(B, x - 3, y - 26, 7, 20);
            r(C, x - 1, y - 25, 1, 18);
            r(B, x - 8, y - 19, 5, 3);
            r(B, x - 8, y - 23, 3, 6);
            r(B, x + 4, y - 15, 5, 3);
            r(B, x + 6, y - 20, 3, 6);
            r("#ff8fb8", x - 1, y - 28, 3, 2);
            pot(12, 7);
        }
        if (k === 3) {
            r("#7c5232", x - 1, y - 30, 2, 24);
            for (const [dx, dy, a, b, c] of <[number, number, number, number, string][]>[
                [-10, -42, 20, 12, A],
                [-7, -47, 14, 8, B],
                [-12, -36, 9, 7, B],
                [3, -35, 10, 7, B],
            ])
                r(c, x + dx + (dy < -40 ? w : 0), y + dy, a, b);
            for (const [dx, dy] of [
                [-6, -44],
                [1, -40],
                [5, -45],
                [-9, -35],
                [6, -33],
            ])
                r(C, x + dx, y + dy, 2, 1);
            pot(12, 9);
        }
        if (k === 4) {
            for (const [dx, dy] of [
                [-7, -17],
                [-3, -21],
                [2, -19],
                [6, -15],
            ]) {
                r(A, x + dx, y + dy, 1, -dy - 6);
                r(["#ff8fb8", "#ffe08a", "#f2f4fa", "#b79cf0"][Math.abs(dx) % 4], x + dx - 1 + w, y + dy - 2, 4, 4);
            }
            r(B, x - 6, y - 11, 13, 4);
            pot(12, 8);
        }
        if (k === 5) {
            for (const [dx, dy, h] of [
                [-9, -20, 8],
                [-6, -25, 9],
                [-1, -28, 10],
                [4, -25, 9],
                [7, -20, 8],
            ]) {
                r(B, x + dx + w, y + dy, 3, h);
                r(A, x + dx + (dx < 0 ? 2 : -1), y + dy + h - 2, 3, 5);
            }
            r(A, x - 1, y - 18, 3, 11);
            pot(11, 9);
        }
    }
    sofa(cx: number, y: number) {
        const r = this.r,
            [d, m, l] = this.t.sofa;
        r("#0004", cx - 30, y - 5, 60, 4);
        r(d, cx - 28, y - 26, 56, 13);
        r(mix(d, "#ffffff", 0.12), cx - 28, y - 26, 56, 1);
        r(m, cx - 24, y - 16, 48, 11);
        r(d, cx - 1, y - 16, 1, 11);
        r(l, cx - 32, y - 20, 7, 16);
        r(l, cx + 25, y - 20, 7, 16);
        r("#f0e2c0", cx + 14, y - 23, 9, 8);
        r("#d8c79e", cx + 14, y - 16, 9, 1);
    }
    rug(x: number, y: number, w: number, h: number) {
        const r = this.r,
            [a, b, c] = this.t.rug;
        r(a, x, y, w, h);
        r(b, x + 3, y + 3, w - 6, h - 6);
        r(c, x + 7, y + 6, w - 14, h - 12);
        for (let i = x + 12; i < x + w - 12; i += 12) {
            r(a, i, y + 4, 4, 1);
            r(a, i, y + h - 5, 4, 1);
        }
    }
    coffee(x: number, y: number) {
        const r = this.r,
            [t, f] = this.t.desk;
        r("#0003", x, y - 1, 54, 3);
        r(f, x, y - 20, 54, 20);
        r(mix(f, "#000000", 0.2), x + 18, y - 17, 1, 15);
        r(mix(f, "#000000", 0.2), x + 36, y - 17, 1, 15);
        r(t, x - 2, y - 24, 58, 5);
        r("#2b2f37", x + 6, y - 45, 20, 22);
        r("#4a505c", x + 8, y - 43, 16, 7);
        r("#ff7a66", x + 10, y - 41, 2, 2);
        r("#5fd08a", x + 14, y - 41, 2, 2);
        r("#1a1c21", x + 10, y - 34, 12, 9);
        r("#f2f4fa", x + 14, y - 29, 4, 4);
        if (this.f % 90 < 40) r("#ffffff66", x + 15 + (this.f % 6 < 3 ? 1 : 0), y - 33, 1, 3);
        r("#f2f4fa", x + 31, y - 28, 4, 4);
        r("#d6604d", x + 37, y - 28, 4, 4);
        r("#e0b15a", x + 44, y - 27, 9, 3);
        r("#c98f4a", x + 45, y - 29, 3, 2);
        r("#c98f4a", x + 49, y - 29, 3, 2);
        r(f, x + 30, y - 46, 24, 2);
        r("#8cc8ff", x + 32, y - 50, 3, 4);
        r("#f0b64a", x + 37, y - 50, 3, 4);
        r("#f2f4fa", x + 42, y - 50, 3, 4);
        r("#3f9c60", x + 48, y - 51, 4, 3);
        r("#3f9c60", x + 51, y - 48, 2, 6);
    }
    shelf(x: number, y: number) {
        const r = this.r,
            f = this.t.desk[1],
            n = makeRandom(this.seed + 3);
        r("#0003", x, y - 1, 34, 3);
        r(f, x, y - 58, 34, 58);
        r(mix(f, "#000000", 0.4), x + 2, y - 56, 30, 53);
        for (let k = 0; k < 4; k++) {
            const by = y - 44 + k * 14;
            r(f, x + 2, by, 30, 2);
            for (let a = x + 3; a < x + 28; ) {
                const w = 2 + Math.floor(n() * 2),
                    h = 6 + Math.floor(n() * 5);
                if (n() > 0.86) {
                    a += 3;
                    continue;
                }
                r(
                    ["#d6604d", "#2e6fd6", "#f0b64a", "#5fb98a", "#e9e4d6", "#8a63d2", "#1fa39a"][Math.floor(n() * 7)],
                    a,
                    by - h,
                    w,
                    h
                );
                a += w;
            }
        }
        r("#3f9c60", x + 24, y - 63, 8, 5);
        r("#63bd7c", x + 30, y - 60, 3, 9);
    }
    thing(x: number, y: number) {
        const r = this.r,
            f = this.f,
            k = this.extra;
        r("#0003", x - 1, y - 1, 24, 3);
        if (k === "aquarium") {
            r("#3b2a1d", x, y - 14, 22, 14);
            r("#7c5232", x + 1, y - 12, 9, 11);
            r("#7c5232", x + 12, y - 12, 9, 11);
            r("#1c5f8c", x, y - 34, 22, 20);
            r("#2f8fd0", x + 1, y - 32, 20, 16);
            r("#e0c98a", x + 1, y - 18, 20, 3);
            r("#3f9c60", x + 4, y - 26, 1, 8);
            r("#3f9c60", x + 6, y - 23, 1, 5);
            r("#ff8f5a", x + 3 + Math.abs(((f >> 2) % 26) - 13), y - 28, 4, 2);
            r("#ffe08a", x + 4 + Math.abs(((f >> 3) % 24) - 12), y - 22, 3, 2);
            r("#cfeaff", x + 17, y - 20 - (f % 11), 1, 1);
            r("#14161a", x, y - 36, 22, 3);
            this.lamps.push([x + 11, y - 24, 26, "#3fa8ff"]);
        }
        if (k === "arcade") {
            r("#33265e", x, y - 46, 22, 46);
            r("#ee6fae", x, y - 46, 2, 46);
            r("#35d0d6", x + 20, y - 46, 2, 46);
            r("#ffe08a", x + 4, y - 44, 14, 5);
            r("#0a0e1a", x + 4, y - 37, 14, 13);
            r("#5fd08a", x + 6 + ((f >> 1) % 9), y - 27, 3, 1);
            r("#ff7a66", x + 6 + ((f >> 3) % 8), y - 35, 3, 2);
            r("#fff", x + 11, y - 28 - (f % 7), 1, 1);
            r("#4a3a86", x + 2, y - 23, 18, 5);
            r("#ff4d3d", x + 6, y - 25, 2, 3);
            r("#ffe08a", x + 13, y - 22, 2, 1);
            this.lamps.push([x + 11, y - 30, 24, "#c66bff"]);
        }
        if (k === "vending") {
            r("#b8332c", x, y - 50, 22, 50);
            r("#d9473e", x, y - 50, 22, 3);
            r("#1b2636", x + 2, y - 45, 13, 32);
            for (let i = 0; i < 4; i++)
                for (let j = 0; j < 4; j++)
                    r(["#8cc8ff", "#ffe08a", "#5fd08a", "#ff8fb8"][(i + j) % 4], x + 3 + j * 3, y - 43 + i * 8, 2, 5);
            r("#f2f4fa", x + 17, y - 42, 3, 4);
            r("#14161a", x + 3, y - 10, 11, 5);
            this.lamps.push([x + 9, y - 28, 26, "#9fd0ff"]);
        }
        if (k === "turntable") {
            r(this.t.desk[1], x, y - 18, 24, 18);
            r(this.t.desk[0], x, y - 20, 24, 3);
            for (let i = 0; i < 9; i++)
                r(["#d6604d", "#2e6fd6", "#f0b64a", "#e9e4d6"][i % 4], x + 2 + i * 2, y - 13, 1, 11);
            r("#8a5a34", x + 2, y - 25, 17, 5);
            r("#14161a", x + 5, y - 27, 11, 2);
            r(f % 8 < 4 ? "#ff7a66" : "#ffb3a6", x + 9 + (f % 8 < 4 ? 0 : 1), y - 27, 2, 1);
            r("#cfd6e4", x + 16, y - 28, 1, 4);
            if (!this.still) {
                const s = f % 30;
                r("#ffffffbb", x + 14 + (s >> 3), y - 31 - (s >> 1), 1, 4);
                r("#ffffffbb", x + 12 + (s >> 3), y - 28 - (s >> 1), 2, 2);
            }
        }
    }
    lamp(x: number, y: number) {
        const r = this.r,
            on = this.sky.dark > 0.2;
        r("#0003", x - 5, y - 1, 11, 2);
        r("#2b2f37", x - 4, y - 2, 9, 2);
        r("#2b2f37", x, y - 42, 1, 40);
        r(on ? "#ffe9b0" : "#e9e2d0", x - 5, y - 52, 11, 11);
        r(on ? "#fff6d6" : "#f6f1e4", x - 3, y - 54, 7, 3);
        if (on) this.lamps.push([x, y - 40, 52, "#ffc873"]);
    }
    pendant(x: number, y: number) {
        const r = this.r,
            on = this.sky.dark > 0.2;
        r("#1c2029", x, 0, 1, y);
        r("#2b2f37", x - 5, y, 11, 3);
        r("#2b2f37", x - 7, y + 3, 15, 3);
        r(on ? "#fff0c0" : "#cfc9ba", x - 5, y + 6, 11, 1);
        if (on) this.lamps.push([x, y + 34, 44, "#ffc873"]);
    }

    meeting() {
        const r = this.r,
            [t, f] = this.t.desk,
            [d, m] = this.t.chair;
        for (const x of [92, 124, 156, 188]) {
            r(d, x - 6, 190, 13, 4);
            r(m, x - 5, 181, 11, 10);
        }
        r("#0003", 76, 226, 130, 4);
        r(t, 74, 196, 132, 20);
        r(f, 74, 216, 132, 5);
        r(f, 80, 221, 4, 7);
        r(f, 196, 221, 4, 7);
        r("#cfd6e4", 98, 201, 14, 8);
        r("#2b2f37", 99, 202, 12, 6);
        r("#f4f1e6", 124, 203, 9, 7);
        r("#f4f1e6", 129, 200, 9, 7);
        r("#2e9bff", 131, 202, 5, 1);
        r("#f2f4fa", 150, 202, 4, 4);
        r("#d6604d", 172, 203, 4, 4);
        r("#3f9c60", 184, 196, 6, 5);
        r(this.t.pot, 185, 201, 4, 4);
        for (const x of [92, 124, 156, 188]) {
            r("#0003", x - 7, 243, 15, 2);
            r(m, x - 6, 228, 13, 10);
            r(d, x - 7, 237, 15, 3);
            r(d, x - 1, 240, 2, 4);
        }
    }
    pingpong() {
        const r = this.r;
        r("#0003", 86, 238, 110, 4);
        r("#1e7a5a", 84, 200, 112, 28);
        r("#f2f4fa", 84, 200, 112, 1);
        r("#f2f4fa", 84, 227, 112, 1);
        r("#f2f4fa", 84, 213, 112, 1);
        r("#155c43", 84, 228, 112, 4);
        r("#2b2f37", 90, 232, 3, 8);
        r("#2b2f37", 187, 232, 3, 8);
        r("#e9edf5cc", 139, 194, 2, 34);
        r("#d6604d", 90, 206, 5, 5);
        r("#a9774a", 91, 211, 2, 3);
        r("#2e6fd6", 184, 217, 5, 5);
        r("#a9774a", 185, 222, 2, 3);
        r("#ffd57d", 120, 219, 2, 2);
    }
    chair(x: number, y: number) {
        const r = this.r,
            [d, m, l] = this.t.chair;
        r("#0004", x - 9, y, 18, 3);
        r("#14161a", x - 8, y, 3, 2);
        r("#14161a", x + 5, y, 3, 2);
        r("#14161a", x - 1, y + 1, 3, 2);
        r("#3a414d", x - 7, y - 1, 14, 1);
        r("#3a414d", x - 1, y - 4, 2, 4);
        r(d, x - 8, y - 6, 16, 3);
        r(m, x - 7, y - 15, 14, 9);
        r(l, x - 6, y - 14, 12, 2);
        r(d, x - 10, y - 9, 2, 4);
        r(d, x + 8, y - 9, 2, 4);
    }
    helper(x: number, y: number, i: number) {
        const r = this.r,
            up = (this.f + i * 3) % 8 < 4 ? 1 : 0;
        r("#0004", x - 4, y - 1, 9, 2);
        r("#8cc8ff", x - 4, y - 10 - up, 9, 8);
        r("#2e9bff", x - 4, y - 4 - up, 9, 2);
        r("#14161a", x - 2, y - 8 - up, 2, 2);
        r("#14161a", x + 2, y - 8 - up, 2, 2);
        r("#f07a3c", x, y - 13 - up, 1, 3);
        r("#ffd9bf", x - 1, y - 14 - up, 3, 1);
        r("#cfd6e4", x - 3, y - 2, 7, 1);
    }

    setHour(hour: number) {
        if (hour === this.sky.hour) {
            return;
        }
        this.hour = hour;
        this.sky = getSky(hour);
    }

    getShade(color: string): string {
        return mix(color, "#000000", 0.25);
    }

    windowPlant(x: number, y = this.FY) {
        const r = this.r;
        r(this.t.pot, x - 6, y - 6, 13, 9);
        r("#3f9c60", x - 7, y - 11, 6, 6);
        r("#2f7a4a", x - 1, y - 14, 5, 9);
        r("#63bd7c", x + 3, y - 9, 5, 4);
    }

    standingTable(x: number) {
        const r = this.r;
        const [top, front] = this.t.desk;
        r("#0003", x - 9, 125, 19, 3);
        r("#2b2f37", x - 1, 110, 3, 16);
        r("#2b2f37", x - 6, 125, 13, 2);
        r(top, x - 10, 106, 21, 4);
        r(front, x - 10, 110, 21, 2);
        r("#f2f4fa", x - 7, 102, 4, 4);
        r("#14161a", x + 1, 100, 7, 5);
        r("#8cc8ff", x + 2, 101, 5, 3);
    }

    lowTable(x: number, y: number) {
        const r = this.r;
        const [top, front] = this.t.desk;
        r("#0003", x + 1, y, 18, 3);
        r(top, x, y - 12, 20, 7);
        r(front, x, y - 5, 20, 3);
        r(front, x + 3, y - 2, 2, 4);
        r(front, x + 15, y - 2, 2, 4);
        r("#f2f4fa", x + 4, y - 14, 4, 4);
        r("#8a63d2", x + 11, y - 13, 6, 3);
    }

    // variety is a number of the desk's owner, which chooses its monitor and its legs
    desk(x: number, y: number, variety: number) {
        const r = this.r;
        const [t, f] = this.t.desk;
        const white = variety % 3 === 0;
        const legs = (variety >>> 3) % 3;
        r("#0004", x - 26, y - 19, 54, 4);
        r(t, x - 27, y - 33, 54, 12);
        r(mix(t, "#ffffff", 0.2), x - 27, y - 33, 54, 1);
        r(f, x - 27, y - 21, 54, 3);
        if (legs === 0) r(f, x - 27, y - 18, 54, 3);
        if (legs === 1) {
            r(f, x - 26, y - 18, 3, 5);
            r(f, x + 23, y - 18, 3, 5);
        }
        if (legs === 2) {
            r(f, x + 12, y - 18, 14, 6);
            r("#f0b64a", x + 18, y - 16, 3, 1);
            r(f, x - 26, y - 18, 3, 5);
        }
        const c = white ? "#d9dee8" : "#11141a";
        r(c, x - 20, y - 60, 40, 26);
        if (white) r("#c3cad8", x - 20, y - 36, 40, 2);
        r(c, x - 4, y - 34, 8, 3);
        r(white ? "#b9c1d0" : "#2b2f37", x - 7, y - 32, 14, 2);
        r(white ? "#f2f4fa" : "#23272f", x - 10, y - 26, 20, 3);
        r("#0002", x - 9, y - 25, 18, 1);
        if (variety % 5 < 2) {
            r("#ffe08a", x + 15, y - 62, 4, 4);
            if (variety % 2) r("#ff8fb8", x - 19, y - 62, 4, 4);
        }
    }
}

// Small things on the desks, up to 7 px wide. y is where they touch the table.
export const DeskThings: Record<string, (r: Rect, x: number, y: number, c: string, room: RoomPainter) => void> = {
    mug: (r, x, y, c) => {
        r(c, x + 1, y - 5, 5, 5);
        r("#ffffff55", x + 1, y - 5, 5, 1);
        r(c, x + 6, y - 4, 1, 2);
    },
    books: (r, x, y) => {
        r("#2e6fd6", x, y - 2, 7, 2);
        r("#e0a93c", x + 1, y - 4, 6, 2);
        r("#d6604d", x, y - 6, 6, 2);
    },
    photo: (r, x, y) => {
        r("#a9774a", x, y - 8, 7, 8);
        r("#bfe4fb", x + 1, y - 7, 5, 6);
        r("#3faa6b", x + 1, y - 3, 5, 2);
        r("#f0c39a", x + 3, y - 5, 2, 2);
    },
    lamp: (r, x, y, c, room) => {
        const on = room.sky.dark > 0.2;
        r("#2b2f37", x, y - 1, 6, 1);
        r("#2b2f37", x + 2, y - 11, 1, 10);
        r("#d6604d", x + 1, y - 13, 6, 3);
        if (on) {
            r("#fff0c0", x + 2, y - 10, 5, 1);
            room.lamps.push([x + 4, y - 4, 15, "#ffc873"]);
        }
    },
    cactus: (r, x, y, c) => {
        r("#3f9c60", x + 2, y - 9, 3, 6);
        r("#3f9c60", x, y - 7, 2, 2);
        r("#ff8fb8", x + 3, y - 10, 1, 1);
        r(c, x + 1, y - 3, 5, 3);
    },
    succulent: (r, x, y, c) => {
        r("#63bd7c", x, y - 6, 7, 2);
        r("#3f9c60", x + 1, y - 8, 5, 3);
        r(c, x + 1, y - 4, 5, 4);
    },
    vine: (r, x, y, c) => {
        r(c, x + 1, y - 5, 5, 5);
        r("#3f9c60", x, y - 8, 7, 3);
        r("#63bd7c", x, y - 5, 2, 7);
        r("#3f9c60", x + 5, y - 5, 2, 4);
    },
    bottle: (r, x, y) => {
        r("#8cc8ff", x + 2, y - 8, 4, 8);
        r("#2e6fd6", x + 2, y - 4, 4, 2);
        r("#f2f4fa", x + 3, y - 10, 2, 2);
    },
    duck: (r, x, y) => {
        r("#ffd43d", x, y - 4, 6, 4);
        r("#ffd43d", x + 3, y - 7, 4, 4);
        r("#14161a", x + 5, y - 6, 1, 1);
        r("#f07a3c", x + 6, y - 5, 1, 1);
    },
    robot: (r, x, y) => {
        r("#8fa0bd", x + 1, y - 9, 5, 4);
        r("#ff4d3d", x + 2, y - 8, 1, 1);
        r("#ff4d3d", x + 4, y - 8, 1, 1);
        r("#5b6b88", x + 2, y - 5, 3, 3);
        r("#8fa0bd", x + 1, y - 2, 2, 2);
        r("#8fa0bd", x + 4, y - 2, 2, 2);
    },
    trophy: (r, x, y) => {
        r("#f0c04a", x + 1, y - 9, 5, 4);
        r("#f0c04a", x, y - 8, 7, 1);
        r("#d8a432", x + 3, y - 5, 1, 3);
        r("#5a3d27", x + 1, y - 2, 5, 2);
    },
    cube: (r, x, y) => {
        r("#14161a", x, y - 6, 6, 6);
        for (let i = 0; i < 4; i++)
            r(["#ff4d3d", "#ffe08a", "#2e9bff", "#5fd08a"][i], x + 1 + (i % 2) * 2, y - 5 + (i >> 1) * 2, 2, 2);
    },
};
