// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { atoms, createBlock, getFocusedBlockId, globalStore, WOS } from "@/app/store/global";
import { globalRefocusWithTimeout } from "@/app/store/keymodel";
import { modalsModel } from "@/app/store/modalmodel";
import { WorkspaceService } from "@/app/store/services";
import { resolveTabDir } from "@/app/store/tabdir";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { getApi } from "@/store/global";
import { cn, fireAndForget, isBlank, makeConnRoute, makeIconClass } from "@/util/util";
import { useAtomValue } from "jotai";
import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { AppCommands, formatCommandKeys, getCurrentShortcutPlatform } from "./appcommands";
import { scoreMatch } from "./keyformat";

type PaletteKind = "command" | "tab" | "workspace" | "project" | "file";

type PaletteItem = {
    key: string;
    kind: PaletteKind;
    label: string;
    detail?: string;
    icon: string;
    keys?: string[];
    run: () => void;
};

type FileListState = {
    root: string;
    connection: string;
    files: string[];
    truncated: boolean;
    loading: boolean;
    error?: string;
};

const MaxResults = 60;
const MaxFileListing = 50000;
const CommandPrefix = ">";

const KindLabels: Record<PaletteKind, string> = {
    command: "Command",
    tab: "Tab",
    workspace: "Workspace",
    project: "Project",
    file: "File",
};

const KindWeights: Record<PaletteKind, number> = {
    tab: 40,
    project: 30,
    command: 20,
    workspace: 10,
    file: 0,
};

function joinPath(root: string, rel: string): string {
    return root.endsWith("/") ? root + rel : `${root}/${rel}`;
}

function baseName(path: string): string {
    const idx = path.lastIndexOf("/");
    return idx >= 0 ? path.substring(idx + 1) : path;
}

function getCurrentTabDir() {
    const tabId = globalStore.get(atoms.staticTabId);
    const tabMeta = globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)))?.meta;
    const focusedBlockId = getFocusedBlockId();
    const blockMeta =
        focusedBlockId != null
            ? globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", focusedBlockId)))?.meta
            : null;
    return resolveTabDir(blockMeta, tabMeta);
}

