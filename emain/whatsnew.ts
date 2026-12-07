// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { app, ipcMain } from "electron";
import * as fs from "fs";
import * as path from "path";
import changelogText from "../CHANGELOG.md?raw";
import { getWaveDataDir } from "./emain-platform";
import { ReleaseTagUrlPrefix } from "./releasecheck-util";
import { getEntriesSince, parseChangelog } from "./whatsnew-util";

const StateFileName = "whatsnew.json";

type WhatsNewState = { lastseenversion?: string };

let startupHandled = false;

function getStatePath(): string {
    return path.join(getWaveDataDir(), StateFileName);
}

function readLastSeenVersion(): string {
    try {
        const state: WhatsNewState = JSON.parse(fs.readFileSync(getStatePath(), "utf8"));
        return state?.lastseenversion ?? null;
    } catch {
        return null;
    }
}

function writeLastSeenVersion(version: string) {
    try {
        const state: WhatsNewState = { lastseenversion: version };
        fs.writeFileSync(getStatePath(), JSON.stringify(state, null, 2) + "\n");
    } catch (e) {
        console.log("whats new: could not save the last seen version:", e?.message ?? e);
    }
}

function makeInfo(entries: WhatsNewEntry[]): WhatsNewInfo {
    const version = app.getVersion();
    return { currentversion: version, entries, url: ReleaseTagUrlPrefix + "v" + version };
}

// Called by the primary startup tab. It's answered once per launch, and the version is saved before the
// screen is shown, so a crash or quit while it's open doesn't make it come back on every start.
function getWhatsNewOnStartup(): WhatsNewInfo {
    if (startupHandled) {
        return null;
    }
    startupHandled = true;
    const current = app.getVersion();
    const lastSeen = readLastSeenVersion();
    if (lastSeen == current) {
        return null;
    }
    writeLastSeenVersion(current);
    const entries = getEntriesSince(parseChangelog(changelogText), lastSeen, current);
    if (entries.length == 0) {
        return null;
    }
    console.log(`whats new: showing ${entries.length} version(s) after ${lastSeen ?? "first run"}`);
    return makeInfo(entries);
}

export function getWhatsNewForCurrentVersion(): WhatsNewInfo {
    return makeInfo(getEntriesSince(parseChangelog(changelogText), null, app.getVersion()));
}

ipcMain.handle("get-whats-new-on-startup", () => getWhatsNewOnStartup());
