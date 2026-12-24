// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { Languages } from "@/app/i18n/i18n";
import { createBlock, createTab, getApi } from "@/app/store/global";
import {
    genericClose,
    handleCmdN,
    handleSplitHorizontal,
    handleSplitVertical,
    simpleCloseStaticTab,
    startRenameActiveTab,
    switchTab,
    toggleMagnifyFocusedBlock,
} from "@/app/store/keymodel";
import { modalsModel } from "@/app/store/modalmodel";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { exportWorkspaceTemplate, openProjectLayout } from "@/app/view/projectexplorer/projectlayout";
import { isMacOS, isWindows } from "@/util/platformutil";
import { fireAndForget } from "@/util/util";
import { formatKeyDesc, ShortcutPlatform } from "./keyformat";

function setAppTheme(theme: string) {
    fireAndForget(() => RpcApi.SetConfigCommand(TabRpcClient, { "app:theme": theme }));
}

function setAppLanguage(language: string) {
    fireAndForget(() => RpcApi.SetConfigCommand(TabRpcClient, { "app:language": language }));
}

// A key spec is a keyutil descriptor ("Cmd:t") that keyutil already adapts per platform,
// or an explicit per-platform pair for Electron menu accelerators that use Ctrl on Windows/Linux.
export type KeySpec = string | { mac?: string; pc?: string };

export type AppCommand = {
    id: string;
    label: string;
    category: string;
    keys?: KeySpec[];
    // extra text shown after the keys, e.g. "then an arrow key"
    keysNote?: string;
    description?: string;
    platforms?: ShortcutPlatform[];
    icon?: string;
    run?: () => void;
};

export const ShortcutHelpModalName = "ShortcutHelpModal";

export const CommandCategories = [
    "General",
    "Tabs",
    "Blocks & layout",
    "Terminal",
    "Windows & workspaces",
    "Projects",
    "Files & editor",
    "Web",
];

function openBlock(meta: MetaType, magnified = false) {
    fireAndForget(() => createBlock({ meta }, magnified, true));
}

export function getCurrentShortcutPlatform(): ShortcutPlatform {
    if (isMacOS()) {
        return "mac";
    }
    return isWindows() ? "windows" : "linux";
}

export function resolveKeySpec(spec: KeySpec, platform: ShortcutPlatform): string {
    if (typeof spec === "string") {
        return formatKeyDesc(spec, platform);
    }
    const desc = platform === "mac" ? spec.mac : spec.pc;
    return desc ? formatKeyDesc(desc, platform) : "";
}

export function formatCommandKeys(cmd: AppCommand, platform: ShortcutPlatform): string[] {
    if (cmd.platforms != null && !cmd.platforms.includes(platform)) {
        return [];
    }
    return (cmd.keys ?? []).map((spec) => resolveKeySpec(spec, platform)).filter((k) => k !== "");
}

