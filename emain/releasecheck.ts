// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { app, ipcMain, net, Notification } from "electron";
import { fireAndForget } from "../frontend/util/util";
import { focusedWaveWindow, getAllWaveWindows } from "./emain-window";
import { getUpgradeCommand, isNewerVersion, LatestReleaseApiUrl, ReleasesPageUrl } from "./releasecheck-util";

const FirstCheckDelayMs = 10 * 1000;
const CheckIntervalMs = 6 * 60 * 60 * 1000;

// Unsigned builds can't use electron-updater, so instead of installing updates we only tell the user
// that a newer GitHub release exists and which package-manager command upgrades it.
export class ReleaseChecker {
    status: UpdaterStatus = "up-to-date";
    latestVersion: string = null;
    latestUrl: string = null;
    shownVersion: string = null;
    timer: NodeJS.Timeout = null;

    start() {
        if (this.timer != null) {
            return;
        }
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
            status: this.latestVersion != null ? "available" : "up-to-date",
            currentversion: app.getVersion(),
            latestversion: this.latestVersion,
            url: this.latestUrl ?? ReleasesPageUrl,
            command: getUpgradeCommand(process.platform),
        };
    }

    async check(): Promise<AppUpdateInfo> {
        try {
            const resp = await net.fetch(LatestReleaseApiUrl, {
                headers: { Accept: "application/vnd.github+json", "User-Agent": "NyxTerm" },
            });
            if (!resp.ok) {
                throw new Error(`GitHub returned ${resp.status}`);
            }
            const release = await resp.json();
            if (release?.draft || !isNewerVersion(release?.tag_name, app.getVersion())) {
                return this.makeInfo();
            }
            this.latestVersion = String(release.tag_name).replace(/^v/, "");
            this.latestUrl = release.html_url ?? ReleasesPageUrl;
            this.setStatus("available");
            return this.makeInfo();
        } catch (e) {
            console.log("release check failed:", e?.message ?? e);
            return { ...this.makeInfo(), status: "error", error: String(e?.message ?? e) };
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

    showUpdateScreen() {
        const win = focusedWaveWindow ?? getAllWaveWindows()[0];
        const tabView = win?.activeTabView;
        if (tabView == null || this.latestVersion == null) {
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

// The button in Settings works even when the automatic check is off (dev builds, autoupdate:enabled false).
ipcMain.handle("check-for-app-update", () => getReleaseChecker().check());
