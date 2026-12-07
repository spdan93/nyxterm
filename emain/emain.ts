// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { RpcApi } from "@/app/store/wshclientapi";
import * as electron from "electron";
import { globalEvents } from "emain/emain-events";
import * as fs from "fs";
import * as path from "path";
import { sprintf } from "sprintf-js";
import * as services from "../frontend/app/store/services";
import { initElectronWshrpc, shutdownWshrpc } from "../frontend/app/store/wshrpcutil-base";
import { fireAndForget, sleep } from "../frontend/util/util";
import { AuthKey, configureAuthKeyRequestInjection } from "./authkey";
import {
    getForceQuit,
    getGlobalIsRelaunching,
    getUserConfirmedQuit,
    setForceQuit,
    setGlobalIsQuitting,
    setGlobalIsStarting,
    setUserConfirmedQuit,
} from "./emain-activity";
import { initIpcHandlers } from "./emain-ipc";
import { log } from "./emain-log";
import { initMenuEventSubscriptions, makeAndSetAppMenu, makeDockTaskbar } from "./emain-menu";
import { getIsWaveSrvDead, getWaveSrvProc, getWaveSrvReady, runWaveSrv } from "./emain-nyxtermsrv";
import { flushPendingOpenPaths, getPathsFromArgv, queueOpenPaths } from "./emain-openpath";
import { syncOsContextMenu } from "./emain-oscontextmenu";
import {
    checkIfRunningUnderARM64Translation,
    getElectronAppBasePath,
    getElectronAppUnpackedBasePath,
    getWaveConfigDir,
    getWaveDataDir,
    isDev,
    unameArch,
    unamePlatform,
} from "./emain-platform";
import { configureAllSessionPermissions } from "./emain-security";
import { ensureHotSpareTab, setMaxTabCacheSize, startIdleTabUnloader } from "./emain-tabview";
import {
    createBrowserWindow,
    createNewWaveWindow,
    getAllWaveWindows,
    getQuakeWindow,
    getWaveWindowById,
    getWaveWindowByWorkspaceId,
    initGlobalHotkeyEventSubscription,
    registerGlobalHotkey,
    relaunchBrowserWindows,
    WaveBrowserWindow,
} from "./emain-window";
import { ElectronWshClient, initElectronWshClient } from "./emain-wsh";
import { getLaunchSettings } from "./launchsettings";
import { releaseChecker } from "./releasecheck";
import { configureAutoUpdater, updater } from "./updater";

const electronApp = electron.app;

let confirmQuit = true;

const waveDataDir = getWaveDataDir();
const waveConfigDir = getWaveConfigDir();

electron.nativeTheme.themeSource = "dark";

// macOS hands over Finder's "Open with NyxTerm", Dock drops and `open -a NyxTerm <path>` through this event
// (not argv), and can fire it before the app is ready, so it must be registered right away
electronApp.on("open-file", (event, filePath) => {
    event.preventDefault();
    queueOpenPaths([filePath]);
});

console.log = log;
console.log(
    sprintf(
        "nyxterm-app starting, data_dir=%s, config_dir=%s electronpath=%s gopath=%s arch=%s/%s electron=%s",
        waveDataDir,
        waveConfigDir,
        getElectronAppBasePath(),
        getElectronAppUnpackedBasePath(),
        unamePlatform,
        unameArch,
        process.versions.electron
    )
);
if (isDev) {
    console.log("nyxterm-app NYXTERM_DEV set");
}

const MaxKeptCrashDumps = 10;

// capped so a machine that keeps crashing cannot slowly fill the disk with dumps
function pruneCrashDumps(dir: string) {
    const dumps: { file: string; mtimeMs: number }[] = [];
    const walk = (curDir: string) => {
        for (const entry of fs.readdirSync(curDir, { withFileTypes: true })) {
            const fullPath = path.join(curDir, entry.name);
            if (entry.isDirectory()) {
                walk(fullPath);
            } else if (entry.name.endsWith(".dmp")) {
                dumps.push({ file: fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs });
            }
        }
    };
    walk(dir);
    dumps.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const dump of dumps.slice(MaxKeptCrashDumps)) {
        fs.rmSync(dump.file, { force: true });
    }
}

