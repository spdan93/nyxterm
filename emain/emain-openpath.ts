// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import * as electron from "electron";
import * as fs from "fs";
import * as path from "path";
import { WorkspaceService } from "../frontend/app/store/services";
import { fireAndForget } from "../frontend/util/util";
import { createNewWaveWindow, focusedWaveWindow, getAllWaveWindows, WaveBrowserWindow } from "./emain-window";

// Chromium switches that take their value as the next argument (linux executableArgs in electron-builder.config.cjs)
const SwitchesWithValue = new Set(["--enable-features", "--ozone-platform-hint"]);

let pendingPaths: string[] = [];
let appReadyForPaths = false;

// Folders and files handed to the app on its command line: "Open with NyxTerm" in the OS file manager,
// `nyxterm <dir>` in a shell, or a second launch while the app is already running.
export function getPathsFromArgv(argv: string[], workingDirectory: string): string[] {
    const appPath = electron.app.getAppPath();
    const rtn: string[] = [];
    let skipNext = false;
    for (const arg of argv.slice(1)) {
        if (skipNext) {
            skipNext = false;
            continue;
        }
        if (arg.startsWith("-")) {
            skipNext = SwitchesWithValue.has(arg);
            continue;
        }
        // Windows passes a drive root from the folder background as "C:\" and its argv parsing turns the
        // backslash-quote into a literal quote
        const cleanArg = process.platform === "win32" ? arg.replace(/"$/, "\\") : arg;
        const fullPath = path.resolve(workingDirectory || process.cwd(), cleanArg);
        // in dev the first argument is the app's own folder
        if (fullPath === appPath || fullPath.startsWith(appPath + path.sep)) {
            continue;
        }
        if (!fs.existsSync(fullPath)) {
            continue;
        }
        rtn.push(fullPath);
    }
    return rtn;
}

export function queueOpenPaths(paths: string[]) {
    if (paths == null || paths.length === 0) {
        return;
    }
    if (!appReadyForPaths) {
        pendingPaths.push(...paths);
        return;
    }
    fireAndForget(() => openPaths(paths));
}

// called once the startup windows exist, so a path from the first launch opens in the restored window
export function flushPendingOpenPaths() {
    appReadyForPaths = true;
    const paths = pendingPaths;
    pendingPaths = [];
    if (paths.length > 0) {
        fireAndForget(() => openPaths(paths));
    }
}

async function getTargetWindow(): Promise<WaveBrowserWindow> {
    const isUsable = (w: WaveBrowserWindow) => w != null && !w.isDestroyed() && w.workspaceId != null;
    if (isUsable(focusedWaveWindow)) {
        return focusedWaveWindow;
    }
    const existing = getAllWaveWindows().find(isUsable);
    if (existing != null) {
        return existing;
    }
    await createNewWaveWindow();
    return getAllWaveWindows().find(isUsable);
}

async function openPaths(paths: string[]) {
    const ww = await getTargetWindow();
    if (ww == null) {
        console.log("open-path: no window to open", paths);
        return;
    }
    let lastTabId: string = null;
    for (const p of paths) {
        try {
            lastTabId = await WorkspaceService.CreateProjectTabForPath(ww.workspaceId, p);
            console.log("open-path: opened", p, "in tab", lastTabId);
        } catch (e) {
            console.log("open-path: error opening", p, e);
        }
    }
    if (lastTabId != null) {
        await ww.setActiveTab(lastTabId, false);
    }
    if (ww.isMinimized()) {
        ww.restore();
    }
    ww.show();
    ww.focus();
    if (process.platform === "darwin") {
        electron.app.focus({ steal: true });
    }
}
