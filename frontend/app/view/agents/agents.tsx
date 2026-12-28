// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import { isStaticTabActive, onStaticTabActivated, staticTabActiveAtom } from "@/app/store/tabactive";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { WaveEnv, WaveEnvSubset } from "@/app/waveenv/waveenv";
import { cn, fireAndForget, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { GoalsPanel } from "../office/office-goals";
import type { AgentStatus } from "../term/agentstatus";

export type AgentsEnv = WaveEnvSubset<{
    electron: {
        setActiveTab: WaveEnv["electron"]["setActiveTab"];
        switchWorkspace: WaveEnv["electron"]["switchWorkspace"];
    };
    atoms: {
        workspace: WaveEnv["atoms"]["workspace"];
    };
    services: {
        workspace: WaveEnv["services"]["workspace"];
        object: WaveEnv["services"]["object"];
    };
}>;

type BlockLoc = {
    workspaceId: string;
    workspaceName: string;
    tabId: string;
    tabName: string;
    groupBlockId: string;
};

export type AgentRow = BlockLoc & {
    blockId: string;
    agent: string;
    project: string;
    cwd: string;
    status: AgentStatus;
    statusTs: number;
};

export type AgentFilter = "all" | "waiting" | "working" | "done";

const RefreshDebounceMs = 300;
const ClockTickMs = 15000;
const UnnamedWorkspace = "Unnamed workspace";

const StatusOrder: Record<AgentStatus, number> = { waiting: 0, working: 1, error: 2, done: 3 };

const AgentDisplayNames: Record<string, string> = {
    claude: "Claude Code",
    codex: "Codex",
    gemini: "Gemini CLI",
    opencode: "opencode",
    aider: "Aider",
    "cursor-agent": "Cursor Agent",
    amp: "Amp",
    qwen: "Qwen Code",
    goose: "Goose",
};

const StatusInfo: Record<AgentStatus, { label: string; icon: string; className: string }> = {
    waiting: { label: "Needs you", icon: "fa-solid fa-hand", className: "text-warning" },
    working: { label: "Working", icon: "fa-solid fa-gear", className: "text-accent" },
    done: { label: "Done", icon: "fa-solid fa-circle-check", className: "text-success" },
    error: { label: "Error", icon: "fa-solid fa-circle-exclamation", className: "text-error" },
};

function getPathBaseName(path: string): string {
    const trimmed = path.replace(/[\\/]+$/, "");
    if (trimmed === "") {
        return path;
    }
    const parts = trimmed.split(/[\\/]/);
    return parts[parts.length - 1] || trimmed;
}

export function formatDuration(ms: number): string {
    const sec = Math.max(0, Math.floor(ms / 1000));
    if (sec < 60) {
        return `${sec}s`;
    }
    const min = Math.floor(sec / 60);
    if (min < 60) {
        return `${min}m`;
    }
    const hours = Math.floor(min / 60);
    if (hours < 24) {
        const remMin = min % 60;
        return remMin === 0 ? `${hours}h` : `${hours}h ${remMin}m`;
    }
    return `${Math.floor(hours / 24)}d`;
}

export function sortAgentRows(rows: AgentRow[]): AgentRow[] {
    return [...rows].sort((a, b) => {
        const orderDiff = StatusOrder[a.status] - StatusOrder[b.status];
        if (orderDiff !== 0) {
            return orderDiff;
        }
        // whoever has been waiting longest goes first; finished ones newest first
        if (a.status === "waiting" || a.status === "working") {
            return (a.statusTs ?? 0) - (b.statusTs ?? 0);
        }
        return (b.statusTs ?? 0) - (a.statusTs ?? 0);
    });
}

export function filterAgentRows(rows: AgentRow[], filter: AgentFilter): AgentRow[] {
    switch (filter) {
        case "waiting":
            return rows.filter((r) => r.status === "waiting");
        case "working":
            return rows.filter((r) => r.status === "working");
        case "done":
            return rows.filter((r) => r.status === "done" || r.status === "error");
        default:
            return rows;
    }
}

function makeAgentRow(block: Block, loc: BlockLoc): AgentRow {
    const meta = block?.meta;
    const agent = meta?.["term:agentname"];
    const status = meta?.["term:agentstatus"] as AgentStatus;
    if (meta?.view !== "term" || isBlank(agent) || StatusInfo[status] == null) {
        return null;
    }
    const cwd = meta["cmd:cwd"] ?? "";
    return {
        ...loc,
        blockId: block.oid,
        agent,
        project: isBlank(cwd) ? loc.tabName : getPathBaseName(cwd),
        cwd,
        status,
        statusTs: meta["term:agentstatusts"] ?? 0,
    };
}

async function loadObjects<T extends WaveObj>(env: AgentsEnv, otype: string, ids: string[]): Promise<T[]> {
    if (ids == null || ids.length === 0) {
        return [];
    }
    const objs = await env.services.object.GetObjects(ids.map((id) => `${otype}:${id}`));
    return ((objs ?? []) as T[]).filter((obj) => obj != null);
}

export async function loadAgentRows(env: AgentsEnv): Promise<{ rows: AgentRow[]; locs: Map<string, BlockLoc> }> {
    const wsList = (await env.services.workspace.ListWorkspaces()) ?? [];
    const curWorkspace = globalStore.get(env.atoms.workspace);
    if (curWorkspace != null && !wsList.some((entry) => entry.workspaceid === curWorkspace.oid)) {
        wsList.unshift({ workspaceid: curWorkspace.oid, windowid: "current" });
    }
    const rows: AgentRow[] = [];
    const locs = new Map<string, BlockLoc>();
    for (const entry of wsList) {
        const ws = await env.services.workspace.GetWorkspace(entry.workspaceid);
        if (ws == null) {
            continue;
        }
        const wsName = isBlank(ws.name) ? UnnamedWorkspace : ws.name;
        const tabs = await loadObjects<Tab>(env, "tab", ws.tabids);
        for (const tab of tabs) {
            const tabBlocks = await loadObjects<Block>(env, "block", tab.blockids);
            const groupIds = new Map<string, string>();
            for (const block of tabBlocks) {
                for (const subId of block.subblockids ?? []) {
                    groupIds.set(subId, block.oid);
                }
            }
            const subBlocks = await loadObjects<Block>(env, "block", Array.from(groupIds.keys()));
            for (const block of [...tabBlocks, ...subBlocks]) {
                if (block.meta?.view !== "term") {
                    continue;
                }
                const loc: BlockLoc = {
                    workspaceId: ws.oid,
                    workspaceName: wsName,
                    tabId: tab.oid,
                    tabName: tab.name,
                    groupBlockId: groupIds.get(block.oid),
                };
                locs.set(block.oid, loc);
                const row = makeAgentRow(block, loc);
                if (row != null) {
                    rows.push(row);
                }
            }
        }
    }
    return { rows, locs };
}

export class AgentsViewModel implements ViewModel {
    viewType: string;
    blockId: string;
    env: AgentsEnv;

    viewIcon = jotai.atom<string>("robot");
    viewName = jotai.atom<string>("Agents");
    noPadding = jotai.atom<boolean>(true);
    rowsAtom = jotai.atom<AgentRow[]>(null) as jotai.PrimitiveAtom<AgentRow[]>;
    filterAtom = jotai.atom<AgentFilter>("all") as jotai.PrimitiveAtom<AgentFilter>;
    errorAtom = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    nowAtom = jotai.atom<number>(Date.now()) as jotai.PrimitiveAtom<number>;

    blockLocs = new Map<string, BlockLoc>();
    disposed = false;
    dirty = false;
    refreshTimer: ReturnType<typeof setTimeout> = null;
    clockTimer: ReturnType<typeof setInterval> = null;
    unsubFns: (() => void)[] = [];

    constructor({ blockId, waveEnv }: ViewModelInitType) {
        this.viewType = "agents";
        this.blockId = blockId;
        this.env = waveEnv;
        fireAndForget(() => this.refresh());
        this.unsubFns.push(
            waveEventSubscribeSingle({
                eventType: "waveobj:update",
                handler: (event) => this.handleObjUpdate(event.data as WaveObjUpdate),
            })
        );
        this.unsubFns.push(
            onStaticTabActivated(() => {
                globalStore.set(this.nowAtom, Date.now());
                if (this.dirty) {
                    this.scheduleRefresh();
                }
            })
        );
        this.unsubFns.push(globalStore.sub(staticTabActiveAtom, () => this.updateClock()));
        this.updateClock();
    }

    get viewComponent(): ViewComponent {
        return AgentsView;
    }

    // Status changes arrive as block updates that every renderer already receives, so most of them patch a row
    // in place; only new blocks or tab/workspace changes need the full walk.
    handleObjUpdate(update: WaveObjUpdate) {
        if (this.disposed || update == null) {
            return;
        }
        if (update.otype === "tab" || update.otype === "workspace") {
            this.scheduleRefresh();
            return;
        }
        if (update.otype !== "block") {
            return;
        }
        if (!isStaticTabActive()) {
            this.dirty = true;
            return;
        }
        const rows = globalStore.get(this.rowsAtom);
        if (rows == null) {
            return;
        }
        if (update.updatetype === "delete") {
            if (rows.some((r) => r.blockId === update.oid)) {
                globalStore.set(
                    this.rowsAtom,
                    rows.filter((r) => r.blockId !== update.oid)
                );
            }
            return;
        }
        const block = update.obj as Block;
        if (block?.meta?.view !== "term") {
            return;
        }
        const loc = this.blockLocs.get(update.oid);
        if (loc == null) {
            if (!isBlank(block.meta["term:agentname"])) {
                this.scheduleRefresh();
            }
            return;
        }
        const newRow = makeAgentRow(block, loc);
        const idx = rows.findIndex((r) => r.blockId === update.oid);
        if (idx < 0 && newRow == null) {
            return;
        }
        const newRows = rows.filter((r) => r.blockId !== update.oid);
        if (newRow != null) {
            newRows.push(newRow);
        }
        globalStore.set(this.rowsAtom, sortAgentRows(newRows));
        globalStore.set(this.nowAtom, Date.now());
    }

    scheduleRefresh() {
        if (this.disposed) {
            return;
        }
        if (!isStaticTabActive()) {
            this.dirty = true;
            return;
        }
        if (this.refreshTimer != null) {
            return;
        }
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = null;
            this.dirty = false;
            fireAndForget(() => this.refresh());
        }, RefreshDebounceMs);
    }

    // "how long" only needs to move while someone can see it
    updateClock() {
        const active = isStaticTabActive();
        if (active && this.clockTimer == null && !this.disposed) {
            this.clockTimer = setInterval(() => globalStore.set(this.nowAtom, Date.now()), ClockTickMs);
            return;
        }
        if (!active && this.clockTimer != null) {
            clearInterval(this.clockTimer);
            this.clockTimer = null;
        }
    }

    async refresh() {
        if (this.disposed) {
            return;
        }
        try {
            const { rows, locs } = await this.loadRows();
            if (this.disposed) {
                return;
            }
            this.blockLocs = locs;
            globalStore.set(this.rowsAtom, sortAgentRows(rows));
            globalStore.set(this.errorAtom, null);
            globalStore.set(this.nowAtom, Date.now());
        } catch (e) {
            if (this.disposed) {
                return;
            }
            globalStore.set(this.errorAtom, String(e));
        }
    }

    loadRows(): Promise<{ rows: AgentRow[]; locs: Map<string, BlockLoc> }> {
        return loadAgentRows(this.env);
    }

    async goToAgent(row: AgentRow) {
        if (row.groupBlockId != null) {
            await RpcApi.SetMetaCommand(TabRpcClient, {
                oref: `block:${row.groupBlockId}`,
                meta: { "blockgroup:active": row.blockId },
            });
        }
        const curWorkspace = globalStore.get(this.env.atoms.workspace);
        if (curWorkspace?.oid === row.workspaceId) {
            this.env.electron.setActiveTab(row.tabId);
            return;
        }
        await this.env.services.workspace.SetActiveTab(row.workspaceId, row.tabId);
        this.env.electron.switchWorkspace(row.workspaceId);
    }

    dispose() {
        this.disposed = true;
        if (this.refreshTimer != null) {
            clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
        if (this.clockTimer != null) {
            clearInterval(this.clockTimer);
            this.clockTimer = null;
        }
        for (const fn of this.unsubFns) {
            fn();
        }
        this.unsubFns = [];
    }
}

