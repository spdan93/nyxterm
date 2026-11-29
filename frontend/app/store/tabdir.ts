// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { isBlank } from "@/util/util";

export type TabDir = {
    dir: string;
    connection?: string;
};

// The widget sidebar's "files" entry hardcodes "~", so treat it as "no directory chosen".
const DefaultPreviewFile = "~";

export function getBlockDir(meta: MetaType): TabDir {
    if (meta == null) {
        return null;
    }
    let dir: string = null;
    if (meta.view === "term") {
        dir = meta["cmd:cwd"];
    } else if (meta.view === "projectexplorer" || meta.view === "gitchanges") {
        dir = meta.file;
    }
    if (isBlank(dir)) {
        return null;
    }
    return { dir, connection: isBlank(meta.connection) ? null : meta.connection };
}

export function resolveTabDir(focusedBlockMeta: MetaType, tabMeta: MetaType): TabDir {
    const fromBlock = getBlockDir(focusedBlockMeta);
    if (fromBlock != null) {
        return fromBlock;
    }
    const tabCwd = tabMeta?.["tab:cwd"];
    if (isBlank(tabCwd)) {
        return null;
    }
    return { dir: tabCwd, connection: null };
}

export function applyTabDir(blockDef: BlockDef, tabDir: TabDir): BlockDef {
    if (tabDir == null || blockDef?.meta == null) {
        return blockDef;
    }
    const meta = blockDef.meta;
    const view = meta.view;
    let key: "cmd:cwd" | "file" = null;
    if (view === "term" && isBlank(meta["cmd:cwd"])) {
        key = "cmd:cwd";
    } else if (view === "preview" && (isBlank(meta.file) || meta.file === DefaultPreviewFile)) {
        key = "file";
    } else if ((view === "projectexplorer" || view === "gitchanges") && isBlank(meta.file)) {
        key = "file";
    }
    if (key == null) {
        return blockDef;
    }
    // a directory only makes sense on the connection it came from
    const blockConn = isBlank(meta.connection) ? null : meta.connection;
    if (blockConn != null && blockConn !== (tabDir.connection ?? null)) {
        return blockDef;
    }
    const newMeta: MetaType = { ...meta, [key]: tabDir.dir };
    if (blockConn == null && tabDir.connection != null) {
        newMeta.connection = tabDir.connection;
    }
    return { ...blockDef, meta: newMeta };
}
