// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export function formatCommitAge(ts: number, nowMs: number = Date.now()): string {
    if (!ts) {
        return "";
    }
    const secs = Math.max(0, nowMs / 1000 - ts);
    if (secs < 60) {
        return "just now";
    }
    const units: [number, string][] = [
        [365 * 86400, "year"],
        [30 * 86400, "month"],
        [7 * 86400, "week"],
        [86400, "day"],
        [3600, "hour"],
        [60, "minute"],
    ];
    for (const [size, name] of units) {
        if (secs >= size) {
            const n = Math.floor(secs / size);
            return `${n} ${name}${n === 1 ? "" : "s"} ago`;
        }
    }
    return "just now";
}

export function getBlameCommitForLine(blame: GitBlameRtnData, lineNumber: number): GitCommitInfo {
    if (blame == null || lineNumber < 1 || lineNumber > (blame.linecommits?.length ?? 0)) {
        return null;
    }
    const idx = blame.linecommits[lineNumber - 1];
    if (idx == null || idx < 0) {
        return null;
    }
    return blame.commits?.[idx] ?? null;
}

export function formatBlameLine(commit: GitCommitInfo, nowMs: number = Date.now()): string {
    if (commit == null) {
        return "You • Uncommitted changes";
    }
    const age = formatCommitAge(commit.ts, nowMs);
    return `${commit.author}${age ? `, ${age}` : ""} • ${commit.subject}`;
}

export function formatHistoryMenuLabel(commit: GitCommitInfo, nowMs: number = Date.now()): string {
    const subject = commit.subject.length > 60 ? commit.subject.slice(0, 57) + "…" : commit.subject;
    const age = formatCommitAge(commit.ts, nowMs);
    return `${commit.hash.slice(0, 7)}  ${subject}  (${commit.author}${age ? `, ${age}` : ""})`;
}
