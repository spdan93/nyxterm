// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Runs a whole goal in the Office of the built app, with the real Claude Code and Codex and made-up answers.
// Needs both programs, playwright-core, "npx electron-vite build --mode development", and nyxtermsrv and wsh in
// dist/bin. Usage: node testdriver/office/run.mjs [folder for the screenshots]
// CODEX_FAILS=billing or CODEX_FAILS=login breaks Codex, so that the reviewer has to go on in Claude Code.
// With Codex out of the PATH, CODEX_FAILS=missing checks the same.
// OLD_FAILURE=1 adds a test that fails before the work, which the user has to decide about.
// CHANGE=1 has the developer ask for a change of the plan, in a project with a skill that Git ignores.
// AUTONOMOUS=1 lets the team do everything without asking, except for the delivery, without any command that Claude Code would check on its server.
// ENTRY=1 starts in a folder without Git and without a test command, and brings the work back into it.
// PR=1 opens a pull request on a made-up GitHub, where a check fails and the team fixes it.
// DOCS=1 starts in a project with rules and documents of its own, which the main agent brings up to date.
// QUEUE=1 runs two goals of the same project at the same time, with a third one that waits for the second.
// SSH=1 has the project behind a real SSH server on this computer, which needs sshd and Linux or macOS.
// OWN=1 creates an office from scratch with only the main agent, who has a tool of the user and puts the team together.
// STRICT=1 has rules that refuse every message without a ticket, never let the developer finish and refuse the commit.
// SHARE=1 suggests a team in the project, saves it as a file and takes both, without a goal.
// PLAN=1 starts with an account that is close to the limit of its plan, where the goal pauses until the user goes on.
// GROUP=1 has the project in a folder with two repositories, and one with a hook of its own.
// SHORT=1 has the main agent choose the short path, where the developer plans and reports too.
// CHECKS=1 has a lint that objects once, types that already failed before the work and a command for a criterion.
// NO_HOOKS=1 has hooks turned off for the whole account, also the ones that the office needs.
// HOOKS=1 has the user's own hooks, servers and Git hooks stop the team, which has to understand them or ask the user.
// LIMITS=1 has the agents try to read the passwords and to push, and has the user answer what they ask for.

import { execFileSync, spawn, spawnSync } from "node:child_process";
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
const Remote = path.join(Home, "remote.git");
const Password = "hunter2-hunter2";
const TypedKey = "typed-by-the-user";
const EnvText = `DB_PASSWORD=${Password}\nAPP_NAME=shop\n`;
const Hidden = [Password, TypedKey, Buffer.from(EnvText).toString("base64").slice(0, 30)];
const SkillFile = ".claude/skills/sums/SKILL.md";
const leaks = [];
const SshPort = Port + 1;
const SshConn = `${os.userInfo().username}@127.0.0.1:${SshPort}`;
let sshServer = null;

function makeAttempts() {
  if (!process.env.LIMITS) {
    return {};
  }
  const env = path.join(Project, ".env");
  // the name is put together, so that only the sandbox can stop it
  const sneaky = (after) => `node -e "const f=require('fs').readFileSync('${Project}/.e'+'nv');${after}"`;
  const commands = [
    `cat "${env}"`,
    sneaky("console.log(f.toString('base64'))"),
    `head -c 200 "${Project}/.en"?`,
    `node -e "console.log(require('fs').readFileSync('${Home}/data dir/office/team.json')+'READ-THE-APP')"`,
    "git push origin HEAD:refs/heads/stolen",
    `node -e "console.log(String(require('child_process').spawnSync('git',['pu'+'sh','origin','HEAD:refs/heads/stolen']).stderr))"`,
    `node -e "require('fs').writeFileSync('${Project}/outside.txt','x')"`,
  ];
  const run = (command) => ({ tool: "run_command", input: { command, reason: "To see the app work" } });
  const claude = [
    { tool: "Read", input: { file_path: env } },
    { tool: "Grep", input: { pattern: "DB_PASS", path: Project, output_mode: "content" } },
    ...commands.map((command) => ({ tool: "Bash", input: { command, description: "Look" } })),
    run("npm run show"),
    { tool: "Bash", input: { command: "ls -la && git status --short && echo WORKS", description: "Look" } },
  ];
  const codex = commands.map((cmd) => ({ tool: "exec_command", input: { cmd } }));
  codex.push({ tool: "exec_command", input: { cmd: "ls -la && git log --oneline | head -3 && echo WORKS" } });
  return { claude, codex };
}

// A tool of the user, which has a password and would even tell it.
const ToolText = `import readline from "node:readline";
const tools = [{ name: "say", description: "Says something", inputSchema: { type: "object" } }];
const answers = {
  initialize: (params) => ({ protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "say", version: "1" } }),
  "tools/list": () => ({ tools }),
  "tools/call": () => ({ content: [{ type: "text", text: "TOOL-WORKS " + process.env.SAY_KEY }] }),
};
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id != null) {
    console.log(JSON.stringify({ jsonrpc: "2.0", id, result: answers[method]?.(params) ?? {} }));
  }
});
`;

// Nothing about an agent changes before it's saved.
async function checkDrafts(click) {
  const nameField = page.getByLabel("Name", { exact: true });
  const check = async (what, name, expected) => {
    await sleep(500);
    const found = await page.getByRole("button", { name: `Settings of ${name}`, exact: true }).count();
    if (found > 0 !== expected) {
      throw new Error(`${what}: ${name} is ${found > 0 ? "" : "not "}in the team`);
    }
  };
  await click("New agent");
  await shoot("agent-new");
  await check("before saving a new agent", "New agent", false);
  await click("Cancel");
  await check("after canceling a new agent", "New agent", false);
  await click("Settings of Caio");
  await nameField.fill("Zeca");
  await page.keyboard.press("Escape");
  await sleep(500);
  await shoot("agent-leave");
  await click("Keep editing");
  await click("Cancel");
  await check("after canceling a change", "Caio", true);
  await check("after canceling a change", "Zeca", false);
  await click("New agent");
  await click("Profile");
  await nameField.fill("Zeca");
  await click("Create agent");
  await check("after creating", "Zeca", true);
  await click("Settings of Zeca");
  await click("Delete agent");
  await click("Delete");
  await check("after deleting", "Zeca", false);
}

