// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { SubBlock } from "@/app/block/block";
import { clearBadgesForBlockOnFocus, getBlockBadgeAtom } from "@/app/store/badge";
import { ContextMenuModel } from "@/app/store/contextmenu";
import { getBlockMetaKeyAtom } from "@/app/store/global";
import { cn, HiddenPaneClass, makeIconClass } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { BlockGroupViewModel } from "./blockgroup-model";
import { DetachSide, GroupKindTerminal } from "./blockgroup-util";

const ChildDragMime = "application/x-nyxterm-groupchild";
// how far outside the window a dragged tab has to be dropped before it counts as "below" or "above"
const DetachEdgeSlackPx = 8;

function computeDetachSide(rect: DOMRect, x: number, y: number): DetachSide {
    if (y > rect.bottom + DetachEdgeSlackPx) {
        return "bottom";
    }
    if (y < rect.top - DetachEdgeSlackPx) {
        return "top";
    }
    if (x < rect.left) {
        return "left";
    }
    return "right";
}

function useChildDrag(model: BlockGroupViewModel, childId: string, rootRef: React.RefObject<HTMLDivElement>) {
    const onDragStart = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            e.dataTransfer.setData(ChildDragMime, childId);
            e.dataTransfer.effectAllowed = "move";
        },
        [childId]
    );
    // Dropping back on the tab strip / list cancels (it is a drop target, so dropEffect is set);
    // dropping anywhere else moves the child into its own window on that side of the group.
    const onDragEnd = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            if (e.dataTransfer.dropEffect !== "none") {
                return;
            }
            const rect = rootRef.current?.getBoundingClientRect();
            if (rect == null || (e.clientX === 0 && e.clientY === 0)) {
                return;
            }
            model.detachChild(childId, computeDetachSide(rect, e.clientX, e.clientY));
        },
        [model, childId, rootRef]
    );
    return { onDragStart, onDragEnd };
}

function acceptChildDrop(e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes(ChildDragMime)) {
        return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
}

const ChildSlot = React.memo(function ChildSlot({
    model,
    childId,
    active,
}: {
    model: BlockGroupViewModel;
    childId: string;
    active: boolean;
}) {
    const nodeModel = model.getChildNodeModel(childId);
    // the child's view model is created when its block object has loaded and it first renders
    const childView = jotai.useAtomValue(getBlockMetaKeyAtom(childId, "view"));
    React.useEffect(() => {
        model.noteChildModelCreated();
    }, [model, childId, childView]);
    // hidden children stay mounted (and sized) so shells keep their screen and editors keep unsaved text
    return (
        <div className={cn("absolute inset-0 flex flex-col", !active && HiddenPaneClass)}>
            <SubBlock nodeModel={nodeModel} />
        </div>
    );
});
ChildSlot.displayName = "ChildSlot";

const ChildSlots = React.memo(function ChildSlots({
    model,
    childIds,
    activeId,
}: {
    model: BlockGroupViewModel;
    childIds: string[];
    activeId: string;
}) {
    return (
        <>
            {childIds.map((childId) => (
                <ChildSlot key={childId} model={model} childId={childId} active={childId === activeId} />
            ))}
        </>
    );
});
ChildSlots.displayName = "ChildSlots";

const EditorTab = React.memo(function EditorTab({
    model,
    childId,
    active,
    rootRef,
}: {
    model: BlockGroupViewModel;
    childId: string;
    active: boolean;
    rootRef: React.RefObject<HTMLDivElement>;
}) {
    const name = jotai.useAtomValue(model.getChildNameAtom(childId));
    const icon = jotai.useAtomValue(model.getChildIconAtom(childId));
    const dirty = jotai.useAtomValue(model.getChildDirtyAtom(childId));
    const { onDragStart, onDragEnd } = useChildDrag(model, childId, rootRef);
    return (
        <div
            className={cn(
                "group flex h-full max-w-[220px] shrink-0 cursor-pointer select-none items-center gap-1.5 border-r border-border pl-2.5 pr-1 text-xs transition-colors",
                active
                    ? "bg-panel text-primary shadow-[inset_0_2px_0_var(--accent-color)]"
                    : "text-secondary hover:bg-hoverbg hover:text-primary"
            )}
            title={name}
            draggable
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onClick={() => model.selectChild(childId)}
            onMouseDown={(e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    model.closeChild(childId);
                }
            }}
            onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                ContextMenuModel.getInstance().showContextMenu(model.makeChildMenu(childId), e);
            }}
        >
            <i className={cn(makeIconClass(icon, false), "text-[11px] opacity-70")} />
            <span className="truncate">{name}</span>
            <span
                className="ml-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-hover cursor-pointer"
                title="Close"
                onClick={(e) => {
                    e.stopPropagation();
                    model.closeChild(childId);
                }}
            >
                {dirty ? (
                    <>
                        <span className="h-2 w-2 rounded-full bg-primary group-hover:hidden" />
                        <i className="fa-solid fa-xmark hidden text-[11px] group-hover:inline" />
                    </>
                ) : (
                    <i className={cn("fa-solid fa-xmark text-[11px]", !active && "invisible group-hover:visible")} />
                )}
            </span>
        </div>
    );
});
EditorTab.displayName = "EditorTab";

