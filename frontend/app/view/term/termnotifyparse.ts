// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export type TermNotification = {
    title?: string;
    body: string;
};

// OSC 9 is shared with ConEmu, which uses numeric subcommands ("4;1;50" is a progress bar), so those are not notifications.
export function parseOsc9(data: string): TermNotification {
    if (data == null || data.trim() === "" || /^\d+(;|$)/.test(data)) {
        return null;
    }
    return { body: data.trim() };
}

// OSC 777 (urxvt/Ghostty/WezTerm): "notify;<title>;<body>"
export function parseOsc777(data: string): TermNotification {
    if (data == null) {
        return null;
    }
    const parts = data.split(";");
    if (parts[0] !== "notify" || parts.length < 2) {
        return null;
    }
    const title = parts[1]?.trim();
    const body = parts.slice(2).join(";").trim();
    if (!title && !body) {
        return null;
    }
    return body ? { title, body } : { body: title };
}

// OSC 99 (kitty): "<metadata>;<payload>". Only plain-text payloads are supported;
// "p=title" chunks become the title and everything else the body.
export function parseOsc99(data: string): TermNotification {
    if (data == null) {
        return null;
    }
    const sepIdx = data.indexOf(";");
    if (sepIdx < 0) {
        return null;
    }
    const metadata = data.substring(0, sepIdx);
    const payload = data.substring(sepIdx + 1).trim();
    if (!payload || metadata.includes("e=1")) {
        return null;
    }
    if (metadata.split(":").includes("p=title")) {
        return { title: payload, body: "" };
    }
    return { body: payload };
}
