// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { globalRefocusWithTimeout } from "@/app/store/keymodel";
import { modalsModel } from "@/app/store/modalmodel";
import { cn } from "@/util/util";
import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import {
    AppCommand,
    AppCommands,
    CommandCategories,
    formatCommandKeys,
    getCurrentShortcutPlatform,
    ShortcutHelpModalName,
} from "./appcommands";
import { ShortcutPlatform } from "./keyformat";

const PlatformTabs: { id: ShortcutPlatform; label: string }[] = [
    { id: "mac", label: "macOS" },
    { id: "windows", label: "Windows" },
    { id: "linux", label: "Linux" },
];

function matchesFilter(cmd: AppCommand, filter: string): boolean {
    if (filter === "") {
        return true;
    }
    const text = `${cmd.label} ${cmd.category} ${cmd.description ?? ""}`.toLowerCase();
    return filter
        .toLowerCase()
        .split(/\s+/)
        .every((word) => text.includes(word));
}

const ShortcutRow = React.memo(({ cmd, platform }: { cmd: AppCommand; platform: ShortcutPlatform }) => {
    const keys = formatCommandKeys(cmd, platform);
    const notAvailable = cmd.platforms != null && !cmd.platforms.includes(platform);
    return (
        <div className="flex items-start gap-3 px-3 py-1.5 border-b border-border/50 last:border-b-0">
            <div className="flex flex-col flex-1 min-w-0">
                <span className={cn("text-sm", notAvailable ? "text-muted" : "text-primary")}>{cmd.label}</span>
                {cmd.description && <span className="text-xs text-muted">{cmd.description}</span>}
            </div>
            <div className="flex flex-wrap justify-end items-center gap-1 shrink-0 max-w-[45%]">
                {notAvailable && <span className="text-xs text-muted">macOS only</span>}
                {keys.map((k) => (
                    <kbd
                        key={k}
                        className="text-xs font-mono text-primary rounded border border-border bg-hover px-1.5 py-0.5"
                    >
                        {k}
                    </kbd>
                ))}
                {keys.length > 0 && cmd.keysNote && <span className="text-xs text-muted">{cmd.keysNote}</span>}
                {keys.length === 0 && !notAvailable && cmd.run != null && (
                    <span className="text-xs text-muted">command palette</span>
                )}
            </div>
        </div>
    );
});
ShortcutRow.displayName = "ShortcutRow";

const ShortcutHelpModal = () => {
    const [platform, setPlatform] = useState<ShortcutPlatform>(getCurrentShortcutPlatform());
    const [filter, setFilter] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const grouped = useMemo(() => {
        return CommandCategories.map((category) => ({
            category,
            commands: AppCommands.filter((cmd) => cmd.category === category && matchesFilter(cmd, filter.trim())),
        })).filter((group) => group.commands.length > 0);
    }, [filter]);

    const close = () => {
        modalsModel.popModal();
        globalRefocusWithTimeout(10);
    };

    return ReactDOM.createPortal(
        <div
            className="fixed inset-0 z-[1000] flex justify-center items-center bg-black/50 backdrop-blur-sm"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                    close();
                }
            }}
        >
            <div className="flex h-[80vh] w-[760px] max-w-[94vw] flex-col overflow-hidden rounded-lg border border-border bg-modalbg shadow-2xl">
                <div className="flex items-center gap-3 border-b border-border px-4 py-3">
                    <i className="fa-regular fa-circle-question text-accent text-lg" />
                    <span className="text-primary font-semibold">Keyboard shortcuts and commands</span>
                    <div className="flex-grow" />
                    <button className="text-secondary hover:text-primary cursor-pointer" onClick={close} title="Close">
                        <i className="fa-solid fa-xmark" />
                    </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
                    <input
                        ref={inputRef}
                        className="flex-1 min-w-[200px] rounded border border-border bg-transparent px-2 py-1 text-sm text-primary outline-none focus:border-accent"
                        placeholder="Filter (e.g. split, copy, tab)"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Escape") {
                                e.preventDefault();
                                e.stopPropagation();
                                close();
                            }
                        }}
                        spellCheck={false}
                    />
                    <div className="flex rounded border border-border overflow-hidden">
                        {PlatformTabs.map((tab) => (
                            <button
                                key={tab.id}
                                className={cn(
                                    "px-3 py-1 text-xs cursor-pointer transition-colors",
                                    platform === tab.id
                                        ? "bg-accent/80 text-primary"
                                        : "text-secondary hover:text-primary hover:bg-hover"
                                )}
                                onClick={() => setPlatform(tab.id)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto px-2 py-2">
                    {grouped.length === 0 && <div className="px-3 py-4 text-sm text-muted">No matches</div>}
                    {grouped.map((group) => (
                        <div key={group.category} className="mb-3">
                            <div className="px-3 pb-1 text-xs uppercase tracking-wide text-accent">
                                {group.category}
                            </div>
                            <div className="rounded border border-border">
                                {group.commands.map((cmd) => (
                                    <ShortcutRow key={cmd.id} cmd={cmd} platform={platform} />
                                ))}
                            </div>
                        </div>
                    ))}
                    <div className="px-3 pb-2 text-xs text-muted">
                        On Windows and Linux, NyxTerm uses Alt where macOS uses ⌘, so terminal programs keep Ctrl. Shell
                        and agent keys (Ctrl+C, Ctrl+R, Tab…) go straight to the program running in the terminal.
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
ShortcutHelpModal.displayName = ShortcutHelpModalName;

export function openShortcutHelp() {
    if (modalsModel.isModalOpen(ShortcutHelpModalName)) {
        return;
    }
    modalsModel.pushModal(ShortcutHelpModalName);
}

export { ShortcutHelpModal };
