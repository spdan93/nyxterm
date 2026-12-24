// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { isBlank } from "@/util/util";
import type { ScenePose } from "./officescene";

export type ScreenKind = "code" | "dash" | "web";
type SmallRect = (color: string, x: number, y: number, w: number, h: number) => void;

const SmallWidth = 36;
const SmallHeight = 22;
export const MonitorWidth = 640;
export const MonitorHeight = 380;
const MonoFont = "25px 'JetBrains Mono', monospace";
const CodeColors = ["#c792ea", "#82aaff", "#ffcb6b"];

export function getScreenKind(role: string): ScreenKind {
    if (["builder", "developer", "thirddev"].includes(role)) {
        return "code";
    }
    return ["manager", "cto", "cpo", "cmo", "coo"].includes(role) ? "dash" : "web";
}

function isMatrixTime(frame: number): boolean {
    return frame % 200 >= 150;
}

function isPageTime(frame: number): boolean {
    return frame % 160 >= 65;
}

// The 36 x 22 pixels on a desk.
export function drawSmallScreen(
    r: SmallRect,
    x: number,
    y: number,
    kind: ScreenKind,
    pose: ScenePose,
    frame: number,
    color: string
) {
    const W = SmallWidth;
    const H = SmallHeight;
    const t = frame;
    if (pose == null || pose === "resting" || pose === "board") {
        r("#1b2029", x, y, W, H);
        return;
    }
    if (pose === "halted") {
        r("#1b2029", x, y, W, H);
        r("#ff7a66", x + 14, y + 7, 3, 8);
        r("#ff7a66", x + 19, y + 7, 3, 8);
        return;
    }
    if (pose === "needsyou") {
        r("#f0b64a", x, y, W, H);
        r("#2b1e00", x + 16, y + 4, 4, 9);
        r("#2b1e00", x + 16, y + 15, 4, 3);
        return;
    }
    if (pose === "queued") {
        r("#1c2a3d", x, y, W, H);
        for (let i = 0; i < 3; i++) {
            r("#8cc8ff", x + 11 + i * 6, y + 9, 3, 3);
        }
        return;
    }
    if (kind === "code" && isMatrixTime(t)) {
        r("#020a05", x, y, W, H);
        for (let i = 0; i < 12; i++) {
            const h = (t * (1 + ((i * 5) % 3)) + i * 11) % 34;
            for (let k = 0; k < 8; k++) {
                const py = h - k * 2;
                if (py >= 0 && py < H) {
                    r(k === 0 ? "#d9ffe6" : k < 3 ? "#5cf08c" : "#1f8a47", x + i * 3, y + py, 2, 1);
                }
            }
        }
        return;
    }
    if (kind === "code") {
        r("#12151c", x, y, W, H);
        r("#0c0e13", x, y, 4, H);
        const s = t >> 2;
        for (let i = 0; i < 7; i++) {
            const n = ((i + s) * 7919) % 97,
                py = y + 1 + i * 3,
                d = n % 7;
            if (d === 1) r("#1f5a37", x + 4, py - 1, W - 4, 3);
            if (d === 3) r("#6b2a2a", x + 4, py - 1, W - 4, 3);
            const ind = 6 + (n % 3) * 3;
            r(["#c792ea", "#82aaff", "#c792ea"][n % 3], x + ind, py, 4, 1);
            r("#d7dce6", x + ind + 5, py, 3 + (n % 6), 1);
            r("#c3e88d", x + ind + 10 + (n % 6), py, 3 + (n % 5), 1);
        }
        return;
    }
    if (kind === "dash") {
        r("#10182a", x, y, W, H);
        r("#35d0d6", x + 2, y + 2, 9, 3);
        r("#f0b64a", x + 13, y + 2, 9, 3);
        r("#5fd08a", x + 24, y + 2, 9, 3);
        for (let i = 0; i < 6; i++) {
            const h = 4 + ((i * 5 + (t >> 3) * (i + 2)) % 10);
            r("#2e9bff", x + 2 + i * 3, y + H - 2 - h, 2, h);
        }
        let p = 0;
        for (let i = 0; i < 13; i++) {
            p = 9 - i * 0.5 + Math.sin(i + (t >> 3)) * 2;
            r("#5fd08a", x + 21 + i, y + 8 + p, 1, 2);
        }
        return;
    }
    if (isPageTime(t)) {
        r("#dfe3ea", x, y, W, 4);
        r("#ff5f57", x + 1, y + 1, 2, 2);
        r("#febc2e", x + 4, y + 1, 2, 2);
        r("#28c840", x + 7, y + 1, 2, 2);
        r("#fff", x + 11, y + 1, 22, 2);
        r("#fbfbfd", x, y + 4, W, H - 4);
        const c = color === "#2d3340" ? "#2e6fd6" : color;
        const s = (t >> 5) % 3;
        if (s === 0) {
            r(c, x + 2, y + 6, 32, 6);
            for (let i = 0; i < 3; i++) r("#cfd5df", x + 2 + i * 11, y + 14, 10, 6);
        }
        if (s === 1) {
            r(c, x + 2, y + 6, 8, 14);
            for (let i = 0; i < 4; i++) r("#b9c1ce", x + 13, y + 6 + i * 4, 20 - i * 3, 2);
        }
        if (s === 2) {
            r("#cfd5df", x + 2, y + 6, 15, 14);
            r("#8a93a5", x + 20, y + 7, 13, 2);
            r("#b9c1ce", x + 20, y + 11, 10, 1);
            r(c, x + 20, y + 15, 9, 4);
        }
        return;
    }
    r("#2e9bff", x, y, W, H);
    for (let i = 0; i < 5; i++) r("#bfe0ff", x + 3, y + 3 + i * 4, 8 + ((i * 7 + (t >> 4)) % 4) * 6, 1);
    if (t % 8 < 4) r("#fff", x + 3, y + 19, 2, 2);
}