function useProjectFiles(): FileListState {
    const [state, setState] = useState<FileListState>({
        root: null,
        connection: null,
        files: [],
        truncated: false,
        loading: true,
    });
    useEffect(() => {
        const tabDir = getCurrentTabDir();
        if (tabDir == null) {
            setState((s) => ({ ...s, loading: false }));
            return;
        }
        let cancelled = false;
        fireAndForget(async () => {
            try {
                const rtn = await RpcApi.RemoteListFilesCommand(
                    TabRpcClient,
                    { path: tabDir.dir, limit: MaxFileListing },
                    { route: makeConnRoute(tabDir.connection), timeout: 15000 }
                );
                if (cancelled) {
                    return;
                }
                setState({
                    root: rtn.root,
                    connection: tabDir.connection,
                    files: rtn.files ?? [],
                    truncated: rtn.truncated,
                    loading: false,
                });
            } catch (e) {
                if (cancelled) {
                    return;
                }
                setState({
                    root: null,
                    connection: null,
                    files: [],
                    truncated: false,
                    loading: false,
                    error: String(e),
                });
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);
    return state;
}

function useWorkspaceItems(): PaletteItem[] {
    const [items, setItems] = useState<PaletteItem[]>([]);
    useEffect(() => {
        let cancelled = false;
        fireAndForget(async () => {
            const list = (await WorkspaceService.ListWorkspaces()) ?? [];
            const curWs = globalStore.get(atoms.workspace);
            const rtn: PaletteItem[] = [];
            for (const entry of list) {
                if (entry.workspaceid === curWs?.oid) {
                    continue;
                }
                const ws = await WorkspaceService.GetWorkspace(entry.workspaceid);
                if (ws == null || isBlank(ws.name)) {
                    continue;
                }
                rtn.push({
                    key: `workspace:${ws.oid}`,
                    kind: "workspace",
                    label: ws.name,
                    detail: `${ws.tabids?.length ?? 0} tabs`,
                    icon: "layer-group",
                    run: () => getApi().switchWorkspace(ws.oid),
                });
            }
            if (!cancelled) {
                setItems(rtn);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);
    return items;
}

function makeStaticItems(): PaletteItem[] {
    const platform = getCurrentShortcutPlatform();
    const rtn: PaletteItem[] = [];
    const workspace = globalStore.get(atoms.workspace);
    const curTabId = globalStore.get(atoms.staticTabId);
    for (const tabId of workspace?.tabids ?? []) {
        if (tabId === curTabId) {
            continue;
        }
        const tab = WOS.getObjectValue<Tab>(WOS.makeORef("tab", tabId));
        if (tab == null) {
            continue;
        }
        rtn.push({
            key: `tab:${tabId}`,
            kind: "tab",
            label: tab.name || "Tab",
            detail: tab.meta?.["tab:cwd"],
            icon: tab.meta?.["tab:isdashboard"] ? "gauge-high" : "window-maximize",
            run: () => getApi().setActiveTab(tabId),
        });
    }
    const fullConfig = globalStore.get(atoms.fullConfigAtom);
    for (const [key, project] of Object.entries(fullConfig?.projects ?? {})) {
        if (project == null || isBlank(project.dir)) {
            continue;
        }
        rtn.push({
            key: `project:${key}`,
            kind: "project",
            label: project.name || key,
            detail: project.dir,
            icon: "bookmark",
            run: () =>
                fireAndForget(async () => {
                    const ws = globalStore.get(atoms.workspace);
                    const tabId = await WorkspaceService.CreateProjectTab(ws.oid, key);
                    getApi().setActiveTab(tabId);
                }),
        });
    }
    for (const cmd of AppCommands) {
        if (cmd.run == null) {
            continue;
        }
        rtn.push({
            key: `command:${cmd.id}`,
            kind: "command",
            label: cmd.label,
            detail: cmd.category,
            icon: cmd.icon ?? "bolt",
            keys: formatCommandKeys(cmd, platform),
            run: cmd.run,
        });
    }
    return rtn;
}

function makeFileItems(fileState: FileListState): PaletteItem[] {
    if (fileState.root == null) {
        return [];
    }
    return fileState.files.map((rel) => ({
        key: `file:${rel}`,
        kind: "file" as PaletteKind,
        label: baseName(rel),
        detail: rel,
        icon: "file",
        run: () => {
            const meta: MetaType = { view: "preview", file: joinPath(fileState.root, rel) };
            if (!isBlank(fileState.connection)) {
                meta.connection = fileState.connection;
            }
            fireAndForget(() => createBlock({ meta }));
        },
    }));
}

export function filterPaletteItems(query: string, items: PaletteItem[], fileItems: PaletteItem[]): PaletteItem[] {
    const commandsOnly = query.startsWith(CommandPrefix);
    const q = commandsOnly ? query.substring(1).trim() : query.trim();
    const pool = commandsOnly ? items.filter((it) => it.kind === "command") : items;
    if (q === "") {
        return pool.slice(0, MaxResults);
    }
    const scored: { item: PaletteItem; score: number }[] = [];
    for (const item of pool) {
        const score = scoreMatch(q, item);
        if (score >= 0) {
            scored.push({ item, score: score + KindWeights[item.kind] });
        }
    }
    if (!commandsOnly) {
        for (const item of fileItems) {
            const score = scoreMatch(q, item);
            if (score >= 0) {
                scored.push({ item, score });
            }
        }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, MaxResults).map((s) => s.item);
}

const PaletteRow = React.memo(
    ({ item, selected, onRun }: { item: PaletteItem; selected: boolean; onRun: (item: PaletteItem) => void }) => {
        const rowRef = useRef<HTMLDivElement>(null);
        useEffect(() => {
            if (selected) {
                rowRef.current?.scrollIntoView({ block: "nearest" });
            }
        }, [selected]);
        return (
            <div
                ref={rowRef}
                className={cn(
                    "flex items-center gap-2 px-3 py-1.5 cursor-pointer rounded",
                    selected ? "bg-accent/25" : "hover:bg-hover"
                )}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onRun(item)}
            >
                <i className={cn(makeIconClass(item.icon, true), "text-secondary w-4")} />
                <span className="text-primary truncate shrink-0 max-w-[60%]">{item.label}</span>
                {item.detail && <span className="text-xs text-muted truncate">{item.detail}</span>}
                <div className="flex-grow" />
                {item.keys?.map((k) => (
                    <kbd
                        key={k}
                        className="text-[11px] font-mono text-secondary rounded border border-border px-1.5 py-0.5"
                    >
                        {k}
                    </kbd>
                ))}
                <span className="text-[11px] text-muted w-[70px] text-right shrink-0">{KindLabels[item.kind]}</span>
            </div>
        );
    }
);
PaletteRow.displayName = "PaletteRow";

const CommandPaletteModal = ({ initialQuery }: { initialQuery?: string }) => {
    const [query, setQuery] = useState(initialQuery ?? "");
    const [selectedIdx, setSelectedIdx] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const fileState = useProjectFiles();
    const workspaceItems = useWorkspaceItems();
    const fullConfig = useAtomValue(atoms.fullConfigAtom);
    const staticItems = useMemo(() => makeStaticItems(), [fullConfig]);
    const fileItems = useMemo(() => makeFileItems(fileState), [fileState]);
    const allItems = useMemo(() => [...staticItems, ...workspaceItems], [staticItems, workspaceItems]);
    const results = useMemo(() => filterPaletteItems(query, allItems, fileItems), [query, allItems, fileItems]);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);
    useEffect(() => {
        setSelectedIdx(0);
    }, [query]);

    const close = () => {
        modalsModel.popModal();
        globalRefocusWithTimeout(10);
    };
    const runItem = (item: PaletteItem) => {
        modalsModel.popModal();
        item.run();
        if (item.kind !== "tab" && item.kind !== "workspace") {
            globalRefocusWithTimeout(50);
        }
    };
    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
            e.preventDefault();
            setSelectedIdx((idx) => Math.min(idx + 1, Math.max(results.length - 1, 0)));
        } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
            e.preventDefault();
            setSelectedIdx((idx) => Math.max(idx - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            const item = results[selectedIdx];
            if (item != null) {
                runItem(item);
            }
        } else if (e.key === "Escape") {
            e.preventDefault();
            close();
        } else {
            return;
        }
        e.stopPropagation();
    };

    let footer = "↑↓ to move · Enter to open · > for commands only · Esc to close";
    if (fileState.loading) {
        footer = "Indexing project files… · " + footer;
    } else if (fileState.root != null) {
        footer = `${fileState.files.length}${fileState.truncated ? "+" : ""} files in ${fileState.root} · ` + footer;
    }

    return ReactDOM.createPortal(
        <div
            className="fixed inset-0 z-[1000] flex justify-center bg-black/50 backdrop-blur-sm pt-[12vh]"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                    close();
                }
            }}
        >
            <div className="flex h-fit max-h-[70vh] w-[640px] max-w-[92vw] flex-col overflow-hidden rounded-lg border border-border bg-modalbg shadow-2xl">
                <input
                    ref={inputRef}
                    className="w-full border-b border-border bg-transparent px-4 py-3 text-primary outline-none"
                    placeholder="Search files, tabs, projects and commands (type > for commands)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={onKeyDown}
                    spellCheck={false}
                />
                <div className="flex-1 overflow-y-auto p-1">
                    {results.length === 0 && <div className="px-3 py-4 text-sm text-muted">No matches</div>}
                    {results.map((item, idx) => (
                        <PaletteRow key={item.key} item={item} selected={idx === selectedIdx} onRun={runItem} />
                    ))}
                </div>
                <div className="truncate border-t border-border px-3 py-1.5 text-[11px] text-muted">{footer}</div>
            </div>
        </div>,
        document.body
    );
};
CommandPaletteModal.displayName = "CommandPaletteModal";

export { CommandPaletteModal };
