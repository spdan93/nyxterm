// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { atoms, createBlock, createBlockSplitHorizontally, createBlockSplitVertically } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { getBlockDir, resolveTabDir, TabDir } from "@/app/store/tabdir";
import * as WOS from "@/app/store/wos";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import {
    BlockGroupView,
    findGroupInTab,
    getLayoutBlockId,
    GroupKindEditor,
    GroupKindTerminal,
    makeEditorGroupDef,
} from "@/app/view/blockgroup/blockgroup-util";
import { getLayoutModelForStaticTab, LayoutModel, LayoutTreeActionType } from "@/layout/index";
import { LayoutTreeFocusNodeAction, LayoutTreeResizeNodeAction } from "@/layout/lib/types";

// Flex weights between siblings: explorer column vs agent terminal, explorer vs aux terminal,
// and the editor slot vs the agent terminal below it.
const SideColumnSize = 3;
const MainColumnSize = 7;
const ExplorerSize = 7;
const AuxTermSize = 3;
const EditorSize = 6;
const EditorTermSize = 4;

function getBlockMeta(blockId: string): MetaType {
    return globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.meta;
}

function getTabBlockIds(layoutModel: LayoutModel): string[] {
    return (globalStore.get(layoutModel.leafs) ?? []).map((leaf) => leaf.data?.blockId).filter((id) => id != null);
}

export function resizeBlocks(sizes: { blockId: string; size: number }[]) {
    const layoutModel = getLayoutModelForStaticTab();
    const resizeOperations = [];
    for (const { blockId, size } of sizes) {
        const nodeId = layoutModel.getNodeByBlockId(blockId)?.id;
        if (nodeId == null) {
            return;
        }
        resizeOperations.push({ nodeId, size });
    }
    const action: LayoutTreeResizeNodeAction = { type: LayoutTreeActionType.ResizeNode, resizeOperations };
    layoutModel.treeReducer(action);
}

function focusBlock(blockId: string) {
    const layoutModel = getLayoutModelForStaticTab();
    const nodeId = layoutModel.getNodeByBlockId(blockId)?.id;
    if (nodeId == null) {
        return;
    }
    const action: LayoutTreeFocusNodeAction = { type: LayoutTreeActionType.FocusNode, nodeId };
    layoutModel.treeReducer(action);
}

// A terminal window (block group) counts as a terminal: its active shell stands in for it.
function asTerminal(blockId: string): string {
    const meta = getBlockMeta(blockId);
    if (meta?.view === "term") {
        return blockId;
    }
    if (meta?.view !== BlockGroupView || meta?.["blockgroup:kind"] !== GroupKindTerminal) {
        return null;
    }
    const childIds = globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.subblockids ?? [];
    const active = meta["blockgroup:active"];
    return active != null && childIds.includes(active) ? active : (childIds[childIds.length - 1] ?? null);
}

function findMainTerminal(layoutModel: LayoutModel, blockIds: string[]): string {
    const focusedId = globalStore.get(layoutModel.focusedNode)?.data?.blockId;
    const focusedTerm = focusedId != null ? asTerminal(focusedId) : null;
    if (focusedTerm != null) {
        return focusedTerm;
    }
    for (const id of blockIds) {
        const termId = asTerminal(id);
        if (termId != null) {
            return termId;
        }
    }
    return null;
}

function resolveProjectDir(mainTermId: string): TabDir {
    const fromTerm = mainTermId != null ? getBlockDir(getBlockMeta(mainTermId)) : null;
    if (fromTerm != null) {
        return fromTerm;
    }
    const tabId = globalStore.get(atoms.staticTabId);
    const tabMeta =
        tabId != null ? globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)))?.meta : null;
    return resolveTabDir(null, tabMeta) ?? { dir: "~", connection: null };
}

