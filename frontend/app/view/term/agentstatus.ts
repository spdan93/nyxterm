// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { getAgentName } from "./agentresume-util";

export type AgentStatus = "working" | "waiting" | "done" | "error";

export type AgentStatusMeta = {
    "term:agentname": string;
    "term:agentstatus": AgentStatus;
    "term:agentstatusts": number;
};

// Agents animate a spinner while they work (Claude Code, Codex, opencode...), so a few quiet seconds means
// the turn ended.
const IdleAfterMs = 4000;
// Output must keep coming for this long before an idle agent counts as working again, so a one-off
// redraw (resize, focus) does not reset "how long ago".
const SustainedOutputMs = 1000;
const BurstGapMs = 1500;
// Output this soon after a keystroke is the echo of what the user is typing in the agent's prompt.
const EchoWindowMs = 400;
// A bell or notification long after the agent went quiet is an idle reminder (Claude Code sends one after
// 60s), not a permission prompt or question.
const LateNotifyMs = 20000;
const IdleReminderRe = /waiting for (your )?input/i;
// Agents keep redrawing while a permission prompt is open (Claude Code animates it), so the prompt is
// recognized on screen; checked at most this often while output flows.
const ScreenCheckMs = 700;
// Ctrl+C on an agent is how users usually leave it, which is not a failure. An agent that exits cleanly leaves
// the agents panel; one that failed stays as an error until the next command in that terminal.
const NonErrorExitCodes = [0, 130];

// Permission and choice prompts of Claude Code ("Do you want to proceed?" / "❯ 1. Yes"), Codex ("Would you like
// to run the following command?" / "› 1. Yes, proceed") and Gemini CLI ("Allow execution of ...?" / "● 1. Yes").
const PromptQuestionRe = /(Do you want to|Would you like to|Allow execution of|Allow command)[^\n]*\?/i;
const PromptOptionRe = /^\s*[│|]?\s*[❯›>●▶]\s*1[.)]\s*Yes\b/m;

export function isAgentPromptText(text: string): boolean {
    if (text == null) {
        return false;
    }
    return PromptOptionRe.test(text) || PromptQuestionRe.test(text);
}

export function makeAgentStatusMeta(name: string, status: AgentStatus, ts: number): AgentStatusMeta {
    return { "term:agentname": name, "term:agentstatus": status, "term:agentstatusts": ts };
}

// Runs in the terminal's own tab and only writes block meta when the status changes, so the dashboard (another
// renderer) learns about it from the object update every renderer already receives.
export class AgentStatusTracker {
    agentName: string = null;
    status: AgentStatus = null;
    running = false;
    lastOutputTs = 0;
    lastInputTs = 0;
    burstStartTs = 0;
    idleTimer: ReturnType<typeof setTimeout> = null;
    screenTimer: ReturnType<typeof setTimeout> = null;
    waitingFromScreen = false;
    writeMeta: (meta: AgentStatusMeta) => void;
    hasPromptOnScreen: () => boolean;
    now: () => number;

    constructor(
        writeMeta: (meta: AgentStatusMeta) => void,
        hasPromptOnScreen: () => boolean = () => false,
        now: () => number = Date.now
    ) {
        this.writeMeta = writeMeta;
        this.hasPromptOnScreen = hasPromptOnScreen;
        this.now = now;
    }

    // The tab can be unloaded and reloaded while the shell keeps running in the backend, so tracking resumes
    // from the saved meta plus the shell state.
    restore(name: string, status: AgentStatus, cmdRunning: boolean, lastExitCode: number) {
        if (name == null || status == null) {
            return;
        }
        this.agentName = name;
        this.status = status;
        if (cmdRunning) {
            this.running = true;
            this.lastOutputTs = this.now();
            if (status === "working") {
                this.scheduleIdleCheck();
            }
            return;
        }
        if (status === "error") {
            return;
        }
        // the agent exited while the tab was unloaded (or before exits cleared the panel)
        this.running = true;
        this.commandDone(lastExitCode);
    }