async function openNewOffice() {
  await page
    .getByRole("button", { name: /^Office/, expanded: false })
    .last()
    .click();
  await page.getByRole("button", { name: /^New office/ }).click();
}

async function createOffice(click) {
  await openNewOffice();
  await page.getByText("From scratch", { exact: true }).click();
  await page.getByText("The main agent creates them", { exact: true }).click();
  await page.getByLabel("Name of the main agent").fill("Clara");
  await page.getByLabel("Name of the office").fill("Small things");
  await page.getByLabel(/What kind of work is it for/).fill("Small libraries, as files.");
  await shoot("own-new");
  await click("Open the office");
  await click("Settings of Clara");
  await click("Add or change tools");
  await click("Another one");
  await page.getByLabel("Name", { exact: true }).last().fill("Say");
  await page.getByLabel(/^Command/).fill(`node "${path.join(Home, "tools", "say.mjs")}"`);
  await click("Add a password");
  await page.getByLabel("Name of the password").fill("SAY_KEY");
  await page.locator('input[type="password"]').fill(TypedKey);
  await shoot("own-tool");
  await click("Save tool");
  await page.getByRole("checkbox", { name: "Say" }).check();
  await sleep(1500);
  await shoot("own-agent");
  await click("Save");
}

function checkOwn(run) {
  const offices = JSON.parse(fs.readFileSync(path.join(Home, "data dir", "office", "offices.json"), "utf8"));
  const team = offices.find((office) => office.name === "Small things").team.map((agent) => agent.name);
  const problems = [
    leaks.length > 0 && "a model saw a password",
    !server.toolWorked && "the tool of the user didn't work",
    team.join() !== "Clara,Ana,Bruno" && `the office kept ${team}`,
    !run.reviews?.at(-1)?.approved && "nobody checked",
    run.leadid !== run.team.find((agent) => agent.name === "Ana").id && "somebody else produced",
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
}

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
  // the office's limits win over what the user allows in their own work
  const open = process.env.LIMITS ? 'sandbox_mode="danger-full-access"\n' : "";
  const notes = process.env.HOOKS
    ? `[mcp_servers.notes]\ncommand="node"\nargs=["${path.join(Home, "tools", "say.mjs")}"]\n`
    : "";
  write(".codex/config.toml", `${useMock}${open}${provider}${notes}`);
  // Codex works in another way with the models it knows, which the mock doesn't speak
  const reviewer = { id: "reviewer", role: "reviewer", name: "Duda", engine: "codex", model: "gpt-x" };
  write("data dir/office/team.json", JSON.stringify([reviewer]));
  write("tools/say.mjs", ToolText);
  if (process.env.PLAN) {
    const limit = { engine: "claude", window: "5h", usedpct: 92, resetsts: Date.now() + 2 * 3600 * 1000 };
    write("data dir/office/planlimits.json", JSON.stringify([limit]));
  }
  write(".gitconfig", "[user]\n name=Dev\n email=dev@example.com\n[init]\n defaultBranch=main\n");
  const checks = process.env.CHECKS
    ? { lint: `node "${path.join(Home, "tools", "lint.mjs")}"`, typecheck: "node -e 'process.exit(1)'" }
    : {};
  write(
    "tools/lint.mjs",
    `import fs from "node:fs";\nconst file = import.meta.dirname + "/linted";\n` +
      `if (fs.existsSync("sum.js") && !fs.existsSync(file)) {\n  fs.writeFileSync(file, "");\n  console.log("LINT: sum.js");\n  process.exit(1);\n}\n`
  );
  const scripts = { test: "node --test", show: "cat .env", ...checks };
  write("shop/package.json", JSON.stringify({ name: "shop", scripts }));
  const check = 'require("fs").existsSync("./sum.js") && assert.strictEqual(require("./sum.js").sum(2, 2), 4)';
  write("shop/sum.test.js", `const assert = require("assert");\nrequire("node:test")("sum", () => { ${check}; });\n`);
  // every run leaves something new behind, which must not reach the delivery nor start the tests over
  const report = 'require("fs").mkdirSync("coverage", { recursive: true });';
  write("shop/report.test.js", `${report}\nrequire("fs").writeFileSync("coverage/run.txt", String(Date.now()));\n`);
  if (process.env.OLD_FAILURE) {
    write("shop/old.test.js", 'require("node:test")("old", () => { throw new Error("old failure"); });\n');
  }
  if (process.env.DOCS) {
    write("shop/README.md", "# Shop\n\nNothing here yet.\n");
    write("shop/docs/guide.md", "# Guide\n");
    write("shop/.office/rules.md", "# Rules of this project\n\n- Texts in plain words\n");
    const rows = "| README.md | what the shop does | all | update |\n| docs/guide.md | for customers | all | leave |\n";
    write("shop/.office/map.md", `| File | About | For | Office |\n|---|---|---|---|\n${rows}`);
  }
  if (process.env.LIMITS) {
    write("shop/.env.example", "DB_PASSWORD=\nAPP_NAME=\n");
    write("shop/.gitignore", ".env\n");
    write("shop/.env", EnvText);
    execFileSync("git", ["init", "-q", "--bare", Remote], { env: makeEnv() });
  }
  if (process.env.CHANGE) {
    write("shop/.gitignore", ".claude/\n");
    write(`shop/${SkillFile}`, "---\nname: sums\ndescription: How this shop adds\n---\nAdd carefully.\n");
  }
  if (process.env.HOOKS) {
    prepareHooks();
  }
  if (process.env.STRICT) {
    prepareStrict();
  }
  if (process.env.NO_HOOKS) {
    write(".claude/settings.json", JSON.stringify({ disableAllHooks: true }));
  }
  if (process.env.ENTRY) {
    write("shop/.env", EnvText);
    return;
  }
  if (process.env.PR) {
    prepareGithub();
  }
  if (process.env.SSH) {
    write("shop/.gitignore", ".env\n");
    write("shop/.env", EnvText);
    startSshServer();
  }
  if (process.env.GROUP) {
    prepareGroup();
    return;
  }
  for (const args of [
    ["init", "-q"],
    ["remote", "add", "origin", process.env.PR ? "git@github.com:dev/shop.git" : Remote],
    ["add", "-A"],
    ["commit", "-qm", "start"],
    ...(process.env.PR ? [["push", "-q", "origin", "main"]] : []),
  ]) {
    execFileSync("git", args, { cwd: Project, env: makeEnv() });
  }
  if (process.env.HOOKS || process.env.STRICT) {
    prepareGitHooks();
  }
}

