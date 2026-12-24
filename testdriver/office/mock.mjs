// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Stands in for the models of Claude Code and Codex, so a whole goal can run without an account and without cost.

import http from "node:http";

const AnswerDelayMs = 500;
let numReviews = 0;

function decide(last, dir) {
    if (/get_task tool|stopped without/.test(last)) {
        return { tool: "get_task", input: {} };
    }
    if (/Then call suggest_team/.test(last)) {
        return { tool: "suggest_team", input: { agents: [], reason: "The essential team is enough." } };
    }
    if (/Write the final report for the user with submit_report/.test(last)) {
        const input = { summary: "sum.js adds two numbers.", done: ["Created sum.js"], try: ["Run node -e"] };
        return { tool: "submit_report", input };
    }
    if (/Study the project and call submit_plan/.test(last)) {
        const input = { summary: "Add sum.js.", tasks: ["Create sum.js"], criteria: ["sum(2, 2) returns 4"] };
        return { tool: "submit_plan", input };
    }
    if (/Do the work, then call submit_work/.test(last)) {
        const input = { file_path: `${dir}/sum.js`, content: `// ${numReviews}\nexports.sum = (a, b) => a + b;\n` };
        return { tool: "Write", input };
    }
    if (/sum\.js/.test(last) && /created|updated|written/i.test(last)) {
        return { tool: "submit_work", input: { summary: "Added sum.js." } };
    }
    if (/Review the change, then call submit_review/.test(last)) {
        numReviews++;
        const approved = numReviews > 1;
        const issues = approved ? [] : ["sum.js: say what it does"];
        const checks = [{ criterion: 1, result: "met", evidence: "node -e printed 4." }];
        const summary = approved ? "All good." : "Almost.";
        return { tool: "submit_review", input: { approved, summary, checks, issues } };
    }
    return { text: "ok" };
}

function answerClaude(body, id, send) {
    const content = body.messages.filter((item) => item.role === "user").at(-1)?.content ?? "";
    const results = Array.isArray(content) ? content.filter((item) => item.type === "tool_result") : [];
    const last = JSON.stringify(results.at(-1)?.content ?? content);
    const dir = JSON.stringify([body.system, body.messages]).match(/working directory: (.+?)(?:(?<!\\)\\n|")/i)?.[1];
    const isAgent = body.tools?.some((item) => item.name === "mcp__office__get_task");
    const step = isAgent ? decide(last, dir && JSON.parse(`"${dir}"`)) : { text: "ok" };
    console.log("claude", last.slice(0, 160), "=>", JSON.stringify(step).slice(0, 160));
    const name = /^[A-Z]/.test(step.tool) ? step.tool : `mcp__office__${step.tool}`;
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
    const step = decide(last, "");
    console.log("codex", last.slice(0, 160), "=>", JSON.stringify(step).slice(0, 160));
    const isGrouped = body.tools?.some((item) => item.type === "namespace" && item.name === "mcp__office");
    const call = isGrouped ? { name: step.tool, namespace: "mcp__office" } : { name: `mcp__office__${step.tool}` };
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

export function startMock(port, isCodexUnpaid) {
    let count = 0;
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
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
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
