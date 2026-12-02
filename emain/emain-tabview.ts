// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { RpcApi } from "@/app/store/wshclientapi";
import { adaptFromElectronKeyEvent, checkKeyPressed } from "@/util/keyutil";
import { CHORD_TIMEOUT } from "@/util/sharedconst";
import { Rectangle, WebContentsView } from "electron";
import {
    createNewWaveWindow,
    getWaveWindowById,
    handleTabRenderProcessGone,
    handleTabUnresponsive,
} from "emain/emain-window";
import path from "path";
import { configureAuthKeyRequestInjection } from "./authkey";
import { getElectronAppBasePath, isDevVite, unamePlatform } from "./emain-platform";
import { hardenWebviewAttach, openExternalSafeAndForget } from "./emain-security";
import {
    decreaseZoomLevel,
    handleCtrlShiftFocus,
    handleCtrlShiftState,
    increaseZoomLevel,
    resetZoomLevel,
    shFrameNavHandler,
    shNavHandler,
} from "./emain-util";
import { ElectronWshClient } from "./emain-wsh";

function handleWindowsMenuAccelerators(
    waveEvent: WaveKeyboardEvent,
    tabView: WaveTabView,
    fullConfig: FullConfigType
): boolean {
    const waveWindow = getWaveWindowById(tabView.waveWindowId);

    if (checkKeyPressed(waveEvent, "Ctrl:Shift:n")) {
        createNewWaveWindow();
        return true;
    }

    if (checkKeyPressed(waveEvent, "Ctrl:Shift:r")) {
        tabView.webContents.reloadIgnoringCache();
        return true;
    }

    if (checkKeyPressed(waveEvent, "Ctrl:v")) {
        const ctrlVPaste = fullConfig?.settings?.["app:ctrlvpaste"];
        const shouldPaste = ctrlVPaste ?? true;
        if (!shouldPaste) {
            return false;
        }
        tabView.webContents.paste();
        return true;
    }

    if (checkKeyPressed(waveEvent, "Ctrl:0")) {
        resetZoomLevel(tabView.webContents);
        return true;
    }

    if (checkKeyPressed(waveEvent, "Ctrl:=") || checkKeyPressed(waveEvent, "Ctrl:Shift:=")) {
        increaseZoomLevel(tabView.webContents);
        return true;
    }

    if (checkKeyPressed(waveEvent, "Ctrl:-") || checkKeyPressed(waveEvent, "Ctrl:Shift:-")) {
        decreaseZoomLevel(tabView.webContents);
        return true;
    }

    if (checkKeyPressed(waveEvent, "F11")) {
        if (waveWindow) {
            waveWindow.setFullScreen(!waveWindow.isFullScreen());
        }
        return true;
    }

    for (let i = 1; i <= 9; i++) {
        if (checkKeyPressed(waveEvent, `Alt:Ctrl:${i}`)) {
            const workspaceNum = i - 1;
            RpcApi.WorkspaceListCommand(ElectronWshClient).then((workspaceList) => {
                if (workspaceList && workspaceNum < workspaceList.length) {
                    const workspace = workspaceList[workspaceNum];
                    if (waveWindow) {
                        waveWindow.switchWorkspace(workspace.workspacedata.oid);
                    }
                }
            });
            return true;
        }
    }

    if (checkKeyPressed(waveEvent, "Alt:Shift:i")) {
        tabView.webContents.toggleDevTools();
        return true;
    }

    return false;
}

function computeBgColor(fullConfig: FullConfigType): string {
    const settings = fullConfig?.settings;
    const isTransparent = settings?.["window:transparent"] ?? false;
    const isBlur = !isTransparent && (settings?.["window:blur"] ?? false);
    if (isTransparent) {
        return "#00000000";
    } else if (isBlur) {
        return "#00000000";
    } else {
        return "#222222";
    }
}

const wcIdToWaveTabMap = new Map<number, WaveTabView>();

export function getWaveTabViewByWebContentsId(webContentsId: number): WaveTabView {
    if (webContentsId == null) {
        return null;
    }
    return wcIdToWaveTabMap.get(webContentsId);
}

export class WaveTabView extends WebContentsView {
    waveWindowId: string; // this will be set for any tabviews that are initialized. (unset for the hot spare)
    isActiveTab: boolean;
    private _waveTabId: string; // always set, WaveTabViews are unique per tab
    lastUsedTs: number; // ts milliseconds
    createdTs: number; // ts milliseconds
    initPromise: Promise<void>;
    initResolve: () => void;
    // set once the window starts sending wave-init to this view; resolves when it reports wave-ready
    initTask: Promise<void> = null;
    savedInitOpts: WaveInitOpts;
    waveReadyPromise: Promise<void>;
    waveReadyResolve: () => void;
    isInitialized: boolean = false;
    isWaveReady: boolean = false;
    isDestroyed: boolean = false;
    keyboardChordMode: boolean = false;
    resetChordModeTimeout: NodeJS.Timeout = null;

