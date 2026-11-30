// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// xterm draws every cell on its own, so a font's ligatures never kick in. Joining these character
// sequences makes the renderer draw them as one run, which lets the font (JetBrains Mono by default)
// substitute its ligature glyph. Sequences the font has no ligature for render exactly as before.
const LigatureSequences = [
    "<!--",
    "<==>",
    "===",
    "!==",
    "<=>",
    "=>>",
    "->>",
    "<<-",
    "<<=",
    ">>=",
    "::=",
    "...",
    "&&&",
    "|||",
    "/**",
    "==",
    "!=",
    "<=",
    ">=",
    "=>",
    "->",
    "<-",
    "&&",
    "||",
    "::",
    ":=",
    "++",
    "//",
    "/*",
    "*/",
    "|>",
    "<|",
    "??",
    "?.",
    "</",
    "/>",
    "<>",
    "..",
];

function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

const LigatureRe = new RegExp(
    [...LigatureSequences]
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp)
        .join("|"),
    "g"
);

export function findLigatureRanges(text: string): [number, number][] {
    const ranges: [number, number][] = [];
    if (!text) {
        return ranges;
    }
    LigatureRe.lastIndex = 0;
    let m: RegExpExecArray;
    while ((m = LigatureRe.exec(text)) != null) {
        ranges.push([m.index, m.index + m[0].length]);
    }
    return ranges;
}
