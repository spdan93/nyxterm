import { describe, expect, it } from "vitest";

import { getAgentCmdLine, isClaudeCodeCommand } from "./osc-handlers";

describe("isClaudeCodeCommand", () => {
    it("matches direct Claude Code invocations", () => {
        expect(isClaudeCodeCommand("claude")).toBe(true);
        expect(isClaudeCodeCommand("claude --dangerously-skip-permissions")).toBe(true);
    });

    it("matches Claude Code invocations wrapped with env assignments", () => {
        expect(isClaudeCodeCommand('ANTHROPIC_API_KEY="test" claude')).toBe(true);
        expect(isClaudeCodeCommand("env FOO=bar claude --print")).toBe(true);
    });

    it("ignores other commands", () => {
        expect(isClaudeCodeCommand("claudes")).toBe(false);
        expect(isClaudeCodeCommand("echo claude")).toBe(false);
        expect(isClaudeCodeCommand("ls ~/claude")).toBe(false);
        expect(isClaudeCodeCommand("cat /logs/claude")).toBe(false);
        expect(isClaudeCodeCommand("")).toBe(false);
    });
});

describe("getAgentCmdLine", () => {
    const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

    it("uses the alias-expanded line only to recognize an agent", () => {
        expect(getAgentCmdLine("cy", b64("claude --dangerously-skip-permissions"))).toBe(
            "claude --dangerously-skip-permissions"
        );
        expect(getAgentCmdLine("cx", b64("codex"))).toBe("codex");
        expect(getAgentCmdLine("ll", b64("ls -la"))).toBe("ll");
        expect(getAgentCmdLine("claude", b64("claude --foo"))).toBe("claude");
        expect(getAgentCmdLine("cy", undefined)).toBe("cy");
    });
});
