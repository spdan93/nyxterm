// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { getCharacter } from "./characters";
import { drawSmallScreen, type ScreenKind } from "./officescreens";

export const SceneWidth = 400;
export const SceneHeight = 244;

const FrameMs = 125;
// people who only rest move so little that a slow clock is enough, and after a while they stop completely
const RestingFrameMs = 2000;
const RestingFrames = 16;
const RestingLimitMs = 3 * 60 * 1000;
const WalkStep = 5;
const VisitTicks = 26;
const ChatFrames = 36;
const AisleY = 122;
const DoorSpot: Point = [15, 50];
const BoardSpot: Point = [308, 62];
const Seats: Point[] = [38, 106, 174, 242]
    .map((x): Point => [x, 104])
    .concat([38, 106, 174, 242].map((x): Point => [x, 200]));
const SeatOrder = [1, 0, 2, 5, 4, 6, 3, 7];
const Lounge: [number, number, "sofa" | "coffee" | "chat"][] = [
    [312, 154, "sofa"],
    [338, 154, "sofa"],
    [372, 78, "coffee"],
    [352, 80, "coffee"],
    [306, 196, "chat"],
    [326, 196, "chat"],
    [366, 190, "chat"],
    [386, 190, "chat"],
    [304, 110, "chat"],
    [326, 110, "chat"],
    [362, 120, "chat"],
    [384, 120, "chat"],
    [346, 226, "chat"],
    [372, 226, "chat"],
    [304, 226, "chat"],
    [324, 230, "chat"],
];
const SmallTalk = [
    "This coffee is strong",
    "Passed on the first try!",
    "Did you read the plan?",
    "Who touched the build?",
    "One more test...",
    "Nice commit",
    "It works on my desk",
    "Any cake left?",
];
const TaskColors = { todo: "#f0b64a", doing: "#2e9bff", done: "#5fd08a", bad: "#ff7a66" };

type Point = [number, number];
type Direction = "u" | "d" | "l" | "r";
export type ScenePose = "working" | "queued" | "needsyou" | "halted" | "board" | "resting";
export type SceneTask = "todo" | "doing" | "done" | "bad";
export type SceneAgentState = {
    id: string;
    look: string;
    screen: ScreenKind;
    pose: ScenePose;
    helpers?: number;
    isNew?: boolean;
};
export type ScenePosition = { id: string; x: number; y: number; atDesk: boolean };

type SceneAgent = SceneAgentState & {
    seat: number;
    spot: number;
    x: number;
    y: number;
    dir: Direction;
    path: Point[];
    visitTicks: number;
};

// People cross between the desks of the back row, which would block the way.
function gapX(x: number): number {
    return x > 280 ? x : Math.round((x - 4) / 68) * 68 + 4;
}

// The pixel-art room. Its timer runs only while the room is visible, slows down when everyone rests, and stops when
// nothing has happened for a while.
export class OfficeScene {
    ctx: CanvasRenderingContext2D;
    background: HTMLCanvasElement = null;
    agents: SceneAgent[] = [];
    tasks: SceneTask[] = [];
    dark = false;
    frame = 0;
    timer: ReturnType<typeof setInterval> = null;
    timerMs = 0;
    changedTs = 0;
    chatId: string = null;
    positionsKey = "";
    visible = true;
    stillMotion: boolean;
    onMove: (positions: ScenePosition[]) => void;
    onChat: (id: string, text: string) => void;

