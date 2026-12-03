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
    return getAgentName(cmd) != null;
}

// "cd app && claude" is as common as plain "claude", so every part of a command list is checked.
export function getAgentName(cmd: string): string {
    for (const part of (cmd ?? "").split(/&&|\|\||;/)) {
        const m = AgentCmdRe.exec(stripEnvPrefix(part));
        if (m != null) {
            return m[1];
        }
    }
    return null;
}

// Only fixed command lines are ever sent back to the shell. The saved value comes from shell-integration
// escape sequences, which any program's output can forge, so it is reduced to a known agent name and
// never replayed as-is (e.g. "claude; curl ... | sh" must not run on resume).
export function getAgentInfo(saved: string): AgentInfo {
    const agent = getAgentName(saved);
    if (agent == null) {
        return null;
    }
    const rerun: AgentResumeOption = { label: "Start again", cmd: agent };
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
