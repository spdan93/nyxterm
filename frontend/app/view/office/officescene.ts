// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { getCharacter } from "./characters";

export const SceneWidth = 320;
export const SceneHeight = 184;

const FrameMs = 125;
const AisleY = 106;
const WalkStep = 5;
const VisitTicks = 32;
const BoardSpot: Point = [262, 58];
const Seats: [number, number, "u" | "d"][] = [
    [34, 76, "u"],
    [88, 76, "u"],
    [142, 76, "u"],
    [196, 76, "u"],
    [34, 134, "d"],
    [88, 134, "d"],
    [142, 134, "d"],
    [196, 134, "d"],
];
const LoungeSpots: Point[] = [
    [245, 150],
    [274, 150],
    [303, 150],
    [250, 100],
    [272, 112],
    [296, 100],
    [240, 128],
    [306, 128],
    [22, 174],
    [58, 174],
    [94, 174],
    [130, 174],
    [166, 174],
    [202, 174],
    [222, 116],
    [222, 146],
];
const TaskColors = { todo: "#f0b64a", done: "#5fd08a", doing: "#2e9bff" };

type Point = [number, number];
type Direction = "u" | "d" | "l" | "r";
export type ScenePose = "working" | "needsyou" | "board" | "resting";
export type SceneTask = "todo" | "doing" | "done";

type SceneAgent = {
    id: string;
    look: string;
    // place in the lounge; there are fewer desks, but only one agent works at a time
    spot: number;
    seat: number;
    x: number;
    y: number;
    dir: Direction;
    path: Point[];
    pose: ScenePose;
    visitTicks: number;
    visiting: string;
};

export type SceneAgentState = { id: string; look: string; pose: ScenePose };
export type ScenePosition = { id: string; x: number; y: number };

// The pixel-art room. It draws only when something changed, and its timer runs only while someone is walking or
// typing, so an office that is waiting costs nothing.
export class OfficeScene {
    ctx: CanvasRenderingContext2D;
    agents: SceneAgent[] = [];
    tasks: SceneTask[] = [];
    frame = 0;
    timer: ReturnType<typeof setInterval> = null;
    visible = true;
    stillMotion: boolean;
    onMove: (positions: ScenePosition[]) => void;

    constructor(canvas: HTMLCanvasElement, onMove: (positions: ScenePosition[]) => void) {
        this.ctx = canvas.getContext("2d");
        this.onMove = onMove;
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
        this.redraw();
    }

    setState(states: SceneAgentState[], tasks: SceneTask[]) {
        this.tasks = tasks;
        this.agents = states.map((state, idx) => {
            const existing = this.agents.find((agent) => agent.id === state.id);
            if (existing == null) {
                const [x, y] = LoungeSpots[idx % LoungeSpots.length];
                const agent: SceneAgent = {
                    id: state.id,
                    look: state.look,
                    spot: idx,
                    seat: idx % Seats.length,
                    x,
                    y,
                    dir: "d",
                    path: [],
                    pose: state.pose,
                    visitTicks: 0,
                    visiting: null,
                };
                this.goToPose(agent);
                return agent;
            }
            if (existing.pose !== state.pose) {
                existing.pose = state.pose;
                if (existing.visiting == null) {
                    this.goToPose(existing);
                }
            }
            return existing;
        });
        this.redraw();
    }

    // Shows a hand-off: one agent walks over to the other's desk before going to its own place.
    visit(fromId: string, toId: string) {
        const from = this.agents.find((agent) => agent.id === fromId);
        const to = this.agents.find((agent) => agent.id === toId);
        if (from == null || to == null || from === to || this.stillMotion) {
            return;
        }
        const [x, y, side] = Seats[to.seat];
        from.visiting = toId;
        from.visitTicks = VisitTicks;
        this.walkTo(from, [x + 17, y + (side === "u" ? 6 : -6)]);
        this.redraw();
    }

    goToPose(agent: SceneAgent) {
        if (agent.pose === "resting") {
            this.walkTo(agent, LoungeSpots[agent.spot % LoungeSpots.length]);
            return;
        }
        if (agent.pose === "board") {
            this.walkTo(agent, BoardSpot);
            return;
        }
        const [x, y] = Seats[agent.seat];
        this.walkTo(agent, [x, y]);
    }

    walkTo(agent: SceneAgent, [x, y]: Point) {
        if (agent.x === x && agent.y === y) {
            agent.path = [];
            this.settle(agent);
            return;
        }
        if (this.stillMotion) {
            agent.x = x;
            agent.y = y;
            agent.path = [];
            this.settle(agent);
            return;
        }
        agent.path = [
            [agent.x, AisleY],
            [x, AisleY],
            [x, y],
        ];
    }