    commandStart(cmd: string) {
        const name = getAgentName(cmd);
        if (name == null) {
            this.running = false;
            this.clearIdleTimer();
            this.clear();
            return;
        }
        this.running = true;
        this.agentName = name;
        this.lastOutputTs = this.now();
        this.burstStartTs = 0;
        this.status = null;
        this.setStatus("working");
        this.scheduleIdleCheck();
    }

    commandDone(exitCode: number) {
        if (!this.running) {
            return;
        }
        this.running = false;
        this.clearIdleTimer();
        const isError = exitCode != null && !NonErrorExitCodes.includes(exitCode);
        if (isError) {
            this.setStatus("error");
            return;
        }
        this.clear();
    }

    clear() {
        if (this.agentName == null && this.status == null) {
            return;
        }
        this.agentName = null;
        this.status = null;
        this.writeMeta(makeAgentStatusMeta(null, null, null));
    }

    output() {
        if (!this.running) {
            return;
        }
        const now = this.now();
        const gap = now - this.lastOutputTs;
        this.lastOutputTs = now;
        this.scheduleScreenCheck();
        if (this.status === "working" || this.status === "waiting") {
            return;
        }
        if (now - this.lastInputTs < EchoWindowMs) {
            return;
        }
        if (this.burstStartTs === 0 || gap > BurstGapMs) {
            this.burstStartTs = now;
            return;
        }
        if (now - this.burstStartTs < SustainedOutputMs) {
            return;
        }
        this.setStatus("working");
        this.scheduleIdleCheck();
    }

    input() {
        if (!this.running) {
            return;
        }
        this.lastInputTs = this.now();
        if (this.status !== "waiting") {
            return;
        }
        // the user answered; give the agent a moment to start printing before calling it idle again
        this.lastOutputTs = this.lastInputTs;
        this.burstStartTs = 0;
        this.waitingFromScreen = false;
        this.setStatus("working");
        this.scheduleIdleCheck();
    }

    notify(text: string) {
        if (!this.running) {
            return;
        }
        if (text != null && IdleReminderRe.test(text)) {
            return;
        }
        const quietMs = this.now() - this.lastOutputTs;
        if (text == null && this.status !== "working" && quietMs > LateNotifyMs) {
            return;
        }
        this.clearIdleTimer();
        this.waitingFromScreen = false;
        this.setStatus("waiting");
    }

    checkScreen() {
        if (!this.running) {
            return;
        }
        if (this.hasPromptOnScreen()) {
            if (this.status !== "waiting") {
                this.clearIdleTimer();
                this.waitingFromScreen = true;
                this.setStatus("waiting");
            }
            return;
        }
        // a prompt answered some other way (e.g. the agent's own timeout) is gone; one set by a bell
        // or notification can't be seen on screen, so only the user's answer clears it
        if (this.status === "waiting" && this.waitingFromScreen) {
            this.waitingFromScreen = false;
            this.setStatus("working");
            this.scheduleIdleCheck();
        }
    }

    scheduleScreenCheck() {
        if (this.screenTimer != null) {
            return;
        }
        this.screenTimer = setTimeout(() => {
            this.screenTimer = null;
            this.checkScreen();
        }, ScreenCheckMs);
    }

    dispose() {
        this.clearIdleTimer();
        if (this.screenTimer != null) {
            clearTimeout(this.screenTimer);
            this.screenTimer = null;
        }
    }

    setStatus(status: AgentStatus) {
        if (this.status === status) {
            return;
        }
        this.status = status;
        this.writeMeta(makeAgentStatusMeta(this.agentName, status, this.now()));
    }

    clearIdleTimer() {
        if (this.idleTimer == null) {
            return;
        }
        clearTimeout(this.idleTimer);
        this.idleTimer = null;
    }

    // One timer per working agent, re-armed from the last output instead of on every chunk.
    scheduleIdleCheck() {
        if (this.idleTimer != null) {
            return;
        }
        const delay = Math.max(0, this.lastOutputTs + IdleAfterMs - this.now());
        this.idleTimer = setTimeout(() => {
            this.idleTimer = null;
            if (!this.running || this.status !== "working") {
                return;
            }
            if (this.now() - this.lastOutputTs >= IdleAfterMs) {
                this.burstStartTs = 0;
                this.setStatus("done");
                return;
            }
            this.scheduleIdleCheck();
        }, delay);
    }
}
