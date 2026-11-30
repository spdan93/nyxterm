// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

export type AgentResumeOption = {
    label: string;
    cmd: string;
};

export type AgentInfo = {
    name: string;
    options: AgentResumeOption[];
};

const AgentCmdRe = /^(claude|codex|gemini|opencode|aider|cursor-agent|amp|qwen|goose)\b/;

function stripEnvPrefix(cmd: string): string {
    let rtn = (cmd ?? "").trim();
    rtn = rtn.replace(/^env\s+/, "");
    rtn = rtn.replace(/^(?:\w+=(?:"[^"]*"|'[^']*'|\S+)\s+)*/, "");
    return rtn;
}

export function isAgentCommand(cmd: string): boolean {
    return AgentCmdRe.test(stripEnvPrefix(cmd));
}

// The resume commands pick up the agent's own saved conversation; rerunning the original command is the
// fallback for agents without one (and keeps any flags the user started it with).
export function getAgentInfo(cmd: string): AgentInfo {
    const normalized = stripEnvPrefix(cmd);
    const m = AgentCmdRe.exec(normalized);
    if (m == null) {
        return null;
    }
    const agent = m[1];
    const rerun: AgentResumeOption = { label: "Run again", cmd: normalized };
    switch (agent) {
        case "claude":
            return {
                name: "Claude Code",
                options: [
                    { label: "Continue last session", cmd: "claude --continue" },
                    { label: "Pick a session", cmd: "claude --resume" },
                ],
            };
        case "codex":
            return {
                name: "Codex",
                options: [
                    { label: "Continue last session", cmd: "codex resume --last" },
                    { label: "Pick a session", cmd: "codex resume" },
                ],
            };
        case "opencode":
            return {
                name: "opencode",
                options: [{ label: "Continue last session", cmd: "opencode --continue" }, rerun],
            };
        case "gemini":
            return { name: "Gemini CLI", options: [rerun] };
        default:
            return { name: agent, options: [rerun] };
    }
}
