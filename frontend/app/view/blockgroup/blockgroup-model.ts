// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { BlockNodeModel } from "@/app/block/blocktypes";
import { getBlockComponentModel, globalStore } from "@/app/store/global";
import { uxCloseBlock } from "@/app/store/keymodel";
import { modalsModel } from "@/app/store/modalmodel";
import { ObjectService } from "@/app/store/services";
import type { TabModel } from "@/app/store/tab-model";
import { resolveTabDir } from "@/app/store/tabdir";
import * as WOS from "@/app/store/wos";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { fireAndForget, isBlank } from "@/util/util";
import * as jotai from "jotai";
import { BlockGroupPanel } from "./blockgroup";
import {
    addChildToGroup,
    BlockGroupView,
    detachChild,
    DetachSide,
    focusGroupChild,
    getBlockData,
    getTabLayoutBlockIds,
    GroupKindEditor,
    GroupKindTerminal,
    setGroupActive,
    unwrapGroup,
} from "./blockgroup-util";

function baseName(path: string): string {
    if (isBlank(path)) {
        return "";
    }
    const trimmed = path.replace(/[\\/]+$/, "");
    const idx = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
    return idx >= 0 ? trimmed.substring(idx + 1) : trimmed;
}

// A block that shows several blocks in one window: the editor (files as tabs) or a terminal window
// (several shells with a list to switch between them). The children are sub-blocks, so each keeps its
// own view model and process; only the active one is visible.
export class BlockGroupViewModel implements ViewModel {
    viewType: string;
    blockId: string;
    nodeModel: BlockNodeModel;
    tabModel: TabModel;

    blockAtom: jotai.Atom<Block>;
    kindAtom: jotai.Atom<string>;
    childIdsAtom: jotai.Atom<string[]>;
    activeIdAtom: jotai.Atom<string>;
    // bumped whenever a child's view model is created, since the model registry itself isn't reactive
    childVersionAtom: jotai.PrimitiveAtom<number> = jotai.atom(0);
    // set together with blockgroup:active so a click switches tabs without waiting for the meta update
    localActiveAtom: jotai.PrimitiveAtom<string> = jotai.atom(null) as jotai.PrimitiveAtom<string>;
    activeModelAtom: jotai.Atom<ViewModel>;

    viewIcon: jotai.Atom<string | IconButtonDecl>;
    viewName: jotai.Atom<string>;
    viewText: jotai.Atom<string | HeaderElem[]>;
    hideViewName: jotai.Atom<boolean>;
    endIconButtons: jotai.Atom<IconButtonDecl[]>;
    blockBg: jotai.Atom<MetaType>;
    noPadding: jotai.Atom<boolean> = jotai.atom(true);
    manageConnection: jotai.Atom<boolean> = jotai.atom(false);

    childNodeModels = new Map<string, BlockNodeModel>();
    childNameAtoms = new Map<string, jotai.Atom<string>>();
    childIconAtoms = new Map<string, jotai.Atom<string>>();
    childDirtyAtoms = new Map<string, jotai.Atom<boolean>>();
    lastChildCount = 0;
    closing = false;
    detaching = false;

