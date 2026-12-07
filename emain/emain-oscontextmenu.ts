// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// "Open with NyxTerm" in the OS file manager's right-click menu. The app installs it for the current user on
// every start (and removes it when app:contextmenu is turned off), so it works the same for every way of
// installing NyxTerm (brew, scoop, apt, rpm, zip, AppImage), needs no admin rights, and follows the app
// when it moves or updates. Everything written here is removed again by the same code.

import { waveEventSubscribeSingle } from "@/app/store/wps";
import { execFile } from "child_process";
import * as electron from "electron";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { fireAndForget } from "../frontend/util/util";
import { isDev, unamePlatform } from "./emain-platform";

const execFileAsync = promisify(execFile);

const IntegrationName = isDev ? "NyxTerm Dev" : "NyxTerm";
const WinKeyName = isDev ? "NyxTermDev" : "NyxTerm";
const LinuxFileId = isDev ? "nyxterm-dev" : "nyxterm";
const LinuxSwitches = ["--enable-features=UseOzonePlatform", "--ozone-platform-hint=auto"];

let lastEnabled: boolean = null;
let syncRunning = false;
let syncQueued = false;

function getMenuLabel(): string {
    const label = electron.app.getLocale().toLowerCase().startsWith("pt") ? "Abrir com NyxTerm" : "Open with NyxTerm";
    return isDev ? `${label} (Dev)` : label;
}

// in dev the executable is the stock Electron binary, which needs the app folder as its first argument
function getLaunchArgs(): string[] {
    const exe = unamePlatform === "linux" && process.env.APPIMAGE ? process.env.APPIMAGE : process.execPath;
    const args = [exe];
    if (isDev) {
        args.push(electron.app.getAppPath());
    }
    if (unamePlatform === "linux") {
        args.push(...LinuxSwitches);
    }
    return args;
}

