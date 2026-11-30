// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import type { TreeNodeData } from "@/app/treeview/treeview";
import { isBlank } from "@/util/util";

const HiddenEntryNames = new Set([".git"]);

export function joinPath(dir: string, name: string): string {
    if (dir.endsWith("/")) {
        return dir + name;
    }
    return dir + "/" + name;
}

export function baseName(path: string): string {
    if (isBlank(path)) {
        return "";
    }
    const trimmed = path.length > 1 ? path.replace(/\/+$/, "") : path;
    const idx = trimmed.lastIndexOf("/");
    if (idx < 0) {
        return trimmed;
    }
    return trimmed.substring(idx + 1) || trimmed;
}

export function compareEntries(a: TreeNodeData, b: TreeNodeData): number {
    if (a.isDirectory !== b.isDirectory) {
        return a.isDirectory ? -1 : 1;
    }
    return (a.label ?? "").localeCompare(b.label ?? "", undefined, { numeric: true, sensitivity: "base" });
}

export function fileInfoToNode(dirPath: string, finfo: FileInfo): TreeNodeData {
    const path = isBlank(finfo.path) ? joinPath(dirPath, finfo.name) : finfo.path;
    return {
        id: path,
        parentId: dirPath,
        path: path,
        label: finfo.name ?? baseName(path),
        isDirectory: !!finfo.isdir,
        mimeType: finfo.mimetype,
        isReadonly: finfo.readonly,
        notfound: finfo.notfound,
        staterror: finfo.staterror,
    };
}

export function entriesToNodes(dirPath: string, entries: FileInfo[]): TreeNodeData[] {
    return (entries ?? [])
        .filter((finfo) => finfo != null && !isBlank(finfo.name) && finfo.name !== ".." && finfo.name !== ".")
        .filter((finfo) => !HiddenEntryNames.has(finfo.name))
        .map((finfo) => fileInfoToNode(dirPath, finfo))
        .sort(compareEntries);
}

export function relativePath(rootPath: string, path: string): string {
    if (rootPath == null || path == null) {
        return path;
    }
    const root = rootPath.endsWith("/") ? rootPath : rootPath + "/";
    if (path.startsWith(root)) {
        return path.substring(root.length);
    }
    return path;
}

export type SearchFileGroup = {
    path: string;
    matches: SearchTextMatch[];
};

export function groupSearchMatches(matches: SearchTextMatch[]): SearchFileGroup[] {
    const groups: SearchFileGroup[] = [];
    const byPath = new Map<string, SearchFileGroup>();
    for (const match of matches ?? []) {
        let group = byPath.get(match.path);
        if (group == null) {
            group = { path: match.path, matches: [] };
            byPath.set(match.path, group);
            groups.push(group);
        }
        group.matches.push(match);
    }
    return groups;
}

export function splitSearchLine(match: SearchTextMatch): { before: string; hit: string; after: string } {
    const runes = Array.from(match.text ?? "");
    const start = Math.min(Math.max(0, match.col), runes.length);
    const end = Math.min(start + Math.max(0, match.len), runes.length);
    return {
        before: runes.slice(0, start).join("").trimStart(),
        hit: runes.slice(start, end).join(""),
        after: runes.slice(end).join(""),
    };
}
