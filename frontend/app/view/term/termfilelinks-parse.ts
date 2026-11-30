// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export type TermFileRef = {
    // [start, end) indexes into the line text
    start: number;
    end: number;
    path: string;
    line?: number;
    col?: number;
};

// path with an extension, optionally followed by :line, :line:col or (line,col) as compilers print them
const FileRefRe =
    /(^|[\s'"`(\[<=])((?:~|\.{1,2})?\/?[\w.@+-]+(?:\/[\w.@+-]+)*\.[A-Za-z][A-Za-z0-9]{0,9})(?::(\d+)(?::(\d+))?|\((\d+),\s*(\d+)\))?/g;

export function parseTermFileRefs(text: string): TermFileRef[] {
    const refs: TermFileRef[] = [];
    if (!text) {
        return refs;
    }
    FileRefRe.lastIndex = 0;
    let m: RegExpExecArray;
    while ((m = FileRefRe.exec(text)) != null) {
        const lead = m[1] ?? "";
        const path = m[2];
        const line = m[3] ?? m[5];
        const col = m[4] ?? m[6];
        // bare names like "e.g" or "v1.2" are too ambiguous; need a directory part or a line number
        if (!path.includes("/") && line == null) {
            continue;
        }
        const start = m.index + lead.length;
        refs.push({
            start,
            end: start + m[0].length - lead.length,
            path,
            line: line != null ? parseInt(line, 10) : undefined,
            col: col != null ? parseInt(col, 10) : undefined,
        });
    }
    return refs;
}

export function resolveTermFilePath(path: string, cwd: string): string {
    if (path.startsWith("/") || path.startsWith("~") || !cwd) {
        return path;
    }
    const base = cwd.endsWith("/") ? cwd.slice(0, -1) : cwd;
    const parts = base.split("/");
    for (const seg of path.split("/")) {
        if (seg === "" || seg === ".") {
            continue;
        }
        if (seg === "..") {
            if (parts.length > 1) {
                parts.pop();
            }
            continue;
        }
        parts.push(seg);
    }
    return parts.join("/") || "/";
}