function getStatusTimeText(row: AgentRow, now: number): string {
    if (!row.statusTs) {
        return "";
    }
    const dur = formatDuration(now - row.statusTs);
    switch (row.status) {
        case "waiting":
            return `waiting ${dur}`;
        case "working":
            return `for ${dur}`;
        default:
            return `${dur} ago`;
    }
}

const FilterButton = ({
    label,
    count,
    active,
    highlight,
    onClick,
}: {
    label: string;
    count: number;
    active: boolean;
    highlight?: boolean;
    onClick: () => void;
}) => {
    return (
        <button
            className={cn(
                "flex items-center gap-1.5 rounded px-2 py-0.5 text-xs cursor-pointer transition-colors border",
                active
                    ? "bg-accent/20 border-accent/60 text-primary"
                    : "border-transparent text-secondary hover:text-primary hover:bg-hover"
            )}
            onClick={onClick}
        >
            {label}
            <span
                className={cn(
                    "rounded-full px-1.5 text-[10px] leading-4",
                    highlight && count > 0 ? "bg-warning text-black font-semibold" : "bg-panel text-muted"
                )}
            >
                {count}
            </span>
        </button>
    );
};

const AgentRowView = React.memo(({ row, now, model }: { row: AgentRow; now: number; model: AgentsViewModel }) => {
    const info = StatusInfo[row.status];
    const agentName = AgentDisplayNames[row.agent] ?? row.agent;
    return (
        <div
            className={cn(
                "group flex items-center gap-3 rounded px-3 py-1.5 hover:bg-hover cursor-pointer",
                row.status === "waiting" && "bg-warning/10"
            )}
            title={`Go to ${row.workspaceName} / ${row.tabName}${row.cwd ? `\n${row.cwd}` : ""}`}
            onClick={() => fireAndForget(() => model.goToAgent(row))}
        >
            <i className={cn(info.icon, info.className, "w-4 text-center shrink-0")} />
            <span className="font-semibold text-primary truncate min-w-0 shrink">{row.project}</span>
            <span className="text-xs text-secondary rounded bg-panel border border-border px-1.5 shrink-0">
                {agentName}
            </span>
            <span className="text-xs text-muted truncate min-w-0">
                {row.workspaceName} / {row.tabName}
            </span>
            <div className="flex-grow" />
            <span className={cn("text-xs shrink-0", info.className)}>{info.label}</span>
            <span className="text-xs text-muted shrink-0 w-[72px] text-right">{getStatusTimeText(row, now)}</span>
        </div>
    );
});
AgentRowView.displayName = "AgentRowView";

