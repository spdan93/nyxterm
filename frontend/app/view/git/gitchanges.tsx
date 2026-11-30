// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { createBlockSplitHorizontally } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { isStaticTabActive } from "@/app/store/tabactive";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { MetaKeyAtomFnType, WaveEnv, WaveEnvSubset } from "@/app/waveenv/waveenv";
import { getLayoutModelForStaticTab } from "@/layout/lib/layoutModelHooks";
import { cn, fireAndForget, isBlank, makeConnRoute } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import {
    GitChangeEntry,
    GitFileTouch,
    gitBadgeColor,
    groupGitFiles,
    isGitTouchRecent,
    splitPath,
    updateGitTouches,
} from "./git-util";

export type GitChangesEnv = WaveEnvSubset<{
    rpc: {
        RemoteGitStatusCommand: WaveEnv["rpc"]["RemoteGitStatusCommand"];
        SetMetaCommand: WaveEnv["rpc"]["SetMetaCommand"];
    };
    showContextMenu: WaveEnv["showContextMenu"];
    getBlockMetaKeyAtom: MetaKeyAtomFnType<"file" | "connection">;
}>;

const PollIntervalMs = 2000;
// slow repos (huge untracked folders) get polled less often so git status never runs back to back
const PollSlowFactor = 4;
const PollMaxIntervalMs = 15000;
const DefaultRootPath = "~";

export function joinRepoPath(root: string, relPath: string): string {
    const base = root.endsWith("/") ? root.slice(0, -1) : root;
    const rel = relPath.endsWith("/") ? relPath.slice(0, -1) : relPath;
    return `${base}/${rel}`;
}

export class GitChangesViewModel implements ViewModel {
    viewType = "gitchanges";
    blockId: string;
    env: GitChangesEnv;

    viewIcon = jotai.atom<string>("code-branch");
    viewName = jotai.atom<string>("Git");
    manageConnection = jotai.atom<boolean>(true);
    filterOutNowsh = jotai.atom<boolean>(true);
    noPadding = jotai.atom<boolean>(true);

    statusAtom: jotai.PrimitiveAtom<GitStatusRtnData> = jotai.atom<GitStatusRtnData>(
        null
    ) as jotai.PrimitiveAtom<GitStatusRtnData>;
    errorAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    loadingAtom: jotai.PrimitiveAtom<boolean> = jotai.atom<boolean>(true);
    selectedKeyAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    collapsedAtom: jotai.PrimitiveAtom<Record<string, boolean>> = jotai.atom<Record<string, boolean>>({});
    touchesAtom: jotai.PrimitiveAtom<Record<string, GitFileTouch>> = jotai.atom<Record<string, GitFileTouch>>({});
    // advanced on every poll so "edited just now" highlights fade out even when the status is unchanged
    nowAtom: jotai.PrimitiveAtom<number> = jotai.atom<number>(Date.now());

    rootPath: jotai.Atom<string>;
    connection: jotai.Atom<string>;
    viewText: jotai.Atom<HeaderElem[]>;
    endIconButtons: jotai.Atom<IconButtonDecl[]>;

    diffBlockId: string = null;
    // When embedded in the project explorer, diffs and files go to its editor slot instead of a split here.
    openBlockOverride: (blockDef: BlockDef) => void = null;
    pollTimer: ReturnType<typeof setTimeout> = null;
    fetchEpoch = 0;
    touchesInitialized = false;
    disposed = false;

    constructor({ blockId, waveEnv }: ViewModelInitType) {
        this.blockId = blockId;
        this.env = waveEnv;
        this.rootPath = jotai.atom((get) => {
            const file = get(this.env.getBlockMetaKeyAtom(blockId, "file"));
            return isBlank(file) ? DefaultRootPath : file;
        });
        this.connection = jotai.atom((get) => {
            const conn = get(this.env.getBlockMetaKeyAtom(blockId, "connection"));
            return isBlank(conn) ? null : conn;
        });
        this.viewText = jotai.atom((get) => {
            const status = get(this.statusAtom);
            if (status == null || !status.isrepo) {
                return [];
            }
            let text = status.detached ? "(detached)" : status.branch;
            if (status.ahead) {
                text += ` ↑${status.ahead}`;
            }
            if (status.behind) {
                text += ` ↓${status.behind}`;
            }
            return [{ elemtype: "text", text, className: "gitchanges-branch" }] as HeaderElem[];
        });
        this.endIconButtons = jotai.atom((get) => {
            const loading = get(this.loadingAtom);
            return [
                {
                    elemtype: "iconbutton",
                    icon: loading ? "arrows-rotate fa-spin" : "arrows-rotate",
                    title: "Refresh",
                    click: () => this.refresh(),
                },
            ] as IconButtonDecl[];
        });
    }

    get viewComponent(): ViewComponent {
        return GitChangesView;
    }

