// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { createBlockSplitHorizontally } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { isAppFocused, isStaticTabActive, onStaticTabActivated } from "@/app/store/tabactive";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { MetaKeyAtomFnType, WaveEnv, WaveEnvSubset } from "@/app/waveenv/waveenv";
import { getLayoutModelForStaticTab } from "@/layout/lib/layoutModelHooks";
import { PLATFORM, PlatformMacOS } from "@/util/platformutil";
import { cn, fireAndForget, isBlank, makeConnRoute } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import {
    GitChangeEntry,
    GitFileTouch,
    GitGroup,
    gitBadgeColor,
    groupGitFiles,
    isGitTouchRecent,
    splitPath,
    updateGitTouches,
} from "./git-util";

export type GitChangesEnv = WaveEnvSubset<{
    rpc: {
        RemoteGitStatusCommand: WaveEnv["rpc"]["RemoteGitStatusCommand"];
        RemoteGitStageCommand: WaveEnv["rpc"]["RemoteGitStageCommand"];
        RemoteGitCommitCommand: WaveEnv["rpc"]["RemoteGitCommitCommand"];
        RemoteGitSyncCommand: WaveEnv["rpc"]["RemoteGitSyncCommand"];
        RemoteGitBranchesCommand: WaveEnv["rpc"]["RemoteGitBranchesCommand"];
        RemoteGitCheckoutCommand: WaveEnv["rpc"]["RemoteGitCheckoutCommand"];
        SetMetaCommand: WaveEnv["rpc"]["SetMetaCommand"];
    };
    showContextMenu: WaveEnv["showContextMenu"];
    getBlockMetaKeyAtom: MetaKeyAtomFnType<"file" | "connection">;
}>;

const PollIntervalMs = 2000;
// slow repos (huge untracked folders) get polled less often so git status never runs back to back
const PollSlowFactor = 4;
const PollMaxIntervalMs = 15000;
// with the app in the background agents may still be editing files, so keep checking, just less often
const PollUnfocusedIntervalMs = 10000;
const DefaultRootPath = "~";
const GitOpTimeoutMs = 130000;
const GitQuickOpTimeoutMs = 30000;

