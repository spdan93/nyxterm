// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { drawHead, drawHeadBack, drawHeadRear, getCharacter, PortraitSize, type Rect } from "./characters";
import {
    DeskThings,
    hashText,
    LobbyHeight,
    RoomPainter,
    WorkHeight,
    WorkWidth,
    type RoomKind,
    type RoomTask,
} from "./officeroom";
import { drawSmallScreen, type ScreenKind } from "./officescreens";

const FrameMs = 125;
// while nobody works or walks, the sky and the people need fewer pictures
const CalmFrameMs = 250;
// after a while without news only the light of the day goes on
const StillFrameMs = 5 * 1000;
// a whole day of the office, half of it with the sun up
const DayMs = 30 * 60 * 1000;
const RestingLimitMs = 3 * 60 * 1000;
const WalkStep = 5;
const CatStep = 2;
const VisitFrames = 26;
const ChatFrames = 36;
const EnterDelayFrames = 7;
const SmallTeam = 5;
const FrontDesks = 4;
const WorkAisleY = 148;
const LobbyAisleY = 114;
const BoardSpot: Point = [292, 92];
const Seats: Point[] = [130, 226].flatMap((y) => [38, 106, 174, 242].map((x): Point => [x, y]));
const SeatOrder = [1, 0, 2, 3, 5, 4, 6, 7];
const WorkSpots: Spot[] = [
    [312, 180, "sofa"],
    [338, 180, "sofa"],
    [372, 104, "coffee"],
    [352, 106, "coffee"],
    [306, 222, "chat"],
    [326, 222, "chat"],
    [366, 216, "chat"],
    [386, 216, "chat"],
    [304, 136, "chat"],
    [326, 136, "chat"],
    [362, 146, "chat"],
    [384, 146, "chat"],
    [346, 252, "chat"],
    [372, 252, "chat"],
];
const WorkCatSpots: Point[] = [
    [322, 232],
    [72, 158],
    [208, 160],
    [276, 196],
    [140, 258],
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

type Point = [number, number];
type Spot = [number, number, "sofa" | "coffee" | "chat"];
type Direction = "u" | "d" | "l" | "r";
type Walker = { x: number; y: number; dir: Direction; path: Point[] };
export type ScenePose = "working" | "queued" | "needsyou" | "halted" | "board" | "resting";
export type SceneTask = RoomTask;
export type SceneAgentState = {
    id: string;
    look: string;
    screen?: ScreenKind;
    pose: ScenePose;
    helpers?: number;
    isNew?: boolean;
};
export type ScenePosition = { id: string; x: number; y: number; atDesk: boolean };

// how far down the item stands, how to draw it and whether it's a person
type SceneItem = [y: number, drawItem: () => void, isPerson?: boolean];

type SceneAgent = SceneAgentState &
    Walker & {
        seat: number;
        spot: number;
        visitFrames: number;
        waitFrames: number;
    };

// People cross between the desks, which would block the way.
function gapX(x: number): number {
    return x > 280 ? x : Math.round((x - 4) / 68) * 68 + 4;
}

// Every room of this computer shows the same hour, because it comes from the clock and not from when the room opened.
export function getOfficeHour(now: Date, isRealTime: boolean): number {
    if (isRealTime) {
        return now.getHours() + now.getMinutes() / 60;
    }
    return ((now.getTime() % DayMs) / DayMs) * 24;
}

function walk(walker: Walker, step: number) {
    let left = step;
    while (left > 0 && walker.path.length > 0) {
        const [x, y] = walker.path[0];
        const dx = x - walker.x;
        const dy = y - walker.y;
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist <= left) {
            walker.x = x;
            walker.y = y;
            walker.path.shift();
            left -= dist;
            continue;
        }
        if (dx !== 0) {
            walker.dir = dx < 0 ? "l" : "r";
            walker.x += Math.sign(dx) * Math.min(left, Math.abs(dx));
        } else {
            walker.dir = dy < 0 ? "u" : "d";
            walker.y += Math.sign(dy) * left;
        }
        left = 0;
    }
}