    async fetchStatus() {
        const epoch = ++this.fetchEpoch;
        const rootPath = globalStore.get(this.rootPath);
        const conn = globalStore.get(this.connection);
        try {
            const status = await this.env.rpc.RemoteGitStatusCommand(
                TabRpcClient,
                { path: rootPath },
                { route: makeConnRoute(conn), timeout: 20000 }
            );
            if (epoch !== this.fetchEpoch || this.disposed) {
                return;
            }
            const now = Date.now();
            const prevTouches = globalStore.get(this.touchesAtom);
            globalStore.set(
                this.touchesAtom,
                updateGitTouches(prevTouches, status?.files, now, !this.touchesInitialized)
            );
            this.touchesInitialized = true;
            globalStore.set(this.nowAtom, now);
            globalStore.set(this.statusAtom, status);
            globalStore.set(this.errorAtom, null);
        } catch (e) {
            if (epoch !== this.fetchEpoch || this.disposed) {
                return;
            }
            globalStore.set(this.errorAtom, e instanceof Error ? e.message : String(e));
        } finally {
            if (epoch === this.fetchEpoch) {
                globalStore.set(this.loadingAtom, false);
            }
        }
    }

    // Polling (rather than a file watcher) keeps this independent of agents writing files in the
    // terminals; "git status" runs with GIT_OPTIONAL_LOCKS=0 so it never blocks their git commands.
    startPolling() {
        this.stopPolling();
        const tick = async () => {
            if (this.disposed) {
                return;
            }
            let delay = PollIntervalMs;
            if (isStaticTabActive()) {
                const start = Date.now();
                await this.fetchStatus();
                delay = Math.min(PollMaxIntervalMs, Math.max(PollIntervalMs, (Date.now() - start) * PollSlowFactor));
            }
            if (!this.disposed) {
                this.pollTimer = setTimeout(tick, delay);
            }
        };
        fireAndForget(tick);
    }

    stopPolling() {
        if (this.pollTimer != null) {
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
        }
    }

    resetForNewRoot() {
        globalStore.set(this.statusAtom, null);
        globalStore.set(this.loadingAtom, true);
        globalStore.set(this.touchesAtom, {});
        this.touchesInitialized = false;
    }

    refresh() {
        globalStore.set(this.loadingAtom, true);
        fireAndForget(() => this.fetchStatus());
    }

    toggleGroup(key: string) {
        globalStore.set(this.collapsedAtom, (prev) => ({ ...prev, [key]: !prev[key] }));
    }

    isDiffBlockAlive(): boolean {
        if (this.diffBlockId == null) {
            return false;
        }
        return getLayoutModelForStaticTab()?.getNodeByBlockId(this.diffBlockId) != null;
    }

    openEntry(entry: GitChangeEntry) {
        const status = globalStore.get(this.statusAtom);
        if (status?.root == null) {
            return;
        }
        globalStore.set(this.selectedKeyAtom, entry.key);
        const conn = globalStore.get(this.connection);
        const filePath = joinRepoPath(status.root, entry.path);
        if (entry.badge === "!" || entry.path.endsWith("/")) {
            this.openPreview(filePath);
            return;
        }
        const meta: MetaType = {
            view: "gitdiff",
            file: filePath,
            connection: conn,
            "gitdiff:root": status.root,
            "gitdiff:path": entry.path,
            "gitdiff:staged": entry.staged,
            "gitdiff:status": entry.badge,
        };
        if (this.openBlockOverride != null) {
            this.openBlockOverride({ meta });
            return;
        }
        fireAndForget(async () => {
            if (this.isDiffBlockAlive()) {
                await this.env.rpc.SetMetaCommand(TabRpcClient, { oref: `block:${this.diffBlockId}`, meta });
                return;
            }
            this.diffBlockId = await createBlockSplitHorizontally({ meta }, this.blockId, "after");
        });
    }

    openFile(entry: GitChangeEntry) {
        const status = globalStore.get(this.statusAtom);
        if (status?.root == null) {
            return;
        }
        this.openPreview(joinRepoPath(status.root, entry.path));
    }

    openPreview(filePath: string) {
        const blockDef: BlockDef = {
            meta: { view: "preview", file: filePath, connection: globalStore.get(this.connection) },
        };
        if (this.openBlockOverride != null) {
            this.openBlockOverride(blockDef);
            return;
        }
        fireAndForget(() => createBlockSplitHorizontally(blockDef, this.blockId, "after"));
    }

    showEntryMenu(entry: GitChangeEntry, e: React.MouseEvent) {
        const status = globalStore.get(this.statusAtom);
        const menu: ContextMenuItem[] = [
            { label: "Open Changes", click: () => this.openEntry(entry) },
            { label: "Open File", click: () => this.openFile(entry) },
            { type: "separator" },
            {
                label: "Copy Relative Path",
                click: () => fireAndForget(() => navigator.clipboard.writeText(entry.path)),
            },
        ];
        if (status?.root != null) {
            menu.push({
                label: "Copy Absolute Path",
                click: () => fireAndForget(() => navigator.clipboard.writeText(joinRepoPath(status.root, entry.path))),
            });
        }
        this.env.showContextMenu(menu, e);
    }

    dispose() {
        this.disposed = true;
        this.stopPolling();
    }
}

