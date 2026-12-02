// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import { isStaticTabActive, onStaticTabActivated } from "@/app/store/tabactive";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { WorkspaceIcon } from "@/app/tab/workspaceicon";
import { WaveEnv, WaveEnvSubset } from "@/app/waveenv/waveenv";
import { cn, fireAndForget, isBlank, isLocalConnName } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";

type ProjectsEnv = WaveEnvSubset<{
    electron: {
        setActiveTab: WaveEnv["electron"]["setActiveTab"];
        getConfigDir: WaveEnv["electron"]["getConfigDir"];
        switchWorkspace: WaveEnv["electron"]["switchWorkspace"];
    };
    atoms: {
        workspace: WaveEnv["atoms"]["workspace"];
        fullConfigAtom: WaveEnv["atoms"]["fullConfigAtom"];
    };
    services: {
        workspace: WaveEnv["services"]["workspace"];
        object: WaveEnv["services"]["object"];
    };
    createBlock: WaveEnv["createBlock"];
}>;

type ProjectLocation = {
    workspaceId: string;
    workspaceName: string;
    tabId: string;
    tabName: string;
    blockId: string;
};

type ProjectEntry = {
    key: string;
    name: string;
    cwd: string;
    connection: string;
    locations: ProjectLocation[];
};

type WorkspaceSummary = {
    oid: string;
    name: string;
    icon: string;
    color: string;
    tabCount: number;
    termCount: number;
    isOpen: boolean;
};

type RecentEntry = ProjectEntry & {
    lastUsed: number;
    useCount: number;
};

type ProjectsData = {
    workspaces: WorkspaceSummary[];
    projects: ProjectEntry[];
    recents: RecentEntry[];
    tabCount: number;
    termCount: number;
};

type SavedProject = ProjectConfigType & { key: string };

const RefreshDebounceMs = 750;
const MaxRecentsShown = 15;
const UnnamedWorkspace = "Unnamed workspace";

function getPathBaseName(path: string): string {
    const trimmed = path.replace(/[\\/]+$/, "");
    if (trimmed === "") {
        return path;
    }
    const parts = trimmed.split(/[\\/]/);
    return parts[parts.length - 1] || trimmed;
}

export function makeProjectKey(name: string, existingKeys: string[]): string {
    const base =
        name
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "project";
    let key = base;
    let suffix = 2;
    while (existingKeys.includes(key)) {
        key = `${base}-${suffix}`;
        suffix++;
    }
    return key;
}

export function sortSavedProjects(projects: Record<string, ProjectConfigType>): SavedProject[] {
    return Object.entries(projects ?? {})
        .filter(([, project]) => project != null && !isBlank(project.dir))
        .map(([key, project]) => ({ ...project, key }))
        .sort((a, b) => {
            const orderDiff = (a["display:order"] ?? 0) - (b["display:order"] ?? 0);
            if (orderDiff !== 0) {
                return orderDiff;
            }
            return (a.name || a.key).localeCompare(b.name || b.key);
        });
}

export function formatRelativeTime(ms: number, now: number): string {
    const diffSec = Math.max(0, Math.floor((now - ms) / 1000));
    if (diffSec < 60) {
        return "just now";
    }
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) {
        return `${diffMin}m ago`;
    }
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) {
        return `${diffHours}h ago`;
    }
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) {
        return `${diffDays}d ago`;
    }
    return new Date(ms).toLocaleDateString();
}

function normalizeConnName(conn: string): string {
    if (isBlank(conn) || isLocalConnName(conn)) {
        return "local";
    }
    return conn;
}

function getWorkspaceName(ws: Workspace): string {
    return isBlank(ws.name) ? UnnamedWorkspace : ws.name;
}

async function loadObjects<T extends WaveObj>(env: ProjectsEnv, otype: string, ids: string[]): Promise<T[]> {
    if (ids == null || ids.length === 0) {
        return [];
    }
    const objs = await env.services.object.GetObjects(ids.map((id) => `${otype}:${id}`));
    return ((objs ?? []) as T[]).filter((obj) => obj != null);
}

