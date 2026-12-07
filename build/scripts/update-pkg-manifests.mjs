// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Writes the Homebrew cask (Casks/nyxterm.rb) and the scoop manifest (bucket/nyxterm.json) for a release.
// Usage: node build/scripts/update-pkg-manifests.mjs <version> [path/to/SHA256SUMS.txt]
// Without a checksum file the manifests skip hash verification; run it again with the release's
// SHA256SUMS.txt (attached to every GitHub release) to pin the hashes.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const Repo = "spdan93/nyxterm";
const RootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readSums(sumsFile) {
    if (!sumsFile) {
        return {};
    }
    const sums = {};
    for (const line of fs.readFileSync(sumsFile, "utf8").split("\n")) {
        const m = line.trim().match(/^([0-9a-f]{64})\s+\*?(.+)$/);
        if (m) {
            sums[path.basename(m[2])] = m[1];
        }
    }
    return sums;
}

function requireSum(sums, fileName) {
    if (Object.keys(sums).length == 0) {
        return null;
    }
    const sum = sums[fileName];
    if (!sum) {
        throw new Error(`${fileName} is not listed in the checksum file`);
    }
    return sum;
}

function makeCask(version, sums) {
    const arm = requireSum(sums, `NyxTerm-darwin-arm64-${version}.dmg`);
    const intel = requireSum(sums, `NyxTerm-darwin-x64-${version}.dmg`);
    const sha = arm && intel ? `sha256 arm:   "${arm}",\n         intel: "${intel}"` : "sha256 :no_check";
    return `cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "${version}"
  ${sha}

  url "https://github.com/${Repo}/releases/download/v#{version}/NyxTerm-darwin-#{arch}-#{version}.dmg"
  name "NyxTerm"
  desc "Terminal with project explorer, Git and dashboards for development teams"
  homepage "https://github.com/${Repo}"

  depends_on macos: :monterey

  app "NyxTerm.app"

  # the build is ad-hoc signed, not notarized: without this Gatekeeper refuses to open it
  # Homebrew 7 replaced Ruby postflight blocks with declared steps; {{appdir}} is expanded by brew itself
  postflight_steps do
    run "/usr/bin/xattr", args: ["-cr", "{{appdir}}/NyxTerm.app"]
  end

  zap trash: [
    "~/.config/nyxterm",
    "~/Library/Application Support/nyxterm",
    "~/Library/Caches/nyxterm",
    "~/Library/Preferences/com.nodyx.nyxterm.plist",
    "~/Library/Saved Application State/com.nodyx.nyxterm.savedState",
    "~/Library/Services/NyxTerm.workflow",
  ]
end
`;
}

function makeScoop(version, sums) {
    const zipName = `NyxTerm-win32-x64-${version}.zip`;
    const hash = requireSum(sums, zipName);
    const arch64 = { url: `https://github.com/${Repo}/releases/download/v${version}/${zipName}` };
    if (hash) {
        arch64.hash = hash;
    }
    const manifest = {
        version,
        description: "Terminal with project explorer, Git and dashboards for development teams",
        homepage: `https://github.com/${Repo}`,
        license: "Apache-2.0",
        architecture: { "64bit": arch64 },
        shortcuts: [["NyxTerm.exe", "NyxTerm"]],
        // the app writes "Open with NyxTerm" into the user's registry on start; an update also runs this,
        // and the new version writes the keys back when it starts
        uninstaller: {
            script: [
                "'*', 'Directory', 'Directory\\Background' | ForEach-Object { Remove-Item -LiteralPath \"HKCU:\\Software\\Classes\\$_\\shell\\NyxTerm\" -Recurse -ErrorAction SilentlyContinue }",
            ],
        },
        checkver: { github: `https://github.com/${Repo}` },
        autoupdate: {
            architecture: {
                "64bit": {
                    url: `https://github.com/${Repo}/releases/download/v$version/NyxTerm-win32-x64-$version.zip`,
                },
            },
            hash: { url: `https://github.com/${Repo}/releases/download/v$version/SHA256SUMS.txt` },
        },
    };
    return JSON.stringify(manifest, null, 4) + "\n";
}

function main() {
    const [version, sumsFile] = process.argv.slice(2);
    if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
        console.error("usage: node build/scripts/update-pkg-manifests.mjs <version> [SHA256SUMS.txt]");
        process.exit(1);
    }
    const sums = readSums(sumsFile);
    fs.mkdirSync(path.join(RootDir, "Casks"), { recursive: true });
    fs.mkdirSync(path.join(RootDir, "bucket"), { recursive: true });
    fs.writeFileSync(path.join(RootDir, "Casks", "nyxterm.rb"), makeCask(version, sums));
    fs.writeFileSync(path.join(RootDir, "bucket", "nyxterm.json"), makeScoop(version, sums));
    console.log(`wrote Casks/nyxterm.rb and bucket/nyxterm.json for ${version}${sumsFile ? "" : " (no hashes)"}`);
}

main();