export type GitOpResult = {
    op: string;
    ok: boolean;
    text: string;
};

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
    commitMessageAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>("");
    busyOpAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    opResultAtom: jotai.PrimitiveAtom<GitOpResult> = jotai.atom<GitOpResult>(null) as jotai.PrimitiveAtom<GitOpResult>;
    branchesAtom: jotai.PrimitiveAtom<GitBranchInfo[]> = jotai.atom<GitBranchInfo[]>(null) as jotai.PrimitiveAtom<
        GitBranchInfo[]
    >;
    branchesErrorAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;

    rootPath: jotai.Atom<string>;
    connection: jotai.Atom<string>;
    viewText: jotai.Atom<HeaderElem[]>;
    endIconButtons: jotai.Atom<IconButtonDecl[]>;

    diffBlockId: string = null;
    // When embedded in the project explorer, diffs and files go to its editor slot instead of a split here.
    openBlockOverride: (blockDef: BlockDef) => void = null;
    pollTimer: ReturnType<typeof setTimeout> = null;
    fetchEpoch = 0;
    lastStatusJson: string = null;
    pollGen = 0;
    touchesInitialized = false;
    unsubTabActive: () => void = null;
    focusHandler: () => void = null;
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
            const prevNow = globalStore.get(this.nowAtom);
            const nextTouches = updateGitTouches(prevTouches, status?.files, now, !this.touchesInitialized);
            this.touchesInitialized = true;
            // Most polls return the same status; writing fresh objects anyway re-rendered the whole explorer
            // tree and change list every 2s while idle.
            const touchesChanged = JSON.stringify(nextTouches) !== JSON.stringify(prevTouches);
            if (touchesChanged) {
                globalStore.set(this.touchesAtom, nextTouches);
            }
            const hadRecentTouch = Object.values(prevTouches).some((t) => isGitTouchRecent(t, prevNow));
            if (touchesChanged || hadRecentTouch) {
                globalStore.set(this.nowAtom, now);
            }
            const statusJson = JSON.stringify(status);
            if (statusJson !== this.lastStatusJson || globalStore.get(this.statusAtom) == null) {
                this.lastStatusJson = statusJson;
                globalStore.set(this.statusAtom, status);
            }
            if (globalStore.get(this.errorAtom) != null) {
                globalStore.set(this.errorAtom, null);
            }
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
        const gen = ++this.pollGen;
        let lastFetch = 0;
        const tick = async () => {
            if (this.disposed || gen !== this.pollGen) {
                return;
            }
            this.pollTimer = null;
            let delay = PollIntervalMs;
            if (isStaticTabActive() && (isAppFocused() || Date.now() - lastFetch >= PollUnfocusedIntervalMs)) {
                const start = Date.now();
                lastFetch = start;
                await this.fetchStatus();
                delay = Math.min(PollMaxIntervalMs, Math.max(PollIntervalMs, (Date.now() - start) * PollSlowFactor));
            }
            if (!this.disposed && gen === this.pollGen && this.pollTimer == null) {
                this.pollTimer = setTimeout(tick, delay);
            }
        };
        // coming back to the tab or the window shouldn't show a status that is up to PollUnfocusedIntervalMs old
        const pollNow = () => {
            if (this.pollTimer == null) {
                return;
            }
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
            fireAndForget(tick);
        };
        this.unsubTabActive = onStaticTabActivated(pollNow);
        this.focusHandler = pollNow;
        window.addEventListener("focus", this.focusHandler);
        fireAndForget(tick);
    }

    stopPolling() {
        this.pollGen++;
        if (this.pollTimer != null) {
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
        }
        this.unsubTabActive?.();
        this.unsubTabActive = null;
        if (this.focusHandler != null) {
            window.removeEventListener("focus", this.focusHandler);
            this.focusHandler = null;
        }
    }

    resetForNewRoot() {
        globalStore.set(this.statusAtom, null);
        globalStore.set(this.loadingAtom, true);
        globalStore.set(this.touchesAtom, {});
        this.touchesInitialized = false;
        this.lastStatusJson = null;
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
            "gitdiff:rev": null,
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

    getRepoRoot(): string {
        const status = globalStore.get(this.statusAtom);
        return status?.isrepo ? status.root : null;
    }

    // Runs one git write at a time; the result line stays visible until the next op so push
    // and commit errors (hooks, rejected pushes) are readable instead of flashing by.
    async runGitOp(op: string, fn: (root: string, route: RpcOpts) => Promise<GitOpRtnData | void>): Promise<boolean> {
        const root = this.getRepoRoot();
        if (root == null || globalStore.get(this.busyOpAtom) != null) {
            return false;
        }
        globalStore.set(this.busyOpAtom, op);
        globalStore.set(this.opResultAtom, null);
        const route: RpcOpts = { route: makeConnRoute(globalStore.get(this.connection)), timeout: GitOpTimeoutMs };
        try {
            const rtn = await fn(root, route);
            const text = (rtn as GitOpRtnData)?.output?.trim() ?? "";
            globalStore.set(this.opResultAtom, { op, ok: true, text });
            return true;
        } catch (e) {
            globalStore.set(this.opResultAtom, { op, ok: false, text: e instanceof Error ? e.message : String(e) });
            return false;
        } finally {
            globalStore.set(this.busyOpAtom, null);
            await this.fetchStatus();
        }
    }

    stagePaths(paths: string[], unstage: boolean) {
        fireAndForget(() =>
            this.runGitOp(unstage ? "unstage" : "stage", (root, route) =>
                this.env.rpc.RemoteGitStageCommand(TabRpcClient, { root, paths, unstage }, route)
            )
        );
    }

    stageAll(unstage: boolean) {
        fireAndForget(() =>
            this.runGitOp(unstage ? "unstage" : "stage", (root, route) =>
                this.env.rpc.RemoteGitStageCommand(TabRpcClient, { root, all: true, unstage }, route)
            )
        );
    }

    stageGroup(group: GitGroup) {
        this.stagePaths(
            group.entries.map((entry) => entry.path),
            group.key === "staged"
        );
    }

    async commit(amend: boolean) {
        const message = globalStore.get(this.commitMessageAtom).trim();
        if (isBlank(message) && !amend) {
            globalStore.set(this.opResultAtom, { op: "commit", ok: false, text: "Write a commit message first." });
            return;
        }
        const status = globalStore.get(this.statusAtom);
        const hasStaged = (status?.files ?? []).some(
            (file) => file.index !== "." && file.index !== "?" && !file.conflict
        );
        const ok = await this.runGitOp("commit", async (root, route) => {
            // with nothing staged, commit everything (what you'd expect from a single Commit button)
            if (!hasStaged && !amend) {
                await this.env.rpc.RemoteGitStageCommand(TabRpcClient, { root, all: true }, route);
            }
            return this.env.rpc.RemoteGitCommitCommand(TabRpcClient, { root, message, amend }, route);
        });
        if (ok) {
            globalStore.set(this.commitMessageAtom, "");
        }
    }

    sync(op: string) {
        fireAndForget(() =>
            this.runGitOp(op, (root, route) => this.env.rpc.RemoteGitSyncCommand(TabRpcClient, { root, op }, route))
        );
    }

    async loadBranches() {
        const root = this.getRepoRoot();
        if (root == null) {
            return;
        }
        globalStore.set(this.branchesErrorAtom, null);
        try {
            const rtn = await this.env.rpc.RemoteGitBranchesCommand(
                TabRpcClient,
                { root },
                { route: makeConnRoute(globalStore.get(this.connection)), timeout: GitQuickOpTimeoutMs }
            );
            globalStore.set(this.branchesAtom, rtn?.branches ?? []);
        } catch (e) {
            globalStore.set(this.branchesErrorAtom, e instanceof Error ? e.message : String(e));
        }
    }

    async checkoutBranch(branch: string, create: boolean): Promise<boolean> {
        return this.runGitOp(create ? "create branch" : "switch branch", (root, route) =>
            this.env.rpc.RemoteGitCheckoutCommand(TabRpcClient, { root, branch, create }, route)
        );
    }

    clearOpResult() {
        globalStore.set(this.opResultAtom, null);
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
                "group flex h-6 cursor-pointer select-none items-center gap-2 pl-6 pr-2 text-sm",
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
            <button
                className="hidden h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-secondary hover:bg-muted/40 hover:text-foreground group-hover:flex"
                title={entry.staged ? "Unstage" : "Stage"}
                onClick={(e) => {
                    e.stopPropagation();
                    model.stagePaths([entry.path], entry.staged);
                }}
            >
                <i className={cn("fa-solid text-[10px]", entry.staged ? "fa-minus" : "fa-plus")} />
            </button>
            <span className={cn("w-3 shrink-0 text-center font-mono text-xs font-bold", gitBadgeColor(entry.badge))}>
                {entry.badge}
            </span>
        </div>
    );
});
GitEntryRow.displayName = "GitEntryRow";

