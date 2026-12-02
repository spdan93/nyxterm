// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { atoms, createBlockSplitHorizontally, getBlockComponentModel, refocusNode } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { ObjectService } from "@/app/store/services";
import * as WOS from "@/app/store/wos";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { getLayoutModelForStaticTab, LayoutTreeActionType, newLayoutNode } from "@/layout/index";
import {
    LayoutTreeDeleteNodeAction,
    LayoutTreeReplaceNodeAction,
    LayoutTreeSplitHorizontalAction,
    LayoutTreeSplitVerticalAction,
} from "@/layout/lib/types";
import { isBlank } from "@/util/util";

export const BlockGroupView = "blockgroup";
export const GroupKindEditor = "editor";
export const GroupKindTerminal = "terminal";

export type DetachSide = "left" | "right" | "top" | "bottom";

const DefaultTermSize: RuntimeOpts = { termsize: { rows: 25, cols: 80 } };

export function getBlockData(blockId: string): Block {
    if (blockId == null) {
        return null;
    }
    return globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)));
}

export function getParentGroupId(blockId: string): string {
    const parent = getBlockData(blockId)?.parentoref;
    if (parent == null || !parent.startsWith("block:")) {
        return null;
    }
    return parent.substring("block:".length);
}

function getStaticTabId(): string {
    return globalStore.get(atoms.staticTabId);
}

function getLayoutNodeId(blockId: string): string {
    return getLayoutModelForStaticTab()?.getNodeByBlockId(blockId)?.id;
}

// The block that represents blockId in the tab layout: the block itself, or the group that holds it.
export function getLayoutBlockId(blockId: string): string {
    if (blockId == null) {
        return null;
    }
    if (getLayoutNodeId(blockId) != null) {
        return blockId;
    }
    const groupId = getParentGroupId(blockId);
    if (groupId != null && getLayoutNodeId(groupId) != null) {
        return groupId;
    }
    return null;
}

export function getTabLayoutBlockIds(): string[] {
    const layoutModel = getLayoutModelForStaticTab();
    return (globalStore.get(layoutModel.leafs) ?? []).map((leaf) => leaf.data?.blockId).filter((id) => id != null);
}

export function findGroupInTab(kind: string): string {
    return (
        getTabLayoutBlockIds().find((id) => {
            const meta = getBlockData(id)?.meta;
            return meta?.view === BlockGroupView && meta?.["blockgroup:kind"] === kind;
        }) ?? null
    );
}

export async function setGroupActive(groupId: string, childId: string) {
    const groupModel = getBlockComponentModel(groupId)?.viewModel as ViewModel & {
        setLocalActive?: (childId: string) => void;
    };
    groupModel?.setLocalActive?.(childId);
    await RpcApi.SetMetaCommand(TabRpcClient, {
        oref: WOS.makeORef("block", groupId),
        meta: { "blockgroup:active": childId },
    });
}

export function focusGroupChild(groupId: string) {
    // the child's view model is created when it renders, so give it a moment before asking it for focus
    setTimeout(() => refocusNode(groupId), 80);
}

export async function addChildToGroup(groupId: string, blockDef: BlockDef, focus = true): Promise<string> {
    const oref = await RpcApi.CreateSubBlockCommand(TabRpcClient, { parentblockid: groupId, blockdef: blockDef });
    const childId = WOS.splitORef(oref)[1];
    await setGroupActive(groupId, childId);
    if (focus) {
        focusGroupChild(groupId);
    }
    return childId;
}

// Turns a block that sits in the layout into the first child of a new group, which takes its place.
// The block keeps its id, so a running shell keeps running.
export async function wrapBlockInGroup(blockId: string, kind: string): Promise<string> {
    const nodeId = getLayoutNodeId(blockId);
    if (nodeId == null) {
        throw new Error(`block ${blockId} is not in the layout`);
    }
    const groupId = await ObjectService.CreateBlock(
        { meta: { view: BlockGroupView, "blockgroup:kind": kind, "blockgroup:active": blockId } },
        DefaultTermSize
    );
    await RpcApi.MoveBlockCommand(TabRpcClient, { blockid: blockId, parentoref: WOS.makeORef("block", groupId) });
    const replaceAction: LayoutTreeReplaceNodeAction = {
        type: LayoutTreeActionType.ReplaceNode,
        targetNodeId: nodeId,
        newNode: newLayoutNode(undefined, undefined, undefined, { blockId: groupId }),
        focused: true,
    };
    getLayoutModelForStaticTab().treeReducer(replaceAction);
    return groupId;
}

function deleteGroupLater(groupId: string) {
    // same delay as replaceBlock: let the layout drop the node before the object goes away
    setTimeout(() => {
        ObjectService.DeleteBlock(groupId).catch((e) => console.log("error deleting block group", groupId, e));
    }, 300);
}

