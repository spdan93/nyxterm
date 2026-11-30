// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { TreeNodeData, TreeNodeDecoration, TreeView } from "@/app/treeview/treeview";
import { gitBadgeColor } from "@/app/view/git/git-util";
import { GitChangesList, useGitPolling } from "@/app/view/git/gitchanges";
import { cn, fireAndForget } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { ExplorerMode, ProjectExplorerViewModel } from "./projectexplorer-model";
import { relativePath } from "./projectexplorer-util";
import { ProjectSearch } from "./projectsearch";

function parentDir(node: TreeNodeData, rootPath: string): string {
    if (node.isDirectory) {
        return node.path;
    }
    return node.parentId ?? rootPath;
}

function copyText(text: string) {
    fireAndForget(() => navigator.clipboard.writeText(text));
}

function makeNodeMenu(model: ProjectExplorerViewModel, node: TreeNodeData, rootPath: string): ContextMenuItem[] {
    const menu: ContextMenuItem[] = [];
    if (!node.isDirectory) {
        menu.push(
            {
                label: "Open",
                click: () => model.openFile(node.path),
            },
            {
                label: "Open in New Block",
                click: () => model.openFileInNewBlock(node.path),
            },
            { type: "separator" }
        );
    }
    menu.push(
        {
            label: "Copy Relative Path",
            click: () => copyText(relativePath(rootPath, node.path)),
        },
        {
            label: "Copy Absolute Path",
            click: () => copyText(node.path),
        },
        { type: "separator" },
        {
            label: "Open Terminal Here",
            click: () => model.openTerminal(parentDir(node, rootPath)),
        }
    );
    return menu;
}

const ModeTab = React.memo(function ModeTab({
    model,
    mode,
    active,
    label,
    count,
}: {
    model: ProjectExplorerViewModel;
    mode: ExplorerMode;
    active: boolean;
    label: string;
    count?: number;
}) {
    return (
        <div
            className={cn(
                "flex h-full cursor-pointer select-none items-center gap-1.5 border-b-2 px-2 text-xs transition-colors",
                active ? "border-accent text-primary" : "border-transparent text-secondary hover:text-primary"
            )}
            onClick={() => model.setMode(mode)}
        >
            {label}
            {count ? <span className="rounded bg-muted/30 px-1.5 text-[10px] text-foreground">{count}</span> : null}
        </div>
    );
});
ModeTab.displayName = "ModeTab";

const ModeBar = React.memo(function ModeBar({ model }: { model: ProjectExplorerViewModel }) {
    const mode = jotai.useAtomValue(model.modeAtom);
    const changeCount = jotai.useAtomValue(model.changeCountAtom);
    const status = jotai.useAtomValue(model.gitModel.statusAtom);
    const branch = status?.isrepo ? (status.detached ? "(detached)" : status.branch) : null;
    return (
        <div className="flex h-7 shrink-0 items-stretch border-b border-border px-1">
            <ModeTab model={model} mode="files" active={mode === "files"} label="Files" />
            <ModeTab model={model} mode="changes" active={mode === "changes"} label="Changes" count={changeCount} />
            <ModeTab model={model} mode="search" active={mode === "search"} label="Search" />
            {branch ? (
                <div className="ml-auto flex min-w-0 items-center gap-1 px-1 text-xs text-muted" title={branch}>
                    <i className="fa-solid fa-code-branch text-[10px]" />
                    <span className="truncate">{branch}</span>
                </div>
            ) : null}
        </div>
    );
});
ModeBar.displayName = "ModeBar";

const ExplorerTree = React.memo(function ExplorerTree({ model }: { model: ProjectExplorerViewModel }) {
    const rootPath = jotai.useAtomValue(model.rootPath);
    const connection = jotai.useAtomValue(model.connection);
    const root = jotai.useAtomValue(model.rootAtom);
    const loading = jotai.useAtomValue(model.loadingAtom);
    const error = jotai.useAtomValue(model.errorAtom);
    const refreshVersion = jotai.useAtomValue(model.refreshVersionAtom);
    const setSelectedPath = jotai.useSetAtom(model.selectedPathAtom);
    const gitDecorations = jotai.useAtomValue(model.gitDecorationsAtom);

    React.useEffect(() => {
        fireAndForget(() => model.loadRoot());
    }, [model, rootPath, connection]);

    const decorate = React.useCallback(
        (node: TreeNodeData): TreeNodeDecoration => {
            const badge = gitDecorations.get(node.path);
            if (badge == null) {
                return null;
            }
            return { badge: node.isDirectory ? "•" : badge, className: gitBadgeColor(badge) };
        },
        [gitDecorations]
    );

    const fetchDir = React.useCallback((id: string, limit: number) => model.fetchDir(id, limit), [model]);
    const onOpenFile = React.useCallback((_id: string, node: TreeNodeData) => model.openFile(node.path), [model]);
    const onSelectionChange = React.useCallback(
        (_id: string, node: TreeNodeData) => setSelectedPath(node.path),
        [setSelectedPath]
    );
    const onContextMenu = React.useCallback(
        (_id: string, node: TreeNodeData, e: React.MouseEvent<HTMLDivElement>) => {
            model.env.showContextMenu(makeNodeMenu(model, node, root?.path ?? rootPath), e);
        },
        [model, root, rootPath]
    );

    if (error != null) {
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-sm">
                <i className="fa-solid fa-triangle-exclamation text-error" />
                <div className="text-error break-all">{error}</div>
                <button
                    className="mt-1 rounded px-2 py-1 bg-accent/80 text-primary hover:bg-accent transition-colors cursor-pointer"
                    onClick={() => model.refresh()}
                >
                    Retry
                </button>
            </div>
        );
    }
    if (root == null) {
        return (
            <div className="flex h-full w-full items-center justify-center text-sm text-muted">
                {loading ? "Loading…" : null}
            </div>
        );
    }
    if (root.rootIds.length === 0) {
        return <div className="flex h-full w-full items-center justify-center text-sm text-muted">Empty directory</div>;
    }
    return (
        <div className="flex h-full w-full flex-col">
            <TreeView
                key={`${root.path}|${connection ?? ""}|${refreshVersion}`}
                rootIds={root.rootIds}
                initialNodes={root.nodes}
                fetchDir={fetchDir}
                width="100%"
                height="100%"
                minWidth={0}
                maxWidth="none"
                className="flex-1 min-h-0 rounded-none border-0 bg-transparent outline-none select-none"
                onOpenFile={onOpenFile}
                onSelectionChange={onSelectionChange}
                onContextMenu={onContextMenu}
                decorate={decorate}
            />
            {root.capped ? (
                <div className="shrink-0 border-t border-border px-2 py-1 text-xs text-muted">
                    Showing first entries only (directory is very large)
                </div>
            ) : null}
        </div>
    );
});

ExplorerTree.displayName = "ExplorerTree";

export const ProjectExplorerView: React.FC<ViewComponentProps<ProjectExplorerViewModel>> = React.memo(
    function ProjectExplorerView({ model }) {
        const mode = jotai.useAtomValue(model.modeAtom);
        useGitPolling(model.gitModel);
        return (
            <div className="flex h-full w-full flex-col">
                <ModeBar model={model} />
                <div className="min-h-0 flex-1">
                    {mode === "changes" ? <GitChangesList model={model.gitModel} /> : null}
                    {mode === "search" ? <ProjectSearch model={model} /> : null}
                    {mode === "files" ? <ExplorerTree model={model} /> : null}
                </div>
            </div>
        );
    }
);
ProjectExplorerView.displayName = "ProjectExplorerView";
