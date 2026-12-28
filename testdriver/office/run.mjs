// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Runs a whole goal in the Office of the built app, with the real Claude Code and Codex and made-up answers.
// Needs both programs, playwright-core, "npx electron-vite build --mode development", and nyxtermsrv and wsh in
// dist/bin. Usage: node testdriver/office/run.mjs [folder for the screenshots]
// CODEX_FAILS=billing or CODEX_FAILS=login breaks Codex, so that the reviewer has to go on in Claude Code.
// With Codex out of the PATH, CODEX_FAILS=missing checks the same.
// OLD_FAILURE=1 adds a test that fails before the work, which the user has to decide about.
// AUTONOMOUS=1 turns on the autonomous mode, without any command that Claude Code would check on its server.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { startMock } from "./mock.mjs";

const require = createRequire(import.meta.url);
const { _electron } = require(process.env.PLAYWRIGHT ?? "playwright-core");

const Port = Number(process.env.PORT ?? 8123);
// in a small window the button has only the icon, and a hidden copy of the full one stays in the page
const OfficeButton = "i.fa-building-user:visible";
const Root = path.resolve(import.meta.dirname, "../..");
const OutDir = path.resolve(process.argv[2] ?? "office-e2e");
const Home = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "office e2e "));
const CodexFails = process.env.CODEX_FAILS;
const Project = path.join(Home, "shop");

