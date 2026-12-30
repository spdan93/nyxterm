// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { formatDecimal, getLanguage, t, tMessage } from "@/app/i18n/i18n";
import { isBlank } from "@/util/util";
import { getCharacter } from "./characters";
import { hashText } from "./officeroom";
import type { ScenePose, SceneTask } from "./officescene";
import { getScreenKind, type MonitorInfo, type ScreenKind } from "./officescreens";

// for goals from before agents had a title
const RoleTitles: Record<string, string> = {
    planner: "Product Owner - Planner",
    builder: "Developer - TL",
    reviewer: "Reviewer - QA",
};

export const MomentLabels: Record<string, string> = {
    beforeplan: "Before the plan",
    decision: "Decision about the plan",
    afterplan: "After the plan",
    review: "In the review",
    delivery: "At delivery",
    ruling: "Settling a disagreement",
    stuck: "When the work got stuck",
    direction: "Before the last round",
};

const MomentHeadlines: Record<string, string> = {
    beforeplan: "is preparing the plan",
    decision: "is deciding about the plan",
    afterplan: "is preparing the work",
    review: "is checking the work",
    delivery: "is checking the delivery",
    ruling: "is settling a disagreement",
    stuck: "is looking at the options",
    direction: "is looking at why the work came back",
};

const MomentSteps: Record<string, string> = {
    beforeplan: "plan",
    decision: "plan",
    afterplan: "build",
    review: "review",
    delivery: "deliver",
    ruling: "review",
    stuck: "review",
    direction: "build",
};

// Developers who only come when the plan has a part for them.
export function isOnCall(agent: OfficeAgent): boolean {
    return agent.role === "developer" || agent.role === "thirddev";
}

export type TeamPreset = { label: string; hint: string; roles: string[] };

export const TeamPresets: TeamPreset[] = [
    { label: "Essential", hint: "Plan, code and one review. Good for fixes and small changes.", roles: [] },
    {
        label: "Reinforced",
        hint: "Design and screens are thought out before the plan and checked at the end.",
        roles: ["architect", "designer"],
    },
    {
        label: "Complete",
        hint: "Adds someone to decide on risks and on choices that are expensive to undo.",
        roles: ["architect", "designer", "cto"],
    },
    {
        label: "Maximum",
        hint: "Every area looks at the goal. For something big or expensive to get wrong.",
        roles: ["architect", "designer", "manager", "cto", "cmo", "coo"],
    },
];

export const PresenceLabels: Record<string, string> = {
    always: "Always",
    needed: "If needed",
    never: "Out",
};

export function getPresence(agent: OfficeAgent): string {
    return agent.presence ?? "always";
}

export function hasDuty(agent: OfficeAgent, duty: string): boolean {
    if (agent.role === "builder" || agent.role === "designer" || isOnCall(agent)) {
        return duty === "make";
    }
    if (agent.role === "reviewer") {
        return duty === "check";
    }
    return agent.duties?.includes(duty) ?? false;
}

export function getMainName(office: OfficeSetup): string {
    return office.team.find((agent) => agent.id === office.coreid)?.name ?? "";
}

// The duties that nobody in the office has fall back to the main agent and to the user.
export function getMissingDuties(office: OfficeSetup): string[] {
    const team = office.team.filter((agent) => getPresence(agent) !== "never");
    return ["make", "check"].filter((duty) => !team.some((agent) => hasDuty(agent, duty)));
}

// Without somebody besides the main agent who does the work, both paths are the same.
export function hasShortPath(office: OfficeSetup): boolean {
    return office.team.some(
        (agent) => agent.id !== office.coreid && getPresence(agent) === "always" && hasDuty(agent, "make")
    );
}