// Puts the group's only child back in the layout in place of the group.
export async function unwrapGroup(groupId: string, childId: string) {
    const nodeId = getLayoutNodeId(groupId);
    if (nodeId == null) {
        return;
    }
    await RpcApi.MoveBlockCommand(TabRpcClient, {
        blockid: childId,
        parentoref: WOS.makeORef("tab", getStaticTabId()),
    });
    const replaceAction: LayoutTreeReplaceNodeAction = {
        type: LayoutTreeActionType.ReplaceNode,
        targetNodeId: nodeId,
        newNode: newLayoutNode(undefined, undefined, undefined, { blockId: childId }),
        focused: true,
    };
    getLayoutModelForStaticTab().treeReducer(replaceAction);
    deleteGroupLater(groupId);
    setTimeout(() => refocusNode(childId), 80);
}

// Moves a child out of its group into its own block, placed on the given side of the group.
export async function detachChild(groupId: string, childId: string, side: DetachSide) {
    const groupNodeId = getLayoutNodeId(groupId);
    if (groupNodeId == null) {
        return;
    }
    await RpcApi.MoveBlockCommand(TabRpcClient, {
        blockid: childId,
        parentoref: WOS.makeORef("tab", getStaticTabId()),
    });
    const newNode = newLayoutNode(undefined, undefined, undefined, { blockId: childId });
    const position = side === "left" || side === "top" ? "before" : "after";
    const layoutModel = getLayoutModelForStaticTab();
    if (side === "left" || side === "right") {
        const action: LayoutTreeSplitHorizontalAction = {
            type: LayoutTreeActionType.SplitHorizontal,
            targetNodeId: groupNodeId,
            newNode,
            position,
            focused: true,
        };
        layoutModel.treeReducer(action);
    } else {
        const action: LayoutTreeSplitVerticalAction = {
            type: LayoutTreeActionType.SplitVertical,
            targetNodeId: groupNodeId,
            newNode,
            position,
            focused: true,
        };
        layoutModel.treeReducer(action);
    }
    setTimeout(() => refocusNode(childId), 80);
}

// Moves a block that sits in the layout into an existing group, as its active child.
export async function moveBlockIntoGroup(blockId: string, groupId: string) {
    const nodeId = getLayoutNodeId(blockId);
    if (nodeId == null || blockId === groupId) {
        return;
    }
    await RpcApi.MoveBlockCommand(TabRpcClient, { blockid: blockId, parentoref: WOS.makeORef("block", groupId) });
    const deleteAction: LayoutTreeDeleteNodeAction = { type: LayoutTreeActionType.DeleteNode, nodeId };
    getLayoutModelForStaticTab().treeReducer(deleteAction);
    await setGroupActive(groupId, blockId);
    focusGroupChild(groupId);
}

function sameConnection(a: string, b: string): boolean {
    return (isBlank(a) ? null : a) === (isBlank(b) ? null : b);
}

function findEditorChild(groupId: string, meta: MetaType): string {
    const childIds = getBlockData(groupId)?.subblockids ?? [];
    return (
        childIds.find((id) => {
            const childMeta = getBlockData(id)?.meta;
            return (
                childMeta != null &&
                childMeta.view === meta.view &&
                childMeta.file === meta.file &&
                sameConnection(childMeta.connection, meta.connection)
            );
        }) ?? null
    );
}

// Opens a file (or diff) as a tab of the editor group, reusing the tab that already shows it.
export async function openInEditorGroup(groupId: string, blockDef: BlockDef): Promise<string> {
    const existingId = findEditorChild(groupId, blockDef.meta);
    if (existingId == null) {
        // null entries only exist to clear keys on a reused tab
        const meta: MetaType = {};
        for (const [key, value] of Object.entries(blockDef.meta)) {
            if (value != null) {
                meta[key] = value;
            }
        }
        return addChildToGroup(groupId, { ...blockDef, meta });
    }
    await RpcApi.SetMetaCommand(TabRpcClient, { oref: WOS.makeORef("block", existingId), meta: blockDef.meta });
    await setGroupActive(groupId, existingId);
    focusGroupChild(groupId);
    return existingId;
}

export function makeEditorGroupDef(): BlockDef {
    return { meta: { view: BlockGroupView, "blockgroup:kind": GroupKindEditor } };
}

export async function createEditorBeside(blockId: string): Promise<string> {
    return createBlockSplitHorizontally(makeEditorGroupDef(), blockId, "after");
}

export function getChildViewModel(childId: string): ViewModel {
    return getBlockComponentModel(childId)?.viewModel;
}
