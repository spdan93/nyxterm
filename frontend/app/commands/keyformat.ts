// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export type ShortcutPlatform = "mac" | "windows" | "linux";

const MacModSymbols: Record<string, string> = {
    Cmd: "⌘",
    Ctrl: "⌃",
    Shift: "⇧",
    Option: "⌥",
    Alt: "⌥",
};

// keyutil maps "Cmd" to ⌘ on macOS and to Alt on Windows/Linux, and "Option" to the Windows/Super key there.
const PcModNames: Record<string, string> = {
    Cmd: "Alt",
    Ctrl: "Ctrl",
    Shift: "Shift",
    Option: "Win",
    Alt: "Alt",
};

const KeyNames: Record<string, string> = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Escape: "Esc",
    PageUp: "PgUp",
    PageDown: "PgDn",
};

function formatKeyName(key: string): string {
    const digitMatch = key.match(/^c\{(?:Digit|Numpad)(\d)\}$/);
    if (digitMatch) {
        return digitMatch[1];
    }
    if (KeyNames[key]) {
        return KeyNames[key];
    }
    return key.length === 1 ? key.toUpperCase() : key;
}

// Formats a keyutil descriptor such as "Cmd:Shift:p" for display, e.g. "⌘⇧P" on macOS or "Alt+Shift+P" elsewhere.
export function formatKeyDesc(desc: string, platform: ShortcutPlatform): string {
    if (desc == null || desc === "") {
        return "";
    }
    const parts = desc.split(":");
    const key = parts[parts.length - 1];
    const mods = parts.slice(0, -1);
    if (platform === "mac") {
        const order = ["Ctrl", "Option", "Alt", "Shift", "Cmd"];
        const sorted = [...mods].sort((a, b) => order.indexOf(a) - order.indexOf(b));
        return sorted.map((m) => MacModSymbols[m] ?? m).join("") + formatKeyName(key);
    }
    const order = ["Ctrl", "Option", "Cmd", "Alt", "Shift"];
    const sorted = [...mods].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return [...sorted.map((m) => PcModNames[m] ?? m), formatKeyName(key)].join("+");
}

export type PaletteCandidate = {
    label: string;
    detail?: string;
};

// Subsequence match scored like most "quick open" pickers: consecutive characters, word starts and
// matches early in the label score higher. Returns -1 when the query does not match.
export function scoreMatch(query: string, candidate: PaletteCandidate): number {
    const q = query.trim().toLowerCase();
    if (q === "") {
        return 0;
    }
    const labelScore = scoreText(q, candidate.label);
    if (labelScore >= 0) {
        return labelScore + 1000;
    }
    if (candidate.detail) {
        return scoreText(q, candidate.detail);
    }
    return -1;
}

function scoreText(q: string, text: string): number {
    const t = (text ?? "").toLowerCase();
    if (t === "") {
        return -1;
    }
    const idx = t.indexOf(q);
    if (idx >= 0) {
        const atWordStart = idx === 0 || /[\s/._\-]/.test(t[idx - 1]);
        return 500 - idx + (atWordStart ? 200 : 0) - t.length * 0.1;
    }
    let score = 0;
    let ti = 0;
    let prevMatch = -2;
    for (const ch of q) {
        const found = t.indexOf(ch, ti);
        if (found < 0) {
            return -1;
        }
        if (found === prevMatch + 1) {
            score += 5;
        }
        if (found === 0 || /[\s/._\-]/.test(t[found - 1])) {
            score += 3;
        }
        score -= (found - ti) * 0.1;
        prevMatch = found;
        ti = found + 1;
    }
    return score - t.length * 0.05;
}