// What the user can do with the plan besides approving it: let the whole team in, or go on with only one agent.
export function getOtherPath(run: OfficeRun): { label: string; action: string; hint: string } {
    const lead = getLead(run);
    if (run.path === "short") {
        return {
            label: "Use the whole team instead",
            action: "path",
            hint: t("{0} looks at the plan and calls who the goal needs.", getMainAgent(run)?.name),
        };
    }
    const isBigger = run.parts?.length > 0 || run.team.some((agent) => isSpecialist(run, agent));
    const hasNew = run.bench?.some((agent) => agent.temporary) ?? false;
    if (lead == null || lead.id === getMainAgent(run)?.id || !isBigger || hasNew) {
        return null;
    }
    return {
        label: "Approve and take the short path",
        action: "path",
        hint: t("{0} does all of it, without the specialists or parallel work.", lead.name),
    };
}

function isSpecialist(run: OfficeRun, agent: OfficeAgent): boolean {
    return (
        !agent.dismissed &&
        agent.id !== getMainAgent(run)?.id &&
        agent.id !== getLead(run)?.id &&
        !isReviewer(run, agent)
    );
}

export function getAgentTitle(agent: OfficeAgent): string {
    return t(isBlank(agent.title) ? (RoleTitles[agent.role] ?? agent.role) : agent.title);
}

export function getAgentLook(agent: OfficeAgent): string {
    return !isBlank(agent.look) || agent.role === "custom" ? (agent.look ?? "") : agent.role;
}

// How many times agents are called in a goal where nothing has to be corrected.
export function countTurns(team: OfficeAgent[], profiles: OfficeProfile[]): number {
    return team.reduce((sum, agent) => {
        const profile = profiles?.find((item) => item.role === agent.role);
        return sum + (profile?.turns ?? (agent.moments?.length ?? 0) + (agent.duties?.length ?? 0));
    }, 0);
}

function isChosenByPreset(office: OfficeSetup, agent: OfficeAgent): boolean {
    const isFixed = ["planner", "builder", "reviewer"].includes(agent.role);
    return agent.id !== office.coreid && !isFixed && !isOnCall(agent);
}

// Without a preset, the main agent decides about everyone.
export function applyPreset(office: OfficeSetup, preset: TeamPreset): OfficeAgent[] {
    return office.team.map((agent) => {
        if (!isChosenByPreset(office, agent)) {
            return agent;
        }
        return {
            ...agent,
            presence: preset == null ? "needed" : preset.roles.includes(agent.role) ? "always" : "never",
        };
    });
}

export function matchesPreset(office: OfficeSetup, preset: TeamPreset): boolean {
    const team = applyPreset(office, preset);
    return office.team.every((agent, idx) => getPresence(agent) === getPresence(team[idx]));
}

export const EngineLabels: Record<string, string> = {
    claude: "Claude Code",
    codex: "Codex",
    opencode: "OpenCode",
};

export const EffortLabels: Record<string, string> = {
    low: "Low",
    medium: "Medium",
    high: "High",
    xhigh: "Very high",
    max: "Maximum effort",
};

const CostlyModelRe = /fable|mythos|astra/i;
const NormalEfforts = ["", "none", "minimal", "low", "medium", "high"];

export function getCostWarning(model: string, effort: string): string {
    if (CostlyModelRe.test(model ?? "")) {
        return "One of the most expensive models. It can use up your plan or your money very quickly.";
    }
    if (!NormalEfforts.includes(effort ?? "")) {
        return "This effort uses many more tokens, often for a small gain.";
    }
    return null;
}

export function getModelLabel(models: OfficeModels, agent: OfficeAgent): string {
    const label = findModel(models?.engines?.[agent.engine], agent.model)?.label ?? agent.model;
    const effort = agent.effort ? t(EffortLabels[agent.effort] ?? agent.effort) : "";
    return [EngineLabels[agent.engine], label, effort].filter((item) => !isBlank(item)).join(" · ");
}

const StatusLabels: Record<string, string> = {
    offline: "Resting",
    starting: "Arriving",
    working: "Working",
    idle: "Free",
    needsyou: "Needs you",
};

// The same words the office looks for in the programs' errors.
export function isPlanLimit(text: string): boolean {
    return /(usage|session|weekly|5-hour|spending) limit|(hit|reached|exceeded) your [^.]{0,40}limit|quota|insufficient[ _](credits|balance|funds)|out of (credits|extra usage)|credit balance is too low/i.test(
        text ?? ""
    );
}

