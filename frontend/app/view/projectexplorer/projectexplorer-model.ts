// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { createBlockSplitHorizontally } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import * as WOS from "@/app/store/wos";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import type { TreeNodeData } from "@/app/treeview/treeview";
import {
    BlockGroupView,
    createEditorBeside,
    findGroupInTab,
    getLayoutBlockId,
    GroupKindEditor,
    makeEditorGroupDef,
    openInEditorGroup,
} from "@/app/view/blockgroup/blockgroup-util";
import { makeGitDecorations } from "@/app/view/git/git-util";
import { GitChangesViewModel, joinRepoPath } from "@/app/view/git/gitchanges";
import { MetaKeyAtomFnType, WaveEnv, WaveEnvSubset } from "@/app/waveenv/waveenv";
import { getLayoutModelForStaticTab } from "@/layout/lib/layoutModelHooks";
import { fireAndForget, isBlank, makeConnRoute } from "@/util/util";
import { formatRemoteUri } from "@/util/waveutil";
import * as jotai from "jotai";
import { ProjectExplorerView } from "./projectexplorer";
import { baseName, entriesToNodes } from "./projectexplorer-util";
import { exportWorkspaceTemplate, openInEditorSlot } from "./projectlayout";

export type ProjectExplorerEnv = WaveEnvSubset<{
    rpc: {
        FileListCommand: WaveEnv["rpc"]["FileListCommand"];
        FileInfoCommand: WaveEnv["rpc"]["FileInfoCommand"];
        SetMetaCommand: WaveEnv["rpc"]["SetMetaCommand"];
        RemoteGitStatusCommand: WaveEnv["rpc"]["RemoteGitStatusCommand"];
        RemoteGitFindReposCommand: WaveEnv["rpc"]["RemoteGitFindReposCommand"];
        RemoteSearchTextCommand: WaveEnv["rpc"]["RemoteSearchTextCommand"];
    };
    services: {
        workspace: WaveEnv["services"]["workspace"];
    };
    createBlock: WaveEnv["createBlock"];
    showContextMenu: WaveEnv["showContextMenu"];
    getBlockMetaKeyAtom: MetaKeyAtomFnType<"file" | "connection" | "projectexplorer:target">;
    getTabMetaKeyAtom: MetaKeyAtomFnType<"tab:cwd">;
}>;

export type ExplorerRoot = {
    path: string;
    nodes: Record<string, TreeNodeData>;
    rootIds: string[];
    capped: boolean;
};

export const DefaultRootPath = "~";
export const MaxDirEntries = 2000;
const EmptyDecorations = new Map<string, string>();

export type ExplorerMode = "files" | "changes" | "search";

const SearchMaxResults = 1000;
const SearchTimeoutMs = 30000;

export class ProjectExplorerViewModel implements ViewModel {
    viewType: string;
    blockId: string;
    tabId: string;
    env: ProjectExplorerEnv;

    viewIcon = jotai.atom<string>("folder-open");
    viewName = jotai.atom<string>("Explorer");
    manageConnection = jotai.atom<boolean>(true);
    filterOutNowsh = jotai.atom<boolean>(true);
    noPadding = jotai.atom<boolean>(true);

    rootAtom: jotai.PrimitiveAtom<ExplorerRoot> = jotai.atom<ExplorerRoot>(null) as jotai.PrimitiveAtom<ExplorerRoot>;
    loadingAtom: jotai.PrimitiveAtom<boolean> = jotai.atom<boolean>(true);
    errorAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    selectedPathAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    refreshVersionAtom: jotai.PrimitiveAtom<number> = jotai.atom<number>(0);
    modeAtom: jotai.PrimitiveAtom<ExplorerMode> = jotai.atom<ExplorerMode>(
        "files"
    ) as jotai.PrimitiveAtom<ExplorerMode>;

    searchQueryAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>("");
    searchCaseSensitiveAtom: jotai.PrimitiveAtom<boolean> = jotai.atom<boolean>(false);
    searchRegexAtom: jotai.PrimitiveAtom<boolean> = jotai.atom<boolean>(false);
    searchResultAtom: jotai.PrimitiveAtom<SearchTextRtnData> = jotai.atom<SearchTextRtnData>(
        null
    ) as jotai.PrimitiveAtom<SearchTextRtnData>;
    searchLoadingAtom: jotai.PrimitiveAtom<boolean> = jotai.atom<boolean>(false);
    searchErrorAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    searchFocusVersionAtom: jotai.PrimitiveAtom<number> = jotai.atom<number>(0);