    constructor(fullConfig: FullConfigType) {
        console.log("createBareTabView");
        super({
            webPreferences: {
                preload: path.join(getElectronAppBasePath(), "preload", "index.cjs"),
                webviewTag: true,
                spellcheck: false,
            },
        });
        this.createdTs = Date.now();
        this.savedInitOpts = null;
        this.initPromise = new Promise((resolve, _) => {
            this.initResolve = resolve;
        });
        // New tab views load off screen, where Chromium throttles timers and frames; with a slow load
        // (dev server, busy machine) init could stall until something repainted the view (e.g. DevTools).
        this.webContents.setBackgroundThrottling(false);
        this.initPromise.then(() => {
            this.isInitialized = true;
            if (!this.webContents.isDestroyed()) {
                this.webContents.setBackgroundThrottling(true);
            }
            console.log("tabview init", Date.now() - this.createdTs + "ms");
        });
        this.waveReadyPromise = new Promise((resolve, _) => {
            this.waveReadyResolve = resolve;
        });
        this.waveReadyPromise.then(() => {
            this.isWaveReady = true;
        });
        const wcId = this.webContents.id;
        wcIdToWaveTabMap.set(wcId, this);
        if (isDevVite) {
            this.webContents.loadURL(`${process.env.ELECTRON_RENDERER_URL}/index.html`);
        } else {
            this.webContents.loadFile(path.join(getElectronAppBasePath(), "frontend", "index.html"));
        }
        this.webContents.on("render-process-gone", (_event, details) => {
            handleTabRenderProcessGone(this, details);
        });
        this.webContents.on("unresponsive", () => {
            handleTabUnresponsive(this);
        });
        this.webContents.on("destroyed", () => {
            wcIdToWaveTabMap.delete(wcId);
            removeWaveTabView(this.waveTabId);
            this.isDestroyed = true;
        });
        this.setBackgroundColor(computeBgColor(fullConfig));
    }

    get waveTabId(): string {
        return this._waveTabId;
    }

    set waveTabId(waveTabId: string) {
        this._waveTabId = waveTabId;
    }

    setKeyboardChordMode(mode: boolean) {
        this.keyboardChordMode = mode;
        if (mode) {
            if (this.resetChordModeTimeout) {
                clearTimeout(this.resetChordModeTimeout);
            }
            this.resetChordModeTimeout = setTimeout(() => {
                this.keyboardChordMode = false;
            }, CHORD_TIMEOUT);
        } else {
            if (this.resetChordModeTimeout) {
                clearTimeout(this.resetChordModeTimeout);
                this.resetChordModeTimeout = null;
            }
        }
    }

    positionTabOnScreen(winBounds: Rectangle) {
        const curBounds = this.getBounds();
        if (
            curBounds.width == winBounds.width &&
            curBounds.height == winBounds.height &&
            curBounds.x == 0 &&
            curBounds.y == 0
        ) {
            return;
        }
        this.setBounds({ x: 0, y: 0, width: winBounds.width, height: winBounds.height });
    }

    positionTabOffScreen(winBounds: Rectangle) {
        this.setBounds({
            x: -15000,
            y: -15000,
            width: winBounds.width,
            height: winBounds.height,
        });
    }

    isOnScreen() {
        const bounds = this.getBounds();
        return bounds.x == 0 && bounds.y == 0;
    }

    destroy() {
        console.log("destroy tab", this.waveTabId);
        removeWaveTabView(this.waveTabId);
        // the window's action queue may be awaiting this view's init; a view that crashed will never report it
        this.initResolve?.();
        this.waveReadyResolve?.();
        if (!this.isDestroyed) {
            this.webContents?.close();
        }
        this.isDestroyed = true;
    }
}

let MaxCacheSize = 10;
const wcvCache = new Map<string, WaveTabView>();

// Tabs nobody has looked at for this long give their renderer back (90-260 MB each). The shells keep running in
// nyxtermsrv and the terminal is restored from its saved state when the tab is opened again.
const TabIdleUnloadMs = 30 * 60 * 1000;
// A terminal still printing (an agent working in the background) keeps its tab loaded, so its screen never
// has to be rebuilt from the saved output.
const TabIdleRecentOutputMs = 10 * 60 * 1000;
const TabIdleCheckIntervalMs = 60 * 1000;
let idleUnloaderStarted = false;