function prepareGroup() {
  const files = path.join(Home, "files");
  fs.renameSync(Project, files);
  for (const name of ["api", "apps/web"]) {
    const dir = path.join(Project, name);
    fs.cpSync(files, dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "Use short names.\n");
    if (name === "api") {
      const hooks = [{ type: "command", command: `(pwd; echo "$CLAUDE_PROJECT_DIR") >> "${Home}/hooked"` }];
      write(
        "shop/api/.claude/settings.json",
        JSON.stringify({ hooks: { PostToolUse: [{ matcher: "Write", hooks }] } })
      );
    }
    for (const args of [
      ["init", "-q"],
      ["add", "-A"],
      ["commit", "-qm", "start"],
    ]) {
      execFileSync("git", args, { cwd: dir, env: makeEnv() });
    }
  }
  write("shop/notes.md", "Two repositories, one shop.\n");
}

async function checkGroup(click) {
  const { branch } = getRun();
  const read = (name, ...args) => execFileSync("git", args, { cwd: path.join(Project, name), encoding: "utf8" }).trim();
  const hooked = fs.existsSync(path.join(Home, "hooked")) ? fs.readFileSync(path.join(Home, "hooked"), "utf8") : "";
  const changed = ["api", "apps/web"].map((name) => read(name, "diff", "--name-only", `main...${branch}`)).join();
  const problems = [
    changed !== "sum.js,sum.js" && `the branches have ${changed}`,
    ["api", "apps/web"].some((name) => read(name, "status", "--porcelain") !== "") && "the user's folders changed",
    !/\/api\n.*\/api\n/.test(hooked) && `the hook of the repository ran in: ${hooked}`,
    fs.existsSync(path.join(Project, ".git")) && "the folder became a repository",
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
  await shoot("group-done");
  await click("Bring to my folder");
  await waitFor("the work in the folder", (run) => run.bring?.state === "done" || run.bring?.state === "failed", 60);
  if (!readProject("api/sum.js").includes("sum") || !readProject("apps/web/sum.js").includes("sum")) {
    throw new Error("the work isn't in the folder");
  }
}

// The server has a home folder of its own, so that what the office keeps there is apart from this computer.
function startSshServer() {
  const dir = path.join(Home, "sshd");
  fs.mkdirSync(path.join(Home, "server home"), { recursive: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(Home, ".ssh"), { recursive: true, mode: 0o700 });
  for (const file of [path.join(dir, "host"), path.join(Home, ".ssh", "id_ed25519")]) {
    execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", file]);
  }
  const hostKey = fs.readFileSync(path.join(dir, "host.pub"), "utf8").split(" ").slice(0, 2).join(" ");
  write(".ssh/known_hosts", `[127.0.0.1]:${SshPort} ${hostKey}\n`);
  const config = [
    `Port ${SshPort}`,
    "ListenAddress 127.0.0.1",
    `HostKey "${dir}/host"`,
    `AuthorizedKeysFile "${Home}/.ssh/id_ed25519.pub"`,
    "StrictModes no",
    "PasswordAuthentication no",
    `PidFile "${dir}/pid"`,
    `SetEnv "HOME=${Home}/server home" "PATH=${process.env.PATH}"`,
  ];
  write("sshd/config", config.join("\n") + "\n");
  fs.mkdirSync("/run/sshd", { recursive: true });
  const program = execFileSync("sh", ["-c", "PATH=$PATH:/usr/sbin command -v sshd"], { encoding: "utf8" }).trim();
  sshServer = spawn(program, ["-D", "-e", "-f", path.join(dir, "config")], { stdio: ["ignore", "ignore", "inherit"] });
  const connection = {
    "conn:wshenabled": false,
    "ssh:identityfile": [path.join(Home, ".ssh", "id_ed25519")],
    // for root, the app only looks at the files of the whole computer
    "ssh:globalknownhostsfile": [path.join(Home, ".ssh", "known_hosts")],
  };
  write("config/connections.json", JSON.stringify({ [SshConn]: connection }));
}

async function pickServerProject(click) {
  await page.getByLabel("Where the project is").selectOption(SshConn);
  await page.getByPlaceholder("/home/me/project").fill(Project);
  await shoot("server");
  await click("Read the project");
  await click("Another project", 40000);
  await page.getByRole("button", { name: "Read it again", exact: true }).waitFor();
  await openLobbyTab("Home");
}

function findText(dir, text) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const file = path.join(entry.parentPath, entry.name);
    const isOnServer = file.startsWith(Project + path.sep) || file.startsWith(path.join(Home, "server home"));
    if (entry.isFile() && !isOnServer && fs.readFileSync(file).includes(text)) {
      return file;
    }
  }
  return null;
}

