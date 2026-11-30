// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import * as electron from "electron";
import * as path from "path";
import { fireAndForget } from "../frontend/util/util";
import { callWithOriginalXdgCurrentDesktopAsync, getElectronAppBasePath } from "./emain-platform";

const SafeExternalProtocols = new Set(["http:", "https:", "mailto:"]);

// what a site in the Web widget may get without asking
const WebviewAllowedPermissions = new Set(["clipboard-sanitized-write", "fullscreen", "pointerLock"]);

// what a site in the Web widget may get after the user says yes
const WebviewPromptPermissions: Record<string, string> = {
    media: "usar a câmera ou o microfone",
    geolocation: "saber a sua localização",
    notifications: "mostrar notificações",
};

function isAppWebContents(wc: electron.WebContents): boolean {
    return wc != null && !wc.isDestroyed() && wc.getType() !== "webview";
}

function originOf(url: string): string {
    try {
        return new URL(url).origin;
    } catch {
        return url;
    }
}

async function askPermission(wc: electron.WebContents, permission: string, requestingUrl: string): Promise<boolean> {
    const what = WebviewPromptPermissions[permission];
    const parent = electron.BrowserWindow.fromWebContents(wc.hostWebContents ?? wc);
    const opts: electron.MessageBoxOptions = {
        type: "question",
        buttons: ["Bloquear", "Permitir"],
        defaultId: 0,
        cancelId: 0,
        message: `Permitir que ${originOf(requestingUrl)} possa ${what}?`,
    };
    const result = parent
        ? await electron.dialog.showMessageBox(parent, opts)
        : await electron.dialog.showMessageBox(opts);
    return result.response === 1;
}

// Electron grants every permission when no handler is set, so a site in the Web widget would get the camera,
// microphone, location and local network access silently. App pages keep full access; sites have to ask.
export function configureSessionPermissions(session: electron.Session) {
    session.setPermissionRequestHandler((wc, permission, callback, details) => {
        if (isAppWebContents(wc)) {
            callback(true);
            return;
        }
        if (WebviewAllowedPermissions.has(permission)) {
            callback(true);
            return;
        }
        if (wc == null || WebviewPromptPermissions[permission] == null) {
            callback(false);
            return;
        }
        askPermission(wc, permission, details?.requestingUrl ?? wc.getURL())
            .then(callback)
            .catch(() => callback(false));
    });
    session.setPermissionCheckHandler((wc, permission) => {
        if (isAppWebContents(wc)) {
            return true;
        }
        return WebviewAllowedPermissions.has(permission);
    });
}

export function configureAllSessionPermissions() {
    configureSessionPermissions(electron.session.defaultSession);
    electron.app.on("session-created", (session) => {
        configureSessionPermissions(session);
    });
}

// Links can come from terminal output (OSC 8 shows one text and points somewhere else), so anything that is not
// a plain web or mail link must be confirmed: file:// and app schemes can launch programs.
export async function openExternalSafe(url: string): Promise<void> {
    let protocol: string;
    try {
        protocol = new URL(url).protocol;
    } catch {
        console.log("openExternal: invalid url", url);
        return;
    }
    if (protocol === "javascript:" || protocol === "data:" || protocol === "vbscript:") {
        console.log("openExternal: blocked protocol", protocol);
        return;
    }
    if (!SafeExternalProtocols.has(protocol)) {
        const parent = electron.BrowserWindow.getFocusedWindow();
        const opts: electron.MessageBoxOptions = {
            type: "warning",
            buttons: ["Cancelar", "Abrir"],
            defaultId: 0,
            cancelId: 0,
            message: "Abrir este link fora do NyxTerm?",
            detail: `${url}\n\nLinks desse tipo podem abrir arquivos ou outros aplicativos.`,
        };
        const result = parent
            ? await electron.dialog.showMessageBox(parent, opts)
            : await electron.dialog.showMessageBox(opts);
        if (result.response !== 1) {
            return;
        }
    }
    await callWithOriginalXdgCurrentDesktopAsync(() => electron.shell.openExternal(url));
}

export function openExternalSafeAndForget(url: string) {
    fireAndForget(() =>
        openExternalSafe(url).catch((err) => {
            console.error(`Failed to open URL ${url}:`, err);
        })
    );
}

// The renderer decides the <webview> attributes, so enforce the safe ones here in case it is ever compromised.
export function hardenWebviewAttach(
    _event: electron.Event,
    webPreferences: electron.WebPreferences,
    params: Record<string, string>
) {
    webPreferences.preload = path.join(getElectronAppBasePath(), "preload", "preload-webview.cjs");
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    delete (webPreferences as any).preloadURL;
    if (params.partition == null || params.partition === "") {
        params.partition = "persist:web";
    }
}