const EditorTabBar = React.memo(function EditorTabBar({
    model,
    childIds,
    activeId,
    rootRef,
}: {
    model: BlockGroupViewModel;
    childIds: string[];
    activeId: string;
    rootRef: React.RefObject<HTMLDivElement>;
}) {
    const scrollRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        const elem = scrollRef.current?.querySelector<HTMLElement>("[data-active='true']");
        elem?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [activeId]);
    return (
        <div className="flex h-8 shrink-0 items-stretch border-b border-border" onDragOver={acceptChildDrop}>
            <div
                ref={scrollRef}
                className="flex min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
                onWheel={(e) => {
                    if (scrollRef.current != null && e.deltaY !== 0) {
                        scrollRef.current.scrollLeft += e.deltaY;
                    }
                }}
            >
                {childIds.map((childId) => (
                    <div key={childId} data-active={childId === activeId} className="flex h-full">
                        <EditorTab model={model} childId={childId} active={childId === activeId} rootRef={rootRef} />
                    </div>
                ))}
            </div>
            <div
                className="flex w-8 shrink-0 cursor-pointer items-center justify-center text-secondary hover:text-primary"
                title="Open File..."
                onClick={() => model.browseFiles()}
            >
                <i className="fa-solid fa-plus text-xs" />
            </div>
        </div>
    );
});
EditorTabBar.displayName = "EditorTabBar";

const EmptyEditor = React.memo(function EmptyEditor({ model }: { model: BlockGroupViewModel }) {
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center text-sm text-secondary">
            <i className="fa-solid fa-pen-to-square text-3xl opacity-40" />
            <div>No open files</div>
            <div className="text-xs text-muted">Double-click a file in the Explorer, or browse for one.</div>
            <button
                className="rounded px-3 py-1 bg-accent/80 text-primary hover:bg-accent transition-colors cursor-pointer"
                onClick={() => model.browseFiles()}
            >
                Open File...
            </button>
        </div>
    );
});
EmptyEditor.displayName = "EmptyEditor";

const TermListItem = React.memo(function TermListItem({
    model,
    childId,
    active,
    rootRef,
}: {
    model: BlockGroupViewModel;
    childId: string;
    active: boolean;
    rootRef: React.RefObject<HTMLDivElement>;
}) {
    const name = jotai.useAtomValue(model.getChildNameAtom(childId));
    const badge = jotai.useAtomValue(getBlockBadgeAtom(childId));
    const { onDragStart, onDragEnd } = useChildDrag(model, childId, rootRef);
    return (
        <div
            className={cn(
                "group flex h-[22px] shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-sm px-1.5 text-xs",
                active ? "bg-hover text-primary" : "text-secondary hover:bg-hoverbg hover:text-primary"
            )}
            title={`${name} (drag out to move it to its own window)`}
            draggable
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onClick={() => model.selectChild(childId)}
            onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                ContextMenuModel.getInstance().showContextMenu(model.makeChildMenu(childId), e);
            }}
        >
            <i className="fa-solid fa-terminal text-[10px] opacity-70" />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            {badge ? (
                <i
                    className={cn(makeIconClass(badge.icon, true, { defaultIcon: "circle" }), "text-[10px]")}
                    style={{ color: badge.color || "#fbbf24" }}
                />
            ) : null}
            <span
                className="hidden h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-hover group-hover:flex cursor-pointer"
                title="Kill Terminal"
                onClick={(e) => {
                    e.stopPropagation();
                    model.closeChild(childId);
                }}
            >
                <i className="fa-solid fa-trash text-[10px]" />
            </span>
        </div>
    );
});
TermListItem.displayName = "TermListItem";

const TermList = React.memo(function TermList({
    model,
    childIds,
    activeId,
    rootRef,
}: {
    model: BlockGroupViewModel;
    childIds: string[];
    activeId: string;
    rootRef: React.RefObject<HTMLDivElement>;
}) {
    return (
        <div
            className="flex w-[150px] shrink-0 flex-col gap-px overflow-y-auto border-l border-border p-1"
            onDragOver={acceptChildDrop}
        >
            {childIds.map((childId) => (
                <TermListItem
                    key={childId}
                    model={model}
                    childId={childId}
                    active={childId === activeId}
                    rootRef={rootRef}
                />
            ))}
        </div>
    );
});
TermList.displayName = "TermList";

export const BlockGroupPanel: React.FC<ViewComponentProps<BlockGroupViewModel>> = React.memo(function BlockGroupPanel({
    model,
}) {
    const kind = jotai.useAtomValue(model.kindAtom);
    const childIds = jotai.useAtomValue(model.childIdsAtom);
    const activeId = jotai.useAtomValue(model.activeIdAtom);
    const isFocused = jotai.useAtomValue(model.nodeModel.isFocused);
    const rootRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        model.onChildrenChanged(childIds);
    }, [model, childIds]);

    // the app clears badges of the focused layout block; children of a group need the same
    React.useEffect(() => {
        if (!isFocused || activeId == null) {
            return;
        }
        const timeoutId = setTimeout(() => {
            if (document.hasFocus()) {
                clearBadgesForBlockOnFocus(activeId);
            }
        }, 500);
        return () => clearTimeout(timeoutId);
    }, [isFocused, activeId]);

    if (kind === GroupKindTerminal) {
        return (
            <div ref={rootRef} className="flex h-full w-full">
                <div className="relative min-w-0 flex-1">
                    <ChildSlots model={model} childIds={childIds} activeId={activeId} />
                </div>
                {childIds.length > 1 ? (
                    <TermList model={model} childIds={childIds} activeId={activeId} rootRef={rootRef} />
                ) : null}
            </div>
        );
    }
    return (
        <div ref={rootRef} className="flex h-full w-full flex-col">
            <EditorTabBar model={model} childIds={childIds} activeId={activeId} rootRef={rootRef} />
            <div className="relative min-h-0 flex-1">
                {childIds.length === 0 ? (
                    <EmptyEditor model={model} />
                ) : (
                    <ChildSlots model={model} childIds={childIds} activeId={activeId} />
                )}
            </div>
        </div>
    );
});
BlockGroupPanel.displayName = "BlockGroupPanel";
