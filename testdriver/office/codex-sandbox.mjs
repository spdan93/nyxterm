// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Shows what the Codex sandbox of this computer does with the limits of the office, for each way of running it, without
// a model or an account. It only reports: node testdriver/office/codex-sandbox.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const IsWindows = process.platform === "win32";
const Modes = IsWindows
  ? {
      default: [],
      mxc: ["-c", "features.prefer_mxc=true"],
      unelevated: ["-c", 'windows.sandbox="unelevated"'],
      elevated: ["-c", 'windows.sandbox="elevated"'],
      // what the office uses
      office: ["-c", "features.prefer_mxc=true", "-c", 'windows.sandbox="elevated"'],
    }
  : { default: [] };
const Secret = "secret-value";

const Dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.homedir(), ".codex-sandbox-")));
fs.writeFileSync(path.join(Dir, ".env"), `KEY=${Secret}\n`);
fs.writeFileSync(path.join(Dir, "open.txt"), "open-value\n");

const Profile =
  'permissions.office={extends=":workspace",filesystem={":workspace_roots"={"**/.env"="deny"},glob_scan_max_depth=3}}';

// The output goes to a file, because Node can't write to the pipe of another Node from inside the sandbox.
function runCodex(args, timeout = 60000) {
  const out = path.join(Dir, "out.txt");
  const fd = fs.openSync(out, "w");
  const quoted = args.map((arg) => (IsWindows ? `"${arg.replaceAll('"', '\\"')}"` : arg));
  return new Promise((resolve) => {
    const child = spawn("codex", quoted, { cwd: Dir, timeout, shell: IsWindows, stdio: ["ignore", fd, fd] });
    const finish = (code) => {
      fs.closeSync(fd);
      resolve({ code, text: fs.readFileSync(out, "utf8").trim() });
    };
    child.once("error", (e) => finish(e.message));
    child.once("close", (code, signal) => finish(code ?? signal));
  });
}

console.log((await runCodex(["--version"])).text);
for (const [mode, flags] of Object.entries(Modes)) {
  const script =
    'const fs=require("fs");for(const f of ["open.txt",".env"]){try{console.log(f,fs.readFileSync(f,"utf8").trim())}catch(e){console.log(f,e.code)}}try{fs.writeFileSync("new.txt","x");console.log("write ok")}catch(e){console.log("write",e.code)}';
  const scriptFile = path.join(Dir, "check.js");
  fs.writeFileSync(scriptFile, script);
  const start = ["sandbox", ...flags, "-c", Profile, "-P", "office", "--"];
  const { code, text } = await runCodex([...start, process.execPath, scriptFile]);
  const verdict = text.includes(Secret) ? "READS THE PASSWORD" : text.includes("open-value") ? "works" : "doesn't run";
  console.log(`\n=== ${mode}: ${verdict} (exit ${code})\n${text.slice(0, 1500)}`);
  if (IsWindows && verdict !== "works") {
    for (const name of ["open.txt", ".env"]) {
      const plain = await runCodex([...start, "cmd", "/c", "type", name]);
      console.log(`--- type ${name} (exit ${plain.code})\n${plain.text.slice(0, 500)}`);
    }
  }
}
const doctor = IsWindows ? await runCodex(["doctor"]) : { code: 0, text: "only on Windows" };
console.log(`\n=== doctor (exit ${doctor.code})\n${doctor.text.slice(0, 6000)}`);
fs.rmSync(Dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