type Figure = {
    x: number;
    y: number;
    look: string;
    dir: Direction;
    // makes people nod, blink and drink at different times
    offset: number;
    frame: number;
    place: "" | "sofa" | "coffee" | "chat";
    moving?: boolean;
    seated?: boolean;
    typing?: boolean;
    asleep?: boolean;
    handUp?: boolean;
};

export function drawFigure(r: Rect, a: Figure) {
    const f = a.frame;
    const o = a.offset;
    const x = Math.round(a.x);
    const c = getCharacter(a.look);
    const step = a.moving ? (f % 4 < 2 ? 1 : -1) : 0;
    const sit = a.place === "sofa" ? 4 : a.seated ? 3 : 0;
    const y = Math.round(a.y) - sit;
    const back = a.dir === "u";
    if (!a.seated) r("#0005", x - 8, y - 1 + sit, 16, 3);
    r("#232a3d", x - 5, y - 7, 4, 6 + (step > 0 ? -2 : 0));
    r("#232a3d", x + 1, y - 7, 4, 6 + (step < 0 ? -2 : 0));
    r("#0d0f14", x - 5, y - 2 + (step > 0 ? -2 : 0), 4, 2);
    r("#0d0f14", x + 1, y - 2 + (step < 0 ? -2 : 0), 4, 2);
    const nod = a.place !== "" && !a.asleep && (f + o * 9) % 40 < 3 ? 1 : 0;
    const top = y - 17 - (a.moving && f % 2 ? 1 : 0);
    // the portrait's head, with its chin on the collar
    const headTop = top - 21 + nod;
    const onHead: Rect = (color, px, py, w, h) => r(color, x - PortraitSize / 2 + px, headTop + py, w, h);
    if (!back) drawHeadBack(onHead, c);
    r(c.shirt, x - 6, top, 12, 11);
    if (!back) c.drawRoomBody(r, x, top);
    r("#0003", x + 3, top, 3, 11);
    const hand = a.typing ? (f >> 1) % 2 : 0;
    const holds = c.drawRoomHeld != null;
    const sip = a.place === "coffee" && !a.asleep && !holds && o % 3 !== 1;
    const drinking = sip && (f + o * 23) % 60 < 14;
    r(c.shirt, x - 8, top + 1, 2, 6);
    r(c.skin, x - 8, top + 7 - hand, 2, 2);
    if (!sip) {
        r(c.shirt, x + 6, top + 1, 2, 6);
        r(c.skin, x + 6, top + 6 + hand, 2, 2);
    }
    const turn = a.dir === "l" ? -3 : a.dir === "r" ? 3 : 0;
    if (back) {
        drawHeadRear(onHead, c);
    } else {
        drawHead(onHead, c, { turn, closed: a.asleep || (f + o * 13) % 44 < 2 });
    }
    if (a.handUp) {
        // the free hand, clear of the head
        const side = holds ? -1 : 1;
        const arm = side < 0 ? x - 12 : x + 10;
        r(c.shirt, side < 0 ? x - 12 : x + 6, top + 1, 6, 2);
        r(c.shirt, arm, top - 9, 2, 10);
        r(c.skin, arm, top - 12, 2, 3);
    }
    if (back) return;
    c.drawRoomHeld?.(r, x, top);
    if (a.asleep) {
        const z = (f >> 3) % 3;
        for (let i = 0; i <= z; i++) {
            const zx = x + 12 + i * 4;
            const zy = headTop + 2 - i * 5;
            r("#fff", zx, zy, 4, 1);
            r("#fff", zx + 2, zy + 1, 1, 1);
            r("#fff", zx + 1, zy + 2, 1, 1);
            r("#fff", zx, zy + 3, 4, 1);
        }
    }
    if (!sip) return;
    const cx = drinking ? x + turn : x + 6;
    const cy = drinking ? top - 2 : top + 2;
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

// The pixel-art rooms with the people in them. The timer runs only while the room is visible, slows down when nobody
// works, and after a while without news only follows the light of the day.
export class OfficeScene extends RoomPainter {
    canvas: HTMLCanvasElement;
    people = document.createElement("canvas");
    agents: SceneAgent[] = [];
    tasks: SceneTask[] = [];
    spots: Spot[] = WorkSpots;
    catSpots: Point[] = WorkCatSpots;
    cat: Walker & { spot: number; wait: number };
    // a team that grew keeps all desks, because they don't come and go in the middle of the work
    deskCount = FrontDesks;
    sofaX = 0;
    tableX = 0;
    timer: ReturnType<typeof setInterval> = null;
    timerMs = 0;
    changedTs = Date.now();
    isRealTime = false;
    chatId: string = null;
    positionsKey = "";
    visible = true;
    // whoever is there when the room opens doesn't come in through the door
    started = false;
    onMove: (positions: ScenePosition[]) => void;
    onChat: (id: string, text: string) => void;

    constructor(
        canvas: HTMLCanvasElement,
        kind: RoomKind,
        seed: number,
        onMove: (positions: ScenePosition[]) => void,
        onChat: (id: string, text: string) => void
    ) {
        super();
        this.canvas = canvas;
        this.kind = kind;
        this.ctx = canvas.getContext("2d");
        this.onMove = onMove;
        this.onChat = onChat;
        this.still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        this.dress(seed);
        this.resize(WorkWidth);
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
        this.wake();
    }

    // Something happened or the user is here, so the room moves for some more time.
    wake() {
        this.changedTs = Date.now();
        this.redraw();
    }

    setSeed(seed: number) {
        if (seed === this.seed) {
            return;
        }
        this.dress(seed);
        this.wake();
    }

    resize(width: number) {
        const isLobby = this.kind === "lobby";
        this.W = isLobby ? width : WorkWidth;
        this.H = isLobby ? LobbyHeight : WorkHeight;
        this.FY = isLobby ? 84 : 66;
        this.canvas.width = this.W;
        this.canvas.height = this.H;
        if (isLobby) {
            this.furnishLobby();
        } else {
            this.windows = [38, 106, 174].map((x) => [x, 8, 60, 46]);
        }
        for (const agent of this.agents) {
            this.jumpTo(agent, this.getPlace(agent));
        }
        const [x, y] = this.catSpots[0];
        this.cat = { x, y, dir: "d", path: [], spot: 0, wait: 160 };
        this.redraw();
    }

    furnishLobby() {
        const w = this.W;
        const at = (part: number) => Math.round(w * part);
        const right = w > 560 ? 134 : 74;
        const count = Math.max(1, Math.floor((w - 40 - right) / 80));
        const step = (w - 40 - right) / count;
        this.windows = Array.from({ length: count }, (_, i) => [
            Math.round(40 + i * step),
            8,
            Math.round(step - 8),
            60,
        ]);
        const isNarrow = w < 430;
        const s = at(isNarrow ? 0.24 : 0.3);
        const t = at(isNarrow ? 0.67 : 0.6);
        this.sofaX = s;
        this.tableX = t;
        this.catSpots = [
            [s + 48, 134],
            [at(0.5), 140],
            [w - 66, 128],
            [s - 52, 112],
        ];
        if (isNarrow) {
            this.spots = [
                [s - 15, 121, "sofa"],
                [t - 17, 134, "chat"],
                [w - 44, 104, "coffee"],
                [t + 17, 134, "chat"],
                [s + 15, 121, "sofa"],
                [w - 22, 118, "coffee"],
                [at(0.43), 102, "chat"],
                [at(0.54), 102, "chat"],
                [at(0.38), 141, "chat"],
                [at(0.49), 141, "chat"],
                [w - 58, 138, "chat"],
                [w - 26, 140, "chat"],
                [18, 138, "chat"],
                [at(0.3), 140, "chat"],
            ];
            return;
        }
        this.spots = [
            [s - 13, 121, "sofa"],
            [t - 15, 128, "chat"],
            [w - 44, 106, "coffee"],
            [t + 15, 128, "chat"],
            [s + 13, 121, "sofa"],
            [w - 24, 108, "coffee"],
            [at(0.12), 130, "chat"],
            [at(0.12) + 24, 130, "chat"],
            [at(0.45), 104, "chat"],
            [at(0.45) + 24, 104, "chat"],
            [at(0.78), 132, "chat"],
            [at(0.78) + 24, 132, "chat"],
            [at(0.43), 141, "chat"],
            [at(0.71), 110, "chat"],
        ];
    }

    setState(states: SceneAgentState[], tasks: SceneTask[], halted: boolean) {
        const isFirst = !this.started;
        this.started = true;
        const key = (items: SceneAgentState[]) =>
            items.map((a) => `${a.id}:${a.pose}:${a.look}:${a.helpers ?? 0}`).join();
        if (key(states) !== key(this.agents) || halted !== this.halted) {
            this.changedTs = Date.now();
        }
        this.tasks = tasks;
        this.halted = halted;
        const needsSeat = (state: SceneAgentState) => state.pose !== "resting" && state.pose !== "board";
        if (states.length > SmallTeam || states.filter(needsSeat).length > FrontDesks) {
            this.deskCount = Seats.length;
        }
        const known = new Map(this.agents.map((agent) => [agent.id, agent]));
        const taken = new Set(states.filter(needsSeat).map((state) => known.get(state.id)?.seat));
        let entering = 0;
        this.agents = states.map((state, idx) => {
            let seat: number = null;
            if (needsSeat(state)) {
                const free = SeatOrder.find((n) => n < this.deskCount && !taken.has(n));
                seat = known.get(state.id)?.seat ?? free ?? idx % this.deskCount;
                taken.add(seat);
            }
            const spot = idx % this.spots.length;
            const existing = known.get(state.id);
            if (existing == null) {
                const agent: SceneAgent = {
                    ...state,
                    seat,
                    spot,
                    x: 17,
                    y: this.FY + 12,
                    dir: "d",
                    path: [],
                    visitFrames: 0,
                    waitFrames: 0,
                };
                if (state.isNew && !isFirst) {
                    agent.waitFrames = entering++ * EnterDelayFrames;
                } else {
                    this.jumpTo(agent, this.getSpot(agent));
                }
                this.goToPose(agent);
                return agent;
            }
            const changed = existing.pose !== state.pose || existing.seat !== seat || existing.spot !== spot;
            Object.assign(existing, state, { seat, spot });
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
        if (from == null || to?.seat == null || from === to || this.still) {
            return;
        }
        const [x, y] = Seats[to.seat];
        from.visitFrames = VisitFrames;
        this.walkTo(from, [x + 20, y + 2]);
        this.redraw();
    }

    getSpot(agent: SceneAgent): Point {
        const [x, y] = this.spots[agent.spot % this.spots.length];
        return [x, y];
    }

    getPlace(agent: SceneAgent): Point {
        if (agent.pose === "board") {
            return BoardSpot;
        }
        return agent.seat == null ? this.getSpot(agent) : Seats[agent.seat];
    }

    goToPose(agent: SceneAgent) {
        agent.visitFrames = 0;
        this.walkTo(agent, this.getPlace(agent));
    }

    jumpTo(agent: SceneAgent, [x, y]: Point) {
        agent.x = x;
        agent.y = y;
        agent.path = [];
        this.settle(agent);
    }

    walkTo(agent: SceneAgent, [x, y]: Point) {
        if (this.still || (agent.x === x && agent.y === y)) {
            this.jumpTo(agent, [x, y]);
            return;
        }
        if (this.kind === "lobby") {
            agent.path = [
                [agent.x, LobbyAisleY],
                [x, LobbyAisleY],
                [x, y],
            ];
            return;
        }
        const path: Point[] = [];
        if (agent.y > 166 && agent.x < 280) {
            path.push([gapX(agent.x), agent.y], [gapX(agent.x), WorkAisleY]);
        } else {
            path.push([agent.x, WorkAisleY]);
        }
        if (y > 166 && x < 280) {
            path.push([gapX(x), WorkAisleY], [gapX(x), y], [x, y]);
        } else {
            path.push([x, WorkAisleY], [x, y]);
        }
        agent.path = path;
    }

    settle(agent: SceneAgent) {
        if (agent.visitFrames > 0) {
            agent.dir = "l";
            return;
        }
        if (agent.pose === "board") {
            agent.dir = "u";
            return;
        }
        if (agent.pose !== "resting") {
            agent.dir = agent.pose === "working" || agent.pose === "queued" ? "u" : "d";
            return;
        }
        const place = this.getRestingPlace(agent);
        const isOdd = agent.spot % 2 === 1;
        agent.dir = place === "sofa" ? "d" : isOdd ? "l" : "r";
        if (this.kind === "lobby" && (agent.spot === 1 || agent.spot === 13)) {
            // these two talk to somebody on their right
            agent.dir = "r";
        }
    }

    getRestingPlace(agent: SceneAgent): Spot[2] {
        return this.spots[agent.spot % this.spots.length][2];
    }

    isIdle(agent: SceneAgent): boolean {
        return agent.path.length === 0 && agent.visitFrames === 0;
    }

    isAsleep(agent: SceneAgent): boolean {
        if (!this.isIdle(agent) || agent.pose !== "resting" || this.kind === "lobby") {
            return false;
        }
        return this.halted || (this.getRestingPlace(agent) === "sofa" && this.agents.some((a) => a.pose === "working"));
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
        if (this.still) {
            return StillFrameMs;
        }
        if (this.agents.some((agent) => agent.pose === "working")) {
            return FrameMs;
        }
        return Date.now() - this.changedTs < RestingLimitMs ? CalmFrameMs : StillFrameMs;
    }

    updateTimer() {
        const frameMs = this.visible ? this.getFrameMs() : 0;
        if (frameMs === this.timerMs) {
            return;
        }
        this.stopTimer();
        if (frameMs === 0) {
            return;
        }
        if (frameMs === StillFrameMs) {
            this.setChat(null);
        }
        this.timerMs = frameMs;
        this.timer = setInterval(() => this.tick(), frameMs);
    }

    setRealTime(isRealTime: boolean) {
        this.isRealTime = isRealTime;
        this.draw();
    }

    stopTimer() {
        clearInterval(this.timer);
        this.timer = null;
        this.timerMs = 0;
    }

    tick() {
        const moving = this.agents.some((agent) => !this.isIdle(agent));
        const frames = this.timerMs === FrameMs ? 1 : 2;
        this.f += frames;
        for (const agent of this.agents) {
            this.stepAgent(agent);
        }
        this.stepCat(frames);
        if (moving || this.timerMs !== FrameMs || this.f % 2 === 0) {
            this.draw();
        }
        if (this.timerMs !== StillFrameMs) {
            this.updateChat();
        }
        this.updateTimer();
    }

    updateChat() {
        const chatters = this.agents.filter(
            (agent) => agent.pose === "resting" && this.isIdle(agent) && !this.isAsleep(agent)
        );
        if (chatters.length < 2 || this.f % (ChatFrames * 2) > ChatFrames) {
            this.setChat(null);
            return;
        }
        const round = Math.floor(this.f / (ChatFrames * 2));
        this.setChat(chatters[(round * 3) % chatters.length].id, SmallTalk[(round * 3) % SmallTalk.length]);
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
            if (agent.visitFrames > 0 && --agent.visitFrames === 0) {
                this.goToPose(agent);
            }
            return;
        }
        if (agent.waitFrames > 0) {
            agent.waitFrames--;
            return;
        }
        walk(agent, WalkStep);
        if (agent.path.length === 0) {
            this.settle(agent);
        }
    }

    stepCat(frames: number) {
        const cat = this.cat;
        if (this.still) {
            return;
        }
        if (cat.path.length > 0) {
            walk(cat, CatStep * frames);
            cat.wait = 180 + (this.f % 90);
            return;
        }
        cat.wait -= frames;
        if (cat.wait > 0) {
            return;
        }
        cat.spot = (cat.spot + 1 + (this.f % 2)) % this.catSpots.length;
        const [x, y] = this.catSpots[cat.spot];
        const aisle = this.kind === "work" ? 150 : cat.y;
        cat.path = [
            [cat.x, aisle],
            [x, aisle],
            [x, y],
        ];
    }

    draw() {
        this.setHour(getOfficeHour(new Date(), this.isRealTime));
        this.lamps = [];
        this.drawShell(this.tasks);
        const items: SceneItem[] = this.kind === "lobby" ? this.getLobbyItems() : this.getWorkItems();
        for (const agent of this.agents) {
            const onSofa = agent.pose === "resting" && this.isIdle(agent) && this.getRestingPlace(agent) === "sofa";
            items.push([agent.y + (onSofa ? 1 : 0), () => this.drawPerson(agent), true]);
        }
        items.push([this.cat.y, () => this.drawCat()]);
        items.sort((a, b) => a[0] - b[0]).forEach((item) => item[1]());
        this.light(this.sky.dark > 0 ? this.drawPeopleLayer(items) : null);
        this.reportPositions();
    }

    // Only the people, without what is in front of them.
    drawPeopleLayer(items: SceneItem[]): HTMLCanvasElement {
        const { ctx, lamps, people } = this;
        people.width = this.W;
        people.height = this.H;
        this.ctx = people.getContext("2d");
        this.lamps = [];
        for (const [, drawItem, isPerson] of items) {
            this.ctx.globalCompositeOperation = isPerson ? "source-over" : "destination-out";
            drawItem();
        }
        this.ctx = ctx;
        this.lamps = lamps;
        return people;
    }

    reportPositions() {
        const key = `${this.W};${this.agents.map((a) => `${a.id}:${a.x}:${a.y}:${this.isIdle(a)}`).join()}`;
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

    getLobbyItems(): [number, () => void][] {
        const { W, FY, sofaX: s, tableX: t, plants: p } = this;
        const items: [number, () => void][] = [];
        const isWide = W >= 430;
        this.rug(s - 50, 104, 100, 32);
        for (const [x, , w] of isWide ? this.windows.slice(0, -1) : []) {
            items.push([FY + 3, () => this.windowPlant(x + w + 3)]);
        }
        items.push([FY + 6, () => this.coffee(W - 60, FY + 6)]);
        if (W > 560) {
            items.push([FY + 5, () => this.shelf(W - 126, FY + 5)], [FY + 8, () => this.thing(W - 88, FY + 8)]);
        } else if (isWide) {
            items.push([140, () => this.thing(W - 30, 146)]);
        }
        items.push(
            [117, () => this.sofa(s, 122)],
            [118, () => this.lamp(s - 42, 119)],
            [116, () => this.plant(s + 44, 118, p[0], 1)],
            [126, () => this.standingTable(t)]
        );
        if (isWide) {
            items.push(
                [148, () => this.plant(12, 146, p[2], 3)],
                [104, () => this.plant(Math.round(W * 0.52), 106, p[3], 4)],
                [146, () => this.plant(Math.round(W * 0.89), 148, p[4], 5)]
            );
        } else {
            items.push([FY + 6, () => this.plant(Math.round(W * 0.5), FY + 10, p[1], 2)]);
        }
        items.push([999, () => this.pendant(t, 20)]);
        if (W > 700) {
            items.push([999, () => this.pendant(Math.round(W * 0.8), 14)]);
        }
        return items;
    }

    getWorkItems(): [number, () => void][] {
        const { plants: p } = this;
        const items: [number, () => void][] = [];
        this.rug(292, 148, 104, 104);
        Seats.slice(0, this.deskCount).forEach(([x, y], idx) => {
            const owner = this.agents.find((agent) => agent.seat === idx);
            const sitter = owner != null && this.isIdle(owner) ? owner : null;
            items.push([y - 20, () => this.drawDesk([x, y], idx, owner, sitter)]);
            // from behind, the chair covers whoever sits on it; facing us, the person covers the chair
            items.push([sitter?.dir === "u" ? y + 1 : y - 1, () => this.chair(x, sitter != null ? y : y - 3)]);
            for (let i = 0; i < Math.min(sitter?.helpers ?? 0, 3); i++) {
                items.push([y + 2, () => this.helper(x + [22, -20, 33][i], y + [2, 3, 8][i], i)]);
            }
        });
        items.push(
            [92, () => this.coffee(342, 88)],
            [176, () => this.sofa(325, 181)],
            [212, () => this.lowTable(337, 210)],
            [264, () => this.thing(272, 266)],
            [90, () => this.plant(334, 92, p[1], 2)],
            [158, () => this.plant(284, 158, p[0], 1)],
            [268, () => this.plant(390, 268, p[3], 4)],
            [176, () => this.lamp(388, 178)],
            [182, () => this.plant(8, 186, p[4], 5)]
        );
        if (this.deskCount === FrontDesks) {
            items.push(
                [232, () => (this.front === "meeting" ? this.meeting() : this.pingpong())],
                [260, () => this.shelf(6, 262)],
                [262, () => this.plant(250, 264, p[5], 6)]
            );
        }
        return items;
    }

    // Each person has things of their own on the desk, always the same ones.
    drawDesk([x, y]: Point, idx: number, owner: SceneAgent, sitter: SceneAgent) {
        const variety = hashText((owner?.id ?? `empty${idx}`) + this.seed);
        const things = Object.values(DeskThings);
        this.desk(x, y, variety);
        const color = owner != null ? getCharacter(owner.look).shirt : "#d6604d";
        const first = owner != null ? (variety >>> 5) % things.length : (idx % 4) + 4;
        const put = (item: number, left: number) => {
            things[item](this.r, left, y - 24, item === 0 ? color : this.t.pot, this);
        };
        put(first, x - 27);
        if (owner != null) {
            put((first + 1 + ((variety >>> 9) % (things.length - 1))) % things.length, x + 20);
        }
        const pose = this.halted ? "halted" : sitter?.pose;
        drawSmallScreen(this.r, x - 18, y - 58, sitter?.screen, pose, this.f, color);
        if (sitter?.pose === "working") {
            this.lamps.push([x, y - 42, 26, "#6fb4ff"]);
        }
    }

    drawPerson(agent: SceneAgent) {
        const isIdle = this.isIdle(agent);
        const moving = agent.path.length > 0;
        drawFigure(this.r, {
            x: agent.x,
            y: agent.y,
            look: agent.look,
            dir: agent.dir,
            offset: agent.spot,
            frame: this.f,
            place: agent.pose === "resting" && !moving ? this.getRestingPlace(agent) : "",
            moving: moving && agent.waitFrames === 0,
            seated: agent.seat != null && isIdle,
            typing: agent.pose === "working" && isIdle,
            asleep: this.isAsleep(agent),
            handUp: agent.pose === "needsyou" && !moving,
        });
    }

    drawCat() {
        const { r, f, cat, furr } = this;
        const x = Math.round(cat.x);
        const y = Math.round(cat.y);
        const dark = this.getShade(furr);
        r("#0003", x - 7, y - 1, 14, 2);
        if (cat.path.length > 0) {
            const isLeft = cat.dir === "l";
            const head = isLeft ? x - 8 : x + 3;
            const up = f % 4 < 2 ? 1 : 0;
            r(furr, x - 5, y - 7, 10, 4);
            r(furr, head, y - 11, 5, 5);
            r(furr, head, y - 12, 1, 1);
            r(furr, head + 4, y - 12, 1, 1);
            r(dark, x - 5, y - 3, 2, 2 + up);
            r(dark, x + 3, y - 3, 2, 3 - up);
            r(furr, isLeft ? x + 5 : x - 7, y - 11, 2, 6);
            r("#14161a", isLeft ? x - 7 : x + 6, y - 9, 1, 1);
            return;
        }
        const breath = f % 24 < 12 ? 1 : 0;
        r(furr, x - 6, y - 6 - breath, 12, 6 + breath);
        r(furr, x - 7, y - 4, 14, 4);
        r(dark, x - 2, y - 6 - breath, 1, 2);
        r(dark, x + 1, y - 6 - breath, 1, 2);
        r(furr, x + 2, y - 7, 6, 5);
        r(furr, x + 2, y - 9, 2, 2);
        r(furr, x + 6, y - 9, 2, 2);
        r("#14161a", x + 3, y - 5, 1, 1);
        r("#14161a", x + 6, y - 5, 1, 1);
        r(dark, x - 7, y - 2, 9, 1);
    }
}