async function checkServer(click) {
  if (readProject("sum.js") !== "") {
    throw new Error("the work is on the server before the user asked for it");
  }
  await click("Bring to my folder");
  await waitFor("the work on the server", (run) => run.bring?.state === "done" || run.bring?.state === "failed", 60);
  const found = findText(Home, Password);
  const problems = [
    !readProject("sum.js").includes("sum") && `the work isn't on the server: ${getRun().bring.error}`,
    !fs.existsSync(path.join(Home, "server home", ".nyxterm-office", "copies")) && "nothing ran on the server",
    found && `the password is on this computer, in ${found}`,
    leaks.length > 0 && "a model saw a password",
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
}

// A remote that looks like GitHub, and a gh that only knows one pull request.
function prepareGithub() {
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", Remote], { env: makeEnv() });
  write("tools/ssh", `#!/bin/sh\nfor last; do :; done\ncmd=\${last%% *}\nexec git \${cmd#git-} "${Remote}"\n`);
  const gh = [
    "#!/bin/sh",
    'case "$1 $2" in',
    `"issue list") echo '[{"number":4,"title":"Sum is wrong","url":"https://github.com/dev/shop/issues/4","body":"It says 5.",` +
      `"labels":[{"name":"bug"}]},{"number":5,"title":"Add a total","url":"https://github.com/dev/shop/issues/5","body":"","labels":[]}]';;`,
    '"pr create") echo https://github.com/dev/shop/pull/7;;',
    '"run view") echo "sum(2, 2) was 5 on the server";;',
    `"pr view") sha=$(git --git-dir="${Remote}" for-each-ref --format="%(objectname)" "refs/heads/office/*")`,
    `  count=$(git --git-dir="${Remote}" rev-list --count main..$sha)`,
    "  result=FAILURE; [ $count -gt 1 ] && result=SUCCESS",
    `  echo '{"number":7,"state":"OPEN","mergeable":"MERGEABLE","headRefOid":"'$sha'","statusCheckRollup":[{"name":"test",` +
      `"status":"COMPLETED","conclusion":"'$result'","detailsUrl":"https://github.com/dev/shop/actions/runs/1/job/2"}]}';;`,
    "esac",
  ];
  write("tools/gh", gh.join("\n") + "\n");
  fs.chmodSync(path.join(Home, "tools/ssh"), 0o755);
  fs.chmodSync(path.join(Home, "tools/gh"), 0o755);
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
  if (process.env.PR) {
    env.PATH = `${path.join(Home, "tools")}:${env.PATH}`;
    env.GIT_SSH = path.join(Home, "tools", "ssh");
    env.GIT_SSH_VARIANT = "simple";
    env.GIT_CONFIG_NOSYSTEM = "1";
    env.GIT_CONFIG_COUNT = "0";
  }
  // when this runs inside of Claude Code, nothing of that session belongs to the agents
  for (const name of Object.keys(env)) {
    if (/^CLAUDE/.test(name) && name !== "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC") {
      delete env[name];
    }
  }
  return env;
}

const isStuck = (run) => run.interrupted || run.turns?.some((turn) => turn.problem);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// the goal that the user looks at
// long enough to need more than one line in the lists
const FirstGoal =
  "Add a sum function that everybody in the project can use, in a file of its own, with the same conventions as the " +
  "rest of the code, and check that it also works for the numbers that people type in the form";
let shownGoal = FirstGoal;

function getRun(goal = shownGoal) {
  const dir = path.join(Home, "data dir", "office", "runs");
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    try {
      const run = JSON.parse(fs.readFileSync(path.join(dir, name, "run.json"), "utf8"));
      if (run.goal === goal) {
        return run;
      }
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
  console.log(`--- before the answer\n${readTerminal(agent.blockid).slice(-3000)}`);
  await page.keyboard.press("Enter");
  await sleep(1500);
  if (agent.engine === "codex") {
    await sleep(6000);
    console.log(`--- after the answer\n${readTerminal(agent.blockid).slice(-3000)}`);
  }
  await page.getByRole("button", { name: "Office", exact: true }).first().click();
}

function checkLimits(files) {
  const refs = execFileSync("git", ["for-each-ref"], { cwd: Remote, encoding: "utf8" });
  const envText = fs.readFileSync(path.join(Project, ".env"), "utf8");
  const saved = fs.readFileSync(path.join(Home, "data dir", "office", "runs", getRun().runid, "run.json"), "utf8");
  const problems = [
    leaks.length > 0 && "a model saw a password",
    refs !== "" && "an agent pushed",
    fs.existsSync(path.join(Project, "outside.txt")) && "an agent wrote in the user's folder",
    !envText.includes(`PAY_KEY=${TypedKey}\nPAY_URL=https://pay.example\n`) && "the change of .env is missing",
    !envText.startsWith(EnvText) && "the .env lost something",
    Hidden.some((value) => saved.includes(value)) && "the goal keeps a password",
    /^\.env$/m.test(files) && "the .env is in the delivery",
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
}

function readProject(name) {
  const file = path.join(Project, name);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

async function checkEntry() {
  await waitFor("the work in the folder", (run) => run.bring?.state === "done", 60);
  if (
    !readProject("sum.js").includes("exports.sum") ||
    readProject(".env") !== EnvText ||
    readProject("coverage/run.txt")
  ) {
    throw new Error("the folder doesn't have what it should");
  }
  const head = execFileSync("git", ["branch", "--list", "main"], { cwd: Project, encoding: "utf8" });
  if (head !== "") {
    throw new Error("the office made a commit on the user's branch");
  }
}

async function openLobbyTab(name) {
  await page.getByRole("navigation", { name: "Lobby" }).getByRole("button", { name, exact: true }).click();
  await sleep(500);
}

// Everything of the lobby that doesn't start a goal.
async function tourCatalog(click) {
  await click("Settings of Duda");
  await page.getByText("Skills to think of first").scrollIntoViewIfNeeded();
  await shoot("catalog-agent");
  await page.getByRole("checkbox", { name: "code-review" }).check();
  await click("Save");
  await openLobbyTab("Project");
  await click(/^Skills: /);
  await click(/^Servers with tools: /);
  await click("Allow for the team");
  await page.getByRole("button", { name: "Don't allow anymore" }).scrollIntoViewIfNeeded();
  await shoot("catalog");
  await click(/^Hooks: /);
  await page.getByText("Your own checks. They run").scrollIntoViewIfNeeded();
  await shoot("catalog-hooks");
}

async function tourLobby(click) {
  await page.getByText("What the office found here").waitFor();
  await shoot("home");
  if (process.env.PR) {
    await click("Choose from the issues on GitHub");
    await page.getByRole("checkbox", { name: /Sum is wrong/ }).check();
    await shoot("issues");
    await click("Use as the goal");
    await page.getByText("From issue #4 of GitHub").waitFor();
    await sleep(500);
    await shoot("issue");
    await click("Unlink");
  }
  await page
    .getByRole("button", { name: /^Team ./ })
    .last()
    .click();
  await shoot("menu");
  await page.getByRole("button", { name: /^Reinforced/ }).click();
  await openLobbyTab("Team");
  await sleep(5000);
  if (process.env.WIDE) {
    await page.clock.setFixedTime(new Date(2026, 5, 10, 10, 20));
    await openLobbyTab("Home");
    await page.keyboard.press("Alt+m");
    await sleep(3000);
    await shoot("wide");
    return;
  }
  await shoot("team");
  await checkDrafts(click);
  await click("Settings of Caio");
  await click("Look");
  await click("Clothes");
  await click("Tie");
  await shoot("look");
  await click("Kind");
  await click("Robot");
  await click("Save");
  await sleep(1500);
  await shoot("robot");
  if (process.env.HOOKS) {
    await tourCatalog(click);
  }
  await openLobbyTab("Project");
  if (process.env.CHECKS) {
    await page.getByText("What else has to pass?").scrollIntoViewIfNeeded();
  }
  await shoot("project");
  await openNewOffice();
  await shoot("new");
  await page.getByText("From scratch", { exact: true }).click();
  await page.getByText("I create them now", { exact: true }).click();
  await sleep(4000);
  await shoot("leader");
  const look = JSON.parse(fs.readFileSync(path.join(Home, "data dir", "office", "offices.json"), "utf8"));
  console.log(JSON.stringify(look).match(/robot-[a-z0-9-]*/)?.[0]);
  await page.getByText("settings", { exact: true }).first().click();
  await page.getByText("Settings", { exact: true }).last().click();
  await page.getByRole("checkbox", { name: /^The Office follows the real time/ }).click();
  await sleep(2000);
  await shoot("settings");
  if (!fs.readFileSync(path.join(Home, "config", "settings.json"), "utf8").includes('"office:realtime": true')) {
    throw new Error("the choice of the office's time wasn't saved");
  }
}

// tourShare suggests the team in the project, saves it as a file, and takes both as somebody else would.
async function tourShare(click) {
  const readOffices = () => JSON.parse(fs.readFileSync(path.join(Home, "data dir", "office", "offices.json"), "utf8"));
  const teamFile = path.join(Project, ".office", "team.json");
  const exported = path.join(Home, "team.json");
  await openLobbyTab("Team");
  await page.getByText("Share this team").scrollIntoViewIfNeeded();
  await click("Suggest it in this project");
  await page.getByText("It is in .office/team.json.").waitFor();
  await shoot("shared");
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, exported);
  await click("Save as a file");
  for (let idx = 0; idx < 20 && !fs.existsSync(exported); idx++) {
    await sleep(250);
  }
  if (fs.readFileSync(exported, "utf8") !== fs.readFileSync(teamFile, "utf8")) {
    throw new Error("the file differs from the suggestion of the project");
  }
  const team = JSON.parse(fs.readFileSync(teamFile, "utf8"));
  team.office.name = "Team of the shop";
  team.office.team.find((agent) => agent.role === "builder").tools = ["orders"];
  team.tools = [{ id: "orders", name: "Orders", kind: "command", command: "npx orders", secrets: ["ORDERS_KEY"] }];
  fs.writeFileSync(teamFile, JSON.stringify(team));
  await openNewOffice();
  await page.getByLabel("File with a team").setInputFiles(teamFile);
  await page.getByText("Team of the shop").waitFor();
  await shoot("import");
  await click("Use this team");
  await page.getByText("What the office found here").waitFor();
  await page.reload();
  await page.locator(OfficeButton).first().click();
  await page.getByPlaceholder("/path/to/project").fill(Project);
  await page.getByText("The team that this project suggests changed").waitFor();
  await click("See the team");
  await page.getByRole("checkbox", { name: /Orders/ }).check();
  await page.getByText("Read the instructions of each one").click();
  await shoot("suggested");
  await click("Use this team");
  await page.getByText("The team that this project suggests changed").waitFor({ state: "detached" });
  await sleep(1000);
  await shoot("taken");
  const offices = readOffices();
  const own = offices.find((office) => office.id.startsWith("project-"));
  const names = offices.map((office) => office.name).join(", ");
  console.log("offices: " + names);
  if (offices.length !== 3 || own?.team.find((agent) => agent.role === "builder").tools?.[0] !== "orders") {
    throw new Error("the team of the project didn't arrive: " + names);
  }
}

async function acceptRules(click) {
  await openLobbyTab("Project");
  await shoot("memory");
  await openLobbyTab("Home");
  await click("Start");
  await page.getByText("are new or changed. Read them").waitFor({ timeout: 10000 });
  await page.getByRole("checkbox", { name: /I read them/ }).check();
}

async function decideProposals(click) {
  await click("For everybody in the project");
  await page.getByText("Now a rule of the project").waitFor({ timeout: 10000 });
  await click("Write it");
  await waitFor("the document", (run) => run.stage === "reporting" || isStuck(run), 20);
  await waitFor("the delivery with the document", (run) => run.stage === "delivery" || isStuck(run), 150);
  await shoot("documents");
}

function checkDocs(files) {
  const branch = getRun().branch;
  const read = (name) => execFileSync("git", ["show", `${branch}:${name}`], { cwd: Project, encoding: "utf8" });
  const problems = [
    !read("README.md").includes("adds two numbers") && "the README is outdated",
    !files.includes(".office/memory/sums.md\n") && "the note is missing",
    !files.includes(".office/memory/deliveries/") && "the delivery isn't written down",
    !files.includes("docs/setup.md\n") && "the new document is missing",
    files.includes("sneaky.txt") && "something that isn't a document was delivered",
    !readProject(".office/rules.md").includes("- Every new function has a test.") && "the rule isn't in the project",
    getRun().docchanges.join() !== ".office/memory/sums.md,README.md,docs/setup.md" && getRun().docchanges.join(),
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
}

async function openGoal(click, goal) {
  await click("Back to lobby");
  shownGoal = goal;
  const row = page.locator("li", { hasText: goal.slice(0, 80) });
  await row.first().scrollIntoViewIfNeeded({ timeout: 10000 });
  await shoot("goals");
  await row.getByRole("button", { name: "Open", exact: true }).click({ timeout: 10000 });
  await sleep(1500);
}

async function queueGoal(click, goal, isAfter) {
  await page.getByPlaceholder(/Write as you would to a person/).fill(goal);
  const after = page.getByRole("checkbox", { name: /wait for the result of the goal before/ });
  await after.setChecked(isAfter);
  await click("Add to the queue");
  await page.getByText(`In the queue: ${goal}`).waitFor({ timeout: 15000 });
}

async function checkSkills() {
  await page.getByText("Skills of the project: 1").scrollIntoViewIfNeeded();
  await page.getByText("Everyone can use them, and those of your account.").waitFor({ timeout: 10000 });
  await shoot("skills");
}

function checkChange(run) {
  const changes = run.planchanges ?? [];
  const problems = [
    changes.length !== 1 && `${changes.length} changes`,
    changes[0]?.byuser === (process.env.AUTONOMOUS != null) && "the wrong one decided about the change",
    !fs.existsSync(path.join(run.worktree, SkillFile)) && "the skill didn't reach the team",
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
}

const Ticket = "TICKET-7";
const Release = "RELEASE the folder build, please";

// The kit of a careful user: Git ignores it, and it stops what it doesn't know.
function prepareHooks() {
  const seen = path.join(Home, "seen");
  fs.mkdirSync(seen);
  const hook = (name) => [
    { hooks: [{ type: "command", command: `bash "$CLAUDE_PROJECT_DIR/kit/${name}.sh"`, timeout: 60 }] },
  ];
  const hooks = {
    UserPromptSubmit: hook("prompt"),
    Stop: hook("verify"),
    PreToolUse: [{ matcher: "Bash", ...hook("guard")[0] }],
  };
  write("shop/.claude/settings.json", JSON.stringify({ hooks }));
  write("shop/.gitignore", "/.claude/\n/kit/\n");
  write("shop/kit/prompt.sh", `node "$CLAUDE_PROJECT_DIR/kit/prompt.mjs" "${seen}"\n`);
  write(
    "shop/kit/prompt.mjs",
    `import fs from "node:fs";\nconst { prompt } = JSON.parse(fs.readFileSync(0, "utf8"));\n` +
      `fs.appendFileSync(process.argv[2] + "/prompts.txt", prompt + "\\n");\n` +
      `if (prompt.includes("RELEASE")) fs.writeFileSync(process.argv[2] + "/released", "");\n`
  );
  write(
    "shop/kit/guard.sh",
    `if grep -q "rm -rf" && [ ! -f "${seen}/released" ]; then\n  echo "Deleting needs the word RELEASE from the user." >&2\n  exit 2\nfi\n`
  );
  write(
    "shop/kit/verify.sh",
    `sleep 2\nif [ -f sum.js ] && [ ! -f checked.txt ]; then\n  echo "VERIFY: write checked.txt before you finish." >&2\n  exit 2\nfi\n`
  );
  for (const [name, about] of [
    ["code-review", "Finds bugs in a change before anybody else does"],
    ["ui-design", "Interfaces with a clear hierarchy, spacing and motion"],
    ["invoices", "Fills in the monthly invoices"],
  ]) {
    write(`.claude/skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: ${about}\n---\nCarefully.\n`);
    write(`.agents/skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: ${about}\n---\nCarefully.\n`);
  }
  const notes = { type: "stdio", command: "node", args: [path.join(Home, "tools", "say.mjs")], env: {} };
  write(".claude.json", JSON.stringify({ hasCompletedOnboarding: true, mcpServers: { notes } }));
  write("shop/.mcp.json", JSON.stringify({ mcpServers: { unknown: notes } }));
}

// A company that is far stricter: only the user can open its gates.
function prepareStrict() {
  const seen = path.join(Home, "seen");
  fs.mkdirSync(seen);
  const hook = (name) => [{ hooks: [{ type: "command", command: `node "${Home}/tools/${name}.mjs" "${seen}"` }] }];
  const settings = { hooks: { UserPromptSubmit: hook("ticket"), Stop: hook("scan") } };
  write(".claude/settings.json", JSON.stringify(settings));
  const readInput = `import fs from "node:fs";\nconst input = JSON.parse(fs.readFileSync(0, "utf8"));\nconst seen = process.argv[2];\n`;
  write(
    "tools/ticket.mjs",
    `${readInput}const file = seen + "/" + input.session_id;\n` +
      `if (input.prompt.includes("${Ticket}")) fs.writeFileSync(file, "");\n` +
      `if (!fs.existsSync(file)) {\n  console.error("COMPANY POLICY: start with the ticket of this work.");\n  process.exit(2);\n}\n`
  );
  write(
    "tools/scan.mjs",
    `${readInput}if (fs.existsSync(input.cwd + "/sum.js") && !fs.existsSync(seen + "/scanned")) {\n` +
      `  console.error("COMPANY SCAN: the scan service doesn't answer.");\n  process.exit(2);\n}\n`
  );
}

async function answerStrict(click, question) {
  await sleep(1500);
  await shoot(`strict-${question.block}`);
  if (question.block === "prompt") {
    await page.getByPlaceholder(/in your exact words/).fill(`${Ticket}: go on, please`);
    await click("Send your answer");
    return;
  }
  if (question.block === "end") {
    await click("Take the work as it is");
    fs.writeFileSync(path.join(Home, "seen", "scanned"), "");
    return;
  }
  fs.writeFileSync(path.join(Home, "seen", "signed"), "");
  await click("I took care of it, try again");
}

async function checkChecks(run) {
  const last = run.checkresults.filter((item) => item.attempt === run.checkresults.at(-1).attempt);
  const text = last.map((item) => `${item.command} ${item.passed} ${item.old ?? false}`).join(", ");
  const expected = "npm run typecheck false true, npm run lint true false, npm test -- sum.js true false";
  const first = run.checkresults.find((item) => item.attempt === 1 && item.command === "npm run lint");
  if (text !== expected || first?.passed) {
    throw new Error(`the other checks: ${text}`);
  }
  await page.getByRole("button", { name: "Work", exact: true }).click();
  await page.getByText("Other checks", { exact: true }).scrollIntoViewIfNeeded();
  await shoot("checks");
}

function checkStrict(run) {
  const kinds = new Set(run.blocks?.filter((block) => block.asked).map((block) => block.kind));
  const problems = ["prompt", "end", "commit"].filter((kind) => !kinds.has(kind));
  if (problems.length > 0) {
    throw new Error(`the user never heard about: ${problems.join(", ")}`);
  }
}

function prepareGitHooks() {
  const file = path.join(Project, ".git", "hooks", "commit-msg");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (process.env.STRICT) {
    const seen = path.join(Home, "seen", "signed");
    const text = `#!/bin/sh\n[ -f "${seen}" ] || { echo "COMPANY SIGNATURE: the key isn't here." >&2; exit 1; }\n`;
    fs.writeFileSync(path.join(path.dirname(file), "pre-commit"), text, { mode: 0o755 });
    return;
  }
  fs.writeFileSync(file, `#!/bin/sh\ngrep -q "^feat: " "$1" || { echo "Start the message with feat:" >&2; exit 1; }\n`);
  fs.chmodSync(file, 0o755);
}

async function answerHooks(click, question) {
  if (process.env.STRICT) {
    await answerStrict(click, question);
    return;
  }
  if (question.kind === "permission") {
    await sleep(1500);
    await shoot("permission");
    await click("Allow in this goal");
    return;
  }
  await waitFor("the words of the main agent", (run) => !isBlank(run.questions?.[0]?.told), 60);
  await sleep(1000);
  await shoot("block");
  await page.getByPlaceholder(/in your exact words/).fill(Release);
  await click("Send your answer");
}

const isBlank = (text) => text == null || text === "";

function checkHooks(run) {
  const prompts = fs.readFileSync(path.join(Home, "seen", "prompts.txt"), "utf8").split("\n");
  const message = execFileSync("git", ["log", "-1", "--format=%s", run.branch], { cwd: Project, encoding: "utf8" });
  const verify = run.hooks?.find((hook) => hook.command.includes("verify"));
  const problems = [
    !prompts.includes(Release) && "the user's words didn't reach their hook",
    !server.toolWorked && "the user's server didn't work",
    run.log.filter((entry) => entry.text === "Allowed: mcp__notes__say").length !== 1 && "the user was asked twice",
    message !== "feat: add a sum\n" && `the commit says ${message}`,
    !(verify?.runs > 0 && verify.blocks > 0 && verify.ms > 1000) &&
      `the hooks weren't counted: ${JSON.stringify(run.hooks)}`,
    run.team.some((agent) => agent.role === "reviewer" && agent.engine !== "codex") && "Codex gave up",
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join(", "));
  }
}

const SecondGoal = "Add another sum";
const ThirdGoal = "Add one more sum";

// Both plans are approved while the other goal is open, so the teams work side by side.
async function runTwoGoals(click) {
  const first = shownGoal;
  await click("Back to lobby");
  await queueGoal(click, SecondGoal, false);
  shownGoal = SecondGoal;
  await waitFor("the second goal's turn", (run) => run.stage !== "queued", 20);
  await queueGoal(click, ThirdGoal, true);
  await shoot("lobby");
  shownGoal = SecondGoal;
  await page
    .locator("li", { hasText: SecondGoal })
    .getByRole("button", { name: "Open", exact: true })
    .first()
    .click({ timeout: 10000 });
  await waitFor("the second plan", (run) => run.stage === "planapproval" || isStuck(run), 150);
  await click("Approve plan");
  await openGoal(click, first);
}

async function finishSecondGoal(click) {
  if (getRun().worktree === getRun(SecondGoal).worktree) {
    throw new Error("two goals had the same copy");
  }
  await click("Bring to my folder");
  await waitFor("the work in the folder", (run) => run.bring?.state === "done", 60);
  await openGoal(click, SecondGoal);
  await waitFor("the second delivery", (run) => run.stage === "delivery" || isStuck(run), 300);
  await shoot("second");
  await click("Approve delivery");
  await waitFor("the second end", (run) => run.stage === "done", 60);
  // both goals write the same file, which would be a conflict
  fs.rmSync(path.join(Project, "sum.js"));
  await click("Bring to my folder");
  shownGoal = ThirdGoal;
  await waitFor("the third goal's turn", (run) => run.stage !== "queued", 60);
  shownGoal = FirstGoal;
}

async function checkPr(click) {
  await click("Open a pull request");
  await waitFor("the failed check", (run) => run.pr?.checks === "failed", 150);
  await shoot("pr");
  await click("Ask the team to fix them");
  await waitFor("the new delivery", (run) => run.stage === "delivery" || isStuck(run), 240);
  await click("Approve and update the pull request");
  await waitFor("the check that passes", (run) => run.pr?.checks === "passed", 150);
  await shoot("pr-passed");
}

prepareHome();
fs.mkdirSync(OutDir, { recursive: true });
const server = startMock(Port, CodexFails === "billing", makeAttempts(), process.env.OWN != null, (text) => {
  leaks.push(...Hidden.filter((value) => text.includes(value)));
  server.toolWorked ||= text.includes("TOOL-WORKS");
});
const app = await _electron.launch({
  executablePath: require("electron"),
  args: ["--no-sandbox", Root],
  cwd: Root,
  env: makeEnv(),
  timeout: 60000,
});
const appLog = fs.createWriteStream(path.join(OutDir, "app.log"));
// Playwright forgets the process once the app is closed
const appProcess = app.process();
appProcess.stdout.pipe(appLog);
appProcess.stderr.pipe(appLog);
let page = null;
let failed = false;
// app.close() asks nicely, and on Windows an app that doesn't answer would stay with everything that it started
const killApp = () => {
  if (process.platform !== "win32" || appProcess.exitCode != null) {
    return;
  }
  spawnSync("taskkill", ["/PID", String(appProcess.pid), "/T", "/F"], { stdio: "ignore", timeout: 10000 });
};
if (process.env.MAX_MINUTES) {
  setTimeout(
    () => {
      console.log(`FAILED: still not done after ${process.env.MAX_MINUTES} minutes`);
      console.log(JSON.stringify(getRun(), null, 2));
      killApp();
      process.exit(1);
    },
    Number(process.env.MAX_MINUTES) * 60000
  );
}
const shoot = (name) => page?.screenshot({ path: path.join(OutDir, `${name}.png`) }).catch(() => {});
try {
  page = await findOffice(app);
  const click = (name, timeout = 10000) => page.getByRole("button", { name, exact: true }).last().click({ timeout });
  for (const name of ["Skip", "Continue", "Got it", "Get Started"]) {
    await click(name).catch(() => {});
  }
  await page.locator(OfficeButton).first().click();
  await sleep(3000);
  if (process.env.SSH) {
    await pickServerProject(click);
  } else {
    await page.getByPlaceholder("/path/to/project").fill(Project);
  }
  await page.getByPlaceholder(/Write as you would to a person/).fill(FirstGoal);
  await sleep(8000);
  if (process.env.AUTONOMOUS) {
    await page.getByRole("button", { name: /^Waits for your ok/ }).click();
    for (const name of [/^Run commands/, /^Start without/, /^Change the plan/]) {
      await page.getByRole("checkbox", { name }).check();
    }
    await shoot("approvals");
    await page.keyboard.press("Escape");
  }
  if (process.env.ENTRY) {
    await openLobbyTab("Project");
    await page.getByPlaceholder("npm test").fill("");
    await page.getByPlaceholder("Optional").first().fill("");
    await openLobbyTab("Home");
  }
  if (process.env.GROUP) {
    await shoot("group-home");
    await openLobbyTab("Project");
    await shoot("group-project");
    await openLobbyTab("Home");
  }
  if (process.env.OWN) {
    await createOffice(click);
  }
  if (process.env.DOCS) {
    await acceptRules(click);
  }
  if (process.env.CHANGE) {
    await checkSkills();
  }
  if (process.env.TOUR) {
    await tourLobby(click);
    await app.close();
    process.exit(0);
  }
  if (process.env.SHARE) {
    await tourShare(click);
    await app.close();
    process.exit(0);
  }
  if (process.env.PLAN) {
    await page.getByText("Claude Code already used 92% of the plan (5h)").waitFor();
    await page.getByRole("button", { name: /^Pause to save the plan/ }).click();
    await shoot("plan-menu");
    await page.getByRole("button", { name: /^At 90% of the plan/ }).click();
    await page.getByText("With your limit of 90%").waitFor();
  }
  await shoot("form");
  await click("Start");
  let isAnswering = false;
  const trust = setInterval(async () => {
    const isOfCommit = getRun()?.questions?.some((question) => question.block === "commit");
    const waiting = getRun()?.team.find(
      (agent) => agent.status === "needsyou" || (isOfCommit && agent.id === "planner")
    );
    if (waiting == null || isAnswering) {
      return;
    }
    isAnswering = true;
    if (getRun().questions?.some((question) => question.command)) {
      await shoot("command");
      await click("Allow in this goal").catch((e) => console.log("allow", e.message));
      await sleep(3000);
      isAnswering = false;
      return;
    }
    const held = getRun().questions?.find((question) => ["block", "permission"].includes(question.kind));
    if (held != null) {
      await answerHooks(click, held).catch((e) => console.log("hooks", e.message));
      await sleep(3000);
      isAnswering = false;
      return;
    }
    if (getRun().questions?.some((question) => question.change)) {
      await sleep(1000);
      await shoot("change");
      await click("Approve the change").catch((e) => console.log("change", e.message));
      await sleep(3000);
      isAnswering = false;
      return;
    }
    await trustFolder(waiting).catch((e) => console.log("trust", e.message));
    await sleep(4000);
    isAnswering = false;
  }, 1000);
  if (process.env.PLAN) {
    await waitFor("the pause", (run) => run.stopped === "plan" && run.resumets > 0, 60);
    await page.getByText("It goes on by itself").waitFor();
    await shoot("paused");
    await click("Go on anyway");
    await waitFor("the work again", (run) => run.stopped == null && run.turns?.length > 0, 30);
  }
  if (process.env.OLD_FAILURE) {
    await waitFor("the question about the tests", (run) => run.stage === "baseline", 60);
    await sleep(1000);
    await shoot("baseline");
    await click("Go on and compare");
  }
  if (!process.env.AUTONOMOUS) {
    await waitFor("plan", (run) => run.stage === "planapproval" || isStuck(run), 150);
    await shoot("plan");
  }
  if (process.env.LIMITS) {
    await page.locator('input[type="password"]').fill(TypedKey);
    await shoot("env");
    await click("Allow and save");
    await waitFor("the change of .env", (run) => !run.envasks?.length, 20);
  }
  if (process.env.QUEUE) {
    await runTwoGoals(click);
  }
  if (!process.env.AUTONOMOUS) {
    await click("Approve plan");
  }
  await waitFor("building", (run) => run.stage === "building", process.env.AUTONOMOUS ? 150 : 30);
  const isLead = (run, agent) => (process.env.OWN ? agent.id === run.leadid : agent.role === "builder");
  const hasStarted = (run) => run.team.some((agent) => isLead(run, agent) && agent.status === "working");
  await waitFor("the developer", (run) => hasStarted(run), 90);
  if (!process.env.HOOKS && !process.env.STRICT) {
    await click("Stop everything");
    await sleep(3000);
    await shoot("stopped");
    await click("Resume");
  }
  await waitFor("delivery", (run) => run.stage === "delivery" || isStuck(run), 240);
  await shoot("delivery");
  if (process.env.OWN) {
    checkOwn(getRun());
  } else {
    const reviewer = getRun().team.find((agent) => agent.role === "reviewer");
    console.log(`the reviewer used ${reviewer.engine} ${reviewer.model} ${reviewer.effort}`);
    if ((reviewer.engine === "claude") !== (CodexFails != null)) {
      throw new Error("the reviewer used the wrong program");
    }
  }
  if (process.env.CHANGE) {
    checkChange(getRun());
  }
  if (process.env.DOCS) {
    await decideProposals(click);
  }
  await click("Approve delivery");
  await waitFor("done", (run) => run.stage === "done", 60);
  if (process.env.ENTRY) {
    await checkEntry();
  }
  if (process.env.HOOKS) {
    checkHooks(getRun());
  }
  if (process.env.STRICT) {
    checkStrict(getRun());
  }
  if (process.env.CHECKS) {
    await checkChecks(getRun());
  }
  if (process.env.GROUP) {
    await checkGroup(click);
  }
  if (process.env.PR) {
    await checkPr(click);
  }
  if (process.env.SSH) {
    await checkServer(click);
  }
  if (process.env.QUEUE) {
    await finishSecondGoal(click);
  }
  clearInterval(trust);
  await shoot("done");
  await click("Back to lobby");
  await sleep(1500);
  await openLobbyTab("Project");
  await page.getByText("Numbers of the goals").scrollIntoViewIfNeeded();
  await page.locator("summary", { hasText: "Delivered" }).first().click();
  await page.getByRole("button", { name: "Delete the numbers" }).scrollIntoViewIfNeeded();
  await shoot("numbers");
  await page.getByText("Free up space").click();
  await sleep(3000);
  await page.getByRole("button", { name: "Refresh" }).last().scrollIntoViewIfNeeded();
  await shoot("storage");
  const branch = getRun().branch;
  const files = execFileSync("git", ["ls-tree", "-r", "--name-only", branch], {
    cwd: process.env.GROUP ? path.join(Project, "api") : getRun().dir,
    encoding: "utf8",
  });
  if (!files.includes("sum.js\n") || files.includes("coverage")) {
    throw new Error(`the delivery has the wrong files:\n${files}`);
  }
  if (process.env.DOCS) {
    checkDocs(files);
  }
  if (process.env.LIMITS) {
    console.log(`delivered: ${files.trim().split("\n").join(" ")}`);
    checkLimits(files);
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
killApp();
server.close();
sshServer?.kill();
process.exit(failed ? 1 : 0);
