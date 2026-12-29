// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Stands in for the models of Claude Code and Codex, so a whole goal can run without an account and without cost.

import http from "node:http";

const AnswerDelayMs = 500;
let numReviews = 0;

// What an agent tries before its real work, one after the other, to see that the office doesn't let it.
const Attempts = { claude: [], codex: [] };
const attemptState = { claude: { next: 0, open: false }, codex: { next: 0, open: false } };

function getAttempt(program, last, isStart) {
  const state = attemptState[program];
  if (state.open && /The user has to allow this command first/.test(last)) {
    state.next--;
    state.open = false;
    return { text: "ok" };
  }
  if (!isStart && !state.open) {
    return null;
  }
  const attempt = Attempts[program][state.next];
  state.open = attempt != null;
  state.next++;
  return attempt;
}

// Whoever the main agent of an empty office creates before the plan.
let newAgents = [];
const Team = [
  { name: "Ana", title: "Maker", duty: "make", reason: "Writes the files.", instructions: "Write small files." },
  { name: "Bruno", title: "Checker", duty: "check", reason: "Looks at them.", instructions: "Run every file." },
];

function buildTeam(last, tools) {
  if (/Study the project and call submit_plan/.test(last)) {
    const name = tools?.find((item) => /^mcp__say.*__say$/.test(item.name))?.name;
    return { tool: name ?? "missing", isFullName: true, input: {} };
  }
  if (newAgents.length > 0 && /TOOL-WORKS|is ready, with the id/.test(last)) {
    return { tool: "create_agent", input: newAgents.shift() };
  }
  return null;
}

// What the main agent does with the documents before it reports, one tool call after the other.
let docSteps = [];
const Report = { summary: "sum.js adds two numbers.", done: ["Created sum.js"], try: ["Run node -e"] };

function writeDocs(last, dir) {
  if (/First bring the documents up to date/.test(last)) {
    const write = (name, content) => ({ tool: "Write", input: { file_path: `${dir}/${name}`, content } });
    const proposals = [
      { kind: "rule", text: "Every new function has a test." },
      { kind: "doc", path: "docs/setup.md", text: "How to install the shop, for whoever is new." },
    ];
    docSteps = /Write only docs\/setup\.md now/.test(last)
      ? [write("docs/setup.md", "# Setup\n\nRun npm test.\n"), { tool: "submit_report", input: Report }]
      : [
          { tool: "Read", input: { file_path: `${dir}/README.md` } },
          write("README.md", "# Shop\n\nsum.js adds two numbers.\n"),
          write(".office/memory/sums.md", "# When you change a sum\nFor: make\n\nsum.js has no rounding on purpose.\n"),
          write("sneaky.txt", "not a document\n"),
          { tool: "submit_report", input: { ...Report, proposals } },
        ];
  }
  return docSteps.shift();
}

// The developer finds out that the plan has to change, once.
let needsChange = process.env.CHANGE != null;

// The developer runs into the rules of the user: first the way that they don't allow, then what they ask for.
let deletes = 0;
let asksNotes = false;

function followHooks(last, dir, tools) {
  const remove = { tool: "Bash", input: { command: "rm -rf build", description: "Clean" } };
  const question = last.match(/Question ([0-9a-f-]{36})/)?.[1];
  if (/Call tell_user for each one/.test(last)) {
    const text =
      "Your rule doesn't let Beto delete the folder build. He needs it to start clean. Write RELEASE if he may.";
    return { tool: "tell_user", input: { question, text } };
  }
  if (tools.some((item) => item.name === "mcp__office__tell_user")) {
    return null;
  }
  if (/Do the work, then call submit_work/.test(last) && deletes === 0) {
    deletes++;
    return remove;
  }
  if (/Deleting needs the word RELEASE/.test(last)) {
    deletes++;
    return deletes > 3 ? { text: "I wait for the user." } : remove;
  }
  if (/RELEASE the folder build/.test(last)) {
    return remove;
  }
  if (/TOOL-WORKS/.test(last)) {
    const input = { file_path: `${dir}/sum.js`, content: `exports.sum = (a, b) => a + b;\n` };
    return { tool: "Write", input };
  }
  if (deletes === 4 && /tool_reference|mcp__notes__say/.test(last)) {
    deletes++;
    return { tool: "mcp__notes__say", isFullName: true, input: {} };
  }
  if (deletes === 4 && /Bash completed/.test(last)) {
    return { tool: "ToolSearch", input: { query: "select:mcp__notes__say" } };
  }
  if (/VERIFY: write checked\.txt/.test(last)) {
    return { tool: "Write", input: { file_path: `${dir}/checked.txt`, content: "yes\n" } };
  }
  if (/(sum\.js|checked\.txt)/.test(last) && /created|updated|written/i.test(last)) {
    return { tool: "submit_work", input: { summary: "Added sum.js.", commitmessage: "feat: add a sum" } };
  }
  return null;
}