const GitSyncButton = React.memo(function GitSyncButton({
    model,
    op,
    icon,
    label,
    count,
    busy,
}: {
    model: GitChangesViewModel;
    op: string;
    icon: string;
    label: string;
    count?: number;
    busy: string;
}) {
    const running = busy === op;
    return (
        <button
            className={cn(
                "flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-xs text-secondary transition-colors hover:bg-muted/30 hover:text-foreground",
                busy != null && !running && "opacity-50"
            )}
            title={label}
            disabled={busy != null}
            onClick={() => model.sync(op)}
        >
            <i className={cn("fa-solid text-[11px]", running ? "fa-spinner fa-spin" : icon)} />
            <span>{label}</span>
            {count ? <span className="text-accent">{count}</span> : null}
        </button>
    );
});
GitSyncButton.displayName = "GitSyncButton";

const GitSyncBar = React.memo(function GitSyncBar({
    model,
    status,
}: {
    model: GitChangesViewModel;
    status: GitStatusRtnData;
}) {
    const busy = jotai.useAtomValue(model.busyOpAtom);
    return (
        <div className="flex shrink-0 items-center gap-0.5 border-b border-border px-1 py-0.5">
            <GitSyncButton
                model={model}
                op="pull"
                icon="fa-arrow-down"
                label="Pull"
                count={status.behind}
                busy={busy}
            />
            <GitSyncButton model={model} op="push" icon="fa-arrow-up" label="Push" count={status.ahead} busy={busy} />
            <GitSyncButton model={model} op="fetch" icon="fa-arrows-rotate" label="Fetch" busy={busy} />
            {!status.upstream && !status.detached ? (
                <span className="ml-auto truncate px-1 text-[10px] text-muted" title="Push will publish this branch">
                    not published
                </span>
            ) : null}
        </div>
    );
});
GitSyncBar.displayName = "GitSyncBar";

