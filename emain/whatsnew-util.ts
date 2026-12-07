// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { isNewerVersion } from "./releasecheck-util";

const SectionHeaderRe = /^## \[([^\]]+)\](?:\s*-\s*(\S+))?\s*$/;

export function parseChangelog(text: string): WhatsNewEntry[] {
    const entries: WhatsNewEntry[] = [];
    if (text == null) {
        return entries;
    }
    let cur: WhatsNewEntry = null;
    let lines: string[] = [];
    const flush = () => {
        if (cur == null) {
            return;
        }
        cur.body = lines.join("\n").trim();
        entries.push(cur);
    };
    for (const line of text.split(/\r?\n/)) {
        const m = line.match(SectionHeaderRe);
        if (m == null) {
            lines.push(line);
            continue;
        }
        flush();
        cur = { version: m[1].replace(/^v/, ""), date: m[2] ?? "", body: "" };
        lines = [];
    }
    flush();
    return entries;
}

// Every version after the last one the user saw, up to the running one, so skipped releases are shown too.
// With no record (fresh install, or a build from before this feature) only the running version is shown.
export function getEntriesSince(entries: WhatsNewEntry[], lastSeen: string, current: string): WhatsNewEntry[] {
    if (lastSeen != null && !isNewerVersion(current, lastSeen)) {
        return [];
    }
    return entries.filter((e) => {
        if (e.body == "") {
            return false;
        }
        if (e.version != current.replace(/^v/, "") && isNewerVersion(e.version, current)) {
            return false;
        }
        if (lastSeen == null) {
            return e.version == current.replace(/^v/, "");
        }
        return isNewerVersion(e.version, lastSeen);
    });
}
