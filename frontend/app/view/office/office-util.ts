// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { isBlank } from "@/util/util";
import type { ScenePose, SceneTask } from "./officescene";

export const RoleLabels: Record<string, string> = {
    planner: "Planner",
    builder: "Developer",
    reviewer: "Reviewer",
};

export const EngineLabels: Record<string, string> = {
    claude: "Claude Code",
    codex: "Codex",
};

const StatusLabels: Record<string, string> = {
    offline: "Resting",
    starting: "Arriving",
    working: "Working",
    idle: "Free",
    needsyou: "Needs you",
};

export type StageStep = { key: string; label: string; stages: string[] };

export const StageSteps: StageStep[] = [
    { key: "plan", label: "Plan", stages: ["preparing", "planning", "planapproval"] },
    { key: "build", label: "Build", stages: ["building"] },
    { key: "test", label: "Test", stages: ["testing"] },
    { key: "review", label: "Review", stages: ["reviewing"] },
    { key: "deliver", label: "Deliver", stages: ["delivery", "done"] },
];

const RunningStages = ["preparing", "planning", "building", "testing", "reviewing"];

export function isFinished(run: OfficeRun): boolean {
    return run == null || run.stage === "done" || run.stage === "cancelled";
}

export function canResume(run: OfficeRun): boolean {
    return run != null && !isBlank(run.interrupted) && RunningStages.includes(run.stage);
}

export function isWorking(run: OfficeRun): boolean {
    return RunningStages.includes(run.stage) && isBlank(run.interrupted) && run.question == null;
}

export function isBusy(run: OfficeRun): boolean {
    if (run == null || isFinished(run)) {
        return false;
    }
    return isWorking(run) || run.team.some((agent) => !isBlank(agent.status) && agent.status !== "offline");
}

export function getTotalUsage(run: OfficeRun): OfficeUsage {
    const total: OfficeUsage = { inputtokens: 0, cachedtokens: 0, outputtokens: 0, costusd: 0, noprice: false };
    for (const { usage } of run.team) {
        if (usage == null) {
            continue;
        }
        total.inputtokens += usage.inputtokens;
        total.cachedtokens += usage.cachedtokens;
        total.outputtokens += usage.outputtokens;
        total.costusd += usage.costusd;
        total.noprice ||= usage.noprice ?? false;
    }
    return total;
}

export function countTokens(usage: OfficeUsage): number {
    return usage == null ? 0 : usage.inputtokens + usage.cachedtokens + usage.outputtokens;
}

export function formatTokens(count: number): string {
    if (count < 1000) {
        return String(count);
    }
    return count < 1e6 ? `${Math.round(count / 1000)}k` : `${(count / 1e6).toFixed(1)}M`;
}

export function formatCost(usage: OfficeUsage): string {
    if (usage == null) {
        return "US$ 0.00";
    }
    if (usage.noprice && usage.costusd === 0) {
        return "no price";
    }
    return `US$ ${usage.costusd.toFixed(2)}${usage.noprice ? "+" : ""}`;
}

export function formatDuration(ms: number): string {
    const minutes = Math.floor((ms ?? 0) / 60000);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function formatMemory(bytes: number): string {
    const mb = (bytes ?? 0) / (1024 * 1024);
    return mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}

const GoalStateLabels: Record<string, string> = {
    planapproval: "Plan waiting for you",
    delivery: "Work waiting for you",
    blocked: "Waiting for your decision",
    done: "Delivered",
    cancelled: "Ended",
};

export function getGoalState(goal: OfficeGoal): string {
    return goal.hasquestion ? "Question waiting for you" : (GoalStateLabels[goal.stage] ?? "Stopped");
}

export function isGoalFinished(goal: OfficeGoal): boolean {
    return goal.stage === "done" || goal.stage === "cancelled";
}

function hasQuestion(run: OfficeRun, agent: OfficeAgent): boolean {
    return run.question?.agentid === agent.id && isBlank(run.interrupted);
}

export function getStatusLabel(run: OfficeRun, agent: OfficeAgent): string {
    if (hasQuestion(run, agent)) {
        return StatusLabels.needsyou;
    }
    return StatusLabels[agent.status] ?? "Resting";
}

export function getAgentPose(run: OfficeRun, agent: OfficeAgent): ScenePose {
    if (hasQuestion(run, agent) || agent.status === "needsyou") {
        return "needsyou";
    }
    if (agent.role === "planner" && run.stage === "planapproval") {
        return "board";
    }
    if (isBlank(run.interrupted) && run.turnagentid === agent.id) {
        return "working";
    }
    return "resting";
}

export function getAgentBubble(run: OfficeRun, agent: OfficeAgent): { text: string; ask?: boolean } {
    if (hasQuestion(run, agent)) {
        return { text: "I have a question", ask: true };
    }
    if (agent.status === "needsyou") {
        return { text: "Open my terminal", ask: true };
    }
    if (agent.role === "planner" && run.stage === "planapproval") {
        return { text: "The plan is ready", ask: true };
    }
    if (agent.role === "reviewer" && run.stage === "delivery") {
        return { text: "Checked and approved" };
    }
    return null;
}

export function getBoardTasks(run: OfficeRun): SceneTask[] {
    const count = run?.plan?.tasks?.length ?? 0;
    let state: SceneTask = "todo";
    if (run?.stage === "building" || run?.stage === "testing" || run?.stage === "reviewing") {
        state = "doing";
    } else if (run?.stage === "delivery" || run?.stage === "done") {
        state = "done";
    }
    return Array.from({ length: count }, () => state);
}

export function getHeadline(run: OfficeRun): string {
    const agent = run.team?.find((a) => a.id === run.turnagentid);
    if (canResume(run)) {
        return run.stopped === "user" ? "The office is stopped" : "The office paused";
    }
    if (run.question != null) {
        return "The team has a question for you";
    }
    switch (run.stage) {
        case "preparing":
            return "Preparing a separate copy of the project";
        case "planning":
            return `${agent?.name ?? "The planner"} is planning`;
        case "planapproval":
            return "The plan needs your approval";
        case "building":
            return `${agent?.name ?? "The developer"} is building (round ${run.attempt} of ${run.maxattempts})`;
        case "testing":
            return "Running the tests";
        case "reviewing":
            return `${agent?.name ?? "The reviewer"} is reviewing`;
        case "delivery":
            return "The work needs your approval";
        case "blocked":
            return "The team needs your decision";
        case "done":
            return "Delivered";
        case "cancelled":
            return "Ended";
    }
    return run.stage;
}

export function getSpeakerName(run: OfficeRun, from: string): string {
    if (from === "user") {
        return "You";
    }
    if (from === "office") {
        return "Office";
    }
    return run.team?.find((a) => a.id === from)?.name ?? from;
}

export function shellQuote(text: string): string {
    if (/^[A-Za-z0-9_./-]+$/.test(text)) {
        return text;
    }
    return `'${text.replace(/'/g, `'\\''`)}'`;
}

export function getModelErrors(models: OfficeModels): string {
    return Object.entries(models?.engines ?? {})
        .filter(([, engine]) => !isBlank(engine.error))
        .map(([key, engine]) => `${EngineLabels[key] ?? key}: ${engine.error}.`)
        .join(" ");
}

export function findModel(engine: OfficeEngineModels, model: string): OfficeModel {
    return engine?.models?.find((item) => item.id === model || item.resolvedid === model);
}