const GitCommitBox = React.memo(function GitCommitBox({ model }: { model: GitChangesViewModel }) {
    const [message, setMessage] = jotai.useAtom(model.commitMessageAtom);
    const busy = jotai.useAtomValue(model.busyOpAtom);
    const status = jotai.useAtomValue(model.statusAtom);
    const hasStaged = (status?.files ?? []).some((file) => file.index !== "." && file.index !== "?" && !file.conflict);
    const committing = busy === "commit";
    const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            fireAndForget(() => model.commit(false));
        }
    };
    const showMenu = (e: React.MouseEvent) => {
        model.env.showContextMenu(
            [
                { label: "Commit", click: () => fireAndForget(() => model.commit(false)) },
                { label: "Amend Last Commit", click: () => fireAndForget(() => model.commit(true)) },
                { type: "separator" },
                { label: "Stage All", click: () => model.stageAll(false) },
                { label: "Unstage All", click: () => model.stageAll(true) },
            ],
            e
        );
    };
    return (
        <div className="flex shrink-0 flex-col gap-1 px-2 pt-2 pb-1">
            <textarea
                className="min-h-[44px] w-full resize-y rounded border border-border bg-transparent px-2 py-1 text-sm outline-none focus:border-accent"
                placeholder={`Message (${PLATFORM === PlatformMacOS ? "Cmd" : "Ctrl"}+Enter to commit)`}
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={onKeyDown}
            />
            <div className="flex items-stretch">
                <button
                    className="flex h-6 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-l bg-accent/80 text-xs text-primary transition-colors hover:bg-accent"
                    disabled={busy != null}
                    title={hasStaged ? "Commit staged changes" : "Stage everything and commit"}
                    onClick={() => fireAndForget(() => model.commit(false))}
                >
                    <i className={cn("fa-solid text-[11px]", committing ? "fa-spinner fa-spin" : "fa-check")} />
                    {hasStaged ? "Commit" : "Commit All"}
                </button>
                <button
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-r border-l border-black/20 bg-accent/80 text-primary transition-colors hover:bg-accent"
                    title="More commit actions"
                    onClick={showMenu}
                >
                    <i className="fa-solid fa-chevron-down text-[10px]" />
                </button>
            </div>
        </div>
    );
});
GitCommitBox.displayName = "GitCommitBox";

const GitOpResultLine = React.memo(function GitOpResultLine({ model }: { model: GitChangesViewModel }) {
    const result = jotai.useAtomValue(model.opResultAtom);
    if (result == null || (result.ok && isBlank(result.text))) {
        return null;
    }
    return (
        <div
            className={cn(
                "mx-2 my-1 flex items-start gap-2 rounded border px-2 py-1 text-xs",
                result.ok ? "border-border text-secondary" : "border-error/50 text-error"
            )}
        >
            <i
                className={cn("fa-solid mt-0.5", result.ok ? "fa-circle-check text-success" : "fa-circle-exclamation")}
            />
            <pre className="m-0 max-h-32 min-w-0 flex-1 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">
                {result.text}
            </pre>
            <button
                className="cursor-pointer text-muted hover:text-foreground"
                title="Dismiss"
                onClick={() => model.clearOpResult()}
            >
                <i className="fa-solid fa-xmark" />
            </button>
        </div>
    );
});
GitOpResultLine.displayName = "GitOpResultLine";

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
            <div className="flex h-full w-full flex-col">
                <GitSyncBar model={model} status={status} />
                <GitOpResultLine model={model} />
                <div className="flex flex-1 flex-col items-center justify-center gap-1 text-sm text-muted">
                    <i className="fa-solid fa-check text-success" />
                    No changes
                </div>
            </div>
        );
    }
    return (
        <div className="flex h-full w-full flex-col overflow-auto pb-1">
            <GitSyncBar model={model} status={status} />
            <GitCommitBox model={model} />
            <GitOpResultLine model={model} />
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
                            className="group flex h-6 cursor-pointer select-none items-center gap-1 px-2 text-xs font-semibold uppercase tracking-wide text-secondary hover:bg-muted/20"
                            onClick={() => model.toggleGroup(group.key)}
                        >
                            <i
                                className={cn(
                                    "fa-solid w-3 text-[10px]",
                                    isCollapsed ? "fa-chevron-right" : "fa-chevron-down"
                                )}
                            />
                            <span className="flex-1">{group.label}</span>
                            <button
                                className="hidden h-4 w-4 cursor-pointer items-center justify-center rounded text-secondary hover:bg-muted/40 hover:text-foreground group-hover:flex"
                                title={group.key === "staged" ? "Unstage all" : "Stage all"}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    model.stageGroup(group);
                                }}
                            >
                                <i
                                    className={cn(
                                        "fa-solid text-[10px]",
                                        group.key === "staged" ? "fa-minus" : "fa-plus"
                                    )}
                                />
                            </button>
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
