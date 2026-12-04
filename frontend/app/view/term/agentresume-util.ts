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

// The flag that lets each agent act without asking for permission. Agents without such a CLI flag
// (opencode and goose set it in their config) get no "Full autonomy" option.
const AutonomyFlags: Record<string, string> = {
    claude: "--dangerously-skip-permissions",
    codex: "--dangerously-bypass-approvals-and-sandbox",
    gemini: "--yolo",
    qwen: "--yolo",
    aider: "--yes-always",
    amp: "--dangerously-allow-all",
    "cursor-agent": "--force",
};

const AgentCmdRe = /^(claude|codex|gemini|opencode|aider|cursor-agent|amp|qwen|goose)\b/;

// Drops leading "VAR=value" assignments ("API_KEY=sk-... npm run dev" becomes "npm run dev").
export function stripEnvAssignments(cmd: string): string {
    if (cmd == null) {
        return cmd;
    }
    return cmd
        .split(/(&&|\|\||;)/)
        .map((part, idx) =>
            idx % 2 === 1 ? part : part.replace(/^(\s*)(?:env\s+)?(?:\w+=(?:"[^"]*"|'[^']*'|\S+)\s+)+/, "$1")
        )
        .join("")
        .trim();
}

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

export function getAutonomyFlag(cmd: string): string {
    const agent = getAgentName(cmd);
    return agent != null ? (AutonomyFlags[agent] ?? null) : null;
}

// Puts the flag right after the agent's name in the part of the command list that runs the agent, so it
// also lands before a subcommand ("codex resume --last" becomes "codex --dangerously-bypass-approvals-and-sandbox
// resume --last") and never inside an earlier part ("cd claude && claude").
export function withAutonomy(cmd: string): string {
    const agent = getAgentName(cmd);
    const flag = agent != null ? AutonomyFlags[agent] : null;
    if (flag == null || cmd.split(/\s+/).includes(flag)) {
        return cmd;
    }
    const sepRe = /&&|\|\||;/g;
    let start = 0;
    let match: RegExpExecArray;
    const bounds: [number, number][] = [];
    while ((match = sepRe.exec(cmd)) != null) {
        bounds.push([start, match.index]);
        start = match.index + match[0].length;
    }
    bounds.push([start, cmd.length]);
    for (const [from, to] of bounds) {
        const part = cmd.slice(from, to);
        const stripped = stripEnvPrefix(part);
        // the name must be the whole first word: "claude-dev" is not "claude"
        if (AgentCmdRe.exec(stripped)?.[1] !== agent || /\S/.test(stripped.charAt(agent.length))) {
            continue;
        }
        // stripped is a suffix of the trimmed part (the env prefix was cut from its front)
        const insertAt = from + part.trimEnd().length - stripped.length + agent.length;
        return cmd.slice(0, insertAt) + " " + flag + cmd.slice(insertAt);
    }
    return cmd;
}