    settle(agent: SceneAgent) {
        if (agent.visiting != null) {
            agent.dir = "l";
            return;
        }
        if (agent.pose === "board") {
            agent.dir = "u";
            return;
        }
        agent.dir = agent.pose === "resting" ? "d" : Seats[agent.seat][2];
    }

    redraw() {
        if (!this.visible) {
            return;
        }
        this.draw();
        this.updateTimer();
    }

    isMoving(): boolean {
        return this.agents.some((agent) => agent.path.length > 0 || agent.visiting != null);
    }

    updateTimer() {
        const animated =
            this.isMoving() || (!this.stillMotion && this.agents.some((agent) => agent.pose === "working"));
        if (!animated || !this.visible) {
            this.stopTimer();
            return;
        }
        if (this.timer == null) {
            this.timer = setInterval(() => this.tick(), FrameMs);
        }
    }

    stopTimer() {
        if (this.timer != null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    tick() {
        this.frame++;
        const moving = this.isMoving();
        for (const agent of this.agents) {
            this.stepAgent(agent);
        }
        if (moving || this.frame % 4 === 0) {
            this.draw();
        }
        this.updateTimer();
    }

    stepAgent(agent: SceneAgent) {
        if (agent.path.length === 0) {
            if (agent.visiting == null) {
                return;
            }
            agent.visitTicks--;
            if (agent.visitTicks <= 0) {
                agent.visiting = null;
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
                agent.x += Math.sign(dx) * left;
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
        this.drawRoom();
        const items: [number, () => void][] = Seats.map((seat, idx) => {
            const agent = this.agents.find(
                (a) => a.seat === idx && a.pose !== "resting" && a.path.length === 0 && a.visiting == null
            );
            return [seat[2] === "u" ? seat[1] - 20 : seat[1] + 4, () => this.drawDesk(seat, agent)];
        });
        items.push([132, () => this.drawSofa()]);
        for (const agent of this.agents) {
            items.push([agent.y, () => this.drawPerson(agent)]);
        }
        items.sort((a, b) => a[0] - b[0]).forEach((item) => item[1]());
        this.onMove(this.agents.map(({ id, x, y }) => ({ id, x, y })));
    }

    drawRoom() {
        const [w, h] = [SceneWidth, SceneHeight];
        this.rect("#6b7fa8", 0, 0, w, 36);
        this.rect("#4d5f86", 0, 33, w, 3);
        for (let y = 36; y < h; y += 12) {
            for (let x = 0; x < w; x += 24) {
                this.rect((x / 24 + y / 12) & 1 ? "#caa57a" : "#c39c70", x, y, 24, 12);
                this.rect("#b48c62", x, y + 11, 24, 1);
            }
        }
        for (const x of [8, 62, 116, 170]) {
            this.rect("#e8edf7", x + 2, 4, 48, 1);
        }
        for (const x of [61, 115, 169]) {
            this.rect("#e8edf7", x - 5, 5, 12, 22);
            this.rect("#132248", x - 4, 6, 10, 20);
            this.rect("#ffe9a8", x + 1, 9, 2, 2);
            this.rect("#8fa6d8", x - 3, 14, 1, 1);
            this.rect("#8fa6d8", x + 3, 20, 1, 1);
        }
        this.rect("#38598f", 228, 88, 90, 82);
        this.rect("#4a6fab", 231, 91, 84, 76);
        this.rect("#5a3d27", 232, 5, 60, 29);
        this.rect("#f4f1e6", 234, 7, 56, 25);
        this.tasks.slice(0, 10).forEach((task, i) => {
            this.rect(TaskColors[task], 238 + (i % 5) * 10, 10 + (i > 4 ? 11 : 0), 8, 8);
        });
        this.rect("#2b2f37", 298, 14, 17, 34);
        this.rect("#4a505c", 300, 17, 13, 9);
        this.rect("#ff7a66", 302, 29, 3, 3);
        this.rect("#1a1c21", 301, 34, 11, 9);
        this.rect("#f2f4fa", 305, 38, 4, 5);
        this.rect("#2f7a4a", 222, 20, 10, 18);
        this.rect("#3f9c60", 219, 24, 6, 10);
        this.rect("#c96f4a", 222, 38, 10, 9);
        this.rect("#2f7a4a", 6, 92, 8, 12);
        this.rect("#3f9c60", 3, 95, 5, 8);
        this.rect("#c96f4a", 6, 104, 8, 7);
    }

    drawSofa() {
        this.rect("#0004", 245, 132, 56, 3);
        this.rect("#d6604d", 244, 118, 58, 13);
        this.rect("#b84a39", 244, 112, 58, 8);
        this.rect("#b84a39", 240, 116, 6, 16);
        this.rect("#b84a39", 300, 116, 6, 16);
    }

    drawDesk([x, y, side]: [number, number, "u" | "d"], agent: SceneAgent) {
        const working = agent?.pose === "working";
        const waiting = agent?.pose === "needsyou";
        const screen = waiting ? "#f0b64a" : working ? "#2e9bff" : "#26303f";
        if (side === "u") {
            this.rect("#0004", x - 22, y - 19, 46, 4);
            this.rect("#a9774a", x - 23, y - 34, 46, 12);
            this.rect("#7c5232", x - 23, y - 22, 46, 5);
            this.rect("#11141a", x - 11, y - 48, 22, 15);
            this.rect(screen, x - 9, y - 46, 18, 10);
            if (working) {
                this.rect("#bfe0ff", x - 7, y - 44, 8, 1);
                this.rect("#bfe0ff", x - 7, y - 41, 12, 1);
            }
            this.rect("#11141a", x - 3, y - 33, 6, 2);
            this.rect("#f2f4fa", x + 15, y - 31, 4, 4);
            return;
        }
        this.rect("#0004", x - 22, y + 17, 46, 3);
        this.rect("#a9774a", x - 23, y - 3, 46, 9);
        this.rect("#7c5232", x - 23, y + 6, 46, 12);
        this.rect("#1b2029", x - 11, y - 12, 22, 14);
        this.rect("#2b323f", x - 9, y - 10, 18, 10);
        this.rect(screen, x - 1, y - 6, 2, 2);
        this.rect("#5fae68", x + 15, y - 9, 5, 5);
        this.rect("#d8d3c8", x + 16, y - 4, 3, 3);
    }

    drawPerson(agent: SceneAgent) {
        const f = this.frame;
        const x = Math.round(agent.x);
        const y = Math.round(agent.y);
        const character = getCharacter(agent.look);
        const { shirt, hair, skin } = character;
        const rect = this.rect.bind(this);
        const moving = agent.path.length > 0;
        const step = moving ? (f % 4 < 2 ? 1 : -1) : 0;
        const typing = agent.pose === "working" && !moving && agent.visiting == null;
        const back = agent.dir === "u";
        this.rect("#0005", x - 8, y - 1, 16, 3);
        this.rect("#232a3d", x - 5, y - 7, 4, 6 + (step > 0 ? -2 : 0));
        this.rect("#232a3d", x + 1, y - 7, 4, 6 + (step < 0 ? -2 : 0));
        this.rect("#0d0f14", x - 5, y - 2 + (step > 0 ? -2 : 0), 4, 2);
        this.rect("#0d0f14", x + 1, y - 2 + (step < 0 ? -2 : 0), 4, 2);
        const top = y - 17 - (moving && f % 2 ? 1 : 0);
        this.rect(shirt, x - 6, top, 12, 11);
        if (!back) {
            character.drawBody(rect, x, top);
        }
        this.rect("#0003", x + 3, top, 3, 11);
        const hand = typing ? (f >> 2) % 2 : 0;
        this.rect(shirt, x - 8, top + 1, 2, 6);
        this.rect(skin, x - 8, top + 7 - hand, 2, 2);
        const head = top - 13;
        if (agent.pose === "needsyou" && !moving) {
            this.rect(shirt, x + 7, top - 9, 2, 12);
            this.rect(skin, x + 7, top - 12, 2, 3);
        } else {
            this.rect(shirt, x + 6, top + 1, 2, 6);
            this.rect(skin, x + 6, top + 6 + hand, 2, 2);
        }
        this.rect(skin, x - 6, head + 2, 12, 11);
        this.rect(hair, x - 7, head, 14, back ? 10 : 5);
        this.rect(hair, x - 7, head + 4, 2, back ? 6 : 5);
        this.rect(hair, x + 5, head + 4, 2, back ? 6 : 5);
        if (back) {
            character.drawHead(rect, x, head, 0, true);
            return;
        }
        const look = agent.dir === "l" ? -2 : agent.dir === "r" ? 2 : 0;
        const asleep = agent.pose === "resting" && !moving && agent.visiting == null;
        if (asleep) {
            this.rect("#fff", x + 9, head - 3, 4, 1);
            this.rect("#fff", x + 11, head - 2, 1, 1);
            this.rect("#fff", x + 10, head - 1, 1, 1);
            this.rect("#fff", x + 9, head, 4, 1);
        }
        character.drawHead(rect, x, head, look, false);
        const eyeY = head + (asleep ? 9 : 7);
        const eyeH = asleep ? 1 : 3;
        this.rect("#14161a", x - 4 + look, eyeY, 2, eyeH);
        this.rect("#14161a", x + 2 + look, eyeY, 2, eyeH);
        this.rect("#e8837a", x - 5, head + 10, 2, 1);
        this.rect("#e8837a", x + 3, head + 10, 2, 1);
    }
}