// Native crash dumps (main, renderers, GPU) stay on this machine next to nyxterm.log; nothing is uploaded.
try {
    const crashDumpsDir = path.join(waveDataDir, "crashdumps");
    electronApp.setPath("crashDumps", crashDumpsDir);
    electron.crashReporter.start({ uploadToServer: false });
    if (fs.existsSync(crashDumpsDir)) {
        pruneCrashDumps(crashDumpsDir);
    }
} catch (e) {
    console.log("could not start crash reporter", e);
}

function handleWSEvent(evtMsg: WSEventType) {
    fireAndForget(async () => {
        console.log("handleWSEvent", evtMsg?.eventtype);
        if (evtMsg.eventtype == "electron:newwindow") {
            console.log("electron:newwindow", evtMsg.data);
            const windowId: string = evtMsg.data;
            const windowData: WaveWindow = (await services.ObjectService.GetObject("window:" + windowId)) as WaveWindow;
            if (windowData == null) {
                return;
            }
            const fullConfig = await RpcApi.GetFullConfigCommand(ElectronWshClient);
            const newWin = await createBrowserWindow(windowData, fullConfig, {
                unamePlatform,
                isPrimaryStartupWindow: false,
            });
            newWin.show();
        } else if (evtMsg.eventtype == "electron:closewindow") {
            console.log("electron:closewindow", evtMsg.data);
            if (evtMsg.data === undefined) return;
            const ww = getWaveWindowById(evtMsg.data);
            if (ww != null) {
                ww.destroy(); // bypass the "are you sure?" dialog
            }
        } else if (evtMsg.eventtype == "electron:updateactivetab") {
            const activeTabUpdate: { workspaceid: string; newactivetabid: string } = evtMsg.data;
            console.log("electron:updateactivetab", activeTabUpdate);
            const ww = getWaveWindowByWorkspaceId(activeTabUpdate.workspaceid);
            if (ww == null) {
                return;
            }
            await ww.setActiveTab(activeTabUpdate.newactivetabid, false);
        } else {
            console.log("unhandled electron ws eventtype", evtMsg.eventtype);
        }
    });
}

function hideWindowWithCatch(window: WaveBrowserWindow) {
    if (window == null) {
        return;
    }
    try {
        if (window.isDestroyed()) {
            return;
        }
        window.hide();
    } catch (e) {
        console.log("error hiding window", e);
    }
}