function getBlockProjectDir(block: Block): string {
    if (block.meta?.view === "term") {
        return block.meta["cmd:cwd"];
    }
    if (block.meta?.view === "projectexplorer") {
        return block.meta.file;
    }
    return null;
}

async function loadProjectsData(env: ProjectsEnv): Promise<ProjectsData> {
    const wsList = (await env.services.workspace.ListWorkspaces()) ?? [];
    // ListWorkspaces only returns saved workspaces, but the unsaved one in this window still has projects
    const curWorkspace = globalStore.get(env.atoms.workspace);
    if (curWorkspace != null && !wsList.some((entry) => entry.workspaceid === curWorkspace.oid)) {
        wsList.unshift({ workspaceid: curWorkspace.oid, windowid: "current" });
    }
    const workspaces: WorkspaceSummary[] = [];
    const projectMap = new Map<string, ProjectEntry>();
    let tabCount = 0;
    let termCount = 0;
    for (const entry of wsList) {
        const ws = await env.services.workspace.GetWorkspace(entry.workspaceid);
        if (ws == null) {
            continue;
        }
        const tabs = await loadObjects<Tab>(env, "tab", ws.tabids);
        const wsName = getWorkspaceName(ws);
        let wsTermCount = 0;
        for (const tab of tabs) {
            const tabBlocks = await loadObjects<Block>(env, "block", tab.blockids);
            // terminals inside a terminal window are sub-blocks of it
            const subBlocks = await loadObjects<Block>(
                env,
                "block",
                tabBlocks.flatMap((block) => block.subblockids ?? [])
            );
            for (const block of [...tabBlocks, ...subBlocks]) {
                if (block.meta?.view === "term") {
                    wsTermCount++;
                }
                const cwd = getBlockProjectDir(block);
                if (isBlank(cwd)) {
                    continue;
                }
                const connection = normalizeConnName(block.meta?.connection);
                const key = `${connection}|${cwd}`;
                let project = projectMap.get(key);
                if (project == null) {
                    project = { key, name: getPathBaseName(cwd), cwd, connection, locations: [] };
                    projectMap.set(key, project);
                }
                project.locations.push({
                    workspaceId: ws.oid,
                    workspaceName: wsName,
                    tabId: tab.oid,
                    tabName: tab.name,
                    blockId: block.oid,
                });
            }
        }
        tabCount += tabs.length;
        termCount += wsTermCount;
        workspaces.push({
            oid: ws.oid,
            name: wsName,
            icon: ws.icon,
            color: ws.color,
            tabCount: tabs.length,
            termCount: wsTermCount,
            isOpen: !isBlank(entry.windowid),
        });
    }
    const projects = Array.from(projectMap.values()).sort((a, b) => {
        if (b.locations.length !== a.locations.length) {
            return b.locations.length - a.locations.length;
        }
        return a.name.localeCompare(b.name);
    });
    let recentList: RecentProject[] = [];
    try {
        recentList = (await env.services.workspace.ListRecentProjects()) ?? [];
    } catch (e) {
        console.log("error loading recent projects", e);
    }
    const recents: RecentEntry[] = recentList.slice(0, MaxRecentsShown).map((rp) => {
        const connection = normalizeConnName(rp.connection);
        const key = `${connection}|${rp.dir}`;
        return {
            key,
            name: getPathBaseName(rp.dir),
            cwd: rp.dir,
            connection,
            locations: projectMap.get(key)?.locations ?? [],
            lastUsed: rp.lastused,
            useCount: rp.usecount,
        };
    });
    return { workspaces, projects, recents, tabCount, termCount };
}

export class ProjectsViewModel implements ViewModel {
    viewType: string;
    blockId: string;
    env: ProjectsEnv;

    viewIcon = jotai.atom<string>("folder-tree");
    savedProjectsAtom: jotai.Atom<SavedProject[]>;
    viewName = jotai.atom<string>("Projects");
    noPadding = jotai.atom<boolean>(true);
    dataAtom = jotai.atom<ProjectsData>(null) as jotai.PrimitiveAtom<ProjectsData>;
    errorAtom = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;

    endIconButtons: jotai.Atom<IconButtonDecl[]>;

    disposed = false;
    refreshTimer: ReturnType<typeof setTimeout> = null;
    dirty = false;
    unsubFns: (() => void)[] = [];