export type StageStep = { key: string; label: string; stages: string[] };

export const StageSteps: StageStep[] = [
    {
        key: "plan",
        label: "Plan",
        stages: ["queued", "preparing", "baseline", "choosing", "teamapproval", "planning", "planapproval"],
    },
    { key: "build", label: "Build", stages: ["hiring", "building", "merging"] },
    { key: "test", label: "Test", stages: ["testing"] },
    { key: "review", label: "Review", stages: ["reviewing"] },
    { key: "deliver", label: "Deliver", stages: ["reporting", "delivery", "done"] },
];

export function getStageStep(run: OfficeRun): string {
    if (run.stage === "advising") {
        return MomentSteps[run.moment];
    }
    return StageSteps.find((step) => step.stages.includes(run.stage))?.key;
}

const RunningStages = [
    "preparing",
    "choosing",
    "planning",
    "advising",
    "building",
    "merging",
    "testing",
    "reviewing",
    "reporting",
];

export function isFinished(run: OfficeRun): boolean {
    return run == null || run.stage === "done" || run.stage === "cancelled";
}

export function canResume(run: OfficeRun): boolean {
    return (
        run != null && RunningStages.includes(run.stage) && (!isBlank(run.interrupted) || getStoppedTurn(run) != null)
    );
}

export function isWorking(run: OfficeRun): boolean {
    if (!RunningStages.includes(run.stage) || !isBlank(run.interrupted)) {
        return false;
    }
    const turns = (run.turns ?? []).filter((turn) => isBlank(turn.task));
    return turns.length === 0 || turns.some((turn) => turn.waiting || isWorkingTurn(run, turn));
}

export function getTurn(run: OfficeRun, agentId: string): OfficeTurn {
    return run.turns?.find((turn) => turn.agentid === agentId);
}

export function getStoppedTurn(run: OfficeRun): OfficeTurn {
    return run.turns?.find((turn) => !isBlank(turn.problem));
}

// At a refused commit it is the office itself that waits.
export function isWaitingFor(question: OfficeQuestion, agentId: string): boolean {
    return question.block !== "commit" && (question.agentid === agentId || (question.also?.includes(agentId) ?? false));
}

function isWorkingTurn(run: OfficeRun, turn: OfficeTurn): boolean {
    return !turn.waiting && isBlank(turn.problem) && !run.questions?.some((item) => isWaitingFor(item, turn.agentid));
}

export function countWorking(run: OfficeRun): number {
    const turns = (run.turns ?? []).filter((turn) => turn.task !== "chat" && isWorkingTurn(run, turn));
    return isBlank(run.interrupted) ? turns.length : 0;
}

export function isAnswering(run: OfficeRun, agent: OfficeAgent): boolean {
    return agent != null && getTurn(run, agent.id)?.task === "chat";
}

