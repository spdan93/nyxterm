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

// The Dock only shows a localized name when LSHasLocalizedDisplayName is set and the Info.plist name still matches
// the bundle's file name ("Electron"), so the display name goes into InfoPlist.strings instead of Info.plist.
for (const key of ["CFBundleName", "CFBundleDisplayName"]) {
    execFileSync("plutil", ["-replace", key, "-string", "Electron", plist]);
}
execFileSync("plutil", ["-replace", "LSHasLocalizedDisplayName", "-bool", "YES", plist]);
const resourcesDir = path.join(appDir, "Contents", "Resources");
const lprojDirs = fs.readdirSync(resourcesDir).filter((name) => name.endsWith(".lproj"));
if (lprojDirs.length === 0) {
    lprojDirs.push("en.lproj");
}
const infoStrings = `CFBundleName = "${DevAppName}";\nCFBundleDisplayName = "${DevAppName}";\n`;
for (const lproj of lprojDirs) {
    const dir = path.join(resourcesDir, lproj);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "InfoPlist.strings"), infoStrings);
}
execFileSync("plutil", ["-replace", "CFBundleIdentifier", "-string", DevBundleId, plist]);
fs.copyFileSync(path.join(root, "build", "icon.icns"), path.join(appDir, "Contents", "Resources", "electron.icns"));
const now = new Date();
fs.utimesSync(appDir, now, now);
if (fs.existsSync(LsRegister)) {
    execFileSync(LsRegister, ["-f", appDir]);
}
console.log(`brand-dev-electron: Electron.app rebranded as "${DevAppName}"`);