// Builds the project layout around the tab's terminal: explorer on top-left, a small auxiliary
// terminal below it, and the agent terminal on the right. Files opened from the explorer go into a
// slot above the agent terminal. If the tab already has an explorer, it is just focused.
export async function openProjectLayout() {
    const layoutModel = getLayoutModelForStaticTab();
    const blockIds = getTabBlockIds(layoutModel);
    const existingExplorer = blockIds.find((id) => getBlockMeta(id)?.view === "projectexplorer");
    if (existingExplorer != null) {
        focusBlock(existingExplorer);
        return;
    }
    let mainTermId = findMainTerminal(layoutModel, blockIds);
    const { dir, connection } = resolveProjectDir(mainTermId);
    if (mainTermId == null) {
        mainTermId = await createBlock({
            meta: { view: "term", controller: "shell", "cmd:cwd": dir, connection },
        });
    }
    const mainLayoutId = getLayoutBlockId(mainTermId) ?? mainTermId;
    const explorerId = await createBlockSplitHorizontally(
        {
            meta: {
                view: "projectexplorer",
                file: dir,
                connection,
                "projectexplorer:target": mainTermId,
            },
        },
        mainLayoutId,
        "before"
    );
    resizeBlocks([
        { blockId: explorerId, size: SideColumnSize },
        { blockId: mainLayoutId, size: MainColumnSize },
    ]);
    const auxTermId = await createBlockSplitVertically(
        { meta: { view: "term", controller: "shell", "cmd:cwd": dir, connection } },
        explorerId,
        "after"
    );
    resizeBlocks([
        { blockId: explorerId, size: ExplorerSize },
        { blockId: auxTermId, size: AuxTermSize },
    ]);
    focusBlock(mainLayoutId);
}

export async function openInEditorSlot(targetBlockId: string, blockDef: BlockDef): Promise<string> {
    const editorId = await createBlockSplitVertically(blockDef, targetBlockId, "before");
    resizeBlocks([
        { blockId: editorId, size: EditorSize },
        { blockId: targetBlockId, size: EditorTermSize },
    ]);
    return editorId;
}

// The sidebar's "editor" entry: focuses the tab's editor window, or opens an empty one. With the project
// layout it goes in the editor slot above the agent terminal, like files opened from the explorer.
export async function openEditorWindow(): Promise<string> {
    const existing = findGroupInTab(GroupKindEditor);
    if (existing != null) {
        focusBlock(existing);
        return existing;
    }
    const layoutModel = getLayoutModelForStaticTab();
    const explorerId = getTabBlockIds(layoutModel).find((id) => getBlockMeta(id)?.view === "projectexplorer");
    const targetId = getLayoutBlockId(getBlockMeta(explorerId)?.["projectexplorer:target"]);
    if (targetId != null) {
        return openInEditorSlot(targetId, makeEditorGroupDef());
    }
    return createBlock(makeEditorGroupDef());
}

const PendingLayoutWaitMs = 15000;
const PendingLayoutPollMs = 100;
let pendingLayoutRunning = false;

// Tabs opened from a saved project are created by the backend with just the agent terminal and
// tab:projectlayout set; the tab's own frontend finishes the layout once that terminal is in the tree.
export async function runPendingProjectLayout(tabId: string) {
    if (pendingLayoutRunning) {
        return;
    }
    pendingLayoutRunning = true;
    try {
        await RpcApi.SetMetaCommand(TabRpcClient, {
            oref: WOS.makeORef("tab", tabId),
            meta: { "tab:projectlayout": null },
        });
        // The backend already created the agent terminal, but the layout tree only gets it once the
        // queued layout actions run. Building the layout before that would make openProjectLayout create
        // a second terminal, so wait for every block the tab owns to be in the tree and loaded.
        const layoutModel = getLayoutModelForStaticTab();
        const deadline = Date.now() + PendingLayoutWaitMs;
        const isLayoutReady = () => {
            const tab = globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)));
            const expected = tab?.blockids ?? [];
            const inTree = new Set(getTabBlockIds(layoutModel));
            // the block objects must be loaded too, or findMainTerminal can't see that the block is a terminal
            return inTree.size > 0 && expected.every((id) => inTree.has(id) && getBlockMeta(id)?.view != null);
        };
        while (!isLayoutReady() && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, PendingLayoutPollMs));
        }
        if (!isLayoutReady()) {
            console.log("project layout: tab blocks never reached the layout tree, skipping", tabId);
            return;
        }
        await openProjectLayout();
    } finally {
        pendingLayoutRunning = false;
    }
}
