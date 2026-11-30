// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { cn, fireAndForget } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { filterGitBranches, isValidNewBranchName } from "./git-util";
import type { GitChangesViewModel } from "./gitchanges";

const MaxBranchRows = 200;

function formatBranchAge(ts: number): string {
    if (!ts) {
        return "";
    }
    const secs = Math.max(0, Date.now() / 1000 - ts);
    if (secs < 3600) {
        return `${Math.max(1, Math.round(secs / 60))}m`;
    }
    if (secs < 86400) {
        return `${Math.round(secs / 3600)}h`;
    }
    if (secs < 86400 * 60) {
        return `${Math.round(secs / 86400)}d`;
    }
    return `${Math.round(secs / (86400 * 30))}mo`;
}

const BranchPickerPanel = React.memo(function BranchPickerPanel({
    model,
    onClose,
}: {
    model: GitChangesViewModel;
    onClose: () => void;
}) {
    const branches = jotai.useAtomValue(model.branchesAtom);
    const error = jotai.useAtomValue(model.branchesErrorAtom);
    const busy = jotai.useAtomValue(model.busyOpAtom);
    const [filter, setFilter] = React.useState("");
    const [selIdx, setSelIdx] = React.useState(0);
    const panelRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        fireAndForget(() => model.loadBranches());
    }, [model]);

    React.useEffect(() => {
        const onDown = (e: MouseEvent) => {
            if (panelRef.current != null && !panelRef.current.contains(e.target as Node)) {
                onClose();
            }
        };
        document.addEventListener("mousedown", onDown, true);
        return () => document.removeEventListener("mousedown", onDown, true);
    }, [onClose]);

    const visible = React.useMemo(
        () => filterGitBranches(branches, filter).slice(0, MaxBranchRows),
        [branches, filter]
    );
    const trimmed = filter.trim();
    const exactExists = (branches ?? []).some((b) => !b.remote && b.name === trimmed);
    const canCreate = isValidNewBranchName(trimmed) && !exactExists;
    const rowCount = visible.length + (canCreate ? 1 : 0);

    const choose = (idx: number) => {
        if (busy != null) {
            return;
        }
        const create = idx >= visible.length;
        const branch = create ? trimmed : visible[idx]?.name;
        if (branch == null || (!create && visible[idx].current)) {
            onClose();
            return;
        }
        onClose();
        fireAndForget(() => model.checkoutBranch(branch, create));
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Escape") {
            e.preventDefault();
            onClose();
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setSelIdx((idx) => Math.min(rowCount - 1, idx + 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelIdx((idx) => Math.max(0, idx - 1));
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (rowCount > 0) {
                choose(Math.min(selIdx, rowCount - 1));
            }
        }
    };

    return (
        <div
            ref={panelRef}
            className="absolute right-1 top-7 z-50 flex max-h-[60vh] w-72 flex-col overflow-hidden rounded-md border border-border bg-modalbg shadow-xl"
        >
            <input
                autoFocus
                className="m-1.5 rounded border border-border bg-transparent px-2 py-1 text-sm outline-none focus:border-accent"
                placeholder="Switch to or create a branch"
                value={filter}
                onChange={(e) => {
                    setFilter(e.target.value);
                    setSelIdx(0);
                }}
                onKeyDown={onKeyDown}
            />
            <div className="min-h-0 flex-1 overflow-auto pb-1">
                {error != null ? <div className="px-2 py-1 text-xs text-error">{error}</div> : null}
                {branches == null && error == null ? (
                    <div className="px-2 py-1 text-xs text-muted">Loading…</div>
                ) : null}
                {visible.map((b, idx) => (
                    <div
                        key={(b.remote ? "r:" : "l:") + b.name}
                        className={cn(
                            "flex h-7 cursor-pointer items-center gap-2 px-2 text-sm",
                            idx === selIdx ? "bg-accent/25" : "hover:bg-muted/20"
                        )}
                        title={b.subject}
                        onMouseEnter={() => setSelIdx(idx)}
                        onClick={() => choose(idx)}
                    >
                        <i
                            className={cn(
                                "fa-solid w-3 text-[10px]",
                                b.current
                                    ? "fa-check text-accent"
                                    : b.remote
                                      ? "fa-cloud text-muted"
                                      : "fa-code-branch text-muted"
                            )}
                        />
                        <span className={cn("min-w-0 flex-1 truncate", b.current && "font-semibold")}>{b.name}</span>
                        <span className="shrink-0 text-[10px] text-muted">{formatBranchAge(b.committs)}</span>
                    </div>
                ))}
                {canCreate ? (
                    <div
                        className={cn(
                            "flex h-7 cursor-pointer items-center gap-2 px-2 text-sm",
                            selIdx === visible.length ? "bg-accent/25" : "hover:bg-muted/20"
                        )}
                        onMouseEnter={() => setSelIdx(visible.length)}
                        onClick={() => choose(visible.length)}
                    >
                        <i className="fa-solid fa-plus w-3 text-[10px] text-accent" />
                        <span className="min-w-0 flex-1 truncate">
                            Create branch <span className="font-semibold">{trimmed}</span>
                        </span>
                    </div>
                ) : null}
                {branches != null && rowCount === 0 ? (
                    <div className="px-2 py-1 text-xs text-muted">No matching branches</div>
                ) : null}
            </div>
        </div>
    );
});
BranchPickerPanel.displayName = "BranchPickerPanel";

export const GitBranchButton = React.memo(function GitBranchButton({
    model,
    branch,
}: {
    model: GitChangesViewModel;
    branch: string;
}) {
    const [open, setOpen] = React.useState(false);
    const busy = jotai.useAtomValue(model.busyOpAtom);
    const switching = busy === "switch branch" || busy === "create branch";
    const onClose = React.useCallback(() => setOpen(false), []);
    return (
        <>
            <button
                className="ml-auto flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 text-xs text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
                title={`${branch} (click to switch branch)`}
                onClick={() => setOpen((v) => !v)}
            >
                <i className={cn("fa-solid text-[10px]", switching ? "fa-spinner fa-spin" : "fa-code-branch")} />
                <span className="truncate">{branch}</span>
                <i className="fa-solid fa-chevron-down text-[8px]" />
            </button>
            {open ? <BranchPickerPanel model={model} onClose={onClose} /> : null}
        </>
    );
});
GitBranchButton.displayName = "GitBranchButton";
