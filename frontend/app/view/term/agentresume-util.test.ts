// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { getAgentInfo, isAgentCommand } from "./agentresume-util";

describe("agent resume", () => {
    it("detects agent commands, including env prefixes", () => {
        expect(isAgentCommand("claude")).toBe(true);
        expect(isAgentCommand("FOO=1 claude --resume")).toBe(true);
        expect(isAgentCommand("codex exec 'hi'")).toBe(true);
        expect(isAgentCommand("claudex")).toBe(false);
        expect(isAgentCommand("ls -la")).toBe(false);
        expect(isAgentCommand(null)).toBe(false);
    });

    it("offers the agent's own resume commands", () => {
        expect(getAgentInfo("claude --model opus").options[0].cmd).toBe("claude --continue");
        expect(getAgentInfo("codex").options.map((o) => o.cmd)).toEqual(["codex resume --last", "codex resume"]);
        expect(getAgentInfo("aider --model x").options).toEqual([{ label: "Run again", cmd: "aider --model x" }]);
        expect(getAgentInfo("vim")).toBeNull();
    });
});
