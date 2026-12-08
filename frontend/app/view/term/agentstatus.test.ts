// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAgentName } from "./agentresume-util";
import { AgentStatusMeta, AgentStatusTracker, isAgentPromptText } from "./agentstatus";

function makeTracker() {
    const writes: AgentStatusMeta[] = [];
    const screen = { prompt: false };
    const tracker = new AgentStatusTracker(
        (meta) => writes.push(meta),
        () => screen.prompt,
        () => Date.now()
    );
    const statuses = () => writes.map((w) => w["term:agentstatus"]);
    return { tracker, writes, statuses, screen };
}

function streamOutput(tracker: AgentStatusTracker, ms: number) {
    for (let t = 0; t < ms; t += 100) {
        tracker.output();
        vi.advanceTimersByTime(100);
    }
}

describe("agent status", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(1_000_000);
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("ignores commands that are not agents", () => {
        const { tracker, writes } = makeTracker();
        tracker.commandStart("ls -la");
        tracker.output();
        tracker.commandDone(0);
        expect(writes).toEqual([]);
    });

    it("goes working, then done after the agent goes quiet", () => {
        const { tracker, writes, statuses } = makeTracker();
        tracker.commandStart("claude");
        expect(writes[0]["term:agentname"]).toBe("claude");
        streamOutput(tracker, 3000);
        expect(statuses()).toEqual(["working"]);
        vi.advanceTimersByTime(4500);
        expect(statuses()).toEqual(["working", "done"]);
    });

    it("a short redraw does not count as working, sustained output does", () => {
        const { tracker, statuses } = makeTracker();
        tracker.commandStart("codex");
        vi.advanceTimersByTime(5000);
        expect(statuses()).toEqual(["working", "done"]);
        streamOutput(tracker, 300);
        vi.advanceTimersByTime(3000);
        expect(statuses()).toEqual(["working", "done"]);
        streamOutput(tracker, 1500);
        expect(statuses()).toEqual(["working", "done", "working"]);
    });

    it("typing echo does not count as working", () => {
        const { tracker, statuses } = makeTracker();
        tracker.commandStart("claude");
        vi.advanceTimersByTime(5000);
        for (let i = 0; i < 30; i++) {
            tracker.input();
            vi.advanceTimersByTime(50);
            tracker.output();
            vi.advanceTimersByTime(100);
        }
        expect(statuses()).toEqual(["working", "done"]);
    });

    it("a bell while working means waiting, and answering clears it", () => {
        const { tracker, statuses } = makeTracker();
        tracker.commandStart("claude");
        streamOutput(tracker, 2000);
        tracker.notify(null);
        expect(statuses()).toEqual(["working", "waiting"]);
        streamOutput(tracker, 500);
        vi.advanceTimersByTime(10000);
        expect(statuses()).toEqual(["working", "waiting"]);
        tracker.input();
        expect(statuses()).toEqual(["working", "waiting", "working"]);
    });

    it("an idle reminder does not turn a finished turn into waiting", () => {
        const { tracker, statuses } = makeTracker();
        tracker.commandStart("claude");
        vi.advanceTimersByTime(60000);
        tracker.notify("Claude is waiting for your input");
        tracker.notify(null);
        expect(statuses()).toEqual(["working", "done"]);
        tracker.notify("Claude needs your permission to use Bash");
        expect(statuses()).toEqual(["working", "done", "waiting"]);
    });

    it("a clean exit removes the agent, a failed one stays as error", () => {
        const { tracker, statuses, writes } = makeTracker();
        tracker.commandStart("claude");
        tracker.commandDone(1);
        expect(statuses()).toEqual(["working", "error"]);
        tracker.commandStart("claude");
        tracker.commandDone(130);
        expect(statuses()).toEqual(["working", "error", "working", null]);
        expect(writes[writes.length - 1]["term:agentname"]).toBeNull();
        tracker.commandStart("codex");
        vi.advanceTimersByTime(4500);
        tracker.commandDone(0);
        expect(statuses().slice(-3)).toEqual(["working", "done", null]);
    });

    it("running another command clears a finished agent", () => {
        const { tracker, writes } = makeTracker();
        tracker.commandStart("claude");
        tracker.commandDone(0);
        tracker.commandStart("ls");
        expect(writes[writes.length - 1]).toEqual({
            "term:agentname": null,
            "term:agentstatus": null,
            "term:agentstatusts": null,
        });
    });

    it("restores after the tab reloads", () => {
        const { tracker, statuses } = makeTracker();
        tracker.restore("claude", "working", false, 2);
        expect(statuses()).toEqual(["error"]);
        const exited = makeTracker();
        exited.tracker.restore("claude", "done", false, 0);
        expect(exited.statuses()).toEqual([null]);
        const failed = makeTracker();
        failed.tracker.restore("claude", "error", false, 1);
        expect(failed.statuses()).toEqual([]);
        const other = makeTracker();
        other.tracker.restore("claude", "waiting", true, null);
        expect(other.statuses()).toEqual([]);
        other.tracker.input();
        expect(other.statuses()).toEqual(["working"]);
    });

    it("a permission prompt on screen means waiting even while the agent keeps redrawing", () => {
        const { tracker, statuses, screen } = makeTracker();
        tracker.commandStart("claude");
        streamOutput(tracker, 2000);
        screen.prompt = true;
        streamOutput(tracker, 3000);
        expect(statuses()).toEqual(["working", "waiting"]);
        screen.prompt = false;
        tracker.input();
        streamOutput(tracker, 2000);
        expect(statuses()).toEqual(["working", "waiting", "working"]);
    });

    it("recognizes agent prompts and agents after cd", () => {
        expect(isAgentPromptText(" Do you want to proceed?\n ❯ 1. Yes\n   2. No")).toBe(true);
        expect(isAgentPromptText("│ ❯ 1. Yes")).toBe(true);
        expect(isAgentPromptText("Would you like to run the following command?")).toBe(true);
        expect(isAgentPromptText("> refactor the parser")).toBe(false);
        expect(getAgentName("cd app && claude --continue")).toBe("claude");
        expect(getAgentName("cd claude-notes; ls")).toBe(null);
    });
});
