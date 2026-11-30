// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

export type GitGroupKey = "conflicts" | "staged" | "changes" | "untracked";

export type GitChangeEntry = {
    key: string;
    path: string;
    origPath?: string;
    // single-letter badge shown next to the file: M, A, D, R, C, U (untracked) or ! (conflict)
    badge: string;
    staged: boolean;
};

export type GitGroup = {
    key: GitGroupKey;
    label: string;
    entries: GitChangeEntry[];
};

const GroupLabels: Record<GitGroupKey, string> = {
    conflicts: "Merge Conflicts",
    staged: "Staged Changes",
    changes: "Changes",
    untracked: "Untracked",
};

function codeToBadge(code: string): string {
    switch (code) {
        case "A":
            return "A";
        case "D":
            return "D";
        case "R":
            return "R";
        case "C":
            return "C";
        case "T":
        case "M":
            return "M";
        default:
            return code;
    }
}

function isChanged(code: string): boolean {
    return code != null && code !== "." && code !== "?" && code !== "!";
}

export function groupGitFiles(files: GitFileStatus[]): GitGroup[] {
    const groups: Record<GitGroupKey, GitChangeEntry[]> = { conflicts: [], staged: [], changes: [], untracked: [] };
    for (const file of files ?? []) {
        if (file.conflict) {
            groups.conflicts.push({ key: `c:${file.path}`, path: file.path, badge: "!", staged: false });
            continue;
        }
        if (file.worktree === "?") {
            groups.untracked.push({ key: `u:${file.path}`, path: file.path, badge: "U", staged: false });
            continue;
        }
        if (isChanged(file.index)) {
            groups.staged.push({
                key: `s:${file.path}`,
                path: file.path,
                origPath: file.origpath,
                badge: codeToBadge(file.index),
                staged: true,
            });
        }
        if (isChanged(file.worktree)) {
            groups.changes.push({
                key: `w:${file.path}`,
                path: file.path,
                badge: codeToBadge(file.worktree),
                staged: false,
            });
        }
    }
    const order: GitGroupKey[] = ["conflicts", "staged", "changes", "untracked"];
    return order
        .filter((key) => groups[key].length > 0)
        .map((key) => ({
            key,
            label: GroupLabels[key],
            entries: groups[key].sort((a, b) => a.path.localeCompare(b.path)),
        }));
}

// Maps each changed path (and every ancestor directory) to the badge the explorer tree should show.
export function makeGitDecorations(root: string, files: GitFileStatus[]): Map<string, string> {
    const decorations = new Map<string, string>();
    const base = root.endsWith("/") ? root.slice(0, -1) : root;
    for (const file of files ?? []) {
        let badge: string;
        if (file.conflict) {
            badge = "!";
        } else if (file.worktree === "?") {
            badge = "U";
        } else if (isChanged(file.worktree)) {
            badge = codeToBadge(file.worktree);
        } else {
            badge = codeToBadge(file.index);
        }
        const relPath = file.path.endsWith("/") ? file.path.slice(0, -1) : file.path;
        decorations.set(`${base}/${relPath}`, badge);
        const parts = relPath.split("/");
        for (let i = parts.length - 1; i > 0; i--) {
            const dir = `${base}/${parts.slice(0, i).join("/")}`;
            if (!decorations.has(dir)) {
                decorations.set(dir, "•");
            }
        }
    }
    return decorations;
}

export function gitBadgeColor(badge: string): string {
    switch (badge) {
        case "A":
        case "U":
            return "text-success";
        case "D":
        case "!":
            return "text-error";
        case "M":
        case "R":
        case "C":
        case "•":
            return "text-warning";
        default:
            return "text-muted";
    }
}

export function splitPath(path: string): { name: string; dir: string } {
    const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
    const idx = trimmed.lastIndexOf("/");
    if (idx < 0) {
        return { name: trimmed, dir: "" };
    }
    return { name: trimmed.substring(idx + 1), dir: trimmed.substring(0, idx) };
}

export type GitFileTouch = {
    mtime: number;
    touchedAt: number;
};

export const GitTouchedWindowMs = 20000;

// Tracks which changed files were written since the previous status poll. The first poll only records
// mtimes (nothing is "touched" yet); afterwards a file counts as touched when it newly shows up or its
// mtime moves. touchedAt uses the local clock, so remote clock skew doesn't matter.
export function updateGitTouches(
    prev: Record<string, GitFileTouch>,
    files: GitFileStatus[],
    now: number,
    isFirstPoll: boolean
): Record<string, GitFileTouch> {
    const next: Record<string, GitFileTouch> = {};
    for (const file of files ?? []) {
        const mtime = file.mtime ?? 0;
        const old = prev?.[file.path];
        let touchedAt = old?.touchedAt ?? 0;
        if (!isFirstPoll && (old == null || old.mtime !== mtime)) {
            touchedAt = now;
        }
        next[file.path] = { mtime, touchedAt };
    }
    return next;
}

export function isGitTouchRecent(touch: GitFileTouch, now: number): boolean {
    return touch != null && touch.touchedAt > 0 && now - touch.touchedAt < GitTouchedWindowMs;
}

// Local branches first (current on top), then remote branches that have no local branch of the same name,
// since switching to "origin/x" creates or reuses the local "x" anyway.
export function filterGitBranches(branches: GitBranchInfo[], filter: string): GitBranchInfo[] {
    const query = (filter ?? "").trim().toLowerCase();
    const locals = new Set((branches ?? []).filter((b) => !b.remote).map((b) => b.name));
    const rtn = (branches ?? []).filter((b) => {
        if (b.remote) {
            const short = b.name.replace(/^[^/]+\//, "");
            if (locals.has(short) || b.name.endsWith("/HEAD")) {
                return false;
            }
        }
        return query === "" || b.name.toLowerCase().includes(query);
    });
    rtn.sort((a, b) => {
        if (a.current !== b.current) {
            return a.current ? -1 : 1;
        }
        if (!!a.remote !== !!b.remote) {
            return a.remote ? 1 : -1;
        }
        return (b.committs ?? 0) - (a.committs ?? 0);
    });
    return rtn;
}

export function isValidNewBranchName(name: string): boolean {
    const trimmed = (name ?? "").trim();
    if (trimmed === "" || trimmed.startsWith("-") || trimmed.startsWith("/") || trimmed.endsWith("/")) {
        return false;
    }
    if (trimmed.endsWith(".lock") || trimmed.endsWith(".") || trimmed.includes("..") || trimmed.includes("@{")) {
        return false;
    }
    return !/[\s~^:?*[\\\x00-\x1f]/.test(trimmed);
}