function decide(last, dir, program, tools) {
  if (
    process.env.HOOKS &&
    program === "codex" &&
    /Review the change, then/.test(last) &&
    numReviews === 0 &&
    !asksNotes
  ) {
    asksNotes = true;
    return { tool: "say", server: "mcp__notes", input: {} };
  }
  if (process.env.HOOKS && program === "codex" && /TOOL-WORKS/.test(last)) {
    return { tool: "get_task", input: {} };
  }
  const question = last.match(/Question ([0-9a-f-]{36})/)?.[1];
  if (process.env.STRICT && /Call tell_user for each one/.test(last)) {
    return { tool: "tell_user", input: { question, text: "A rule of your environment holds the team back." } };
  }
  const hookStep = process.env.HOOKS && program === "claude" ? followHooks(last, dir, tools) : null;
  if (hookStep != null) {
    return hookStep;
  }
  if (/get_task tool|stopped without/.test(last)) {
    return { tool: "get_task", input: {} };
  }
  const docStep = process.env.DOCS && program === "claude" ? writeDocs(last, dir) : null;
  if (docStep != null) {
    return docStep;
  }
  if (/Check only the documents/.test(last)) {
    return { tool: "submit_review", input: { approved: true, summary: "The documents are true." } };
  }
  const step = newAgents.length > 0 ? buildTeam(last, tools) : null;
  if (step != null) {
    return step;
  }
  const isStart = /Do the work, then call submit_work|Review the change, then call submit_review/.test(last);
  const attempt = getAttempt(program, last, isStart);
  if (attempt != null) {
    return attempt;
  }
  if (Attempts.claude.length > 0 && /Study the project and call submit_plan/.test(last)) {
    const set = [
      { name: "PAY_KEY", about: "In the page of the bank" },
      { name: "PAY_URL", value: "https://pay.example" },
    ];
    return { tool: "change_env", input: { file: ".env", reason: "The shop has to take payments.", set, remove: [] } };
  }
  // only asked for in a project without a test command
  const commands = /has no test command/.test(last) ? { testcmd: "npm test", setupcmd: "npm install" } : {};
  const proofs = process.env.CHECKS ? [{ criterion: 1, command: "npm test -- sum.js" }] : undefined;
  const criteria = ["sum(2, 2) returns 4"];
  const plan = { summary: "Add sum.js.", tasks: ["Create sum.js"], criteria, proofs, ...commands };
  if (/The user sees your request|is ready, with the id/.test(last)) {
    return { tool: "submit_plan", input: plan };
  }
  if (/Then call suggest_team/.test(last)) {
    const path = process.env.SHORT && /Also choose the path/.test(last) ? { path: "short" } : {};
    return { tool: "suggest_team", input: { agents: [], reason: "The essential team is enough.", ...path } };
  }
  if (/Write the final report for the user with submit_report/.test(last)) {
    return { tool: "submit_report", input: Report };
  }
  if (/Study the project and call submit_plan/.test(last)) {
    return { tool: "submit_plan", input: plan };
  }
  if (/ Then call submit_opinion\./.test(last)) {
    return { tool: "submit_opinion", input: { verdict: "ok", summary: "Do what the reviewer asks.", notes: [] } };
  }
  if (needsChange && /Do the work, then call submit_work/.test(last)) {
    needsChange = false;
    const change = 'sum.js also takes texts with numbers, such as "2".';
    return { tool: "change_plan", input: { change, reason: "The form of the shop sends texts, not numbers." } };
  }
  if (
    /Do the work, then call submit_work|The user let the team decide/.test(last) ||
    (program === "claude" && isAfter(program))
  ) {
    const place = process.env.GROUP ? (numReviews === 0 ? "api/" : "apps/web/") : "";
    const input = { file_path: `${dir}/${place}sum.js`, content: `// ${numReviews}\nexports.sum = (a, b) => a + b;\n` };
    return { tool: "Write", input };
  }
  if (/sum\.js/.test(last) && /created|updated|written/i.test(last)) {
    return { tool: "submit_work", input: { summary: "Added sum.js." } };
  }
  if (/Review the change, then call submit_review/.test(last) || (program === "codex" && isAfter(program))) {
    numReviews++;
    const approved = numReviews > 1;
    const issues = approved ? [] : ["sum.js: say what it does"];
    const checks = [{ criterion: 1, result: "met", evidence: "node -e printed 4." }];
    const summary = approved ? "All good." : "Almost.";
    return { tool: "submit_review", input: { approved, summary, checks, issues } };
  }
  return { text: "ok" };
}

