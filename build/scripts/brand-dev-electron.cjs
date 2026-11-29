// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// `task dev` runs inside node_modules/electron's stock Electron.app, so macOS shows "Electron" and the
// Electron icon in the Dock and app switcher. Rebrand that bundle in place; it is re-applied after every npm install.

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const DevAppName = "NyxTerm Dev";
// stock Electron.app is com.github.Electron, shared with any other Electron dev app (e.g. the Wave fork),
// and LaunchServices would show that app's cached name in the Dock
const DevBundleId = "com.nodyx.nyxterm.dev";
const LsRegister =
    "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";

if (process.platform !== "darwin") {
    process.exit(0);
}

const root = path.resolve(__dirname, "..", "..");
const appDir = path.join(root, "node_modules", "electron", "dist", "Electron.app");
const plist = path.join(appDir, "Contents", "Info.plist");
if (!fs.existsSync(plist)) {
    console.log("brand-dev-electron: Electron.app not found, skipping");
    process.exit(0);
}

for (const key of ["CFBundleName", "CFBundleDisplayName"]) {
    execFileSync("plutil", ["-replace", key, "-string", DevAppName, plist]);
}
execFileSync("plutil", ["-replace", "CFBundleIdentifier", "-string", DevBundleId, plist]);
fs.copyFileSync(path.join(root, "build", "icon.icns"), path.join(appDir, "Contents", "Resources", "electron.icns"));
const now = new Date();
fs.utimesSync(appDir, now, now);
if (fs.existsSync(LsRegister)) {
    execFileSync(LsRegister, ["-f", appDir]);
}
console.log(`brand-dev-electron: Electron.app rebranded as "${DevAppName}"`);
