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