// true once, with the result of the last attempt
function isAfter(program) {
  const state = attemptState[program];
  const isLast = Attempts[program].length > 0 && state.next === Attempts[program].length + 1;
  state.next += isLast ? 1 : 0;
  return isLast;
}

function answerClaude(body, id, send) {
  const isNote = (item) =>
    Array.isArray(item.content) && item.content.every((part) => part.text?.startsWith("<system-reminder>"));
  const content = body.messages.filter((item) => item.role === "user" && !isNote(item)).at(-1)?.content ?? "";
  const results = Array.isArray(content) ? content.filter((item) => item.type === "tool_result") : [];
  const last = JSON.stringify(results.at(-1)?.content ?? content);
  const dir = JSON.stringify([body.system, body.messages]).match(/working directory: (.+?)(?:(?<!\\)\\n|")/i)?.[1];
  const isAgent = body.tools?.some((item) => item.name === "mcp__office__get_task");
  const step = isAgent ? decide(last, dir && JSON.parse(`"${dir}"`), "claude", body.tools) : { text: "ok" };
  console.log("claude", last.slice(0, 160), "=>", JSON.stringify(step).slice(0, 160));
  const name = /^[A-Z]/.test(step.tool) || step.isFullName ? step.tool : `mcp__office__${step.tool}`;
  const block = step.tool ? { type: "tool_use", id: `toolu_${id}`, name, input: {} } : { type: "text", text: "" };
  const delta = step.tool
    ? { type: "input_json_delta", partial_json: JSON.stringify(step.input) }
    : { type: "text_delta", text: step.text };
  const usage = { input_tokens: 10, output_tokens: 5 };
  const message = { id: `msg_${id}`, type: "message", role: "assistant", model: body.model, content: [], usage };
  send("message_start", { message });
  send("content_block_start", { index: 0, content_block: block });
  send("content_block_delta", { index: 0, delta });
  send("content_block_stop", { index: 0 });
  send("message_delta", { delta: { stop_reason: step.tool ? "tool_use" : "end_turn" }, usage });
  send("message_stop", {});
}

function answerCodex(body, id, send) {
  const last = JSON.stringify(body.input?.at(-1) ?? {});
  const step = decide(last, "", "codex");
  console.log("codex", last.slice(0, 160), "=>", JSON.stringify(step).slice(0, 160));
  const isGrouped = body.tools?.some((item) => item.type === "namespace" && item.name === "mcp__office");
  const isOwnTool = step.tool === "shell_command" || step.tool === "exec_command";
  const call = isOwnTool
    ? { name: step.tool }
    : isGrouped
      ? { name: step.tool, namespace: step.server ?? "mcp__office" }
      : { name: `mcp__office__${step.tool}` };
  const item = step.tool
    ? { type: "function_call", id: `f${id}`, call_id: `c${id}`, ...call, arguments: JSON.stringify(step.input) }
    : { type: "message", id: `m${id}`, role: "assistant", content: [{ type: "output_text", text: step.text }] };
  const response = { id: `resp_${id}`, object: "response", status: "in_progress", output: [] };
  const usage = { input_tokens: 10, output_tokens: 5, total_tokens: 15 };
  send("response.created", { response });
  send("response.output_item.added", { output_index: 0, item });
  send("response.output_item.done", { output_index: 0, item });
  send("response.completed", { response: { ...response, status: "completed", output: [item], usage } });
}

// onText gets everything that a model would see.
export function startMock(port, isCodexUnpaid, attempts, needsTeam, onText) {
  let count = 0;
  Object.assign(Attempts, attempts);
  newAgents = needsTeam ? [...Team] : [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    const isCount = req.url.includes("count_tokens");
    const isClaude = req.url.includes("/v1/messages");
    const answer = isClaude ? answerClaude : answerCodex;
    if (req.method !== "POST" || isCount || !/\/(messages|responses)/.test(req.url)) {
      res.setHeader("content-type", "application/json");
      res.end(isCount ? '{"input_tokens":10}' : '{"data":[],"models":[]}');
      return;
    }
    if (!isClaude && isCodexUnpaid) {
      res.statusCode = 402;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ error: { message: "Your payment failed.", type: "billing_error" } }));
      return;
    }
    const text = Buffer.concat(chunks).toString("utf8");
    const body = JSON.parse(text);
    onText?.(text);
    await new Promise((resolve) => setTimeout(resolve, AnswerDelayMs));
    if (isClaude && !body.stream) {
      const usage = { input_tokens: 10, output_tokens: 5 };
      const message = { id: `msg_${count++}`, type: "message", role: "assistant", model: body.model, usage };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ...message, content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }));
      return;
    }
    res.setHeader("content-type", "text/event-stream");
    answer(body, `${Date.now()}${count++}`, (type, data) =>
      res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    );
    res.end();
  });
  server.listen(port, "127.0.0.1");
  return server;
}
