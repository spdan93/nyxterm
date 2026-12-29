// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Tells the NyxTerm office what this OpenCode is doing. The office writes a copy of this file for each agent, with
// the Office constant above it.

import { execFile } from "node:child_process";
import { appendFileSync } from "node:fs";
import { join } from "node:path";

const HookTimeoutMs = 10000;
const LongRetryMs = 60000;
const PermissionPollMs = 1000;

export const OfficePlugin = async ({ client }) => {
    let session = null;
    let failed = false;
    let queue = Promise.resolve();
    const counted = new Set();
    const asked = new Set();
    let serverNames = [];

    const runWsh = (args, input) =>
        new Promise((resolve) => {
            const proc = execFile(Office.wsh, ["office", ...args], { timeout: HookTimeoutMs }, (err, stdout) =>
                resolve(err == null ? stdout : "")
            );
            proc.stdin?.on("error", () => {});
            proc.stdin?.end(input == null ? "" : JSON.stringify(input));
        });
    // one at a time, because the office needs them in order
    const send = (args, input) => {
        queue = queue.then(() => runWsh(args, input));
        return queue;
    };
    const ask = async (event) => {
        try {
            return JSON.parse(await send(["hook", event])).hookSpecificOutput;
        } catch {
            return null;
        }
    };
    const blockedFiles = Object.keys(Office.permission.read ?? {}).filter(
        (name) => Office.permission.read[name] === "deny" && !name.includes("/")
    );
    const isBlockedFile = (header) =>
        blockedFiles.some((name) => /[\\/]/.test(header.at(-name.length - 2)) && header.endsWith(`${name}:`));
    const getUsageFile = () => join(Office.dir, `usage-${session}.jsonl`);
    const setSession = (id) => {
        if (id === session) {
            return;
        }
        session = id;
        appendFileSync(getUsageFile(), "");
        send(["statusline"], { session_id: id, transcript_path: getUsageFile() });
    };
    const countMessage = (info) => {
        if (info.role !== "assistant" || info.time?.completed == null || session == null || counted.has(info.id)) {
            return;
        }
        counted.add(info.id);
        const { input = 0, output = 0, reasoning = 0, cache } = info.tokens ?? {};
        const usage = {
            input: input + (cache?.write ?? 0),
            cached: cache?.read ?? 0,
            output: output + reasoning,
            cost: info.cost ?? 0,
        };
        appendFileSync(getUsageFile(), JSON.stringify(usage) + "\n");
    };
    const fail = (message) => {
        failed = true;
        send(["hook", "failed"], { error: message });
    };
    const hook = async (event, input) => {
        const output = await runWsh(["hook", event, "--plain"], input);
        return output.trim();
    };
    // the terminal shows the question too, and the first answer counts
    const askPermission = async ({ id, sessionID, permission, patterns, metadata }) => {
        asked.add(id);
        const toolInput = metadata != null && Object.keys(metadata).length > 0 ? metadata : { patterns };
        let answer = await hook("permission", { tool_name: permission, tool_input: toolInput });
        const questionId = answer;
        while (asked.has(id) && answer !== "" && !["allow", "allowall", "deny"].includes(answer)) {
            await new Promise((resolve) => setTimeout(resolve, PermissionPollMs));
            const next = await hook("permissionwait", { id: questionId });
            answer = next === "wait" ? questionId : next;
        }
        if (!asked.has(id) || answer === "") {
            return;
        }
        const response = { allow: "once", allowall: "always", deny: "reject" }[answer];
        await client.postSessionIdPermissionsPermissionId({
            path: { id: sessionID, permissionID: id },
            body: { response },
        });
    };
    const isHelper = (id) => session != null && id !== session;

    const handlers = {
        "session.created": ({ info }) => {
            if (info.parentID != null) {
                send(["hook", "helperstart"], { agent_id: info.id });
            }
        },
        "session.status": ({ sessionID, status }) => {
            if (isHelper(sessionID)) {
                return;
            }
            if (status.type === "busy") {
                failed = false;
                send(["hook", "working"]);
            } else if (status.type === "retry" && status.next - Date.now() > LongRetryMs && !failed) {
                fail(status.message);
            }
        },
        "session.idle": ({ sessionID }) => {
            if (isHelper(sessionID)) {
                send(["hook", "helperstop"], { agent_id: sessionID });
            } else if (!failed) {
                send(["hook", "stop"]);
            }
        },
        "session.error": ({ sessionID, error }) => {
            if (isHelper(sessionID)) {
                return;
            }
            if (error?.name === "MessageAbortedError") {
                failed = true;
                return;
            }
            fail(error?.data?.message ?? error?.name ?? "");
        },
        "permission.asked": (info) => {
            askPermission(info).catch(() => {});
        },
        "permission.replied": ({ requestID, permissionID }) => {
            asked.delete(requestID ?? permissionID);
            send(["hook", "permissiondone"]);
        },
        "message.updated": ({ info }) => countMessage(info),
    };

    return {
        config: async (config) => {
            config.permission = Office.permission;
            for (const [name, server] of Object.entries(config.mcp ?? {})) {
                if (Office.noServers.includes(name)) {
                    server.enabled = false;
                }
            }
            serverNames = Object.keys(config.mcp ?? {}).filter((name) => name !== "office");
        },
        "chat.message": async ({ sessionID }) => {
            // the first message is always for the agent, since subagents only start from it
            if (session == null) {
                setSession(sessionID);
            }
        },
        event: async ({ event }) => {
            handlers[event.type]?.(event.properties);
        },
        "tool.execute.before": async ({ tool }, { args }) => {
            if (tool === "bash") {
                // not in the queue, because it doesn't talk to the office
                const answer = await runWsh(["guard"], { tool_input: { command: args?.command } });
                if (answer.trim() !== "") {
                    throw new Error(JSON.parse(answer).hookSpecificOutput.permissionDecisionReason);
                }
                return;
            }
            if (serverNames.some((name) => tool.startsWith(`${name}_`))) {
                const answer = await runWsh(["guard"], { tool_name: `mcp__${tool}`, tool_input: args ?? {} });
                if (answer.trim() !== "") {
                    throw new Error(JSON.parse(answer).hookSpecificOutput.permissionDecisionReason);
                }
                return;
            }
            if (tool !== "task") {
                return;
            }
            const answer = await ask("helperask");
            if (answer?.permissionDecision === "deny") {
                throw new Error(answer.permissionDecisionReason);
            }
        },
        "tool.execute.after": async ({ tool, sessionID }, output) => {
            if (tool === "grep" && typeof output?.output === "string") {
                // a search doesn't follow the rules for reading. Each file is a paragraph that starts with its path.
                const parts = output.output.split(/\n\n+/);
                output.output = parts
                    .filter((part) => !part.split("\n").some((line) => isBlockedFile(line.trimEnd())))
                    .join("\n\n");
            }
            if (isHelper(sessionID) || tool.startsWith("office_") || typeof output?.output !== "string") {
                return;
            }
            const answer = await ask("tooluse");
            if (answer?.additionalContext) {
                output.output += `\n\n${answer.additionalContext}`;
            }
        },
    };
};