function write(name, text) {
  const file = path.join(Home, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function prepareHome() {
  // Electron doesn't create the parents of its own folder, and takes that as another copy already running
  for (const dir of ["AppData/Roaming", "AppData/Local"]) {
    fs.mkdirSync(path.join(Home, dir), { recursive: true });
  }
  write(".claude.json", JSON.stringify({ hasCompletedOnboarding: true }));
  const provider = `[model_providers.mock]\nname="mock"\nbase_url="http://127.0.0.1:${Port}/v1"\nwire_api="responses"\n`;
  const useMock = CodexFails === "login" ? "" : 'model_provider="mock"\n';
  write(".codex/config.toml", `${useMock}${provider}`);
  // Codex works in another way with the models it knows, which the mock doesn't speak
  const reviewer = { id: "reviewer", role: "reviewer", name: "Duda", engine: "codex", model: "gpt-x" };
  write("data dir/office/team.json", JSON.stringify([reviewer]));
  write(".gitconfig", "[user]\n name=Dev\n email=dev@example.com\n[init]\n defaultBranch=main\n");
  write("shop/package.json", JSON.stringify({ name: "shop", scripts: { test: "node --test" } }));
  const check = 'require("fs").existsSync("./sum.js") && assert.strictEqual(require("./sum.js").sum(2, 2), 4)';
  write("shop/sum.test.js", `const assert = require("assert");\nrequire("node:test")("sum", () => { ${check}; });\n`);
  // every run leaves something new behind, which must not reach the delivery nor start the tests over
  const report = 'require("fs").mkdirSync("coverage", { recursive: true });';
  write("shop/report.test.js", `${report}\nrequire("fs").writeFileSync("coverage/run.txt", String(Date.now()));\n`);
  if (process.env.OLD_FAILURE) {
    write("shop/old.test.js", 'require("node:test")("old", () => { throw new Error("old failure"); });\n');
  }
  for (const args of [
    ["init", "-q"],
    ["add", "-A"],
    ["commit", "-qm", "start"],
  ]) {
    execFileSync("git", args, { cwd: Project, env: makeEnv() });
  }
}

function makeEnv() {
  const env = {
    ...process.env,
    HOME: Home,
    USERPROFILE: Home,
    // on Windows, Codex doesn't look at USERPROFILE
    CODEX_HOME: path.join(Home, ".codex"),
    APPDATA: path.join(Home, "AppData", "Roaming"),
    LOCALAPPDATA: path.join(Home, "AppData", "Local"),
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${Port}`,
    ANTHROPIC_AUTH_TOKEN: "x",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    NO_PROXY: "127.0.0.1",
    NYXTERM_NOCONFIRMQUIT: "1",
    NYXTERM_DATA_HOME: path.join(Home, "data dir"),
    NYXTERM_CONFIG_HOME: path.join(Home, "config"),
  };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  return env;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getRun() {
  const dir = path.join(Home, "data dir", "office", "runs");
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    try {
      return JSON.parse(fs.readFileSync(path.join(dir, name, "run.json"), "utf8"));
    } catch {
      // being written right now
    }
  }
  return null;
}

// The page draws terminals as pictures, so their text comes from what the app saved.
function readTerminal(blockId) {
  const db = new DatabaseSync(path.join(Home, "data dir", "db", "filestore.db"), { readOnly: true });
  const rows = db
    .prepare("SELECT data FROM db_file_data WHERE zoneid = ? AND name = 'term' ORDER BY partidx")
    .all(blockId);
  db.close();
  const text = Buffer.concat(rows.map((row) => row.data)).toString("utf8");
  return text
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "")
    .replace(/\x1b\[\d*C/g, " ")
    .replace(/\x1b\[[\d;]*[Hf]/g, "\n")
    .replace(/\x1b\[[\d;:?<>=]*[ !"$']*[@-~]|\x1b[()][A-Z0-9]|\x1b./g, "")
    .replace(/\s*\n\s*/g, "\n");
}

async function waitFor(what, check, seconds) {
  for (let i = 0; i < seconds * 2; i++) {
    const run = getRun();
    if (run != null && check(run)) {
      console.log(`${what}: ${run.stage}`);
      return;
    }
    await sleep(500);
  }
  throw new Error(`timeout waiting for ${what}`);
}

async function findOffice(app) {
  for (let i = 0; i < 60; i++) {
    for (const page of app.windows()) {
      if (
        (await page
          .locator(OfficeButton)
          .count()
          .catch(() => 0)) > 0
      ) {
        return page;
      }
    }
    await sleep(1000);
  }
  throw new Error("the app didn't open");
}

// Claude Code starts on "No", Codex on "Yes"
async function trustFolder(agent) {
  console.log(`${agent.name} asks to trust the folder`);
  await page.getByRole("button", { name: "Terminals", exact: true }).click();
  await page
    .getByText(new RegExp(`^${agent.name} · `))
    .first()
    .click();
  await sleep(1500);
  await shoot(`trust-${agent.name}`);
  if (agent.engine === "claude") {
    await page.keyboard.press("ArrowDown");
    await sleep(500);
  }
  await page.keyboard.press("Enter");
  await sleep(1500);
  await page.getByRole("button", { name: "Office", exact: true }).first().click();
}

prepareHome();
fs.mkdirSync(OutDir, { recursive: true });
const server = startMock(Port, CodexFails === "billing");
const app = await _electron.launch({
  executablePath: require("electron"),
  args: ["--no-sandbox", Root],
  cwd: Root,
  env: makeEnv(),
  timeout: 60000,
});
const appLog = fs.createWriteStream(path.join(OutDir, "app.log"));
app.process().stdout.pipe(appLog);
app.process().stderr.pipe(appLog);
let page = null;
let failed = false;
const shoot = (name) => page?.screenshot({ path: path.join(OutDir, `${name}.png`) }).catch(() => {});
try {
  page = await findOffice(app);
  const click = (name) => page.getByRole("button", { name, exact: true }).last().click({ timeout: 10000 });
  for (const name of ["Skip", "Continue", "Got it", "Get Started"]) {
    await click(name).catch(() => {});
  }
  await page.locator(OfficeButton).first().click();
  await sleep(3000);
  await page.getByPlaceholder("/path/to/project").fill(Project);
  await page.getByPlaceholder(/What should the team/).fill("Add a sum function");
  await sleep(8000);
  if (process.env.AUTONOMOUS) {
    await page.getByRole("checkbox", { name: /Autonomous mode/ }).check();
  }
  await shoot("form");
  await click("Start");
  let isAnswering = false;
  const trust = setInterval(async () => {
    const waiting = getRun()?.team.find((agent) => agent.status === "needsyou");
    if (waiting == null || isAnswering) {
      return;
    }
    isAnswering = true;
    await trustFolder(waiting).catch((e) => console.log("trust", e.message));
    await sleep(4000);
    isAnswering = false;
  }, 1000);
  if (process.env.OLD_FAILURE) {
    await waitFor("the question about the tests", (run) => run.stage === "baseline", 60);
    await sleep(1000);
    await shoot("baseline");
    await click("Go on and compare");
  }
  const isStuck = (run) => run.interrupted || run.turns?.some((turn) => turn.problem);
  await waitFor("plan", (run) => run.stage === "planapproval" || isStuck(run), 150);
  await shoot("plan");
  await click("Approve plan");
  await waitFor("building", (run) => run.stage === "building", 30);
  const hasStarted = (run) => run.team.some((agent) => agent.role === "builder" && agent.status === "working");
  await waitFor("the developer", (run) => hasStarted(run), 90);
  await click("Stop everything");
  await sleep(3000);
  await shoot("stopped");
  await click("Resume");
  await waitFor("delivery", (run) => run.stage === "delivery" || isStuck(run), 240);
  await shoot("delivery");
  const reviewer = getRun().team.find((agent) => agent.role === "reviewer");
  console.log(`the reviewer used ${reviewer.engine} ${reviewer.model} ${reviewer.effort}`);
  if ((reviewer.engine === "claude") !== (CodexFails != null)) {
    throw new Error("the reviewer used the wrong program");
  }
  await click("Approve delivery");
  await waitFor("done", (run) => run.stage === "done", 60);
  clearInterval(trust);
  await shoot("done");
  const branch = getRun().branch;
  const files = execFileSync("git", ["ls-tree", "-r", "--name-only", branch], { cwd: Project, encoding: "utf8" });
  if (!files.includes("sum.js\n") || files.includes("coverage")) {
    throw new Error(`the delivery has the wrong files:\n${files}`);
  }
} catch (e) {
  failed = true;
  console.log("FAILED", e.message);
  await shoot("failed");
  await page
    ?.getByRole("button", { name: "Terminals", exact: true })
    .click()
    .catch(() => {});
  await sleep(1500);
  await shoot("failed-terminal");
  // give the app time to save the last output
  await sleep(6000);
  for (const agent of getRun()?.team ?? []) {
    if (agent.blockid) {
      console.log(`--- terminal of ${agent.name} (${agent.status})\n`, readTerminal(agent.blockid).slice(-5000));
    }
  }
  console.log("--- on the screen\n", await page?.innerText("body").catch(() => ""));
  console.log("--- end of the app's log\n", fs.readFileSync(path.join(OutDir, "app.log"), "utf8").slice(-1500));
}
for (const entry of getRun()?.log ?? []) {
  console.log(`  ${entry.from}: ${entry.text.slice(0, 300)}`);
}
fs.writeFileSync(path.join(OutDir, "run.json"), JSON.stringify(getRun(), null, 2));
await Promise.race([app.close().catch(() => {}), sleep(5000)]);
server.close();
process.exit(failed ? 1 : 0);