export function setMaxTabCacheSize(size: number) {
    console.log("setMaxTabCacheSize", size);
    MaxCacheSize = size;
}

export function getWaveTabView(waveTabId: string): WaveTabView | undefined {
    const rtn = wcvCache.get(waveTabId);
    if (rtn) {
        rtn.lastUsedTs = Date.now();
    }
    return rtn;
}

function tryEvictEntry(waveTabId: string): boolean {
    const tabView = wcvCache.get(waveTabId);
    if (!tabView) {
        return false;
    }
    if (tabView.isActiveTab) {
        return false;
    }
    const lastUsedDiff = Date.now() - tabView.lastUsedTs;
    if (lastUsedDiff < 1000) {
        return false;
    }
    const ww = getWaveWindowById(tabView.waveWindowId);
    if (!ww) {
        // this shouldn't happen, but if it does, just destroy the tabview
        console.log("[error] WaveWindow not found for WaveTabView", tabView.waveTabId);
        tabView.destroy();
        return true;
    } else {
        // will trigger a destroy on the tabview
        ww.removeTabView(tabView.waveTabId, false);
        return true;
    }
}

function checkAndEvictCache(): void {
    if (wcvCache.size <= MaxCacheSize) {
        return;
    }
    const sorted = Array.from(wcvCache.values()).sort((a, b) => {
        // Prioritize entries which are active
        if (a.isActiveTab && !b.isActiveTab) {
            return -1;
        }
        // Otherwise, sort by lastUsedTs
        return a.lastUsedTs - b.lastUsedTs;
    });
    for (let i = 0; i < sorted.length - MaxCacheSize; i++) {
        tryEvictEntry(sorted[i].waveTabId);
    }
}

async function getLastTermOutputTs(tabView: WaveTabView): Promise<number> {
    try {
        const ts = await tabView.webContents.executeJavaScript("window.nyxLastTermOutputTs ?? 0", false);
        return typeof ts === "number" ? ts : 0;
    } catch (e) {
        console.log("idle unload: could not read terminal activity", tabView.waveTabId, e);
        return null;
    }
}

async function unloadIdleTabs() {
    const now = Date.now();
    for (const tabView of Array.from(wcvCache.values())) {
        if (tabView.isActiveTab || tabView.isDestroyed || !tabView.isWaveReady) {
            continue;
        }
        if (now - tabView.lastUsedTs < TabIdleUnloadMs) {
            continue;
        }
        const lastOutputTs = await getLastTermOutputTs(tabView);
        if (lastOutputTs == null || Date.now() - lastOutputTs < TabIdleRecentOutputMs) {
            continue;
        }
        if (tabView.isActiveTab || Date.now() - tabView.lastUsedTs < TabIdleUnloadMs) {
            continue;
        }
        console.log("unloading idle tab", tabView.waveTabId, Math.round((now - tabView.lastUsedTs) / 60000) + "min");
        tryEvictEntry(tabView.waveTabId);
    }
}

export function startIdleTabUnloader() {
    if (idleUnloaderStarted) {
        return;
    }
    idleUnloaderStarted = true;
    setInterval(() => {
        unloadIdleTabs().catch((e) => console.log("error unloading idle tabs", e));
    }, TabIdleCheckIntervalMs);
}

export function clearTabCache() {
    const wcVals = Array.from(wcvCache.values());
    for (let i = 0; i < wcVals.length; i++) {
        const tabView = wcVals[i];
        tryEvictEntry(tabView.waveTabId);
    }
}