    constructor(
        canvas: HTMLCanvasElement,
        onMove: (positions: ScenePosition[]) => void,
        onChat: (id: string, text: string) => void
    ) {
        this.ctx = canvas.getContext("2d");
        this.onMove = onMove;
        this.onChat = onChat;
        this.stillMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    dispose() {
        this.stopTimer();
    }

    setVisible(visible: boolean) {
        this.visible = visible;
        if (!visible) {
            this.stopTimer();
            return;
        }
        this.changedTs = Date.now();
        this.redraw();
    }

    setState(states: SceneAgentState[], tasks: SceneTask[], dark: boolean) {
        const isFirst = this.agents.length === 0;
        const key = (items: SceneAgentState[]) => items.map((a) => `${a.id}:${a.pose}:${a.helpers ?? 0}`).join();
        if (key(states) !== key(this.agents) || dark !== this.dark) {
            this.changedTs = Date.now();
        }
        this.tasks = tasks;
        this.dark = dark;
        const needsSeat = (state: SceneAgentState) => state.pose !== "resting" && state.pose !== "board";
        const known = new Map(this.agents.map((agent) => [agent.id, agent]));
        const taken = new Set(states.filter(needsSeat).map((state) => known.get(state.id)?.seat));
        this.agents = states.map((state, idx) => {
            let seat: number = null;
            if (needsSeat(state)) {
                seat = known.get(state.id)?.seat ?? SeatOrder.find((n) => !taken.has(n)) ?? idx % Seats.length;
                taken.add(seat);
            }
            const spot = idx % Lounge.length;
            const existing = known.get(state.id);
            if (existing == null) {
                const [x, y] = state.isNew && !isFirst ? DoorSpot : Lounge[spot];
                const agent: SceneAgent = { ...state, seat, spot, x, y, dir: "d", path: [], visitTicks: 0 };
                this.goToPose(agent);
                return agent;
            }
            const changed = existing.pose !== state.pose || existing.seat !== seat;
            Object.assign(existing, state, { seat });
            if (changed) {
                this.goToPose(existing);
            }
            return existing;
        });
        this.redraw();
    }

    // Shows a hand-off: one agent walks over to the other's desk before going to its own place.
    visit(fromId: string, toId: string) {
        const from = this.agents.find((agent) => agent.id === fromId);
        const to = this.agents.find((agent) => agent.id === toId);
        if (from == null || to?.seat == null || from === to || this.stillMotion) {
            return;
        }
        const [x, y] = Seats[to.seat];
        from.visitTicks = VisitTicks;
        this.walkTo(from, [x + 20, y + 2]);
        this.redraw();
    }

    getPlace(agent: SceneAgent): Point {
        if (agent.pose === "board") {
            return BoardSpot;
        }
        if (agent.seat == null) {
            const [x, y] = Lounge[agent.spot];
            return [x, y];
        }
        return Seats[agent.seat];
    }

    goToPose(agent: SceneAgent) {
        agent.visitTicks = 0;
        this.walkTo(agent, this.getPlace(agent));
    }

    walkTo(agent: SceneAgent, [x, y]: Point) {
        if (this.stillMotion || (agent.x === x && agent.y === y)) {
            agent.x = x;
            agent.y = y;
            agent.path = [];
            this.settle(agent);
            return;
        }
        const path: Point[] = [];
        if (agent.y > 140 && agent.x < 280) {
            path.push([gapX(agent.x), agent.y], [gapX(agent.x), AisleY]);
        } else {
            path.push([agent.x, AisleY]);
        }
        if (y > 140 && x < 280) {
            path.push([gapX(x), AisleY], [gapX(x), y], [x, y]);
        } else {
            path.push([x, AisleY], [x, y]);
        }
        agent.path = path;
    }

    settle(agent: SceneAgent) {
        if (agent.visitTicks > 0 || agent.pose === "board") {
            agent.dir = "l";
            return;
        }
        if (agent.pose === "resting") {
            const kind = Lounge[agent.spot][2];
            const isOdd = agent.spot % 2 === 1;
            agent.dir = kind === "sofa" ? "d" : (kind === "chat") === isOdd ? "l" : "r";
            return;
        }
        agent.dir = agent.pose === "working" || agent.pose === "queued" ? "u" : "d";
    }

    isIdle(agent: SceneAgent): boolean {
        return agent.path.length === 0 && agent.visitTicks === 0;
    }

    isAsleep(agent: SceneAgent): boolean {
        return this.isIdle(agent) && (this.dark || Lounge[agent.spot][2] === "sofa");
    }

    redraw() {
        if (!this.visible) {
            return;
        }
        this.draw();
        this.updateTimer();
    }

    getFrameMs(): number {
        if (this.agents.some((agent) => !this.isIdle(agent))) {
            return FrameMs;
        }
        if (this.stillMotion) {
            return 0;
        }
        if (this.agents.some((agent) => agent.pose === "working")) {
            return FrameMs;
        }
        return Date.now() - this.changedTs < RestingLimitMs ? RestingFrameMs : 0;
    }

    updateTimer() {
        const frameMs = this.visible ? this.getFrameMs() : 0;
        if (frameMs === this.timerMs) {
            return;
        }
        this.stopTimer();
        if (frameMs === 0) {
            this.setChat(null);
            return;
        }
        this.timerMs = frameMs;
        this.timer = setInterval(() => this.tick(), frameMs);
    }

    stopTimer() {
        clearInterval(this.timer);
        this.timer = null;
        this.timerMs = 0;
    }

    tick() {
        const moving = this.agents.some((agent) => !this.isIdle(agent));
        this.frame += this.timerMs === FrameMs ? 1 : RestingFrames;
        for (const agent of this.agents) {
            this.stepAgent(agent);
        }
        if (moving || this.timerMs !== FrameMs || this.frame % 2 === 0) {
            this.draw();
        }
        this.updateChat();
        this.updateTimer();
    }

    updateChat() {
        const chatters = this.agents.filter(
            (agent) => agent.pose === "resting" && this.isIdle(agent) && !this.isAsleep(agent)
        );
        if (chatters.length < 2 || this.frame % (ChatFrames * 2) > ChatFrames) {
            this.setChat(null);
            return;
        }
        const round = Math.floor(this.frame / (ChatFrames * 2));
        this.setChat(chatters[round % chatters.length].id, SmallTalk[(round * 3) % SmallTalk.length]);
    }

    setChat(id: string, text = "") {
        if (id === this.chatId) {
            return;
        }
        this.chatId = id;
        this.onChat(id, text);
    }

    stepAgent(agent: SceneAgent) {
        if (agent.path.length === 0) {
            if (agent.visitTicks > 0 && --agent.visitTicks === 0) {
                this.goToPose(agent);
            }
            return;
        }
        let left = WalkStep;
        while (left > 0 && agent.path.length > 0) {
            const [x, y] = agent.path[0];
            const dx = x - agent.x;
            const dy = y - agent.y;
            const dist = Math.abs(dx) + Math.abs(dy);
            if (dist <= left) {
                agent.x = x;
                agent.y = y;
                agent.path.shift();
                left -= dist;
                continue;
            }
            if (dx !== 0) {
                agent.dir = dx < 0 ? "l" : "r";
                agent.x += Math.sign(dx) * Math.min(left, Math.abs(dx));
            } else {
                agent.dir = dy < 0 ? "u" : "d";
                agent.y += Math.sign(dy) * left;
            }
            left = 0;
        }
        if (agent.path.length === 0) {
            this.settle(agent);
        }
    }

    rect(color: string, x: number, y: number, w: number, h: number) {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
    }

    draw() {
        this.drawBackground();
        const items: [number, () => void][] = [];
        Seats.forEach(([x, y], idx) => {
            const sitter = this.agents.find((agent) => agent.seat === idx && this.isIdle(agent));
            items.push([y - 20, () => this.drawDesk([x, y], sitter)]);
            // from behind, the chair covers whoever sits on it; facing us, the person covers the chair
            items.push([sitter?.dir === "u" ? y + 1 : y - 1, () => this.drawChair(x, sitter != null ? y : y - 3)]);
            for (let i = 0; i < Math.min(sitter?.helpers ?? 0, 3); i++) {
                items.push([y + 2, () => this.drawHelper(x + [22, -20, 33][i], y + [2, 3, 8][i], i)]);
            }
        });
        items.push([150, () => this.drawSofa()], [186, () => this.drawTable()]);
        for (const agent of this.agents) {
            const onSofa = agent.pose === "resting" && Lounge[agent.spot][2] === "sofa";
            items.push([agent.y + (onSofa ? 1 : 0), () => this.drawPerson(agent)]);
        }
        items.sort((a, b) => a[0] - b[0]).forEach((item) => item[1]());
        if (this.dark) {
            this.rect("#050914a6", 0, 0, SceneWidth, SceneHeight);
            this.rect("#ff4d3d", 193, 3, 14, 5);
        }
        this.reportPositions();
    }

    reportPositions() {
        const key = this.agents.map((agent) => `${agent.id}:${agent.x}:${agent.y}:${this.isIdle(agent)}`).join();
        if (key === this.positionsKey) {
            return;
        }
        this.positionsKey = key;
        this.onMove(
            this.agents.map((agent) => ({
                id: agent.id,
                x: agent.x,
                y: agent.y,
                atDesk: agent.seat != null && this.isIdle(agent),
            }))
        );
    }

    drawBackground() {
        if (this.background == null) {
            this.background = document.createElement("canvas");
            this.background.width = SceneWidth;
            this.background.height = SceneHeight;
            const ctx = this.ctx;
            this.ctx = this.background.getContext("2d");
            this.drawRoom();
            this.ctx = ctx;
        }
        this.ctx.drawImage(this.background, 0, 0);
        this.tasks.slice(0, 10).forEach((task, i) => {
            this.rect(TaskColors[task], 263 + (i % 5) * 13, 9 + (i > 4 ? 12 : 0), 10, 9);
        });
    }

    drawRoom() {
        const r = this.rect.bind(this);
        r("#6b7fa8", 0, 0, SceneWidth, 40);
        r("#5f729b", 0, 0, SceneWidth, 3);
        r("#4d5f86", 0, 37, SceneWidth, 3);
        for (let y = 40; y < SceneHeight; y += 12)
            for (let x = 0; x < SceneWidth; x += 24) {
                r((x / 24 + (y - 40) / 12) & 1 ? "#caa57a" : "#c39c70", x, y, 24, 12);
                r("#b48c62", x, y + 11, 24, 1);
            }
        r("#3b2a1d", 4, 6, 22, 34);
        r("#8a5a34", 6, 8, 18, 32);
        r("#a9774a", 8, 11, 14, 10);
        r("#a9774a", 8, 24, 14, 12);
        r("#f0b64a", 20, 23, 2, 2);
        for (const x of [58, 126, 194]) {
            r("#e8edf7", x, 5, 28, 26);
            r("#132248", x + 2, 7, 24, 22);
            r("#e8edf7", x + 13, 7, 2, 22);
            r("#ffe9a8", x + 19, 10, 3, 3);
            r("#8fa6d8", x + 5, 12, 1, 1);
            r("#8fa6d8", x + 9, 19, 1, 1);
            r("#8fa6d8", x + 22, 22, 1, 1);
            r("#1d3160", x + 2, 24, 24, 5);
            r("#ffe9a8", x + 6, 25, 1, 1);
            r("#ffe9a8", x + 17, 26, 1, 1);
        }
        r("#5a3d27", 256, 4, 74, 32);
        r("#f4f1e6", 258, 6, 70, 28);
        r("#4d5f86", 284, 40, 1, SceneHeight);
        r("#38598f", 292, 122, 104, 104);
        r("#4a6fab", 295, 125, 98, 98);
        r("#5579b6", 299, 129, 90, 90);
        r("#7c5232", 344, 34, 52, 24);
        r("#a9774a", 342, 30, 56, 6);
        r("#6a4429", 369, 38, 1, 18);
        r("#2b2f37", 350, 10, 20, 21);
        r("#4a505c", 352, 12, 16, 7);
        r("#ff7a66", 354, 14, 2, 2);
        r("#5fd08a", 358, 14, 2, 2);
        r("#1a1c21", 354, 21, 12, 9);
        r("#f2f4fa", 358, 26, 4, 4);
        r("#f2f4fa", 376, 26, 4, 4);
        r("#d6604d", 382, 26, 4, 4);
        r("#c98f62", 388, 24, 6, 6);
        this.drawPlant(334, 40);
        this.drawPlant(284, 226);
        this.drawPlant(284, 118);
    }
    drawPlant(x: number, y: number) {
        const r = this.rect.bind(this);
        r("#2f7a4a", x, y - 18, 8, 12);
        r("#3f9c60", x - 3, y - 14, 5, 8);
        r("#3f9c60", x + 6, y - 16, 4, 8);
        r("#c96f4a", x, y - 6, 8, 7);
    }
    drawSofa() {
        const r = this.rect.bind(this);
        r("#0004", 298, 150, 56, 3);
        r("#b84a39", 298, 128, 56, 12);
        r("#d6604d", 302, 138, 48, 12);
        r("#b84a39", 325, 138, 1, 12);
        r("#c95543", 294, 134, 6, 17);
        r("#c95543", 352, 134, 6, 17);
    }
    drawTable() {
        const r = this.rect.bind(this);
        r("#0003", 338, 184, 18, 3);
        r("#a9774a", 337, 172, 20, 7);
        r("#7c5232", 337, 179, 20, 3);
        r("#7c5232", 340, 182, 2, 4);
        r("#7c5232", 352, 182, 2, 4);
        r("#f2f4fa", 341, 170, 4, 4);
        r("#d6604d", 349, 170, 4, 4);
    }
    drawDesk([x, y]: Point, agent: SceneAgent) {
        const r = this.rect.bind(this);
        r("#0004", x - 26, y - 19, 54, 4);
        r("#a9774a", x - 27, y - 33, 54, 12);
        r("#7c5232", x - 27, y - 21, 54, 6);
        r("#11141a", x - 20, y - 60, 40, 26);
        r("#11141a", x - 4, y - 34, 8, 3);
        r("#2b2f37", x - 7, y - 32, 14, 2);
        r("#f2f4fa", x + 21, y - 31, 4, 4);
        if (agent?.look === "designer") {
            r("#ee6fae", x - 25, y - 32, 3, 3);
            r("#6bd6c9", x - 22, y - 30, 3, 3);
        }
        drawSmallScreen(
            r,
            x - 18,
            y - 58,
            agent?.screen,
            this.dark ? "halted" : agent?.pose,
            this.frame,
            agent == null ? "" : getCharacter(agent.look).shirt
        );
    }
    drawChair(x: number, y: number) {
        const r = this.rect.bind(this);
        r("#0004", x - 9, y, 18, 3);
        r("#14161a", x - 8, y, 3, 2);
        r("#14161a", x + 5, y, 3, 2);
        r("#14161a", x - 1, y + 1, 3, 2);
        r("#3a414d", x - 7, y - 1, 14, 1);
        r("#3a414d", x - 1, y - 4, 2, 4);
        r("#262c38", x - 8, y - 6, 16, 3);
        r("#39445a", x - 7, y - 15, 14, 9);
        r("#4c5a75", x - 6, y - 14, 12, 2);
        r("#262c38", x - 10, y - 9, 2, 4);
        r("#262c38", x + 8, y - 9, 2, 4);
    }
    drawHelper(x: number, y: number, i: number) {
        const r = this.rect.bind(this),
            up = (this.frame + i * 3) % 8 < 4 ? 1 : 0;
        r("#0004", x - 4, y - 1, 9, 2);
        r("#8cc8ff", x - 4, y - 10 - up, 9, 8);
        r("#2e9bff", x - 4, y - 4 - up, 9, 2);
        r("#14161a", x - 2, y - 8 - up, 2, 2);
        r("#14161a", x + 2, y - 8 - up, 2, 2);
        r("#f07a3c", x, y - 13 - up, 1, 3);
        r("#ffd9bf", x - 1, y - 14 - up, 3, 1);
        r("#cfd6e4", x - 3, y - 2, 7, 1);
    }
    drawPerson(a: SceneAgent) {
        const f = this.frame,
            r = this.rect.bind(this),
            x = Math.round(a.x),
            c = getCharacter(a.look);
        const moving = a.path.length > 0,
            step = moving ? (f % 4 < 2 ? 1 : -1) : 0;
        const napping = this.isAsleep(a);
        const lounging = a.pose === "resting" && !moving,
            kind = lounging ? Lounge[a.spot][2] : "";
        const seated = a.seat != null && !moving && a.visitTicks === 0;
        const sit = kind === "sofa" ? 4 : seated ? 3 : 0,
            y = Math.round(a.y) - sit;
        const typing = a.pose === "working" && this.isIdle(a),
            back = a.dir === "u";
        if (!seated) r("#0005", x - 8, y - 1 + sit, 16, 3);
        r("#232a3d", x - 5, y - 7, 4, 6 + (step > 0 ? -2 : 0));
        r("#232a3d", x + 1, y - 7, 4, 6 + (step < 0 ? -2 : 0));
        r("#0d0f14", x - 5, y - 2 + (step > 0 ? -2 : 0), 4, 2);
        r("#0d0f14", x + 1, y - 2 + (step < 0 ? -2 : 0), 4, 2);
        const nod = lounging && !napping && (f + a.spot * 9) % 40 < 3 ? 1 : 0;
        const top = y - 17 - (moving && f % 2 ? 1 : 0);
        r(c.shirt, x - 6, top, 12, 11);
        if (!back) c.drawBody(r, x, top);
        r("#0003", x + 3, top, 3, 11);
        const hand = typing ? (f >> 1) % 2 : 0,
            sip = (kind === "coffee" || kind === "chat") && !napping;
        const drinking = sip && (f + a.spot * 23) % 60 < 14,
            head = top - 13 + nod;
        r(c.shirt, x - 8, top + 1, 2, 6);
        r(c.skin, x - 8, top + 7 - hand, 2, 2);
        if (a.pose === "needsyou" && !moving) {
            r(c.shirt, x + 7, top - 9, 2, 12);
            r(c.skin, x + 7, top - 12, 2, 3);
        } else if (!sip) {
            r(c.shirt, x + 6, top + 1, 2, 6);
            r(c.skin, x + 6, top + 6 + hand, 2, 2);
        }
        r(c.skin, x - 6, head + 2, 12, 11);
        r(c.hair, x - 7, head, 14, back ? 10 : 5);
        r(c.hair, x - 7, head + 4, 2, back ? 6 : 5);
        r(c.hair, x + 5, head + 4, 2, back ? 6 : 5);
        const look = a.dir === "l" ? -2 : a.dir === "r" ? 2 : 0;
        c.drawHead(r, x, head, look, back);
        if (back) return;
        const asleep = lounging && napping;
        if (asleep) {
            const z = (f >> 3) % 3;
            for (let i = 0; i <= z; i++) {
                const zx = x + 8 + i * 4,
                    zy = head - 2 - i * 5;
                r("#fff", zx, zy, 4, 1);
                r("#fff", zx + 2, zy + 1, 1, 1);
                r("#fff", zx + 1, zy + 2, 1, 1);
                r("#fff", zx, zy + 3, 4, 1);
            }
        }
        const blink = !asleep && (f + a.spot * 13) % 44 < 2,
            ey = head + (asleep || blink ? 9 : 7),
            eh = asleep || blink ? 1 : 3;
        r("#14161a", x - 4 + look, ey, 2, eh);
        r("#14161a", x + 2 + look, ey, 2, eh);
        r("#e8837a", x - 5, head + 10, 2, 1);
        r("#e8837a", x + 3, head + 10, 2, 1);
        if (sip) {
            const cx = drinking ? x + 1 + look : x + 6,
                cy = drinking ? head + 10 : top + 2;
            r(c.shirt, x + 6, top + 1, 2, 4);
            r(c.skin, cx + 2, cy + 3, 3, 2);
            r("#f2f4fa", cx, cy, 5, 5);
            r("#d6604d", cx, cy + 2, 5, 1);
            if (!drinking) {
                const s = (f >> 2) % 3;
                r("#ffffffaa", cx + 1, cy - 3 - s, 1, 2);
                r("#ffffff77", cx + 3, cy - 5 + s, 1, 2);
            }
        }
    }
}