export type MonitorInfo = {
    kind: ScreenKind;
    pose: ScenePose;
    title: string;
    color: string;
    // what this agent really has on hand; nothing on the monitor is made up
    figures: [string, string][];
    lines: string[];
};

const PoseTexts: Partial<Record<ScenePose, [string, string, string]>> = {
    halted: ["#120d0d", "#ff9a8a", "Stopped. Nothing was lost."],
    needsyou: ["#f0b64a", "#2b1e00", "Waiting for you"],
    queued: ["#162233", "#a9cdf5", "Waiting for a free place"],
    board: ["#14181f", "#7d8696", "At the board"],
    resting: ["#14181f", "#7d8696", "In the lounge"],
};

// The enlarged monitor of the selected agent.
export function drawMonitor(canvas: HTMLCanvasElement, info: MonitorInfo, frame: number) {
    const c = canvas.getContext("2d");
    const W = MonitorWidth;
    const H = MonitorHeight;
    const r = (color: string, x: number, y: number, w: number, h: number, radius = 0) => {
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(x, y, w, h, radius);
        c.fill();
    };
    const text = (value: string, x: number, y: number, color: string, font: string, maxWidth = W - x - 16) => {
        c.fillStyle = color;
        c.font = font;
        let shown = value;
        while (shown.length > 1 && c.measureText(shown).width > maxWidth) {
            shown = shown.slice(0, -2).trimEnd() + "…";
        }
        c.fillText(shown, x, y);
    };
    // drawn large because the panel shows the monitor at less than half its size
    const ui = (size: number, weight = 500) => `${weight} ${Math.round(size * 1.3)}px Inter, sans-serif`;
    c.textBaseline = "middle";
    const poseText = PoseTexts[info.pose];
    if (poseText != null) {
        const [background, color, message] = poseText;
        r(background, 0, 0, W, H);
        c.textAlign = "center";
        text(t(message), W / 2, H / 2, color, ui(26, 600), W);
        c.textAlign = "left";
        return;
    }
    if (info.kind === "code" && isMatrixTime(frame)) {
        r("#020a05", 0, 0, W, H);
        for (let i = 0; i < 32; i++) {
            const h = ((frame * (1 + ((i * 5) % 3)) + i * 11) % 38) * 16;
            for (let k = 0; k < 15; k++) {
                const char = String.fromCharCode(0x30a0 + ((i * 31 + k * 17 + (frame >> 2)) % 90));
                const color = k === 0 ? "#e6fff0" : k < 4 ? "#5cf08c" : k < 9 ? "#2aa85a" : "#14572f";
                text(char, i * 20, h - k * 22, color, MonoFont);
            }
        }
        return;
    }
    if (info.kind === "code") {
        r("#12151c", 0, 0, W, H);
        r("#1b1f28", 0, 0, W, 38);
        text(info.title, 18, 20, "#f2f4fa", ui(18));
        const last = Math.floor(frame / 5);
        const first = Math.max(0, last - 10);
        for (let i = first; i <= last; i++) {
            const seed = (i * 7919) % 97;
            const y = 58 + (i - first) * 29;
            if (seed % 7 === 1 || seed % 7 === 3) {
                r(seed % 7 === 1 ? "#15402a" : "#4a1f22", 50, y - 14, W, 29);
            }
            text(String((i % 90) + 12), 10, y, "#5a6270", MonoFont);
            const grow = i === last ? ((frame % 5) + 1) / 5 : 1;
            let x = 78 + (seed % 3) * 32;
            [3, 5 + (seed % 7), 4 + (seed % 5)].forEach((len, k) => {
                r([CodeColors[seed % 3], "#d7dce6", "#c3e88d"][k], x, y - 5, len * 14 * grow, 10, 4);
                x += len * 14 + 14;
            });
        }
        return;
    }
    if (info.kind === "dash") {
        r("#10182a", 0, 0, W, H);
        text(info.title, 24, 34, "#f2f4fa", ui(25, 600));
        info.figures.slice(0, 6).forEach(([label, value], i) => {
            const x = 24 + (i % 3) * 200;
            const y = 66 + Math.floor(i / 3) * 104;
            r("#1a2540", x, y, 188, 92, 10);
            text(label, x + 14, y + 26, "#9fb0cf", ui(17), 164);
            text(value, x + 14, y + 62, "#fff", ui(23, 700), 168);
        });
        info.lines.slice(0, 3).forEach((line, i) => text(line, 24, 296 + i * 30, "#bfd0ee", ui(19)));
        return;
    }
    const lines = info.lines.length > 0 ? info.lines : [info.title];
    if (isPageTime(frame)) {
        r("#dfe3ea", 0, 0, W, 46);
        ["#ff5f57", "#febc2e", "#28c840"].forEach((color, i) => r(color, 16 + i * 24, 15, 15, 15, 8));
        r("#fff", 110, 9, 420, 28, 8);
        text(info.title, 126, 24, "#4a505c", ui(17), 390);
        r("#fbfbfd", 0, 46, W, H);
        r(info.color === "#2d3340" ? "#2e6fd6" : info.color, 24, 66, 592, 64, 10);
        text(lines[0], 48, 98, "#fff", ui(22, 700), 540);
        lines.slice(1, 5).forEach((line, i) => {
            r("#eceff5", 24, 146 + i * 54, 592, 44, 8);
            text(line, 42, 168 + i * 54, "#4a505c", ui(18), 556);
        });
        return;
    }
    r("#1467b8", 0, 0, W, H);
    r("#0f5599", 0, 0, W, 40);
    text(info.title, 18, 21, "#fff", ui(19, 600));
    const count = Math.min(lines.length, 6, 1 + (Math.floor(frame / 8) % 9));
    lines.slice(0, count).forEach((line, i) => {
        if (!isBlank(line)) {
            text(line, 24, 78 + i * 46, "#e6f2ff", MonoFont);
        }
    });
    if (frame % 8 < 4) {
        r("#fff", 24, 346, 12, 24);
    }
}