const GitEntryRow = React.memo(function GitEntryRow({
    model,
    entry,
    selected,
    hot,
}: {
    model: GitChangesViewModel;
    entry: GitChangeEntry;
    selected: boolean;
    hot: boolean;
}) {
    const { name, dir } = splitPath(entry.path);
    return (
        <div
            className={cn(
                "flex h-6 cursor-pointer select-none items-center gap-2 pl-6 pr-2 text-sm",
                selected ? "bg-accent/25" : "hover:bg-muted/20"
            )}
            title={
                (entry.origPath ? `${entry.origPath} → ${entry.path}` : entry.path) + (hot ? " (edited just now)" : "")
            }
            onClick={() => model.openEntry(entry)}
            onContextMenu={(e) => {
                e.preventDefault();
                model.showEntryMenu(entry, e);
            }}
        >
            <span className={cn("min-w-0 shrink truncate", hot && "font-semibold text-accent")}>{name}</span>
            {hot ? <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" /> : null}
            {dir ? (
                <span className="min-w-0 flex-1 truncate text-xs text-muted">{dir}</span>
            ) : (
                <span className="flex-1" />
            )}
            <span className={cn("w-3 shrink-0 text-center font-mono text-xs font-bold", gitBadgeColor(entry.badge))}>
                {entry.badge}
            </span>
        </div>
    );
});
GitEntryRow.displayName = "GitEntryRow";

export const GitChangesList = React.memo(function GitChangesList({ model }: { model: GitChangesViewModel }) {
    const status = jotai.useAtomValue(model.statusAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const loading = jotai.useAtomValue(model.loadingAtom);
    const selectedKey = jotai.useAtomValue(model.selectedKeyAtom);
    const collapsed = jotai.useAtomValue(model.collapsedAtom);
    const touches = jotai.useAtomValue(model.touchesAtom);
    const now = jotai.useAtomValue(model.nowAtom);
    const groups = React.useMemo(() => groupGitFiles(status?.files), [status]);
    const hotCount = Object.values(touches).filter((touch) => isGitTouchRecent(touch, now)).length;

    if (status == null && error != null) {
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-sm">
                <i className="fa-solid fa-triangle-exclamation text-error" />
                <div className="break-all text-error">{error}</div>
            </div>
        );
    }
    if (status == null) {
        return (
            <div className="flex h-full w-full items-center justify-center text-sm text-muted">
                {loading ? "Loading…" : null}
            </div>
        );
    }
    if (!status.isrepo) {
        return (
            <div className="flex h-full w-full items-center justify-center p-4 text-center text-sm text-muted">
                This folder is not inside a Git repository.
            </div>
        );
    }
    if (groups.length === 0) {
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-sm text-muted">
                <i className="fa-solid fa-check text-success" />
                No changes
            </div>
        );
    }
    return (
        <div className="flex h-full w-full flex-col overflow-auto py-1">
            {error != null ? <div className="px-2 py-1 text-xs text-error">{error}</div> : null}
            {hotCount > 0 ? (
                <div className="flex items-center gap-2 px-2 py-1 text-xs text-accent">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                    {hotCount === 1 ? "1 file edited just now" : `${hotCount} files edited just now`}
                </div>
            ) : null}
            {groups.map((group) => {
                const isCollapsed = !!collapsed[group.key];
                return (
                    <div key={group.key}>
                        <div
                            className="flex h-6 cursor-pointer select-none items-center gap-1 px-2 text-xs font-semibold uppercase tracking-wide text-secondary hover:bg-muted/20"
                            onClick={() => model.toggleGroup(group.key)}
                        >
                            <i
                                className={cn(
                                    "fa-solid w-3 text-[10px]",
                                    isCollapsed ? "fa-chevron-right" : "fa-chevron-down"
                                )}
                            />
                            <span className="flex-1">{group.label}</span>
                            <span className="rounded bg-muted/30 px-1.5 text-[10px] text-foreground">
                                {group.entries.length}
                            </span>
                        </div>
                        {isCollapsed
                            ? null
                            : group.entries.map((entry) => (
                                  <GitEntryRow
                                      key={entry.key}
                                      model={model}
                                      entry={entry}
                                      selected={entry.key === selectedKey}
                                      hot={isGitTouchRecent(touches[entry.path], now)}
                                  />
                              ))}
                    </div>
                );
            })}
            {status.truncated ? (
                <div className="px-2 py-1 text-xs text-muted">Too many changes; showing the first 5000.</div>
            ) : null}
        </div>
    );
});
GitChangesList.displayName = "GitChangesList";

export function useGitPolling(model: GitChangesViewModel) {
    const rootPath = jotai.useAtomValue(model.rootPath);
    const connection = jotai.useAtomValue(model.connection);
    React.useEffect(() => {
        model.resetForNewRoot();
        model.startPolling();
        return () => model.stopPolling();
    }, [model, rootPath, connection]);
}

export const GitChangesView: React.FC<ViewComponentProps<GitChangesViewModel>> = React.memo(function GitChangesView({
    model,
}) {
    useGitPolling(model);
    return <GitChangesList model={model} />;
});
GitChangesView.displayName = "GitChangesView";