// returns [tabview, initialized]
export async function getOrCreateWebViewForTab(waveWindowId: string, tabId: string): Promise<[WaveTabView, boolean]> {
    let tabView = getWaveTabView(tabId);
    if (tabView) {
        return [tabView, true];
    }
    const fullConfig = await RpcApi.GetFullConfigCommand(ElectronWshClient);
    tabView = getSpareTab(fullConfig);
    tabView.waveWindowId = waveWindowId;
    tabView.lastUsedTs = Date.now();
    setWaveTabView(tabId, tabView);
    tabView.waveTabId = tabId;
    tabView.webContents.on("will-navigate", shNavHandler);
    tabView.webContents.on("will-frame-navigate", shFrameNavHandler);
    tabView.webContents.on("will-attach-webview", hardenWebviewAttach);
    tabView.webContents.on("did-attach-webview", (event, wc) => {
        wc.setWindowOpenHandler((details) => {
            if (wc == null || wc.isDestroyed() || tabView.webContents == null || tabView.webContents.isDestroyed()) {
                return { action: "deny" };
            }
            tabView.webContents.send("webview-new-window", wc.id, details);
            return { action: "deny" };
        });
    });
    tabView.webContents.on("before-input-event", (e, input) => {
        const waveEvent = adaptFromElectronKeyEvent(input);
        // console.log("WIN bie", tabView.waveTabId.substring(0, 8), waveEvent.type, waveEvent.code);
        handleCtrlShiftState(tabView.webContents, waveEvent);
        if (input.type == "keyDown" && tabView.keyboardChordMode) {
            e.preventDefault();
            tabView.setKeyboardChordMode(false);
            tabView.webContents.send("reinject-key", waveEvent);
            return;
        }

        if (unamePlatform === "win32" && input.type == "keyDown") {
            if (handleWindowsMenuAccelerators(waveEvent, tabView, fullConfig)) {
                e.preventDefault();
                return;
            }
        }
    });
    tabView.webContents.setWindowOpenHandler(({ url, frameName }) => {
        if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://")) {
            console.log("openExternal fallback", url);
            openExternalSafeAndForget(url);
        }
        console.log("window-open denied", url);
        return { action: "deny" };
    });
    tabView.webContents.on("blur", () => {
        handleCtrlShiftFocus(tabView.webContents, false);
    });
    configureAuthKeyRequestInjection(tabView.webContents.session);
    return [tabView, false];
}

export function setWaveTabView(waveTabId: string, wcv: WaveTabView): void {
    if (waveTabId == null) {
        return;
    }
    wcvCache.set(waveTabId, wcv);
    checkAndEvictCache();
}

function removeWaveTabView(waveTabId: string): void {
    if (waveTabId == null) {
        return;
    }
    wcvCache.delete(waveTabId);
}

// A new tab view takes seconds to load the frontend on a busy machine, so a couple are kept warm: with a
// single spare, opening two or three tabs in a row left the later ones waiting on a cold load.
const HotSpareTabCount = 2;
const HotSpareFillTimeoutMs = 20000;
const HotSpareTabs: WaveTabView[] = [];
let hotSpareFilling: WaveTabView = null;

function pruneDeadSpareTabs() {
    for (let i = HotSpareTabs.length - 1; i >= 0; i--) {
        if (HotSpareTabs[i].isDestroyed || HotSpareTabs[i].webContents.isDestroyed()) {
            HotSpareTabs.splice(i, 1);
        }
    }
}

// Spares are loaded one at a time so refilling never puts several renderers in a load race with the tab
// the user is waiting for.
export function ensureHotSpareTab(fullConfig: FullConfigType) {
    pruneDeadSpareTabs();
    // a spare handed out while still loading no longer counts as filling the pool
    if (hotSpareFilling != null && !HotSpareTabs.includes(hotSpareFilling)) {
        hotSpareFilling = null;
    }
    if (hotSpareFilling != null || HotSpareTabs.length >= HotSpareTabCount) {
        return;
    }
    console.log("ensureHotSpareTab", HotSpareTabs.length);
    const spare = new WaveTabView(fullConfig);
    hotSpareFilling = spare;
    HotSpareTabs.push(spare);
    let done = false;
    const next = () => {
        if (done) {
            return;
        }
        done = true;
        if (hotSpareFilling == spare) {
            hotSpareFilling = null;
        }
        ensureHotSpareTab(fullConfig);
    };
    spare.initPromise.then(next);
    // a spare whose renderer never reports ready must not block refilling forever
    setTimeout(next, HotSpareFillTimeoutMs);
}

export function getSpareTab(fullConfig: FullConfigType): WaveTabView {
    pruneDeadSpareTabs();
    // prefer a spare that has finished loading
    let idx = HotSpareTabs.findIndex((t) => t.isInitialized);
    if (idx === -1 && HotSpareTabs.length > 0) {
        idx = 0;
    }
    let rtn: WaveTabView;
    if (idx !== -1) {
        rtn = HotSpareTabs.splice(idx, 1)[0];
        console.log("getSpareTab: returning hotspare", rtn.isInitialized ? "(ready)" : "(loading)");
    } else {
        console.log("getSpareTab: creating new tab");
        rtn = new WaveTabView(fullConfig);
    }
    // With the pool drained the next new tab would wait on a cold load, so refill right away; otherwise wait a
    // moment so the refill doesn't compete with the tab that is initializing now.
    const ready = HotSpareTabs.some((t) => t.isInitialized);
    setTimeout(() => ensureHotSpareTab(fullConfig), ready ? 500 : 0);
    return rtn;
}