electronApp.on("window-all-closed", () => {
    if (getGlobalIsRelaunching()) {
        return;
    }
    if (unamePlatform !== "darwin") {
        setUserConfirmedQuit(true);
        electronApp.quit();
    }
});
electronApp.on("before-quit", (e) => {
    const allWindows = getAllWaveWindows();
    if (
        confirmQuit &&
        !getForceQuit() &&
        !getUserConfirmedQuit() &&
        allWindows.length > 0 &&
        !getIsWaveSrvDead() &&
        !process.env.NYXTERM_NOCONFIRMQUIT
    ) {
        e.preventDefault();
        const choice = electron.dialog.showMessageBoxSync(null, {
            type: "question",
            buttons: ["Cancel", "Quit"],
            title: "Confirm Quit",
            message: "Are you sure you want to quit NyxTerm?",
            defaultId: 0,
            cancelId: 0,
        });
        if (choice === 0) {
            return;
        }
        setUserConfirmedQuit(true);
        electronApp.quit();
        return;
    }
    setGlobalIsQuitting(true);
    updater?.stop();
    releaseChecker?.stop();
    if (unamePlatform == "win32") {
        // win32 doesn't have a SIGINT, so we just let electron die, which
        // ends up killing nyxtermsrv via closing it's stdin.
        return;
    }
    getWaveSrvProc()?.kill("SIGINT");
    shutdownWshrpc();
    if (getForceQuit()) {
        return;
    }
    e.preventDefault();
    for (const window of allWindows) {
        hideWindowWithCatch(window);
    }
    if (getIsWaveSrvDead()) {
        console.log("nyxtermsrv is dead, quitting immediately");
        setForceQuit(true);
        electronApp.quit();
        return;
    }
    setTimeout(() => {
        console.log("waiting for nyxtermsrv to exit...");
        setForceQuit(true);
        electronApp.quit();
    }, 3000);
});
process.on("SIGINT", () => {
    console.log("Caught SIGINT, shutting down");
    setUserConfirmedQuit(true);
    electronApp.quit();
});
process.on("SIGHUP", () => {
    console.log("Caught SIGHUP, shutting down");
    setUserConfirmedQuit(true);
    electronApp.quit();
});
process.on("SIGTERM", () => {
    console.log("Caught SIGTERM, shutting down");
    setUserConfirmedQuit(true);
    electronApp.quit();
});
let caughtException = false;
process.on("uncaughtException", (error) => {
    if (caughtException) {
        return;
    }

    // Check if the error is related to QUIC protocol, if so, ignore (can happen with the updater)
    if (error?.message?.includes("net::ERR_QUIC_PROTOCOL_ERROR")) {
        console.log("Ignoring QUIC protocol error:", error.message);
        console.log("Stack Trace:", error.stack);
        return;
    }

    // Quitting here took every open terminal down over a bug in one handler; the app keeps running and the
    // user decides whether to relaunch. The flag keeps a repeating error from stacking dialogs.
    console.log("Uncaught Exception:", error);
    console.log("Stack Trace:", error?.stack);
    // Once nyxtermsrv is gone its sockets refuse every reconnect (ECONNREFUSED is thrown by the main-process
    // websocket); the backend-stopped dialog already covers that, so a second "internal error" dialog would only
    // stack on top of it.
    if (getIsWaveSrvDead()) {
        return;
    }
    caughtException = true;
    if (!electronApp.isReady()) {
        setUserConfirmedQuit(true);
        electronApp.quit();
        return;
    }
    fireAndForget(async () => {
        const parentWindow = electron.BaseWindow.getFocusedWindow() ?? electron.BaseWindow.getAllWindows()[0];
        const msgOpts: Electron.MessageBoxOptions = {
            type: "error",
            buttons: ["Keep Working", "Relaunch NyxTerm"],
            defaultId: 0,
            cancelId: 0,
            title: "NyxTerm hit an internal error",
            message: "NyxTerm hit an internal error and kept running.",
            detail: `${error?.message ?? error}\n\nIf something stops working, relaunch NyxTerm. Details are in ${path.join(waveDataDir, "nyxterm.log")}`,
        };
        const choice =
            parentWindow != null && !parentWindow.isDestroyed()
                ? await electron.dialog.showMessageBox(parentWindow, msgOpts)
                : await electron.dialog.showMessageBox(msgOpts);
        caughtException = false;
        if (choice.response != 1) {
            return;
        }
        electronApp.relaunch();
        setUserConfirmedQuit(true);
        electronApp.quit();
    });
});
process.on("unhandledRejection", (reason) => {
    console.log("Unhandled promise rejection:", reason);
});
electronApp.on("child-process-gone", (_event, details) => {
    if (details.reason == "clean-exit") {
        return;
    }
    console.log("child process gone", details.type, details.reason, "exitCode", details.exitCode, details.name ?? "");
});

let lastWaveWindowCount = 0;
globalEvents.on("windows-updated", () => {
    const wwCount = getAllWaveWindows().length;
    if (wwCount == lastWaveWindowCount) {
        return;
    }
    lastWaveWindowCount = wwCount;
    console.log("windows-updated", wwCount);
    makeAndSetAppMenu();
});