    constructor({ blockId, waveEnv }: ViewModelInitType) {
        this.viewType = "projects";
        this.blockId = blockId;
        this.env = waveEnv;
        this.savedProjectsAtom = jotai.atom((get) => sortSavedProjects(get(this.env.atoms.fullConfigAtom)?.projects));
        this.endIconButtons = jotai.atom<IconButtonDecl[]>([
            {
                elemtype: "iconbutton",
                icon: "gauge-high",
                title: "Add CPU/Memory and Processes blocks to this tab",
                click: () => fireAndForget(() => this.addSystemBlocks()),
            },
            {
                elemtype: "iconbutton",
                icon: "rotate-right",
                title: "Refresh",
                click: () => fireAndForget(() => this.refresh()),
            },
        ]);
        fireAndForget(() => this.refresh());
        // Reloading every workspace, tab and block on a timer cost a burst of RPCs every few seconds; the
        // list only changes when one of those objects does, and every renderer already receives those updates.
        this.unsubFns.push(
            waveEventSubscribeSingle({
                eventType: "waveobj:update",
                handler: (event) => {
                    const otype = event.data?.otype;
                    if (otype !== "workspace" && otype !== "tab" && otype !== "block" && otype !== "window") {
                        return;
                    }
                    this.scheduleRefresh();
                },
            })
        );
        this.unsubFns.push(
            onStaticTabActivated(() => {
                if (this.dirty) {
                    this.scheduleRefresh();
                }
            })
        );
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

    get viewComponent(): ViewComponent {
        return ProjectsView;
    }

    async refresh() {
        if (this.disposed) {
            return;
        }
        try {
            const data = await loadProjectsData(this.env);
            if (this.disposed) {
                return;
            }
            globalStore.set(this.dataAtom, data);
            globalStore.set(this.errorAtom, null);
        } catch (e) {
            if (this.disposed) {
                return;
            }
            globalStore.set(this.errorAtom, String(e));
        }
    }

    async addSystemBlocks() {
        await this.env.createBlock({ meta: { view: "sysinfo", "sysinfo:type": "CPU + Mem" } });
        await this.env.createBlock({ meta: { view: "processviewer" } });
    }

    openLocation(loc: ProjectLocation) {
        const curWorkspace = globalStore.get(this.env.atoms.workspace);
        if (curWorkspace?.oid === loc.workspaceId) {
            this.env.electron.setActiveTab(loc.tabId);
            return;
        }
        this.env.electron.switchWorkspace(loc.workspaceId);
    }

    openWorkspace(workspaceId: string) {
        const curWorkspace = globalStore.get(this.env.atoms.workspace);
        if (curWorkspace?.oid === workspaceId) {
            return;
        }
        this.env.electron.switchWorkspace(workspaceId);
    }

    findSavedProject(project: ProjectEntry): SavedProject {
        const saved = globalStore.get(this.savedProjectsAtom);
        return saved.find(
            (sp) => sp.dir === project.cwd && normalizeConnName(sp.connection) === normalizeConnName(project.connection)
        );
    }

    async saveProject(project: ProjectEntry) {
        if (this.findSavedProject(project) != null) {
            return;
        }
        const fullConfig = globalStore.get(this.env.atoms.fullConfigAtom);
        const key = makeProjectKey(project.name, Object.keys(fullConfig?.projects ?? {}));
        const newProject: ProjectConfigType = {
            name: project.name,
            dir: project.cwd,
        };
        const defaultAgent = fullConfig?.settings?.["project:defaultagent"];
        if (!isBlank(defaultAgent)) {
            newProject.agentcmd = defaultAgent;
        }
        if (project.connection !== "local") {
            newProject.connection = project.connection;
        }
        await this.env.services.workspace.SaveProject(key, newProject);
    }

    async openRecentProject(project: RecentEntry) {
        const workspace = globalStore.get(this.env.atoms.workspace);
        if (workspace == null) {
            return;
        }
        try {
            const connection = project.connection === "local" ? "" : project.connection;
            const tabId = await this.env.services.workspace.CreateProjectTabForDir(
                workspace.oid,
                project.cwd,
                connection
            );
            this.env.electron.setActiveTab(tabId);
        } catch (e) {
            globalStore.set(this.errorAtom, String(e));
        }
    }

    async removeRecentProject(project: RecentEntry) {
        await this.env.services.workspace.RemoveRecentProject(project.connection, project.cwd);
        await this.refresh();
    }

    async removeProject(key: string) {
        await this.env.services.workspace.SaveProject(key, null);
    }

    async openSavedProject(project: SavedProject) {
        const workspace = globalStore.get(this.env.atoms.workspace);
        if (workspace == null) {
            return;
        }
        try {
            const tabId = await this.env.services.workspace.CreateProjectTab(workspace.oid, project.key);
            this.env.electron.setActiveTab(tabId);
        } catch (e) {
            globalStore.set(this.errorAtom, String(e));
        }
    }

    openProjectsConfig() {
        const path = `${this.env.electron.getConfigDir()}/projects.json`;
        fireAndForget(() => this.env.createBlock({ meta: { view: "preview", file: path } }));
    }

    openTerminalAt(project: ProjectEntry) {
        const meta: MetaType = { view: "term", controller: "shell", "cmd:cwd": project.cwd };
        if (project.connection !== "local") {
            meta.connection = project.connection;
        }
        fireAndForget(() => this.env.createBlock({ meta }));
    }

    dispose() {
        this.disposed = true;
        if (this.refreshTimer != null) {
            clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
        for (const fn of this.unsubFns) {
            fn();
        }
        this.unsubFns = [];
    }
}

const StatCard = React.memo(({ label, value }: { label: string; value: number }) => {
    return (
        <div className="flex flex-col rounded border border-border px-3 py-2 min-w-[90px]">
            <span className="text-xl font-semibold text-primary">{value}</span>
            <span className="text-xs text-muted">{label}</span>
        </div>
    );
});
StatCard.displayName = "StatCard";

const ProjectRow = React.memo(({ project, model }: { project: ProjectEntry; model: ProjectsViewModel }) => {
    const savedProjects = jotai.useAtomValue(model.savedProjectsAtom);
    const isSaved = savedProjects.some(
        (sp) => sp.dir === project.cwd && normalizeConnName(sp.connection) === project.connection
    );
    return (
        <div className="group flex flex-col gap-1 rounded px-3 py-2 hover:bg-hover">
            <div className="flex items-center gap-2">
                <i className="fa-solid fa-folder text-accent" />
                <span className="font-semibold text-primary truncate">{project.name}</span>
                {project.connection !== "local" && (
                    <span className="text-xs text-muted rounded border border-border px-1">{project.connection}</span>
                )}
                <div className="flex-grow" />
                {!isSaved && (
                    <button
                        className="opacity-0 group-hover:opacity-100 text-secondary hover:text-primary cursor-pointer transition-opacity"
                        title="Save as project (opens with explorer and auxiliary terminal)"
                        onClick={() => fireAndForget(() => model.saveProject(project))}
                    >
                        <i className="fa-regular fa-bookmark" />
                    </button>
                )}
                <button
                    className="opacity-0 group-hover:opacity-100 text-secondary hover:text-primary cursor-pointer transition-opacity"
                    title="Open a new terminal here"
                    onClick={() => model.openTerminalAt(project)}
                >
                    <i className="fa-solid fa-terminal" />
                </button>
            </div>
            <div className="text-xs text-muted truncate" title={project.cwd}>
                {project.cwd}
            </div>
            <div className="flex flex-wrap gap-1">
                {project.locations.map((loc) => (
                    <button
                        key={loc.blockId}
                        className="text-xs rounded bg-panel border border-border px-2 py-0.5 text-secondary hover:text-primary hover:bg-hoverbg cursor-pointer"
                        title="Go to this terminal's tab"
                        onClick={() => model.openLocation(loc)}
                    >
                        {loc.workspaceName} / {loc.tabName}
                    </button>
                ))}
            </div>
        </div>
    );
});
ProjectRow.displayName = "ProjectRow";

const HoverIconButton = ({
    icon,
    title,
    onClick,
    danger,
}: {
    icon: string;
    title: string;
    onClick: () => void;
    danger?: boolean;
}) => {
    return (
        <button
            className={cn(
                "opacity-0 group-hover:opacity-100 text-secondary cursor-pointer transition-opacity",
                danger ? "hover:text-error" : "hover:text-primary"
            )}
            title={title}
            onClick={(e) => {
                e.stopPropagation();
                onClick();
            }}
        >
            <i className={icon} />
        </button>
    );
};

const RecentProjectRow = React.memo(
    ({ project, model, now }: { project: RecentEntry; model: ProjectsViewModel; now: number }) => {
        const savedProjects = jotai.useAtomValue(model.savedProjectsAtom);
        const isSaved = savedProjects.some(
            (sp) => sp.dir === project.cwd && normalizeConnName(sp.connection) === project.connection
        );
        const firstLoc = project.locations[0];
        return (
            <div
                className="group flex items-center gap-2 rounded px-3 py-1.5 hover:bg-hover cursor-pointer"
                title={`Open ${project.cwd} with explorer and auxiliary terminal`}
                onClick={() => fireAndForget(() => model.openRecentProject(project))}
            >
                <i className={cn("fa-solid fa-clock-rotate-left", isSaved ? "text-accent" : "text-secondary")} />
                <span className="font-semibold text-primary truncate shrink-0 max-w-[40%]">{project.name}</span>
                {project.connection !== "local" && (
                    <span className="text-xs text-muted rounded border border-border px-1 shrink-0">
                        {project.connection}
                    </span>
                )}
                <span className="text-xs text-muted truncate">{project.cwd}</span>
                <div className="flex-grow" />
                {firstLoc != null && (
                    <button
                        className="text-xs rounded bg-panel border border-border px-1.5 text-secondary hover:text-primary cursor-pointer shrink-0"
                        title={`Go to ${firstLoc.workspaceName} / ${firstLoc.tabName}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            model.openLocation(firstLoc);
                        }}
                    >
                        open
                    </button>
                )}
                <span className="text-xs text-muted shrink-0">{formatRelativeTime(project.lastUsed, now)}</span>
                {isSaved ? (
                    <i className="fa-solid fa-bookmark text-accent text-xs" title="Saved project" />
                ) : (
                    <HoverIconButton
                        icon="fa-regular fa-bookmark"
                        title="Pin as saved project"
                        onClick={() => fireAndForget(() => model.saveProject(project))}
                    />
                )}
                <HoverIconButton
                    icon="fa-solid fa-xmark"
                    title="Remove from recent projects"
                    danger
                    onClick={() => fireAndForget(() => model.removeRecentProject(project))}
                />
            </div>
        );
    }
);
RecentProjectRow.displayName = "RecentProjectRow";

const SavedProjectRow = React.memo(({ project, model }: { project: SavedProject; model: ProjectsViewModel }) => {
    const connLabel = normalizeConnName(project.connection);
    return (
        <div
            className="group flex items-center gap-2 rounded px-3 py-1.5 hover:bg-hover cursor-pointer"
            title={`Open ${project.dir} with explorer, auxiliary terminal${project.agentcmd ? ` and "${project.agentcmd}"` : ""}`}
            onClick={() => fireAndForget(() => model.openSavedProject(project))}
        >
            <i className="fa-solid fa-bookmark text-accent" />
            <span className="font-semibold text-primary truncate">{project.name || project.key}</span>
            {connLabel !== "local" && (
                <span className="text-xs text-muted rounded border border-border px-1">{connLabel}</span>
            )}
            <span className="text-xs text-muted truncate">{project.dir}</span>
            <div className="flex-grow" />
            {project.agentcmd && (
                <span className="text-xs font-mono text-secondary rounded bg-panel border border-border px-1.5">
                    {project.agentcmd}
                </span>
            )}
            <button
                className="opacity-0 group-hover:opacity-100 text-secondary hover:text-error cursor-pointer transition-opacity"
                title="Remove from saved projects"
                onClick={(e) => {
                    e.stopPropagation();
                    fireAndForget(() => model.removeProject(project.key));
                }}
            >
                <i className="fa-solid fa-xmark" />
            </button>
        </div>
    );
});
SavedProjectRow.displayName = "SavedProjectRow";

const WorkspaceRow = React.memo(
    ({ ws, isCurrent, model }: { ws: WorkspaceSummary; isCurrent: boolean; model: ProjectsViewModel }) => {
        return (
            <div
                className={cn(
                    "flex items-center gap-2 rounded px-3 py-1.5 hover:bg-hover cursor-pointer",
                    isCurrent && "bg-hover"
                )}
                onClick={() => model.openWorkspace(ws.oid)}
            >
                <WorkspaceIcon icon={ws.icon} defaultIcon="circle" color={ws.color} />
                <span className="text-primary truncate">{ws.name}</span>
                {isCurrent && <span className="text-xs text-accent">current</span>}
                <div className="flex-grow" />
                <span className="text-xs text-muted">
                    {ws.tabCount} tabs · {ws.termCount} terms
                </span>
            </div>
        );
    }
);
WorkspaceRow.displayName = "WorkspaceRow";

const ProjectsView: React.FC<ViewComponentProps<ProjectsViewModel>> = ({ model }) => {
    const data = jotai.useAtomValue(model.dataAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const curWorkspace = jotai.useAtomValue(model.env.atoms.workspace);
    const savedProjects = jotai.useAtomValue(model.savedProjectsAtom);
    const now = Date.now();

    if (data == null) {
        return (
            <div className="flex h-full w-full items-center justify-center text-muted">
                {error ? `Error: ${error}` : "Loading..."}
            </div>
        );
    }
    return (
        <div className="flex h-full w-full flex-col gap-4 overflow-auto p-3">
            <div className="flex flex-wrap gap-2">
                <StatCard label="recent projects" value={data.recents.length} />
                <StatCard label="active projects" value={data.projects.length} />
                <StatCard label="workspaces" value={data.workspaces.length} />
                <StatCard label="tabs" value={data.tabCount} />
                <StatCard label="terminals" value={data.termCount} />
            </div>
            {error && <div className="text-xs text-error">{error}</div>}
            <div className="flex flex-col gap-1">
                <div className="flex items-center px-3">
                    <span className="text-xs uppercase tracking-wide text-muted">Saved projects</span>
                    <div className="flex-grow" />
                    <button
                        className="text-xs text-secondary hover:text-primary cursor-pointer"
                        title="Edit projects.json (name, dir, connection, agentcmd)"
                        onClick={() => model.openProjectsConfig()}
                    >
                        <i className="fa-solid fa-pen-to-square mr-1" />
                        Edit
                    </button>
                </div>
                {savedProjects.length === 0 && (
                    <div className="px-3 text-sm text-muted">
                        Hover an active project below and click the bookmark to save it. Saved projects open in a new
                        tab with the explorer and an auxiliary terminal. To start an agent automatically, set agentcmd
                        in projects.json.
                    </div>
                )}
                {savedProjects.map((project) => (
                    <SavedProjectRow key={project.key} project={project} model={model} />
                ))}
            </div>
            <div className="flex flex-col gap-1">
                <div className="text-xs uppercase tracking-wide text-muted px-3">Recent projects</div>
                {data.recents.length === 0 && (
                    <div className="px-3 text-sm text-muted">
                        Git repositories you cd into and folders you open in the explorer show up here, most recent
                        first.
                    </div>
                )}
                {data.recents.map((project) => (
                    <RecentProjectRow key={project.key} project={project} model={model} now={now} />
                ))}
            </div>
            <div className="flex flex-col gap-1">
                <div className="text-xs uppercase tracking-wide text-muted px-3">Active projects</div>
                {data.projects.length === 0 && (
                    <div className="px-3 text-sm text-muted">No terminal is open in a project folder right now.</div>
                )}
                {data.projects.map((project) => (
                    <ProjectRow key={project.key} project={project} model={model} />
                ))}
            </div>
            <div className="flex flex-col gap-1">
                <div className="text-xs uppercase tracking-wide text-muted px-3">Workspaces</div>
                {data.workspaces.map((ws) => (
                    <WorkspaceRow key={ws.oid} ws={ws} isCurrent={curWorkspace?.oid === ws.oid} model={model} />
                ))}
            </div>
        </div>
    );
};