    rootPath: jotai.Atom<string>;
    connection: jotai.Atom<string>;
    viewText: jotai.Atom<HeaderElem[]>;
    endIconButtons: jotai.Atom<IconButtonDecl[]>;
    gitDecorationsAtom: jotai.Atom<Map<string, string>>;
    changeCountAtom: jotai.Atom<number>;

    // The Changes tab and the tree's git badges share this model's polling, so there is one
    // "git status" per explorer no matter which tab is showing.
    gitModel: GitChangesViewModel;

    // Files and diffs open as tabs of a single editor window (a block group), so the tab doesn't fill up
    // with one block per file. In the project layout it sits above the agent terminal named by
    // projectexplorer:target; otherwise it goes beside the explorer.
    editorBlockId: string = null;
    editorGroupPromise: Promise<string> = null;
    loadEpoch = 0;
    searchEpoch = 0;
    lastRecordedRoot: string = null;
    disposed = false;

    constructor(initOpts: ViewModelInitType) {
        const { blockId, tabModel, waveEnv } = initOpts;
        this.viewType = "projectexplorer";
        this.blockId = blockId;
        this.tabId = tabModel?.tabId;
        this.env = waveEnv;
        this.gitModel = new GitChangesViewModel(initOpts);
        this.gitModel.openBlockOverride = (blockDef) => this.openInEditor(blockDef);
        this.gitDecorationsAtom = jotai.atom((get) => {
            const status = get(this.gitModel.statusAtom);
            if (status?.isrepo) {
                return makeGitDecorations(status.root, status.files);
            }
            const subs = get(this.gitModel.subReposAtom);
            if (!subs?.length) {
                return EmptyDecorations;
            }
            const merged = new Map<string, string>();
            for (const sub of subs) {
                const subStatus = get(sub.model.statusAtom);
                if (!subStatus?.isrepo || !subStatus.files?.length) {
                    continue;
                }
                for (const [path, badge] of makeGitDecorations(subStatus.root, subStatus.files)) {
                    merged.set(path, badge);
                }
                merged.set(subStatus.root, "•");
            }
            return merged.size === 0 ? EmptyDecorations : merged;
        });
        this.changeCountAtom = jotai.atom((get) => {
            const status = get(this.gitModel.statusAtom);
            if (status?.isrepo) {
                return status.files?.length ?? 0;
            }
            let count = 0;
            for (const sub of get(this.gitModel.subReposAtom) ?? []) {
                count += get(sub.model.statusAtom)?.files?.length ?? 0;
            }
            return count;
        });

        this.rootPath = jotai.atom((get) => {
            const file = get(this.env.getBlockMetaKeyAtom(blockId, "file"));
            return isBlank(file) ? DefaultRootPath : file;
        });
        this.connection = jotai.atom((get) => {
            const conn = get(this.env.getBlockMetaKeyAtom(blockId, "connection"));
            return isBlank(conn) ? null : conn;
        });
        this.viewText = jotai.atom((get) => {
            const rootPath = get(this.rootPath);
            return [
                {
                    elemtype: "text",
                    text: baseName(rootPath) || rootPath,
                    className: "projectexplorer-root",
                },
            ] as HeaderElem[];
        });
        this.endIconButtons = jotai.atom((get) => {
            const loading = get(this.loadingAtom);
            return [
                {
                    elemtype: "iconbutton",
                    icon: "terminal",
                    title: "Open Terminal in Project Root",
                    click: () => this.openTerminal(globalStore.get(this.rootPath)),
                },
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
        return ProjectExplorerView;
    }

    makeUri(path: string): string {
        return formatRemoteUri(path, globalStore.get(this.connection));
    }

    async listDir(dirPath: string, limit: number): Promise<{ nodes: TreeNodeData[]; capped: boolean }> {
        const entries = await this.env.rpc.FileListCommand(TabRpcClient, {
            path: this.makeUri(dirPath),
            opts: { limit: limit + 1 },
        });
        const nodes = entriesToNodes(dirPath, entries);
        const capped = nodes.length > limit;
        return { nodes: capped ? nodes.slice(0, limit) : nodes, capped };
    }

    async fetchDir(id: string, limit: number) {
        const { nodes, capped } = await this.listDir(id, limit);
        return { nodes, capped };
    }

    async loadRoot() {
        const epoch = ++this.loadEpoch;
        const rootPath = globalStore.get(this.rootPath);
        globalStore.set(this.loadingAtom, true);
        globalStore.set(this.errorAtom, null);
        try {
            const info = await this.env.rpc.FileInfoCommand(TabRpcClient, { info: { path: this.makeUri(rootPath) } });
            if (epoch !== this.loadEpoch || this.disposed) {
                return;
            }
            if (info?.notfound) {
                throw new Error(`Directory not found: ${rootPath}`);
            }
            if (info != null && !info.isdir) {
                throw new Error(`Not a directory: ${rootPath}`);
            }
            // FileInfo.dir is the parent directory even when the entry itself is a directory, so use path here.
            const dirPath = isBlank(info?.path) ? rootPath : info.path;
            const { nodes, capped } = await this.listDir(dirPath, MaxDirEntries);
            if (epoch !== this.loadEpoch || this.disposed) {
                return;
            }
            const nodeMap: Record<string, TreeNodeData> = {};
            for (const node of nodes) {
                nodeMap[node.id] = {
                    ...node,
                    parentId: null,
                    childrenStatus: node.isDirectory ? "unloaded" : "loaded",
                };
            }
            this.claimTabDir(dirPath, false);
            this.recordRecent(dirPath);
            globalStore.set(this.rootAtom, {
                path: dirPath,
                nodes: nodeMap,
                rootIds: nodes.map((node) => node.id),
                capped,
            });
        } catch (e) {
            if (epoch !== this.loadEpoch || this.disposed) {
                return;
            }
            globalStore.set(this.rootAtom, null);
            globalStore.set(this.errorAtom, e instanceof Error ? e.message : String(e));
        } finally {
            if (epoch === this.loadEpoch) {
                globalStore.set(this.loadingAtom, false);
            }
        }
    }

    // The first explorer opened in a tab makes its root the tab's directory, so new terminals and
    // file browsers in that tab start there. Remote roots are skipped because tab:cwd has no connection.
    claimTabDir(dirPath: string, force: boolean) {
        if (this.tabId == null || globalStore.get(this.connection) != null) {
            return;
        }
        const current = globalStore.get(this.env.getTabMetaKeyAtom(this.tabId, "tab:cwd"));
        if (!force && !isBlank(current)) {
            return;
        }
        if (current === dirPath) {
            return;
        }
        fireAndForget(() =>
            this.env.rpc.SetMetaCommand(TabRpcClient, { oref: `tab:${this.tabId}`, meta: { "tab:cwd": dirPath } })
        );
    }

    recordRecent(dirPath: string) {
        if (this.lastRecordedRoot === dirPath) {
            return;
        }
        this.lastRecordedRoot = dirPath;
        const conn = globalStore.get(this.connection) ?? "";
        fireAndForget(() => this.env.services.workspace.RecordRecentProject(conn, dirPath));
    }

    refresh() {
        globalStore.set(this.refreshVersionAtom, (v) => v + 1);
        fireAndForget(() => this.loadRoot());
        this.gitModel.refresh();
    }

    setMode(mode: ExplorerMode) {
        globalStore.set(this.modeAtom, mode);
        if (mode === "search") {
            globalStore.set(this.searchFocusVersionAtom, (v) => v + 1);
        }
    }

    async runSearch() {
        const epoch = ++this.searchEpoch;
        const query = globalStore.get(this.searchQueryAtom);
        if (isBlank(query)) {
            globalStore.set(this.searchResultAtom, null);
            globalStore.set(this.searchErrorAtom, null);
            globalStore.set(this.searchLoadingAtom, false);
            return;
        }
        globalStore.set(this.searchLoadingAtom, true);
        try {
            const result = await this.env.rpc.RemoteSearchTextCommand(
                TabRpcClient,
                {
                    path: globalStore.get(this.rootPath),
                    query,
                    casesensitive: globalStore.get(this.searchCaseSensitiveAtom),
                    regex: globalStore.get(this.searchRegexAtom),
                    maxresults: SearchMaxResults,
                },
                { route: makeConnRoute(globalStore.get(this.connection)), timeout: SearchTimeoutMs }
            );
            if (epoch !== this.searchEpoch || this.disposed) {
                return;
            }
            globalStore.set(this.searchResultAtom, result);
            globalStore.set(this.searchErrorAtom, null);
        } catch (e) {
            if (epoch !== this.searchEpoch || this.disposed) {
                return;
            }
            globalStore.set(this.searchResultAtom, null);
            globalStore.set(this.searchErrorAtom, e instanceof Error ? e.message : String(e));
        } finally {
            if (epoch === this.searchEpoch) {
                globalStore.set(this.searchLoadingAtom, false);
            }
        }
    }

    openSearchMatch(root: string, match: SearchTextMatch) {
        this.openFileAt(joinRepoPath(root, match.path), match.line, match.col + 1);
    }

    openFileAt(path: string, line: number, col?: number) {
        this.openInEditor({
            meta: {
                view: "preview",
                file: path,
                connection: globalStore.get(this.connection),
                "preview:line": line,
                "preview:col": col ?? 1,
                "preview:gotots": Date.now(),
            },
        });
    }

    isBlockAlive(blockId: string): boolean {
        if (blockId == null) {
            return false;
        }
        const layoutModel = getLayoutModelForStaticTab();
        return layoutModel?.getNodeByBlockId(blockId) != null;
    }

    getBlockView(blockId: string): string {
        return globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.meta?.view;
    }

    isEditorGroup(blockId: string): boolean {
        if (!this.isBlockAlive(blockId)) {
            return false;
        }
        const meta = globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.meta;
        return meta?.view === BlockGroupView && meta?.["blockgroup:kind"] === GroupKindEditor;
    }

    // Files and diffs open as tabs of the tab's editor window. In the project layout a new editor goes
    // above the agent terminal named by projectexplorer:target (which may now live inside a terminal
    // window); otherwise it goes beside the explorer.
    async ensureEditorGroup(): Promise<string> {
        if (this.isEditorGroup(this.editorBlockId)) {
            return this.editorBlockId;
        }
        const existing = findGroupInTab(GroupKindEditor);
        if (existing != null) {
            this.editorBlockId = existing;
            return existing;
        }
        const targetId = getLayoutBlockId(
            globalStore.get(this.env.getBlockMetaKeyAtom(this.blockId, "projectexplorer:target"))
        );
        if (targetId != null) {
            this.editorBlockId = await openInEditorSlot(targetId, makeEditorGroupDef());
        } else {
            this.editorBlockId = await createEditorBeside(this.blockId);
        }
        return this.editorBlockId;
    }

    openInEditor(blockDef: BlockDef) {
        fireAndForget(async () => {
            // two quick double-clicks must not create two editor windows
            if (this.editorGroupPromise == null) {
                this.editorGroupPromise = this.ensureEditorGroup().finally(() => {
                    this.editorGroupPromise = null;
                });
            }
            const groupId = await this.editorGroupPromise;
            await openInEditorGroup(groupId, blockDef);
        });
    }

    openFile(path: string) {
        // the editor block is reused, so clear any earlier go-to-line request
        this.openInEditor({
            meta: {
                view: "preview",
                file: path,
                connection: globalStore.get(this.connection),
                "preview:line": null,
                "preview:col": null,
                "preview:gotots": null,
            },
        });
    }

    openFileInNewBlock(path: string) {
        fireAndForget(async () => {
            const blockDef: BlockDef = {
                meta: {
                    view: "preview",
                    file: path,
                    connection: globalStore.get(this.connection),
                },
            };
            await createBlockSplitHorizontally(blockDef, this.blockId, "after");
        });
    }

    openTerminal(dirPath: string) {
        fireAndForget(async () => {
            const blockDef: BlockDef = {
                meta: {
                    controller: "shell",
                    view: "term",
                    "cmd:cwd": dirPath,
                    connection: globalStore.get(this.connection),
                },
            };
            await createBlockSplitHorizontally(blockDef, this.blockId, "after");
        });
    }

    getSettingsMenuItems(): ContextMenuItem[] {
        return [
            {
                label: "Refresh",
                click: () => this.refresh(),
            },
            {
                label: "Use as Tab Directory",
                click: () =>
                    this.claimTabDir(globalStore.get(this.rootAtom)?.path ?? globalStore.get(this.rootPath), true),
            },
            {
                label: "Copy Project Root Path",
                click: () => fireAndForget(() => navigator.clipboard.writeText(globalStore.get(this.rootPath))),
            },
            { type: "separator" },
            {
                label: "Export Layout as Workspace Template",
                click: () => fireAndForget(exportWorkspaceTemplate),
            },
        ];
    }

    dispose() {
        this.disposed = true;
        this.gitModel.dispose();
    }
}