    constructor({ blockId, nodeModel, tabModel }: ViewModelInitType) {
        this.viewType = BlockGroupView;
        this.blockId = blockId;
        this.nodeModel = nodeModel;
        this.tabModel = tabModel;
        this.blockAtom = WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId));
        this.kindAtom = jotai.atom((get) => get(this.blockAtom)?.meta?.["blockgroup:kind"] ?? GroupKindEditor);
        this.childIdsAtom = jotai.atom((get) => get(this.blockAtom)?.subblockids ?? []);
        this.activeIdAtom = jotai.atom((get) => {
            const childIds = get(this.childIdsAtom);
            const localActive = get(this.localActiveAtom);
            if (localActive != null && childIds.includes(localActive)) {
                return localActive;
            }
            const active = get(this.blockAtom)?.meta?.["blockgroup:active"];
            if (active != null && childIds.includes(active)) {
                return active;
            }
            return childIds.length > 0 ? childIds[childIds.length - 1] : null;
        });
        this.activeModelAtom = jotai.atom((get) => {
            get(this.childVersionAtom);
            const activeId = get(this.activeIdAtom);
            return activeId == null ? null : getBlockComponentModel(activeId)?.viewModel;
        });
        this.viewIcon = jotai.atom((get) => {
            if (get(this.kindAtom) === GroupKindTerminal) {
                return "terminal";
            }
            const model = get(this.activeModelAtom);
            return model?.viewIcon != null ? get(model.viewIcon) : "pen-to-square";
        });
        this.viewName = jotai.atom((get) => {
            const activeId = get(this.activeIdAtom);
            if (get(this.kindAtom) === GroupKindTerminal) {
                return activeId == null ? "Terminal" : get(this.getChildNameAtom(activeId));
            }
            const model = get(this.activeModelAtom);
            if (model == null) {
                return "Editor";
            }
            return model.viewName != null ? get(model.viewName) : null;
        });
        this.hideViewName = jotai.atom((get) => {
            const model = get(this.activeModelAtom);
            if (get(this.kindAtom) === GroupKindTerminal || model?.hideViewName == null) {
                return false;
            }
            return get(model.hideViewName);
        });
        this.viewText = jotai.atom((get) => {
            const model = get(this.activeModelAtom);
            return model?.viewText != null ? get(model.viewText) : null;
        });
        this.endIconButtons = jotai.atom((get) => {
            const model = get(this.activeModelAtom);
            return model?.endIconButtons != null ? get(model.endIconButtons) : null;
        });
        this.blockBg = jotai.atom((get) => {
            const model = get(this.activeModelAtom);
            return model?.blockBg != null ? get(model.blockBg) : null;
        });
    }

    get viewComponent(): ViewComponent {
        return BlockGroupPanel;
    }

    get searchAtoms(): SearchAtoms {
        return this.getActiveModel()?.searchAtoms;
    }

    getActiveModel(): ViewModel {
        return globalStore.get(this.activeModelAtom);
    }

    setLocalActive(childId: string) {
        globalStore.set(this.localActiveAtom, childId);
    }

    noteChildModelCreated() {
        globalStore.set(this.childVersionAtom, (v) => v + 1);
    }

    getChildNodeModel(childId: string): BlockNodeModel {
        let nodeModel = this.childNodeModels.get(childId);
        if (nodeModel != null) {
            return nodeModel;
        }
        nodeModel = {
            blockId: childId,
            isFocused: jotai.atom((get) => get(this.nodeModel.isFocused) && get(this.activeIdAtom) === childId),
            isMagnified: this.nodeModel.isMagnified,
            onClose: () => this.closeChild(childId),
            focusNode: () => {
                this.nodeModel.focusNode();
                if (globalStore.get(this.activeIdAtom) !== childId) {
                    fireAndForget(() => setGroupActive(this.blockId, childId));
                }
            },
            toggleMagnify: () => this.nodeModel.toggleMagnify(),
        };
        this.childNodeModels.set(childId, nodeModel);
        return nodeModel;
    }

    getChildNameAtom(childId: string): jotai.Atom<string> {
        let nameAtom = this.childNameAtoms.get(childId);
        if (nameAtom != null) {
            return nameAtom;
        }
        nameAtom = jotai.atom((get) => {
            get(this.childVersionAtom);
            const model = getBlockComponentModel(childId)?.viewModel as ViewModel & {
                displayNameAtom?: jotai.Atom<string>;
            };
            if (model?.displayNameAtom != null) {
                return get(model.displayNameAtom);
            }
            const meta = get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", childId)))?.meta;
            const name = baseName(meta?.file);
            if (!isBlank(name)) {
                return name;
            }
            return meta?.view === "term" ? "terminal" : (meta?.file ?? meta?.view ?? "");
        });
        this.childNameAtoms.set(childId, nameAtom);
        return nameAtom;
    }

    getChildIconAtom(childId: string): jotai.Atom<string> {
        let iconAtom = this.childIconAtoms.get(childId);
        if (iconAtom != null) {
            return iconAtom;
        }
        iconAtom = jotai.atom((get) => {
            const meta = get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", childId)))?.meta;
            if (meta?.view === "term") {
                return "terminal";
            }
            if (meta?.view === "gitdiff") {
                return "code-compare";
            }
            return "file-lines";
        });
        this.childIconAtoms.set(childId, iconAtom);
        return iconAtom;
    }

    getChildDirtyAtom(childId: string): jotai.Atom<boolean> {
        let dirtyAtom = this.childDirtyAtoms.get(childId);
        if (dirtyAtom != null) {
            return dirtyAtom;
        }
        dirtyAtom = jotai.atom((get) => {
            get(this.childVersionAtom);
            const model = getBlockComponentModel(childId)?.viewModel as ViewModel & {
                newFileContent?: jotai.Atom<string>;
            };
            return model?.newFileContent != null && get(model.newFileContent) != null;
        });
        this.childDirtyAtoms.set(childId, dirtyAtom);
        return dirtyAtom;
    }

    selectChild(childId: string) {
        fireAndForget(async () => {
            await setGroupActive(this.blockId, childId);
            focusGroupChild(this.blockId);
        });
    }

    closeChild(childId: string) {
        if (globalStore.get(this.getChildDirtyAtom(childId))) {
            const name = globalStore.get(this.getChildNameAtom(childId));
            modalsModel.pushModal("ConfirmModal", {
                message: `"${name}" has unsaved changes. Close it and discard them?`,
                okLabel: "Discard and Close",
                onOk: () => fireAndForget(() => this.removeChild(childId)),
            });
            return;
        }
        fireAndForget(() => this.removeChild(childId));
    }

    closeActiveChild(): boolean {
        const activeId = globalStore.get(this.activeIdAtom);
        if (activeId == null) {
            return false;
        }
        this.closeChild(activeId);
        return true;
    }

    closeOtherChildren(keepId: string) {
        const childIds = globalStore.get(this.childIdsAtom).filter((id) => id !== keepId);
        const anyDirty = childIds.some((id) => globalStore.get(this.getChildDirtyAtom(id)));
        const doClose = () =>
            fireAndForget(async () => {
                await setGroupActive(this.blockId, keepId);
                for (const id of childIds) {
                    await RpcApi.DeleteSubBlockCommand(TabRpcClient, { blockid: id });
                }
            });
        if (!anyDirty) {
            doClose();
            return;
        }
        modalsModel.pushModal("ConfirmModal", {
            message: "Some of these files have unsaved changes. Close them and discard the changes?",
            okLabel: "Discard and Close",
            onOk: doClose,
        });
    }

    async removeChild(childId: string) {
        const childIds = globalStore.get(this.childIdsAtom);
        const idx = childIds.indexOf(childId);
        const remaining = childIds.filter((id) => id !== childId);
        if (remaining.length > 0 && globalStore.get(this.activeIdAtom) === childId) {
            await setGroupActive(this.blockId, remaining[Math.min(Math.max(idx, 0), remaining.length - 1)]);
        }
        await RpcApi.DeleteSubBlockCommand(TabRpcClient, { blockid: childId });
    }

    // Called by the view whenever the child list changes, including when a child goes away on its own
    // (e.g. a shell that exits with cmd:closeonexit).
    onChildrenChanged(childIds: string[]) {
        // while a child is being moved out, the layout still targets this group; detachChild re-runs this
        if (this.detaching) {
            return;
        }
        const prevCount = this.lastChildCount;
        this.lastChildCount = childIds.length;
        if (this.closing) {
            return;
        }
        const kind = globalStore.get(this.kindAtom);
        const shouldClose = childIds.length === 0 && prevCount > 0;
        const shouldUnwrap = kind === GroupKindTerminal && childIds.length === 1 && prevCount > 1;
        if (!shouldClose && !shouldUnwrap) {
            return;
        }
        // Closing or unwrapping can't be undone, so act on the backend's copy of the group rather than on a
        // cached one that may briefly lag behind (a block that was just created or moved in).
        fireAndForget(async () => {
            const group = (await ObjectService.GetObject(WOS.makeORef("block", this.blockId))) as Block;
            const realIds = group?.subblockids ?? [];
            if (this.closing || this.detaching || group == null) {
                return;
            }
            if (shouldClose && realIds.length === 0) {
                // an empty editor that is the tab's only block stays, so closing the last file doesn't close the tab
                if (kind === GroupKindEditor && getTabLayoutBlockIds().length <= 1) {
                    return;
                }
                this.closing = true;
                uxCloseBlock(this.blockId);
                return;
            }
            // a terminal window with a single shell goes back to being a plain terminal block
            if (shouldUnwrap && realIds.length === 1) {
                this.closing = true;
                await unwrapGroup(this.blockId, realIds[0]);
            }
        });
    }

    detachChild(childId: string, side: DetachSide) {
        const childIds = globalStore.get(this.childIdsAtom);
        if (!childIds.includes(childId)) {
            return;
        }
        if (childIds.length === 1) {
            this.closing = true;
            fireAndForget(() => unwrapGroup(this.blockId, childId));
            return;
        }
        fireAndForget(async () => {
            const remaining = childIds.filter((id) => id !== childId);
            if (globalStore.get(this.activeIdAtom) === childId) {
                await setGroupActive(this.blockId, remaining[remaining.length - 1]);
            }
            this.detaching = true;
            try {
                await detachChild(this.blockId, childId, side);
            } finally {
                this.detaching = false;
            }
            this.onChildrenChanged(globalStore.get(this.childIdsAtom));
        });
    }

    getNewTerminalDef(): BlockDef {
        const activeId = globalStore.get(this.activeIdAtom);
        const meta = getBlockData(activeId)?.meta;
        const newMeta: MetaType = { view: "term", controller: "shell" };
        if (!isBlank(meta?.["cmd:cwd"])) {
            newMeta["cmd:cwd"] = meta["cmd:cwd"];
        }
        if (!isBlank(meta?.connection)) {
            newMeta.connection = meta.connection;
        }
        return { meta: newMeta };
    }

    addTerminal() {
        fireAndForget(() => addChildToGroup(this.blockId, this.getNewTerminalDef()));
    }

    // "Open File" in the editor adds a tab that browses the project directory; picking a file there
    // turns that tab into the file.
    browseFiles() {
        const tabId = this.tabModel?.tabId;
        const tabMeta =
            tabId != null ? globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)))?.meta : null;
        const tabDir = resolveTabDir(null, tabMeta);
        const meta: MetaType = { view: "preview", file: tabDir?.dir ?? "~" };
        if (tabDir?.connection != null) {
            meta.connection = tabDir.connection;
        }
        fireAndForget(() => addChildToGroup(this.blockId, { meta }));
    }

    makeChildMenu(childId: string): ContextMenuItem[] {
        const kind = globalStore.get(this.kindAtom);
        const childIds = globalStore.get(this.childIdsAtom);
        const meta = getBlockData(childId)?.meta;
        const menu: ContextMenuItem[] = [];
        menu.push({
            label: "Move to Separate Window",
            click: () => this.detachChild(childId, "right"),
        });
        if (!isBlank(meta?.file) && meta?.view !== "term") {
            menu.push({
                label: "Copy Path",
                click: () => fireAndForget(() => navigator.clipboard.writeText(meta.file)),
            });
        }
        menu.push({ type: "separator" });
        if (kind === GroupKindTerminal) {
            menu.push({ label: "Kill Terminal", click: () => this.closeChild(childId) });
            return menu;
        }
        menu.push({ label: "Close", click: () => this.closeChild(childId) });
        if (childIds.length > 1) {
            menu.push({ label: "Close Others", click: () => this.closeOtherChildren(childId) });
        }
        return menu;
    }

    getSettingsMenuItems(): ContextMenuItem[] {
        const kind = globalStore.get(this.kindAtom);
        const activeId = globalStore.get(this.activeIdAtom);
        const items: ContextMenuItem[] = [];
        if (kind === GroupKindTerminal) {
            items.push({ label: "New Terminal", click: () => this.addTerminal() });
        } else {
            items.push({ label: "Open File...", click: () => this.browseFiles() });
        }
        if (activeId != null) {
            items.push({ label: "Move to Separate Window", click: () => this.detachChild(activeId, "right") });
        }
        const childItems = this.getActiveModel()?.getSettingsMenuItems?.();
        if (childItems != null && childItems.length > 0) {
            items.push({ type: "separator" }, ...childItems);
        }
        return items;
    }

    giveFocus(): boolean {
        return this.getActiveModel()?.giveFocus?.() ?? false;
    }

    keyDownHandler(e: WaveKeyboardEvent): boolean {
        return this.getActiveModel()?.keyDownHandler?.(e) ?? false;
    }
}