function shQuote(s: string): string {
    return "'" + s.replace(/'/g, "'\\''") + "'";
}

// quoting for Exec= in .desktop files (Desktop Entry spec): double quotes, with \ " ` $ escaped
function desktopQuote(s: string): string {
    return '"' + s.replace(/[\\"`$]/g, (c) => "\\" + c).replace(/%/g, "%%") + '"';
}

function xmlEscape(s: string): string {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function writeFileIfChanged(filePath: string, content: string, mode?: number): boolean {
    try {
        if (fs.readFileSync(filePath, "utf8") === content) {
            if (mode != null) {
                fs.chmodSync(filePath, mode);
            }
            return false;
        }
    } catch (e) {
        // missing file: written below
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, mode != null ? { mode } : undefined);
    if (mode != null) {
        fs.chmodSync(filePath, mode);
    }
    return true;
}

function removePath(p: string): boolean {
    if (!fs.existsSync(p)) {
        return false;
    }
    fs.rmSync(p, { recursive: true, force: true });
    return true;
}

// ---------- macOS: a Quick Action (Automator service) in ~/Library/Services ----------

function getMacBundlePath(): string {
    // .../NyxTerm.app/Contents/MacOS/NyxTerm
    return path.resolve(path.dirname(process.execPath), "..", "..");
}

function getMacWorkflowPath(): string {
    return path.join(os.homedir(), "Library", "Services", `${IntegrationName}.workflow`);
}

function makeMacInfoPlist(label: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSServices</key>
	<array>
		<dict>
			<key>NSBackgroundColorName</key>
			<string>background</string>
			<key>NSIconName</key>
			<string>NSActionTemplate</string>
			<key>NSMenuItem</key>
			<dict>
				<key>default</key>
				<string>${xmlEscape(label)}</string>
			</dict>
			<key>NSMessage</key>
			<string>runWorkflowAsService</string>
			<key>NSRequiredContext</key>
			<dict>
				<key>NSApplicationIdentifier</key>
				<string>com.apple.finder</string>
			</dict>
			<key>NSSendFileTypes</key>
			<array>
				<string>public.item</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`;
}

function makeMacWorkflow(command: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>AMApplicationBuild</key>
	<string>528</string>
	<key>AMApplicationVersion</key>
	<string>2.10</string>
	<key>AMDocumentVersion</key>
	<string>2</string>
	<key>actions</key>
	<array>
		<dict>
			<key>action</key>
			<dict>
				<key>AMAccepts</key>
				<dict>
					<key>Container</key>
					<string>List</string>
					<key>Optional</key>
					<true/>
					<key>Types</key>
					<array>
						<string>com.apple.cocoa.string</string>
					</array>
				</dict>
				<key>AMActionVersion</key>
				<string>2.0.3</string>
				<key>AMApplication</key>
				<array>
					<string>Automator</string>
				</array>
				<key>AMParameterProperties</key>
				<dict>
					<key>COMMAND_STRING</key>
					<dict/>
					<key>CheckedForUserDefaultShell</key>
					<dict/>
					<key>inputMethod</key>
					<dict/>
					<key>shell</key>
					<dict/>
					<key>source</key>
					<dict/>
				</dict>
				<key>AMProvides</key>
				<dict>
					<key>Container</key>
					<string>List</string>
					<key>Types</key>
					<array>
						<string>com.apple.cocoa.string</string>
					</array>
				</dict>
				<key>ActionBundlePath</key>
				<string>/System/Library/Automator/Run Shell Script.action</string>
				<key>ActionName</key>
				<string>Run Shell Script</string>
				<key>ActionParameters</key>
				<dict>
					<key>COMMAND_STRING</key>
					<string>${xmlEscape(command)}</string>
					<key>CheckedForUserDefaultShell</key>
					<true/>
					<key>inputMethod</key>
					<integer>1</integer>
					<key>shell</key>
					<string>/bin/sh</string>
					<key>source</key>
					<string></string>
				</dict>
				<key>BundleIdentifier</key>
				<string>com.apple.RunShellScript</string>
				<key>CFBundleVersion</key>
				<string>2.0.3</string>
				<key>CanShowSelectedItemsWhenRun</key>
				<false/>
				<key>CanShowWhenRun</key>
				<true/>
				<key>Category</key>
				<array>
					<string>AMCategoryUtilities</string>
				</array>
				<key>Class Name</key>
				<string>RunShellScriptAction</string>
				<key>InputUUID</key>
				<string>6A1E3F57-2B1D-4C1F-9C5E-0B6F5D7A1C01</string>
				<key>Keywords</key>
				<array>
					<string>Shell</string>
					<string>Script</string>
					<string>Command</string>
					<string>Run</string>
					<string>Unix</string>
				</array>
				<key>OutputUUID</key>
				<string>6A1E3F57-2B1D-4C1F-9C5E-0B6F5D7A1C02</string>
				<key>UUID</key>
				<string>6A1E3F57-2B1D-4C1F-9C5E-0B6F5D7A1C03</string>
				<key>UnlocalizedApplications</key>
				<array>
					<string>Automator</string>
				</array>
				<key>arguments</key>
				<dict>
					<key>0</key>
					<dict>
						<key>default value</key>
						<integer>0</integer>
						<key>name</key>
						<string>inputMethod</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>0</string>
					</dict>
					<key>1</key>
					<dict>
						<key>default value</key>
						<string></string>
						<key>name</key>
						<string>source</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>1</string>
					</dict>
					<key>2</key>
					<dict>
						<key>default value</key>
						<false/>
						<key>name</key>
						<string>CheckedForUserDefaultShell</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>2</string>
					</dict>
					<key>3</key>
					<dict>
						<key>default value</key>
						<string></string>
						<key>name</key>
						<string>COMMAND_STRING</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>3</string>
					</dict>
					<key>4</key>
					<dict>
						<key>default value</key>
						<string>/bin/sh</string>
						<key>name</key>
						<string>shell</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>4</string>
					</dict>
				</dict>
				<key>isViewVisible</key>
				<integer>1</integer>
				<key>location</key>
				<string>309.000000:253.000000</string>
				<key>nibPath</key>
				<string>/System/Library/Automator/Run Shell Script.action/Contents/Resources/Base.lproj/main.nib</string>
			</dict>
			<key>isViewVisible</key>
			<integer>1</integer>
		</dict>
	</array>
	<key>connectors</key>
	<dict/>
	<key>workflowMetaData</key>
	<dict>
		<key>applicationBundleIDsByPath</key>
		<dict/>
		<key>applicationPaths</key>
		<array/>
		<key>inputTypeIdentifier</key>
		<string>com.apple.Automator.fileSystemObject</string>
		<key>outputTypeIdentifier</key>
		<string>com.apple.Automator.nothing</string>
		<key>presentationMode</key>
		<integer>15</integer>
		<key>processesInput</key>
		<false/>
		<key>serviceApplicationBundleID</key>
		<string>com.apple.finder</string>
		<key>serviceApplicationPath</key>
		<string>/System/Library/CoreServices/Finder.app</string>
		<key>serviceInputTypeIdentifier</key>
		<string>com.apple.Automator.fileSystemObject</string>
		<key>serviceOutputTypeIdentifier</key>
		<string>com.apple.Automator.nothing</string>
		<key>serviceProcessesInput</key>
		<false/>
		<key>systemImageName</key>
		<string>NSActionTemplate</string>
		<key>useAutomaticInputType</key>
		<false/>
		<key>workflowTypeIdentifier</key>
		<string>com.apple.Automator.servicesMenu</string>
	</dict>
</dict>
</plist>
`;
}

async function refreshMacServices() {
    try {
        await execFileAsync("/System/Library/CoreServices/pbs", ["-update"]);
    } catch (e) {
        console.log("os-contextmenu: pbs -update failed", e);
    }
}

async function syncMac(enabled: boolean) {
    const workflowPath = getMacWorkflowPath();
    if (!enabled) {
        if (removePath(workflowPath)) {
            await refreshMacServices();
        }
        return;
    }
    // `open -a` hands the paths to the running app as open-file events (or starts it with them)
    const command = `open -a ${shQuote(getMacBundlePath())} "$@"`;
    const contentsDir = path.join(workflowPath, "Contents");
    let changed = writeFileIfChanged(path.join(contentsDir, "Info.plist"), makeMacInfoPlist(getMenuLabel()));
    changed = writeFileIfChanged(path.join(contentsDir, "document.wflow"), makeMacWorkflow(command)) || changed;
    if (changed) {
        await refreshMacServices();
    }
}

// ---------- Windows: per-user shell verbs under HKCU\Software\Classes ----------

function getWinKeys(): { key: string; arg: string }[] {
    const base = "HKCU\\Software\\Classes";
    return [
        { key: `${base}\\*\\shell\\${WinKeyName}`, arg: "%1" },
        { key: `${base}\\Directory\\shell\\${WinKeyName}`, arg: "%V" },
        { key: `${base}\\Directory\\Background\\shell\\${WinKeyName}`, arg: "%V" },
    ];
}

function makeWinCommand(arg: string): string {
    return getLaunchArgs()
        .concat(arg)
        .map((a) => `"${a}"`)
        .join(" ");
}

async function regExec(args: string[]): Promise<string> {
    const { stdout } = await execFileAsync("reg.exe", args, { windowsHide: true });
    return stdout;
}

async function isWinKeyCurrent(key: string, command: string, label: string): Promise<boolean> {
    try {
        const cmdOut = await regExec(["query", `${key}\\command`, "/ve"]);
        const labelOut = await regExec(["query", key, "/ve"]);
        return cmdOut.includes(command) && labelOut.includes(label);
    } catch (e) {
        return false;
    }
}

async function syncWindows(enabled: boolean) {
    const exe = process.execPath;
    const label = getMenuLabel();
    for (const { key, arg } of getWinKeys()) {
        if (!enabled) {
            try {
                await regExec(["delete", key, "/f"]);
            } catch (e) {
                // key not there
            }
            continue;
        }
        const command = makeWinCommand(arg);
        if (await isWinKeyCurrent(key, command, label)) {
            continue;
        }
        await regExec(["add", key, "/ve", "/d", label, "/f"]);
        await regExec(["add", key, "/v", "Icon", "/d", `"${exe}",0`, "/f"]);
        await regExec(["add", `${key}\\command`, "/ve", "/d", command, "/f"]);
    }
}

// ---------- Linux: Dolphin service menu, Nemo actions, Nautilus/Caja scripts ----------

function hasBinary(name: string): boolean {
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
        if (dir !== "" && fs.existsSync(path.join(dir, name))) {
            return true;
        }
    }
    return false;
}

function getXdgDataHome(): string {
    return process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
}

function getXdgConfigHome(): string {
    return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
}

function makeDolphinServiceMenu(label: string): string {
    const exec = getLaunchArgs().map(desktopQuote).join(" ") + " %F";
    return `[Desktop Entry]
Type=Service
ServiceTypes=KonqPopupMenu/Plugin
X-KDE-ServiceTypes=KonqPopupMenu/Plugin
MimeType=all/all;
Actions=openWithNyxTerm
X-KDE-Priority=TopLevel

[Desktop Action openWithNyxTerm]
Name=${label}
Icon=nyxterm
Exec=${exec}
`;
}

function makeNemoAction(label: string, selection: string, pathCode: string): string {
    const exec = getLaunchArgs().map(desktopQuote).join(" ") + " " + pathCode;
    return `[Nemo Action]
Name=${label}
Comment=${label}
Exec=${exec}
Icon-Name=nyxterm
Selection=${selection}
Extensions=any;
`;
}

// Nautilus and Caja run scripts with the selected items as arguments (relative to the folder being shown,
// which is the script's working directory), or with no arguments when the click was on the folder's background
function makeFileManagerScript(): string {
    const launch = getLaunchArgs().map(shQuote).join(" ");
    return `#!/bin/sh
[ $# -eq 0 ] && set -- "$PWD"
n=$#
for p in "$@"; do
    case "$p" in
        /*) set -- "$@" "$p" ;;
        *) set -- "$@" "$PWD/$p" ;;
    esac
done
shift $n
exec ${launch} "$@" >/dev/null 2>&1
`;
}

type LinuxEntry = { filePath: string; content: string; mode?: number; available: boolean };

function getLinuxEntries(label: string): LinuxEntry[] {
    const dataHome = getXdgDataHome();
    const script = makeFileManagerScript();
    return [
        {
            filePath: path.join(dataHome, "kio", "servicemenus", `${LinuxFileId}.desktop`),
            content: makeDolphinServiceMenu(label),
            // KDE 6 only runs service menus that are executable
            mode: 0o755,
            available: hasBinary("dolphin") || hasBinary("konqueror"),
        },
        {
            filePath: path.join(dataHome, "nemo", "actions", `${LinuxFileId}.nemo_action`),
            content: makeNemoAction(label, "notnone", "%F"),
            available: hasBinary("nemo"),
        },
        {
            filePath: path.join(dataHome, "nemo", "actions", `${LinuxFileId}-here.nemo_action`),
            content: makeNemoAction(label, "none", "%P"),
            available: hasBinary("nemo"),
        },
        {
            filePath: path.join(dataHome, "nautilus", "scripts", label),
            content: script,
            mode: 0o755,
            available: hasBinary("nautilus"),
        },
        {
            filePath: path.join(getXdgConfigHome(), "caja", "scripts", label),
            content: script,
            mode: 0o755,
            available: hasBinary("caja"),
        },
    ];
}

// scripts are named after the label, which follows the system language: drop the ones left by another language
function getStaleLinuxScripts(label: string): string[] {
    const labels = ["Open with NyxTerm", "Abrir com NyxTerm"].map((l) => (isDev ? `${l} (Dev)` : l));
    const dirs = [path.join(getXdgDataHome(), "nautilus", "scripts"), path.join(getXdgConfigHome(), "caja", "scripts")];
    const rtn: string[] = [];
    for (const dir of dirs) {
        for (const l of labels) {
            if (l !== label) {
                rtn.push(path.join(dir, l));
            }
        }
    }
    return rtn;
}

async function syncLinux(enabled: boolean) {
    const label = getMenuLabel();
    for (const p of getStaleLinuxScripts(label)) {
        removePath(p);
    }
    for (const entry of getLinuxEntries(label)) {
        if (!enabled || !entry.available) {
            removePath(entry.filePath);
            continue;
        }
        writeFileIfChanged(entry.filePath, entry.content, entry.mode);
    }
}

// ---------- entry points ----------

async function runSync(enabled: boolean) {
    if (unamePlatform === "darwin") {
        await syncMac(enabled);
    } else if (unamePlatform === "win32") {
        await syncWindows(enabled);
    } else if (unamePlatform === "linux") {
        await syncLinux(enabled);
    }
}

async function syncLoop(enabled: boolean) {
    if (syncRunning) {
        syncQueued = true;
        return;
    }
    syncRunning = true;
    try {
        await runSync(enabled);
        console.log("os-contextmenu: synced, enabled =", enabled);
    } catch (e) {
        console.log("os-contextmenu: error syncing", e);
    } finally {
        syncRunning = false;
    }
    if (syncQueued) {
        syncQueued = false;
        await syncLoop(lastEnabled);
    }
}

function isEnabled(fullConfig: FullConfigType): boolean {
    return fullConfig?.settings?.["app:contextmenu"] ?? true;
}

// Installs or removes the menu entry to match app:contextmenu, now and whenever the setting changes.
export function syncOsContextMenu(fullConfig: FullConfigType) {
    lastEnabled = isEnabled(fullConfig);
    fireAndForget(() => syncLoop(lastEnabled));
    waveEventSubscribeSingle({
        eventType: "config",
        handler: (event) => {
            const enabled = isEnabled(event?.data?.fullconfig);
            if (enabled === lastEnabled) {
                return;
            }
            lastEnabled = enabled;
            fireAndForget(() => syncLoop(enabled));
        },
    });
}
