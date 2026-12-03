// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { app, ipcMain, net, Notification } from "electron";
import * as fs from "fs";
import * as path from "path";
import { fireAndForget } from "../frontend/util/util";
import { setUserConfirmedQuit } from "./emain-activity";
import { focusedWaveWindow, getAllWaveWindows } from "./emain-window";
import {
    getTagFromReleaseUrl,
    getUpgradeCommand,
    InstallMarker,
    isNewerVersion,
    isNewInstall,
    isRateLimitResponse,
    LatestReleaseApiUrl,
    makeFriendlyCheckError,
    parsePlistVersion,
    ReleasesPageUrl,
} from "./releasecheck-util";

const FirstCheckDelayMs = 10 * 1000;
const CheckIntervalMs = 6 * 60 * 60 * 1000;
const WebsiteTimeoutMs = 15 * 1000;
const InstallPollMs = 5 * 1000;

type LatestRelease = { tag: string; url: string };

class CheckError extends Error {
    status: number;
    rateLimited: boolean;

    constructor(status: number, rateLimited: boolean) {
        super(status == null ? "network error" : `GitHub returned ${status}`);
        this.status = status;
        this.rateLimited = rateLimited;
    }
}

// The upgrade command replaces the app on disk while this copy keeps running. Windows has nothing to watch:
// scoop refuses to update an app that is still open.
function getInstallMarkerPath(): string {
    if (process.platform == "darwin") {
        return path.join(path.dirname(process.execPath), "..", "Info.plist");
    }
    if (process.platform == "linux") {
        return process.env.APPIMAGE ?? process.execPath;
    }
    return null;
}

// apt/dnf and the AppImage installer write a new file rather than changing the old one in place, so a new
// inode or change time means another version was installed.
function readInstallMarker(markerPath: string): InstallMarker {
    try {
        const stat = fs.statSync(markerPath);
        const version = markerPath.endsWith(".plist") ? parsePlistVersion(fs.readFileSync(markerPath, "utf8")) : null;
        return { version, stamp: `${stat.ino}:${stat.ctimeMs}` };
    } catch (e) {
        return null;
    }
}

// Unsigned builds can't use electron-updater, so instead of installing updates we only tell the user
// that a newer GitHub release exists and which package-manager command upgrades it.
export class ReleaseChecker {
    status: UpdaterStatus = "up-to-date";
    latestVersion: string = null;
    latestUrl: string = null;
    shownVersion: string = null;
    timer: NodeJS.Timeout = null;
    installedVersion: string = null;
    installMarkerPath: string = null;
    startMarker: InstallMarker = null;
    pendingMarker: InstallMarker = null;
    installTimer: NodeJS.Timeout = null;

    start() {
        if (this.timer != null) {
            return;
        }
        this.startInstallWatch();
        this.timer = setTimeout(() => {
            fireAndForget(() => this.autoCheck());
            this.timer = setInterval(() => fireAndForget(() => this.autoCheck()), CheckIntervalMs);
        }, FirstCheckDelayMs);
    }

    stop() {
        if (this.timer == null) {
            return;
        }
        clearTimeout(this.timer);
        clearInterval(this.timer);
        this.timer = null;
        this.stopInstallWatch();
    }

    startInstallWatch() {
        this.installMarkerPath = getInstallMarkerPath();
        if (this.installMarkerPath == null || !app.isPackaged) {
            return;
        }
        this.startMarker = readInstallMarker(this.installMarkerPath);
        this.installTimer = setInterval(() => this.pollInstall(), InstallPollMs);
    }

    stopInstallWatch() {
        if (this.installTimer == null) {
            return;
        }
        clearInterval(this.installTimer);
        this.installTimer = null;
    }

    // A change must look the same on two polls in a row, so we don't offer a restart while brew/apt is still
    // copying files (or before brew clears the quarantine flag that would make Gatekeeper block the new app).
    pollInstall() {
        const marker = readInstallMarker(this.installMarkerPath);
        if (!isNewInstall(this.startMarker, marker, app.getVersion())) {
            this.pendingMarker = null;
            return;
        }
        const pending = this.pendingMarker;
        if (pending == null || pending.stamp != marker.stamp || pending.version != marker.version) {
            this.pendingMarker = marker;
            return;
        }
        this.stopInstallWatch();
        this.installedVersion = marker.version ?? this.latestVersion ?? "";
        console.log(`release check: NyxTerm ${this.installedVersion} was installed, offering a restart`);
        this.setStatus("available");
        this.notifyInstalled();
        this.showUpdateScreen();
    }

    setStatus(status: UpdaterStatus) {
        this.status = status;
        for (const win of getAllWaveWindows()) {
            for (const tab of win.allLoadedTabViews.values()) {
                tab.webContents.send("app-update-status", status);
            }
        }
    }

    makeInfo(): AppUpdateInfo {
        return {
            status:
                this.installedVersion != null ? "installed" : this.latestVersion != null ? "available" : "up-to-date",
            currentversion: app.getVersion(),
            latestversion: this.installedVersion || this.latestVersion,
            url: this.latestUrl ?? ReleasesPageUrl,
            command: getUpgradeCommand(process.platform),
        };
    }

