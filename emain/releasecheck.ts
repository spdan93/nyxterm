// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { app, clipboard, dialog, net, Notification, shell } from "electron";
import { fireAndForget } from "../frontend/util/util";
import { focusedWaveWindow, getAllWaveWindows } from "./emain-window";
import { getUpgradeCommand, isNewerVersion, LatestReleaseApiUrl, ReleasesPageUrl } from "./releasecheck-util";

const FirstCheckDelayMs = 30 * 1000;
const CheckIntervalMs = 6 * 60 * 60 * 1000;

// Unsigned builds can't use electron-updater, so instead of installing updates we only tell the user
// that a newer GitHub release exists and which package-manager command upgrades it.
export class ReleaseChecker {
    status: UpdaterStatus = "up-to-date";
    latestVersion: string = null;
    latestUrl: string = null;
    notifiedVersion: string = null;
    timer: NodeJS.Timeout = null;

    start() {
        this.timer = setTimeout(() => {
            fireAndForget(() => this.check());
            this.timer = setInterval(() => fireAndForget(() => this.check()), CheckIntervalMs);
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

    async check() {
        try {
            const resp = await net.fetch(LatestReleaseApiUrl, {
                headers: { Accept: "application/vnd.github+json", "User-Agent": "NyxTerm" },
            });
            if (!resp.ok) {
                console.log("release check: github returned", resp.status);
                return;
            }
            const release = await resp.json();
            if (release?.draft || !isNewerVersion(release?.tag_name, app.getVersion())) {
                return;
            }
            this.latestVersion = String(release.tag_name).replace(/^v/, "");
            this.latestUrl = release.html_url ?? ReleasesPageUrl;
            this.setStatus("available");
            this.notify();
        } catch (e) {
            console.log("release check failed:", e?.message ?? e);
        }
    }

    notify() {
        if (this.notifiedVersion == this.latestVersion || !Notification.isSupported()) {
            return;
        }
        this.notifiedVersion = this.latestVersion;
        const notification = new Notification({
            title: "NyxTerm",
            body: `NyxTerm ${this.latestVersion} is available.`,
        });
        notification.on("click", () => fireAndForget(() => this.showUpdateDialog()));
        notification.show();
    }

    async showUpdateDialog() {
        const win = focusedWaveWindow ?? getAllWaveWindows()[0];
        if (win == null || this.latestVersion == null) {
            return;
        }
        const cmd = getUpgradeCommand(process.platform);
        const { response } = await dialog.showMessageBox(win, {
            type: "info",
            buttons: ["Copy command", "Open release page", "Later"],
            defaultId: 0,
            cancelId: 2,
            title: "Update available",
            message: `NyxTerm ${this.latestVersion} is available (you have ${app.getVersion()}).`,
            detail: `To update, run in a terminal:\n\n${cmd}\n\nOr download the installer from the release page.`,
        });
        if (response == 0) {
            clipboard.writeText(cmd);
        } else if (response == 1) {
            await shell.openExternal(this.latestUrl ?? ReleasesPageUrl);
        }
    }
}

export let releaseChecker: ReleaseChecker = null;

export function startReleaseChecker() {
    if (releaseChecker != null) {
        return;
    }
    releaseChecker = new ReleaseChecker();
    releaseChecker.start();
}