export function isBusy(run: OfficeRun): boolean {
    if (run == null) {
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
    return count < 1e6 ? `${Math.round(count / 1000)}k` : `${formatDecimal(count / 1e6, 1)}M`;
}

export function formatCost(usage: OfficeUsage): string {
    if (usage == null) {
        return `US$ ${formatDecimal(0, 2)}`;
    }
    if (usage.noprice && usage.costusd === 0) {
        return t("no price");
    }
    return `US$ ${formatDecimal(usage.costusd, 2)}${usage.noprice ? "+" : ""}`;
}

export function formatDuration(ms: number): string {
    const minutes = Math.floor((ms ?? 0) / 60000);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// The day only shows when it isn't today. No plan renews more than a week from now.
export function formatWhen(ts: number): string {
    const date = new Date(ts);
    const time = date.toLocaleTimeString(getLanguage(), { hour: "2-digit", minute: "2-digit" });
    if (date.toDateString() === new Date().toDateString()) {
        return t("at {0}", time);
    }
    const day = date.toLocaleDateString(getLanguage(), { weekday: "long" });
    return t("on {0}, at {1}", day, time);
}

export function formatAgo(ts: number): string {
    const minutes = Math.floor((Date.now() - ts) / 60000);
    if (minutes < 1) {
        return t("just now");
    }
    if (minutes < 60) {
        return t("{0} min ago", minutes);
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return t("{0} h ago", hours);
    }
    const days = Math.floor(hours / 24);
    if (days >= 7) {
        return new Date(ts).toLocaleDateString(getLanguage());
    }
    return days === 1 ? t("yesterday") : t("{0} days ago", days);
}

export function formatMemory(bytes: number): string {
    const mb = (bytes ?? 0) / (1024 * 1024);
    return mb < 1000 ? `${Math.round(mb)} MB` : `${formatDecimal(mb / 1024, 1)} GB`;
}

const GoalStateLabels: Record<string, string> = {
    planapproval: "Plan waiting for you",
    delivery: "Work waiting for you",
    blocked: "Waiting for your decision",
    baseline: "Waiting for your decision",
    teamapproval: "Team waiting for your ok",
    unreadable: "Can't be opened",
    hiring: "Third developer waiting for your ok",
    done: "Delivered",
    cancelled: "Ended",
};

const GoalNeedLabels: Record<string, string> = {
    question: "Question waiting for you",
    change: "Plan change waiting for your ok",
    command: "Command waiting for your ok",
    env: "Password file waiting for your ok",
    slow: "Taking long. Have a look",
    stopped: "Stopped, and needs you",
};

export function getGoalState(goal: OfficeGoal): string {
    if (goal.stage === "queued") {
        return t(isBlank(goal.interrupted) ? "In the queue" : "The queue is waiting for you");
    }
    if (!isBlank(goal.interrupted) && RunningStages.includes(goal.stage)) {
        return t("Stopped");
    }
    if (GoalNeedLabels[goal.need] != null) {
        return t(GoalNeedLabels[goal.need]);
    }
    const step = StageSteps.find((item) => item.stages.includes(goal.stage));
    return t(GoalStateLabels[goal.stage] ?? GoalStepLabels[step?.key ?? "build"]);
}

export function makeIssueGoal(issue: OfficeIssue): string {
    return isBlank(issue.body) ? issue.title : `${issue.title}\n\n${issue.body}`;
}

const GoalStepLabels: Record<string, string> = {
    plan: "Planning",
    build: "The team is working",
    test: "Testing",
    review: "In review",
    deliver: "Writing the report",
};

export function isGoalFinished(goal: OfficeGoal): boolean {
    return goal.stage === "done" || goal.stage === "cancelled";
}

export function goalNeedsUser(goal: OfficeGoal): boolean {
    return !isGoalFinished(goal) && (!isBlank(goal.need) || !isBlank(goal.interrupted));
}

function getGoalRank(goal: OfficeGoal): number {
    if (goalNeedsUser(goal)) {
        return 0;
    }
    if (isGoalFinished(goal)) {
        return 4;
    }
    if (!isBlank(goal.error)) {
        return 3;
    }
    return goal.stage === "queued" ? 2 : 1;
}

// What waits for the user comes first, however long ago it changed.
export function sortGoals(goals: OfficeGoal[]): OfficeGoal[] {
    return [...(goals ?? [])].sort((a, b) => getGoalRank(a) - getGoalRank(b));
}

// What the user let the team do by itself in a goal.
export function getFreedoms(item: { autonomous?: boolean; autoplan?: boolean; autochange?: boolean }): string[] {
    return [
        item.autonomous && t("Runs commands without asking"),
        item.autoplan && t("Starts without your ok on the plan"),
        item.autochange && t("Changes the plan without asking"),
    ].filter(Boolean);
}

function hasQuestion(run: OfficeRun, agent: OfficeAgent): boolean {
    // the main agent speaks for the office itself, which waits when a rule of the project refuses the commit
    const isMine = (item: OfficeQuestion) =>
        isWaitingFor(item, agent.id) || (item.block === "commit" && isMainAgent(run, agent));
    return isBlank(run.interrupted) && (run.questions?.some(isMine) ?? false);
}

export function getStatusLabel(run: OfficeRun, agent: OfficeAgent): string {
    if (hasQuestion(run, agent)) {
        return t(StatusLabels.needsyou);
    }
    if (agent.dismissed) {
        return t("Left");
    }
    if (isBlank(run.interrupted) && getTurn(run, agent.id)?.waiting) {
        return t("Waiting for a place");
    }
    if (isBlank(run.interrupted) && getTurn(run, agent.id)?.handed != null) {
        return t("Your own checks are running");
    }
    return t(StatusLabels[agent.status] ?? "Resting");
}

// The main agent stands ready while the user decides, and stays for questions after the end.
const MainAgentStages = ["teamapproval", "planapproval", "hiring", "delivery", "done"];

export function getAgentPose(run: OfficeRun, agent: OfficeAgent): ScenePose {
    if (hasQuestion(run, agent) || agent.status === "needsyou") {
        return "needsyou";
    }
    const isCoordinator = agent.id === getCoordinator(run)?.id;
    if (isMainAgent(run, agent) && MainAgentStages.includes(run.stage) && getTurn(run, agent.id) == null) {
        return "board";
    }
    const turn = getTurn(run, agent.id);
    if (turn?.task === "chat") {
        return "working";
    }
    if (turn != null && !isFinished(run)) {
        if (!isBlank(run.interrupted) || !isBlank(turn.problem)) {
            return "halted";
        }
        return turn.waiting ? "queued" : "working";
    }
    const watches = isCoordinator && ["building", "merging", "testing", "reviewing"].includes(run.stage);
    return watches && isWorking(run) ? "board" : "resting";
}

// The only one who speaks with the user.
export function getMainAgent(run: OfficeRun): OfficeAgent {
    const coreId = run.office?.coreid ?? "planner";
    return run.team.find((agent) => agent.id === coreId);
}

// Who produces the work and answers for the result.
export function getLead(run: OfficeRun): OfficeAgent {
    const members = [...run.team, ...(run.bench ?? []).filter((agent) => agent.temporary && !agent.asked)].filter(
        (agent) => !agent.dismissed
    );
    const main = getMainAgent(run);
    return (
        members.find((agent) => agent.id === run.leadid) ??
        members.find((agent) => agent.role === "builder") ??
        (main != null && hasDuty(main, "make") ? main : null) ??
        members.find((agent) => agent.role === "custom" && agent !== main && hasDuty(agent, "make")) ??
        main
    );
}

function isReviewer(run: OfficeRun, agent: OfficeAgent): boolean {
    return hasDuty(agent, "check") && agent.id !== getLead(run)?.id;
}

function isMainAgent(run: OfficeRun, agent: OfficeAgent): boolean {
    return agent.id === getMainAgent(run)?.id;
}

export function getPresent(run: OfficeRun): OfficeAgent[] {
    return run.team.filter((agent) => !agent.dismissed);
}

// The ones that the main agent created and the user didn't keep yet.
export function getNewAgents(run: OfficeRun): OfficeAgent[] {
    return run.team.filter((agent) => agent.temporary && !agent.dismissed);
}

function getCoordinator(run: OfficeRun): OfficeAgent {
    return run.team.find((agent) => agent.role === "manager") ?? getMainAgent(run);
}

export function getMember(run: OfficeRun, agentId: string): OfficeAgent {
    return [...run.team, ...(run.bench ?? [])].find((agent) => agent.id === agentId);
}

// What somebody does next to the tech lead, on a copy that wasn't joined yet.
function hasOpenPart(run: OfficeRun, agent: OfficeAgent): boolean {
    return run.parts?.some((part) => part.agentid === agent.id && part.state === "accepted") ?? false;
}

export function getAgentScreen(run: OfficeRun, agent: OfficeAgent): ScreenKind {
    if (hasOpenPart(run, agent)) {
        return "code";
    }
    if (agent.role !== "custom") {
        return getScreenKind(agent.role);
    }
    if (isMainAgent(run, agent)) {
        return getScreenKind("planner");
    }
    return getScreenKind(hasDuty(agent, "make") ? "builder" : isReviewer(run, agent) ? "reviewer" : agent.role);
}

export function getHire(run: OfficeRun): OfficePart {
    return run.parts?.find((part) => part.state === "asked" && getMember(run, part.agentid)?.role === "thirddev");
}

const MonitorTitles: Record<string, string> = {
    planner: "Plan",
    reviewer: "Criteria to check",
    architect: "Design of the change",
    designer: "Screens",
};

export function getMonitorInfo(run: OfficeRun, agent: OfficeAgent): MonitorInfo {
    const usage = getTotalUsage(run);
    const lastTest = run.tests?.findLast((test) => test.attempt > 0);
    const files = run.diffstat?.match(/(\d+) files? changed/)?.[1];
    const opinion = run.opinions?.findLast((item) => item.agentid === agent.id);
    let lines = [opinion?.summary, ...(opinion?.issues ?? []), ...(opinion?.notes ?? [])];
    if (isMainAgent(run, agent)) {
        lines = [run.plan?.summary, ...(run.plan?.tasks ?? [])];
    } else if (isReviewer(run, agent)) {
        const review = run.reviews?.at(-1);
        lines = [review?.summary, ...(review?.issues ?? []), ...(run.plan?.criteria ?? [])];
    }
    lines = lines.filter((line) => !isBlank(line));
    return {
        kind: getAgentScreen(run, agent),
        pose: getAgentPose(run, agent),
        title:
            getAgentScreen(run, agent) === "code" ? (run.branch ?? run.goal) : t(MonitorTitles[agent.role] ?? "Goal"),
        color: getCharacter(getAgentLook(agent)).shirt,
        figures: [
            [t("Stage"), t(StageSteps.find((step) => step.key === getStageStep(run))?.label ?? "-")],
            [t("Tasks"), String(run.plan?.tasks?.length ?? 0)],
            [t("Round"), t("{0} of {1}", run.attempt, run.maxattempts)],
            [t("Tests"), t(lastTest == null ? "Not run" : lastTest.passed ? "Passed" : "Failed")],
            [t("Files changed"), files ?? "0"],
            [t("Cost"), formatCost(usage)],
        ],
        lines: lines.length > 0 ? lines : [run.goal],
    };
}

export function getAgentBubble(run: OfficeRun, agent: OfficeAgent): { text: string; ask?: boolean } {
    if (hasQuestion(run, agent)) {
        return { text: t("I have a question"), ask: true };
    }
    if (agent.status === "needsyou") {
        return { text: t("Open my terminal"), ask: true };
    }
    if (isAnswering(run, agent)) {
        return { text: t("Answering you") };
    }
    if (isMainAgent(run, agent) && run.stage === "planapproval") {
        return { text: t("The plan is ready"), ask: true };
    }
    if (isMainAgent(run, agent) && run.stage === "teamapproval") {
        return { text: t("I suggest a team"), ask: true };
    }
    if (isMainAgent(run, agent) && run.stage === "delivery") {
        return { text: t("The report is ready"), ask: true };
    }
    if (isMainAgent(run, agent) && run.stage === "done") {
        return { text: t("Any questions? I'm here") };
    }
    if (isMainAgent(run, agent) && run.stage === "hiring") {
        return { text: t("Can we bring one more developer?"), ask: true };
    }
    if (isReviewer(run, agent) && run.stage === "delivery" && run.reviews?.at(-1)?.approved) {
        return { text: t("Checked and approved") };
    }
    return null;
}

export function getBoardTasks(run: OfficeRun): SceneTask[] {
    const count = run?.plan?.tasks?.length ?? 0;
    let state: SceneTask = "todo";
    const checking = run?.stage === "advising" && getStageStep(run) !== "plan" && run.moment !== "afterplan";
    if (
        checking ||
        ["building", "merging"].includes(run?.stage) ||
        run?.stage === "testing" ||
        run?.stage === "reviewing"
    ) {
        state = "doing";
    } else if (run?.stage === "reporting" || run?.stage === "delivery" || run?.stage === "done") {
        state = "done";
    }
    return Array.from({ length: count }, () => state);
}

export function joinNames(names: string[]): string {
    return new Intl.ListFormat(getLanguage(), { type: "conjunction" }).format(names);
}

const Verbs = { en: ["is", "are"], pt: ["está", "estão"], es: ["está", "están"] };

// An action is written for one person, such as "is planning".
function describeAction(names: string[], missing: string, action: string): string {
    const [one, many] = Verbs[getLanguage()];
    const text = t(action);
    const who = names.length === 0 ? t(missing) : joinNames(names);
    return `${who} ${names.length > 1 && text.startsWith(`${one} `) ? many + text.slice(one.length) : text}`;
}

export function getHeadline(run: OfficeRun): string {
    const names = (run.turns ?? [])
        .filter((turn) => isBlank(turn.task) && !turn.waiting)
        .map((turn) => getSpeakerName(run, turn.agentid));
    const describe = (missing: string, action: string) => describeAction(names, missing, action);
    if (canResume(run) && !isWorking(run)) {
        if (run.stopped === "plan") {
            return t("Paused to save your plan");
        }
        return t(run.stopped === "user" ? "The office is stopped" : "The office paused");
    }
    if (run.questions?.length > 0 && !isWorking(run)) {
        const last = run.questions.at(-1);
        if (!isBlank(last.change)) {
            return t("The team asks to change the plan");
        }
        if (last.kind === "block") {
            return t("One of your rules stopped the team");
        }
        if (last.kind === "permission") {
            return t("An agent asks for a permission");
        }
        return t(isBlank(last.command) ? "The team has a question for you" : "The team asks to run a command");
    }
    const working = isBlank(run.interrupted) ? (run.turns ?? []).filter((turn) => isWorkingTurn(run, turn)) : [];
    if (working.length > 0 && working.every((turn) => getMember(run, turn.agentid)?.status === "needsyou")) {
        const waiting = working.map((turn) => getSpeakerName(run, turn.agentid));
        return t("Open the terminal of {0} to continue", joinNames(waiting));
    }
    switch (run.stage) {
        case "queued":
            return t("Waiting for its turn");
        case "preparing":
            return t("Preparing a separate copy of the project");
        case "baseline":
            return t("The team needs your decision");
        case "choosing":
            return describe("The planner", "is looking at who the goal needs");
        case "teamapproval":
            return t("The team needs your approval");
        case "reporting":
            return describe("The planner", "is writing the report");
        case "planning":
            return describe("The planner", "is planning");
        case "advising":
            return describe("A specialist", MomentHeadlines[run.moment]);
        case "planapproval":
            return t("The plan needs your approval");
        case "hiring":
            return t("The team wants a third developer");
        case "building":
            return `${describe("The developer", "is building")} (${t("round {0} of {1}", run.attempt, run.maxattempts)})`;
        case "merging":
            return names.length > 0
                ? describe("", "is joining the parts of the work")
                : t("Joining the parts of the work");
        case "testing":
            return t("Running the tests");
        case "reviewing":
            return describe("The reviewer", "is reviewing");
        case "delivery":
            return t("The work needs your approval");
        case "blocked":
            return t("The team needs your decision");
        case "done":
            return t("Delivered");
        case "cancelled":
            return t("Ended");
    }
    return run.stage;
}

export function getSpeakerName(run: OfficeRun, from: string): string {
    if (from === "user") {
        return t("You");
    }
    if (from === "office") {
        return t("Office");
    }
    return getMember(run, from)?.name ?? from;
}

export type TeamNote = { ts: number; from: string; to: string; text: string };

// What the agents told each other, oldest first.
export function getTeamNotes(run: OfficeRun): TeamNote[] {
    const notes = (run.notes ?? []).map(({ ts, from, to, text }) => ({ ts, from, to: getSpeakerName(run, to), text }));
    const opinions = (run.opinions ?? []).flatMap((opinion) =>
        (opinion.notes ?? []).map((text) => ({ ts: opinion.ts ?? 0, from: opinion.agentid, to: t("everyone"), text }))
    );
    const reports = (run.log ?? [])
        .filter((entry) => entry.internal)
        .map(({ ts, from, text }) => ({ ts, from, to: t("everyone"), text }));
    return [...reports, ...opinions, ...notes].sort((a, b) => a.ts - b.ts);
}

export type RequestAction = { label: string; action: string; hint?: string };

// What the user can do now about something they asked for in the chat.
export function getRequestAction(run: OfficeRun, index: number): RequestAction {
    const { request } = run.log[index];
    if (isBlank(request) || run.log.slice(index + 1).some((entry) => entry.from === "user" && entry.text === request)) {
        return null;
    }
    switch (run.stage) {
        case "planapproval":
            return { label: "Change the plan", action: "reject" };
        case "delivery":
            return { label: "Send back for this", action: "reject" };
        case "blocked":
            return { label: "Try again with this", action: "continue" };
        case "done":
            return {
                label: "New goal with this",
                action: "newgoal",
                hint: "A new goal starts from the last commit of your folder. Merge the delivered branch first if it builds on it.",
            };
    }
    return null;
}

// Programs that are newer than what the office was tested with, which can change how it reads them.
export function getNewerPrograms(info: OfficeProjectInfo): string {
    return Object.entries(info?.programs ?? {})
        .filter(([, program]) => program.newer)
        .map(([key, program]) => `${EngineLabels[key] ?? key} ${program.version}`)
        .join(", ");
}

export function shellQuote(text: string): string {
    if (/^[A-Za-z0-9_./-]+$/.test(text)) {
        return text;
    }
    return `'${text.replace(/'/g, `'\\''`)}'`;
}

const NotInstalledError = "it isn't installed on this computer";

// A program that isn't installed is no problem: the list of programs already says so.
export function getModelErrors(models: OfficeModels): string {
    return Object.entries(models?.engines ?? {})
        .filter(([, engine]) => !isBlank(engine.error) && engine.error !== NotInstalledError)
        .map(([key, engine]) => `${EngineLabels[key] ?? key}: ${tMessage(engine.error)}.`)
        .join(" ");
}

export function findModel(engine: OfficeEngineModels, model: string): OfficeModel {
    if (isBlank(model)) {
        return null;
    }
    return engine?.models?.find((item) => item.id === model || item.resolvedid === model);
}

const RemotePrefix = "ssh://";

export function splitRemoteDir(dir: string): { conn: string; path: string } {
    if (!dir?.startsWith(RemotePrefix)) {
        return { conn: "", path: dir ?? "" };
    }
    const rest = dir.slice(RemotePrefix.length);
    const slash = rest.indexOf("/");
    if (slash < 0) {
        return { conn: rest, path: "" };
    }
    const path = rest.slice(slash);
    return { conn: rest.slice(0, slash), path: path.startsWith("/~") ? path.slice(1) : path };
}

export function makeRemoteDir(conn: string, path: string): string {
    if (isBlank(conn)) {
        return path;
    }
    const start = path === "" || path.startsWith("/") ? "" : "/";
    return RemotePrefix + conn + start + path;
}

export function getProjectName(dir: string, remote: string): string {
    const { conn, path } = splitRemoteDir(isBlank(remote) ? dir : remote);
    const name = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
    return isBlank(conn) ? name : `${name} (${conn})`;
}

// The same office always looks the same in the same project.
export function getRoomSeed(officeId: string, projectName: string): number {
    return hashText(`${officeId}:${projectName}`) % 1000;
}

export function getTeamFileName(office: OfficeSetup): string {
    const name = office.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-");
    return `team-${name.replace(/^-|-$/g, "")}.json`;
}

// getToolInput shows a command as the person would type it, and anything else as the program sent it.
export function getToolInput(input: string): string {
    try {
        const { command, description } = JSON.parse(input);
        if (typeof command === "string") {
            return isBlank(description) ? command : `# ${String(description).replace(/\s+/g, " ")}\n${command}`;
        }
    } catch {
        // the beginning of something longer
    }
    return input;
}
