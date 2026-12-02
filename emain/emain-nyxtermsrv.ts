// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import * as electron from "electron";
import * as child_process from "node:child_process";
import * as path from "path";
import * as readline from "readline";
import { WebServerEndpointVarName, WSServerEndpointVarName } from "../frontend/util/endpoints";
import { fireAndForget } from "../frontend/util/util";
import { AuthKey, WaveAuthKeyEnv } from "./authkey";
import { getGlobalIsQuitting, setForceQuit, setUserConfirmedQuit } from "./emain-activity";
import {
    getElectronAppResourcesPath,
    getElectronAppUnpackedBasePath,
    getWaveConfigDir,
    getWaveDataDir,
    getWaveSrvCwd,
    getWaveSrvPath,
    getXdgCurrentDesktop,
    WaveConfigHomeVarName,
    WaveDataHomeVarName,
} from "./emain-platform";
import {
    getElectronExecPath,
    WaveAppElectronExecPath,
    WaveAppPathVarName,
    WaveAppResourcesPathVarName,
} from "./emain-util";
import { updater } from "./updater";

let isWaveSrvDead = false;
let waveSrvProc: child_process.ChildProcessWithoutNullStreams | null = null;
let WaveVersion = "unknown"; // set by WAVESRV-ESTART
let WaveBuildTime = 0; // set by WAVESRV-ESTART

export function getWaveVersion(): { version: string; buildTime: number } {
    return { version: WaveVersion, buildTime: WaveBuildTime };
}

let waveSrvReadyResolve = (value: boolean) => {};
const waveSrvReady: Promise<boolean> = new Promise((resolve, _) => {
    waveSrvReadyResolve = resolve;
});

export function getWaveSrvReady(): Promise<boolean> {
    return waveSrvReady;
}

export function getWaveSrvProc(): child_process.ChildProcessWithoutNullStreams | null {
    return waveSrvProc;
}

export function getIsWaveSrvDead(): boolean {
    return isWaveSrvDead;
}

let serverStarted = false;

// Every terminal ends with the server, so the app can't carry on; it says why and offers a clean relaunch
// instead of the window vanishing.
async function handleUnexpectedServerExit(code: number, signal: string) {
    const logPath = path.join(getWaveDataDir(), "nyxterm.log");
    const reason = signal != null ? `signal ${signal}` : `exit code ${code}`;
    if (!serverStarted) {
        electron.dialog.showErrorBox(
            "NyxTerm could not start",
            `The NyxTerm backend stopped while starting (${reason}).\n\nDetails are in ${logPath}`
        );
        setForceQuit(true);
        electron.app.quit();
        return;
    }
    // An app-modal alert stays hidden while NyxTerm is in the background; a sheet on the window is seen as soon
    // as the user comes back, and the dock bounce gets their attention meanwhile.
    const parentWindow = electron.BaseWindow.getFocusedWindow() ?? electron.BaseWindow.getAllWindows()[0];
    electron.app.dock?.bounce("critical");
    const msgOpts: Electron.MessageBoxOptions = {
        type: "error",
        buttons: ["Relaunch NyxTerm", "Show Logs", "Quit"],
        defaultId: 0,
        cancelId: 2,
        title: "NyxTerm stopped working",
        message: "The NyxTerm backend stopped unexpectedly.",
        detail: `Open terminals were closed (${reason}). Relaunching restores your tabs and layout.\n\nDetails are in ${logPath}`,
    };
    const choice =
        parentWindow != null && !parentWindow.isDestroyed()
            ? await electron.dialog.showMessageBox(parentWindow, msgOpts)
            : await electron.dialog.showMessageBox(msgOpts);
    if (choice.response == 1) {
        await electron.shell.openPath(getWaveDataDir());
    }
    if (choice.response == 0) {
        electron.app.relaunch();
    }
    setForceQuit(true);
    electron.app.quit();
}

export function runWaveSrv(handleWSEvent: (evtMsg: WSEventType) => void): Promise<boolean> {
    let pResolve: (value: boolean) => void;
    let pReject: (reason?: any) => void;
    const rtnPromise = new Promise<boolean>((argResolve, argReject) => {
        pResolve = argResolve;
        pReject = argReject;
    });
    const envCopy = { ...process.env };
    const xdgCurrentDesktop = getXdgCurrentDesktop();
    if (xdgCurrentDesktop != null) {
        envCopy["XDG_CURRENT_DESKTOP"] = xdgCurrentDesktop;
    }
    envCopy[WaveAppPathVarName] = getElectronAppUnpackedBasePath();
    envCopy[WaveAppResourcesPathVarName] = getElectronAppResourcesPath();
    envCopy[WaveAppElectronExecPath] = getElectronExecPath();
    envCopy[WaveAuthKeyEnv] = AuthKey;
    envCopy[WaveDataHomeVarName] = getWaveDataDir();
    envCopy[WaveConfigHomeVarName] = getWaveConfigDir();
    const waveSrvCmd = getWaveSrvPath();
    console.log("trying to run local server", waveSrvCmd);
    const proc = child_process.spawn(getWaveSrvPath(), {
        cwd: getWaveSrvCwd(),
        env: envCopy,
    });
    proc.on("exit", (code, signal) => {
        if (updater?.status == "installing") {
            return;
        }
        console.log(`nyxtermsrv exited (code=${code} signal=${signal}), shutting down`);
        isWaveSrvDead = true;
        if (getGlobalIsQuitting()) {
            setForceQuit(true);
            electron.app.quit();
            return;
        }
        fireAndForget(() => handleUnexpectedServerExit(code, signal));
    });
    proc.on("spawn", (e) => {
        console.log("spawned nyxtermsrv");
        waveSrvProc = proc;
        pResolve(true);
    });
    proc.on("error", (e) => {
        console.log("error running nyxtermsrv", e);
        pReject(e);
    });
    const rlStdout = readline.createInterface({
        input: proc.stdout,
        terminal: false,
    });
    rlStdout.on("line", (line) => {
        console.log(line);
    });
    const rlStderr = readline.createInterface({
        input: proc.stderr,
        terminal: false,
    });
    rlStderr.on("line", (line) => {
        if (line.includes("WAVESRV-ESTART")) {
            const startParams = /ws:([a-z0-9.:]+) web:([a-z0-9.:]+) version:([a-z0-9.-]+) buildtime:(\d+)/gm.exec(
                line
            );
            if (startParams == null) {
                console.log("error parsing WAVESRV-ESTART line", line);
                setUserConfirmedQuit(true);
                electron.app.quit();
                return;
            }
            process.env[WSServerEndpointVarName] = startParams[1];
            process.env[WebServerEndpointVarName] = startParams[2];
            WaveVersion = startParams[3];
            WaveBuildTime = parseInt(startParams[4]);
            serverStarted = true;
            waveSrvReadyResolve(true);
            return;
        }
        if (line.startsWith("WAVESRV-EVENT:")) {
            const evtJson = line.slice("WAVESRV-EVENT:".length);
            try {
                const evtMsg: WSEventType = JSON.parse(evtJson);
                handleWSEvent(evtMsg);
            } catch (e) {
                console.log("error handling WAVESRV-EVENT", e);
            }
            return;
        }
        console.log(line);
    });
    return rtnPromise;
}