const EmptyMessages: Record<AgentFilter, string> = {
    all: "No agent is running. Start claude, codex, gemini, opencode or aider in any terminal and it shows up here, with whether it is working, needs you or is done.",
    waiting: "Nobody needs you right now.",
    working: "No agent is working right now.",
    done: "No agent has finished yet.",
};

const AgentsView: React.FC<ViewComponentProps<AgentsViewModel>> = ({ model }) => {
    const rows = jotai.useAtomValue(model.rowsAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const now = jotai.useAtomValue(model.nowAtom);
    const [filter, setFilter] = jotai.useAtom(model.filterAtom);

    if (rows == null) {
        return (
            <div className="flex h-full w-full items-center justify-center text-muted">
                {error ? `Error: ${error}` : "Loading..."}
            </div>
        );
    }
    const shown = filterAgentRows(rows, filter);
    const filters: { key: AgentFilter; label: string; highlight?: boolean }[] = [
        { key: "all", label: "All" },
        { key: "waiting", label: "Needs you", highlight: true },
        { key: "working", label: "Working" },
        { key: "done", label: "Done" },
    ];
    return (
        <div className="flex h-full w-full flex-col overflow-hidden">
            <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-border">
                {filters.map((f) => (
                    <FilterButton
                        key={f.key}
                        label={f.label}
                        count={filterAgentRows(rows, f.key).length}
                        active={filter === f.key}
                        highlight={f.highlight}
                        onClick={() => setFilter(f.key)}
                    />
                ))}
            </div>
            <GoalsPanel />
            {error && <div className="px-3 pt-2 text-xs text-error">{error}</div>}
            <div className="flex flex-col gap-0.5 overflow-auto p-1.5">
                {shown.length === 0 && <div className="px-3 py-2 text-sm text-muted">{EmptyMessages[filter]}</div>}
                {shown.map((row) => (
                    <AgentRowView key={row.blockId} row={row} now={now} model={model} />
                ))}
            </div>
        </div>
    );
};
