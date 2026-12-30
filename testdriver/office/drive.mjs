// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Drives the Office of the built app one step at a time, with the logins of this computer and data of its own, so it can
// stay open next to another NyxTerm. Needs what run.mjs needs. The goals are real and use the plans of these logins.
// Usage: PLACE=<folder for the data> node testdriver/office/drive.mjs <command>
//   open                          starts the app
//   goal <project> <file> [US$]   starts the goal that is in the file, with a cost limit
//   state                         prints where the goal is, who works, the questions and what it used
//   run                           prints everything about the goal
//   shoot <name>                  saves a screenshot in PLACE/screens
//   text                          prints what the page shows
//   click <name>                  clicks on a button with that name
//   fill <label> <text>           fills in a field
//   key <key>                     presses a key, such as ArrowDown
//   close                         closes the app

import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const Root = path.resolve(import.meta.dirname, "../..");
const Port = Number(process.env.PORT ?? 9377);
const [command, ...args] = process.argv.slice(2);
if (!process.env.PLACE || !command) {
  console.log("PLACE and a command are missing");
  process.exit(2);
}
const Place = path.resolve(process.env.PLACE);
const DataDir = path.join(Place, "data");
const ConfigDir = path.join(Place, "config");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeEnv() {
  const env = { ...process.env };
  // nothing of the session that runs this belongs to the agents, and neither does its way to reach a model
  for (const name of Object.keys(env)) {
    if (/^(CLAUDE|NYXTERM|WAVETERM)/.test(name) || (/^ANTHROPIC_/.test(name) && !process.env.KEEP_API)) {
      delete env[name];
    }
  }
  return { ...env, NYXTERM_NOCONFIRMQUIT: "1", NYXTERM_DATA_HOME: DataDir, NYXTERM_CONFIG_HOME: ConfigDir };
}

function readRuns() {
  const dir = path.join(DataDir, "office", "runs");
  const runs = [];
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    try {
      runs.push(JSON.parse(fs.readFileSync(path.join(dir, name, "run.json"), "utf8")));
    } catch {
      // being written right now
    }
  }
  return runs.sort((a, b) => a.createdts - b.createdts);
}

function describe(run) {
  if (run == null) {
    return "no goal";
  }
  const team = run.team.map((agent) => ({
    name: agent.name,
    role: agent.role,
    model: `${agent.engine} ${agent.model} ${agent.effort ?? ""}`,
    status: agent.status,
    usage: agent.usage,
  }));
  const { stage, moment, interrupted, stopped, blocked, stuckreason, attempt, activems, branch, commit } = run;
  const facts = { stage, moment, interrupted, stopped, blocked, stuckreason, attempt, activems, branch, commit };
  const costusd = run.team.reduce((sum, agent) => sum + (agent.usage?.costusd ?? 0), 0);
  const log = run.log?.slice(-6).map((entry) => `${entry.from}: ${entry.text.slice(0, 300)}`);
  return JSON.stringify({ ...facts, costusd, team, questions: run.questions, limits: run.limits, log }, null, 2);
}

function openApp() {
  fs.mkdirSync(DataDir, { recursive: true });
  fs.mkdirSync(ConfigDir, { recursive: true });
  const settings = path.join(ConfigDir, "settings.json");
  if (!fs.existsSync(settings)) {
    fs.writeFileSync(settings, JSON.stringify({ "app:language": "en" }));
  }
  const log = fs.openSync(path.join(Place, "app.log"), "a");
  const flags = [`--remote-debugging-port=${Port}`, "--remote-debugging-address=127.0.0.1"];
  if (process.platform === "linux") {
    flags.push("--no-sandbox");
  }
  const app = spawn(require("electron"), [...flags, Root], {
    cwd: Root,
    env: makeEnv(),
    detached: true,
    stdio: ["ignore", log, log],
  });
  app.unref();
  fs.writeFileSync(path.join(Place, "app.pid"), String(app.pid));
  return app.pid;
}

async function findPage(browser) {
  for (let i = 0; i < 60; i++) {
    for (const page of browser.contexts().flatMap((context) => context.pages())) {
      if (
        (await page
          .locator("i.fa-building-user:visible")
          .count()
          .catch(() => 0)) > 0
      ) {
        return page;
      }
    }
    await sleep(1000);
  }
  throw new Error("the app has no window with the Office button");
}

async function withPage(fn) {
  const { chromium } = require(process.env.PLAYWRIGHT ?? "playwright-core");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${Port}`);
  try {
    await fn(await findPage(browser));
  } finally {
    // only ends the connection, the app stays open
    await browser.close();
  }
}

const press = (page, name, timeout = 10000) =>
  page.getByRole("button", { name, exact: true }).last().click({ timeout });

async function startGoal(page, project, file, costLimit) {
  const before = readRuns().length;
  if (costLimit) {
    // the form starts with the user's last choice
    const file = path.join(DataDir, "office", "prefs.json");
    const prefs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ ...prefs, costlimit: Number(costLimit) }));
  }
  if ((await page.getByPlaceholder("/path/to/project").count()) === 0) {
    await page.locator("i.fa-building-user:visible").first().click();
    await sleep(3000);
  }
  await page.getByPlaceholder("/path/to/project").fill(path.resolve(project));
  await page.getByPlaceholder(/Write as you would to a person/).fill(fs.readFileSync(file, "utf8").trim());
  await sleep(8000);
  await shoot(page, "goal-form");
  await press(page, "Start");
  for (let i = 0; i < 60 && readRuns().length === before; i++) {
    await sleep(500);
  }
  const run = readRuns().at(-1);
  if (readRuns().length === before || (costLimit && run.costlimit !== Number(costLimit))) {
    throw new Error(`the goal didn't start as asked, cost limit ${run?.costlimit}`);
  }
}

async function shoot(page, name) {
  const dir = path.join(Place, "screens");
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
  console.log(path.join(dir, `${name}.png`));
}

const Commands = {
  open: async () => {
    console.log(`process ${openApp()}`);
    await sleep(6000);
    await withPage(async (page) => {
      for (const name of ["Skip", "Continue", "Got it", "Get Started"]) {
        await press(page, name, 3000).catch(() => {});
      }
    });
  },
  goal: () => withPage((page) => startGoal(page, ...args)),
  state: () => console.log(describe(readRuns().at(-1))),
  run: () => console.log(JSON.stringify(readRuns().at(-1), null, 2)),
  shoot: () => withPage((page) => shoot(page, args[0])),
  text: () => withPage(async (page) => console.log(await page.innerText("body"))),
  click: () => withPage((page) => press(page, args[0])),
  fill: () => withPage((page) => page.getByLabel(args[0]).last().fill(args[1])),
  key: () => withPage((page) => page.keyboard.press(args[0])),
  close: () => {
    const pid = Number(fs.readFileSync(path.join(Place, "app.pid"), "utf8"));
    process.kill(pid);
    fs.rmSync(path.join(Place, "app.pid"));
  },
};

if (!Object.hasOwn(Commands, command)) {
  console.log(`there is no command ${command}`);
  process.exit(2);
}
await Commands[command]();
process.exit(0);