    async fetchLatestFromApi(): Promise<LatestRelease> {
        const resp = await net.fetch(LatestReleaseApiUrl, {
            headers: { Accept: "application/vnd.github+json", "User-Agent": "NyxTerm" },
            cache: "no-store",
        });
        if (!resp.ok) {
            const remaining = resp.headers.get("x-ratelimit-remaining");
            console.log(
                `release check: GitHub API returned ${resp.status}`,
                `remaining=${remaining} reset=${resp.headers.get("x-ratelimit-reset")}`
            );
            throw new CheckError(resp.status, isRateLimitResponse(resp.status, remaining));
        }
        const release = await resp.json();
        return { tag: release?.tag_name, url: release?.html_url ?? ReleasesPageUrl };
    }

    // net.fetch leaves Response.url empty after a redirect, so we stop at the redirect and read its target
    fetchLatestFromWebsite(): Promise<LatestRelease> {
        return new Promise((resolve, reject) => {
            const req = net.request({ url: ReleasesPageUrl, method: "HEAD", redirect: "manual", cache: "no-store" });
            req.setHeader("User-Agent", "NyxTerm");
            const timeout = setTimeout(() => {
                req.abort();
                reject(new CheckError(null, false));
            }, WebsiteTimeoutMs);
            req.on("redirect", (statusCode, _method, redirectUrl) => {
                clearTimeout(timeout);
                req.abort();
                const tag = getTagFromReleaseUrl(redirectUrl);
                if (tag == null) {
                    console.log(`release check: releases page redirected to ${redirectUrl} (${statusCode})`);
                    reject(new CheckError(null, false));
                    return;
                }
                resolve({ tag, url: redirectUrl });
            });
            req.on("response", (resp) => {
                clearTimeout(timeout);
                console.log(`release check: releases page returned ${resp.statusCode} without a redirect`);
                reject(new CheckError(resp.statusCode, false));
            });
            req.on("error", (err) => {
                clearTimeout(timeout);
                console.log("release check: releases page failed:", err?.message ?? err);
                reject(new CheckError(null, false));
            });
            req.end();
        });
    }

    // The releases page is tried first because it isn't counted against the API's anonymous limit
    // (60/h per IP, shared with brew, gh and everything else on the network, and even 304s count).
    async fetchLatest(): Promise<LatestRelease> {
        try {
            return await this.fetchLatestFromWebsite();
        } catch (webErr) {
            try {
                return await this.fetchLatestFromApi();
            } catch (apiErr) {
                if (apiErr instanceof CheckError) {
                    throw apiErr;
                }
                throw webErr instanceof CheckError ? webErr : new CheckError(null, false);
            }
        }
    }

    async check(): Promise<AppUpdateInfo> {
        if (this.installedVersion != null) {
            return this.makeInfo();
        }
        try {
            const latest = await this.fetchLatest();
            if (!isNewerVersion(latest.tag, app.getVersion())) {
                return this.makeInfo();
            }
            this.latestVersion = String(latest.tag).replace(/^v/, "");
            this.latestUrl = latest.url;
            this.setStatus("available");
            return this.makeInfo();
        } catch (e) {
            console.log("release check failed:", e?.message ?? e);
            const error =
                e instanceof CheckError
                    ? makeFriendlyCheckError(e.status, e.rateLimited)
                    : makeFriendlyCheckError(null, false);
            return { ...this.makeInfo(), status: "error", error };
        }
    }

    // the update screen opens by itself once per version, so it doesn't keep interrupting every 6 hours
    async autoCheck() {
        const info = await this.check();
        if (info.status != "available" || this.shownVersion == info.latestversion) {
            return;
        }
        this.shownVersion = info.latestversion;
        this.notify();
        this.showUpdateScreen();
    }

    notify() {
        if (!Notification.isSupported()) {
            return;
        }
        const notification = new Notification({
            title: "NyxTerm",
            body: `NyxTerm ${this.latestVersion} is available.`,
        });
        notification.on("click", () => this.showUpdateScreen());
        notification.show();
    }

    notifyInstalled() {
        if (!Notification.isSupported()) {
            return;
        }
        const version = this.installedVersion ? ` ${this.installedVersion}` : "";
        const notification = new Notification({
            title: "NyxTerm",
            body: `NyxTerm${version} is installed. Restart NyxTerm to start using it.`,
        });
        notification.on("click", () => this.showUpdateScreen());
        notification.show();
    }

    showUpdateScreen() {
        const win = focusedWaveWindow ?? getAllWaveWindows()[0];
        const tabView = win?.activeTabView;
        if (tabView == null || (this.latestVersion == null && this.installedVersion == null)) {
            return;
        }
        win.show();
        tabView.webContents.send("show-app-update", this.makeInfo());
    }
}

export let releaseChecker: ReleaseChecker = null;

function getReleaseChecker(): ReleaseChecker {
    if (releaseChecker == null) {
        releaseChecker = new ReleaseChecker();
    }
    return releaseChecker;
}

export function startReleaseChecker() {
    getReleaseChecker().start();
}

// The renderer already asked about running agents before sending this, so the quit dialog is skipped.
function restartAfterUpdate() {
    console.log("restarting NyxTerm to load the installed update");
    setUserConfirmedQuit(true);
    // inside an AppImage, execPath points into a temporary mount that goes away when we quit
    if (process.env.APPIMAGE != null) {
        app.relaunch({ execPath: process.env.APPIMAGE, args: process.argv.slice(1) });
    } else {
        app.relaunch();
    }
    app.quit();
}

ipcMain.on("restart-after-update", () => restartAfterUpdate());

// The button in Settings works even when the automatic check is off (dev builds, autoupdate:enabled false).
ipcMain.handle("check-for-app-update", () => getReleaseChecker().check());