export const AppCommands: AppCommand[] = [
    // General
    {
        id: "palette.open",
        label: "Command palette (files, tabs, projects, commands)",
        category: "General",
        keys: ["Cmd:p"],
        icon: "magnifying-glass",
    },
    { id: "palette.commands", label: "Command palette: commands only", category: "General", keys: ["Cmd:Shift:p"] },
    {
        id: "help.shortcuts",
        label: "Keyboard shortcuts and commands",
        category: "General",
        icon: "circle-question",
        run: () => modalsModel.pushModal(ShortcutHelpModalName),
    },
    {
        id: "app.settings",
        label: "Open settings",
        category: "General",
        icon: "gear",
        run: () => openBlock({ view: "waveconfig" }),
    },
    {
        id: "app.theme-dark",
        label: "Theme: Nodyx Dark",
        category: "General",
        icon: "moon",
        run: () => setAppTheme("dark"),
    },
    {
        id: "app.theme-light",
        label: "Theme: Nodyx Light",
        category: "General",
        icon: "sun",
        run: () => setAppTheme("light"),
    },
    {
        id: "app.theme-system",
        label: "Theme: follow system",
        category: "General",
        icon: "circle-half-stroke",
        run: () => setAppTheme("system"),
    },
    ...Languages.map(
        (item): AppCommand => ({
            id: `app.language-${item.key}`,
            label: `Language: ${item.label}`,
            category: "General",
            icon: "language",
            run: () => setAppLanguage(item.key),
        })
    ),
    {
        id: "app.close-modal",
        label: "Close dialog or search",
        category: "General",
        keys: ["Escape"],
    },
    {
        id: "app.zoom-in",
        label: "Zoom in",
        category: "General",
        keys: [{ mac: "Cmd:=", pc: "Ctrl:=" }],
    },
    {
        id: "app.zoom-out",
        label: "Zoom out",
        category: "General",
        keys: [{ mac: "Cmd:-", pc: "Ctrl:-" }],
    },
    {
        id: "app.zoom-reset",
        label: "Reset zoom",
        category: "General",
        keys: [{ mac: "Cmd:0", pc: "Ctrl:0" }],
    },
    {
        id: "app.devtools",
        label: "Toggle developer tools",
        category: "General",
        keys: [{ mac: "Option:Cmd:i", pc: "Alt:Shift:i" }],
    },

    // Tabs
    { id: "tab.new", label: "New tab", category: "Tabs", keys: ["Cmd:t"], icon: "plus", run: () => createTab() },
    {
        id: "tab.close",
        label: "Close tab",
        category: "Tabs",
        keys: ["Cmd:Shift:w"],
        run: () => simpleCloseStaticTab(),
    },
    {
        id: "tab.next",
        label: "Next tab",
        category: "Tabs",
        keys: ["Cmd:]"],
        run: () => switchTab(1),
    },
    {
        id: "tab.prev",
        label: "Previous tab",
        category: "Tabs",
        keys: ["Cmd:["],
        run: () => switchTab(-1),
    },
    { id: "tab.goto", label: "Go to tab 1–9", category: "Tabs", keys: ["Cmd:1"], keysNote: "… 9" },
    {
        id: "tab.rename",
        label: "Rename tab",
        category: "Tabs",
        keys: ["F2"],
        description:
            "Or double-click the tab. A renamed tab keeps its name; otherwise it follows the terminal's folder.",
        icon: "pen",
        run: () => startRenameActiveTab(),
    },
    {
        id: "tab.reload",
        label: "Reload tab",
        category: "Tabs",
        keys: [{ mac: "Shift:Cmd:r", pc: "Shift:Ctrl:r" }],
    },

    // Blocks & layout
    {
        id: "block.new",
        label: "New terminal block",
        category: "Blocks & layout",
        keys: ["Cmd:n"],
        icon: "terminal",
        run: () => fireAndForget(handleCmdN),
    },
    {
        id: "block.split-right",
        label: "Split right",
        category: "Blocks & layout",
        keys: ["Cmd:d"],
        icon: "table-columns",
        run: () => fireAndForget(() => handleSplitHorizontal("after")),
    },
    {
        id: "block.split-down",
        label: "Split down",
        category: "Blocks & layout",
        keys: ["Cmd:Shift:d"],
        run: () => fireAndForget(() => handleSplitVertical("after")),
    },
    {
        id: "block.split-dir",
        label: "Split in a direction",
        category: "Blocks & layout",
        keys: ["Ctrl:Shift:s"],
        keysNote: "then an arrow key",
    },
    {
        id: "block.close",
        label: "Close block",
        category: "Blocks & layout",
        keys: ["Cmd:w"],
        run: () => genericClose(),
    },
    {
        id: "block.magnify",
        label: "Magnify or restore block",
        category: "Blocks & layout",
        keys: ["Cmd:m"],
        icon: "expand",
        run: () => toggleMagnifyFocusedBlock(),
    },
    {
        id: "block.focus-dir",
        label: "Focus block in a direction",
        category: "Blocks & layout",
        keys: ["Ctrl:Shift:ArrowLeft", "Ctrl:Shift:h"],
        keysNote: "arrows or H J K L",
    },
    {
        id: "block.focus-num",
        label: "Focus block by number",
        category: "Blocks & layout",
        keys: ["Ctrl:Shift:c{Digit1}"],
        keysNote: "… 9",
    },
    { id: "block.refocus", label: "Refocus current block", category: "Blocks & layout", keys: ["Cmd:i"] },
    {
        id: "block.launcher",
        label: "Replace block with launcher",
        category: "Blocks & layout",
        keys: ["Ctrl:Shift:x"],
    },
    {
        id: "block.connection",
        label: "Change block connection (SSH/WSL)",
        category: "Blocks & layout",
        keys: ["Cmd:g"],
    },
    { id: "block.search", label: "Search in block", category: "Blocks & layout", keys: ["Cmd:f"] },
    {
        id: "block.multi-input",
        label: "Type into all terminals of the tab",
        category: "Blocks & layout",
        keys: ["Ctrl:Shift:i"],
    },
    {
        id: "block.drag",
        label: "Move a block",
        category: "Blocks & layout",
        description: "Drag the block by its header onto another block.",
    },

    // Terminal
    { id: "term.clear", label: "Clear terminal", category: "Terminal", keys: ["Cmd:k"] },
    {
        id: "term.open-link",
        label: "Open a link or file:line from the output",
        category: "Terminal",
        keys: [{ mac: "Cmd:Click", pc: "Ctrl:Click" }],
        description:
            "Works on URLs and on paths such as src/app.ts:42:7 or foo.tsx(10,3); files open at that line, in the explorer's editor slot when the tab has one.",
    },
    {
        id: "term.copy",
        label: "Copy selection",
        category: "Terminal",
        keys: [{ mac: "Cmd:c", pc: "Ctrl:Shift:c" }],
    },
    {
        id: "term.paste",
        label: "Paste",
        category: "Terminal",
        keys: [{ mac: "Cmd:v", pc: "Ctrl:Shift:v" }],
        description: "On Windows, Ctrl+V also pastes unless app:ctrlvpaste is off.",
    },
    { id: "term.newline", label: "Insert newline without running", category: "Terminal", keys: ["Shift:Enter"] },
    {
        id: "term.top",
        label: "Scroll to top",
        category: "Terminal",
        keys: [{ mac: "Cmd:Home", pc: "Shift:Home" }],
    },
    {
        id: "term.bottom",
        label: "Scroll to bottom",
        category: "Terminal",
        keys: [{ mac: "Cmd:End", pc: "Shift:End" }],
    },
    { id: "term.pageup", label: "Scroll one page up", category: "Terminal", keys: ["Shift:PageUp"] },
    { id: "term.pagedown", label: "Scroll one page down", category: "Terminal", keys: ["Shift:PageDown"] },
    {
        id: "term.line-start",
        label: "Go to start of line",
        category: "Terminal",
        keys: ["Cmd:ArrowLeft"],
        platforms: ["mac"],
    },
    {
        id: "term.line-end",
        label: "Go to end of line",
        category: "Terminal",
        keys: ["Cmd:ArrowRight"],
        platforms: ["mac"],
    },
    {
        id: "term.restart",
        label: "Restart a finished shell",
        category: "Terminal",
        keys: ["Enter"],
        description: "When the shell has exited.",
    },
    {
        id: "term.notify",
        label: "Agent notifications",
        category: "Terminal",
        description:
            "When an agent finishes or asks for permission (OSC 9/777/99 or a bell) and you are not looking at it, the tab gets a badge and the system shows a notification. The Office also tells you when it needs you. Settings: term:notify, term:bellnotify.",
    },

    // Windows & workspaces
    {
        id: "window.new",
        label: "New window",
        category: "Windows & workspaces",
        keys: [{ mac: "Cmd:Shift:n", pc: "Ctrl:Shift:n" }],
    },
    {
        id: "workspace.new",
        label: "New workspace",
        category: "Windows & workspaces",
        icon: "layer-group",
        run: () => getApi().createWorkspace(),
    },
    {
        id: "workspace.switch",
        label: "Switch to workspace 1–9",
        category: "Windows & workspaces",
        keys: ["Ctrl:Cmd:1"],
        keysNote: "… 9",
    },

    // Projects
    {
        id: "project.layout",
        label: "Open project layout (explorer + terminals)",
        category: "Projects",
        icon: "folder-open",
        run: () => fireAndForget(() => openProjectLayout()),
    },
    {
        id: "project.exporttemplate",
        label: "Export layout as workspace template (.nyxterm/workspace.json)",
        category: "Projects",
        icon: "file-export",
        description:
            "Saves this tab's layout, terminal commands, agent, env and open files to .nyxterm/workspace.json in the project. Commit it and anyone who opens the folder in NyxTerm gets the same setup (after trusting it).",
        run: () => fireAndForget(exportWorkspaceTemplate),
    },
    {
        id: "project.oscontextmenu.on",
        label: 'Add "Open with NyxTerm" to the system file manager menu',
        category: "Projects",
        icon: "square-plus",
        description:
            "Right-click a folder or file in Finder, Explorer or your Linux file manager to open it as a project here. On by default.",
        run: () => fireAndForget(() => RpcApi.SetConfigCommand(TabRpcClient, { "app:contextmenu": true })),
    },
    {
        id: "project.oscontextmenu.off",
        label: 'Remove "Open with NyxTerm" from the system file manager menu',
        category: "Projects",
        icon: "square-minus",
        run: () => fireAndForget(() => RpcApi.SetConfigCommand(TabRpcClient, { "app:contextmenu": false })),
    },
    {
        id: "project.save",
        label: "Save a project",
        category: "Projects",
        description:
            "In the Dashboard, hover an active project and click the bookmark. Saved projects open in a new tab with the explorer and an auxiliary terminal; set agentcmd in projects.json to start an agent automatically.",
    },

    // Files & editor
    { id: "file.save", label: "Save file", category: "Files & editor", keys: ["Cmd:s"] },
    { id: "file.edit", label: "Toggle edit mode", category: "Files & editor", keys: ["Cmd:e"] },
    { id: "file.open", label: "Open file or folder", category: "Files & editor", keys: ["Cmd:o"] },
    { id: "file.parent", label: "Go to parent folder", category: "Files & editor", keys: ["Cmd:ArrowUp"] },
    {
        id: "file.history",
        label: "Back / forward",
        category: "Files & editor",
        keys: ["Cmd:ArrowLeft", "Cmd:ArrowRight"],
    },
    { id: "file.filter", label: "Filter files in a folder", category: "Files & editor", keys: ["Cmd:f"] },

    // Web
    { id: "web.address", label: "Focus address bar", category: "Web", keys: ["Cmd:l"] },
    { id: "web.reload", label: "Reload page", category: "Web", keys: ["Cmd:r"] },
    { id: "web.history", label: "Back / forward", category: "Web", keys: ["Cmd:ArrowLeft", "Cmd:ArrowRight"] },
];