async function appMain() {
    // Set disableHardwareAcceleration as early as possible, if required.
    const launchSettings = getLaunchSettings();
    if (launchSettings?.["window:disablehardwareacceleration"]) {
        console.log("disabling hardware acceleration, per launch settings");
        electronApp.disableHardwareAcceleration();
    }
    // Chromium's spellchecker downloads its dictionaries from Google on Windows and Linux; a terminal doesn't need it
    electronApp.on("session-created", (session) => session.setSpellCheckerEnabled(false));
    const startTs = Date.now();
    const instanceLock = electronApp.requestSingleInstanceLock();
    if (!instanceLock) {
        console.log("nyxterm-app could not get single-instance-lock, shutting down");
        setUserConfirmedQuit(true);
        electronApp.quit();
        return;
    }
    electronApp.on("second-instance", (_event, argv, workingDirectory) => {
        console.log("second-instance event, argv:", argv, "workingDirectory:", workingDirectory);
        const paths = getPathsFromArgv(argv, workingDirectory);
        if (paths.length > 0) {
            queueOpenPaths(paths);
            return;
        }
        fireAndForget(createNewWaveWindow);
    });
    queueOpenPaths(getPathsFromArgv(process.argv, process.cwd()));
    try {
        await runWaveSrv(handleWSEvent);
    } catch (e) {
        console.log(e.toString());
    }
    const ready = await getWaveSrvReady();
    console.log("nyxtermsrv ready signal received", ready, Date.now() - startTs, "ms");
    await electronApp.whenReady();
    if (unamePlatform === "darwin" && isDev) {
        // dev runs inside the stock Electron.app bundle, so without this the Dock shows Electron's icon
        electronApp.dock?.setIcon(
            path.join(getElectronAppBasePath(), "..", "public", "logos", "nyxterm-icon-macos-512.png")
        );
    }
    configureAuthKeyRequestInjection(electron.session.defaultSession);
    configureAllSessionPermissions();
    initIpcHandlers();

    await sleep(10); // wait a bit for nyxtermsrv to be ready
    try {
        initElectronWshClient();
        initElectronWshrpc(ElectronWshClient, { authKey: AuthKey });
        initMenuEventSubscriptions();
    } catch (e) {
        console.log("error initializing wshrpc", e);
    }
    const fullConfig = await RpcApi.GetFullConfigCommand(ElectronWshClient);
    checkIfRunningUnderARM64Translation(fullConfig);
    if (fullConfig?.settings?.["app:confirmquit"] != null) {
        confirmQuit = fullConfig.settings["app:confirmquit"];
    }
    ensureHotSpareTab(fullConfig);
    startIdleTabUnloader();
    await relaunchBrowserWindows();
    flushPendingOpenPaths();
    syncOsContextMenu(fullConfig);

    makeAndSetAppMenu();
    makeDockTaskbar();
    await configureAutoUpdater();
    setGlobalIsStarting(false);
    if (fullConfig?.settings?.["window:maxtabcachesize"] != null) {
        setMaxTabCacheSize(fullConfig.settings["window:maxtabcachesize"]);
    }

    electronApp.on("activate", () => {
        const allWindows = getAllWaveWindows();
        const anyVisible = allWindows.some((w) => !w.isDestroyed() && w.isVisible());
        if (anyVisible) {
            return;
        }
        const qw = getQuakeWindow();
        if (qw != null && !qw.isDestroyed()) {
            qw.show();
            qw.focus();
            return;
        }
        if (allWindows.length === 0) {
            fireAndForget(createNewWaveWindow);
        }
    });
    electron.powerMonitor.on("resume", () => {
        console.log("system resumed from sleep, notifying server");
        fireAndForget(async () => {
            try {
                await RpcApi.NotifySystemResumeCommand(ElectronWshClient, { noresponse: true });
            } catch (e) {
                console.log("error calling NotifySystemResumeCommand", e);
            }
        });
    });
    const rawGlobalHotKey = launchSettings?.["app:globalhotkey"];
    if (rawGlobalHotKey) {
        registerGlobalHotkey(rawGlobalHotKey);
    }
    initGlobalHotkeyEventSubscription();
}

appMain().catch((e) => {
    console.log("appMain error", e);
    setUserConfirmedQuit(true);
    electronApp.quit();
});
