// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { getSettingsKeyAtom } from "@/app/store/global";
import { staticTabActiveAtom } from "@/app/store/tabactive";
import { cn } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import {
    canResume,
    getAgentBubble,
    getAgentLook,
    getAgentPose,
    getAgentScreen,
    getBoardTasks,
    getPresence,
    getPresent,
    getProjectName,
    getRoomSeed,
    getStatusLabel,
} from "./office-util";
import { LobbyHeight, WorkHeight, WorkWidth, type RoomKind } from "./officeroom";
import { OfficeScene, type ScenePosition } from "./officescene";

// on the screen, where a balloon in the middle of its agent would be cut
const EdgeWidth = 100;
const NarrowLobby = 620;
const NarrowLobbyPixels = 310;
// the part of the height that the lobby's room can take
const LobbyShare = 0.4;

type RoomPerson = {
    id: string;
    name: string;
    label: string;
    selected?: boolean;
    bubble?: { text: string; ask?: boolean };
};

// Every pixel of the drawing gets the same size on the screen, as long as there is place for more than one.
function snapScale(scale: number): number {
    const ratio = window.devicePixelRatio || 1;
    return scale > 1.2 ? Math.max(1, Math.floor(scale * ratio) / ratio) : scale;
}

function getRoomSize(kind: RoomKind, box: HTMLElement): { width: number; scale: number } {
    if (kind === "work") {
        const scale = Math.min(box.clientWidth / WorkWidth, box.clientHeight / WorkHeight);
        return { width: WorkWidth, scale: snapScale(scale) };
    }
    const fitting = box.clientWidth < NarrowLobby ? box.clientWidth / NarrowLobbyPixels : 2;
    const highest = ((box.offsetParent?.clientHeight ?? window.innerHeight) * LobbyShare) / LobbyHeight;
    const scale = Math.max(1, highest < fitting ? Math.floor(highest * 2) / 2 : fitting);
    return { width: Math.round(box.clientWidth / scale), scale };
}

const RoomFrame = ({
    kind,
    seed,
    visible,
    label,
    people,
    sceneRef,
    className,
    onSelect,
    onOpen,
}: {
    kind: RoomKind;
    seed: number;
    visible: boolean;
    label: string;
    people: RoomPerson[];
    sceneRef: React.RefObject<OfficeScene>;
    className?: string;
    onSelect: (id: string) => void;
    onOpen?: (id: string) => void;
}) => {
    const boxRef = React.useRef<HTMLDivElement>(null);
    const frameRef = React.useRef<HTMLDivElement>(null);
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const tagRefs = React.useRef<Record<string, HTMLButtonElement>>({});
    const tabActive = jotai.useAtomValue(staticTabActiveAtom);
    const [chat, setChat] = React.useState<{ id: string; text: string }>(null);
    const isRealTime = jotai.useAtomValue(getSettingsKeyAtom("office:realtime")) ?? false;

    // before the effects of whoever sets the people, so they find the scene
    React.useLayoutEffect(() => {
        let edge = EdgeWidth;
        const moveTags = (positions: ScenePosition[]) => {
            const { W, H } = sceneRef.current;
            for (const { id, x, y, atDesk } of positions) {
                const tag = tagRefs.current[id];
                if (tag == null) {
                    continue;
                }
                tag.style.left = `${(x / W) * 100}%`;
                tag.style.top = `${(y / H) * 100}%`;
                tag.style.width = `${(28 / W) * 100}%`;
                tag.style.height = `${(40 / H) * 100}%`;
                // a balloon above someone at a desk would cover the monitor
                tag.dataset.below = String(atDesk && y < H / 2);
                tag.dataset.side = x < edge ? "left" : x > W - edge ? "right" : "middle";
            }
        };
        const onChat = (id: string, text: string) => setChat(id == null ? null : { id, text });
        const scene = new OfficeScene(
            canvasRef.current,
            kind,
            seed,
            (positions) => {
                if (sceneRef.current != null) {
                    moveTags(positions);
                }
            },
            onChat
        );
        sceneRef.current = scene;
        const box = boxRef.current;
        const fit = () => {
            if (box.clientWidth === 0) {
                return;
            }
            const { width, scale } = getRoomSize(kind, box);
            edge = EdgeWidth / scale;
            if (width !== scene.W) {
                scene.resize(width);
            }
            frameRef.current.style.width = kind === "lobby" ? "100%" : `${WorkWidth * scale}px`;
            frameRef.current.style.height = `${scene.H * scale}px`;
        };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(box);
        if (box.offsetParent != null) {
            observer.observe(box.offsetParent);
        }
        return () => {
            observer.disconnect();
            scene.dispose();
        };
    }, [kind, sceneRef]);
    React.useEffect(() => {
        sceneRef.current.setRealTime(isRealTime);
    }, [isRealTime]);
    React.useEffect(() => {
        sceneRef.current.setSeed(seed);
    }, [seed]);
    React.useEffect(() => {
        sceneRef.current.setVisible(visible && tabActive);
    }, [visible, tabActive]);

    return (
        <div
            ref={boxRef}
            className={cn("flex shrink-0 items-center justify-center overflow-hidden", className)}
            onPointerEnter={() => sceneRef.current.wake()}
        >
            <div ref={frameRef} className="relative shrink-0">
                <canvas
                    ref={canvasRef}
                    className="block h-full w-full [image-rendering:pixelated]"
                    role="img"
                    aria-label={label}
                />
                {people.map((person) => {
                    const bubble = person.bubble ?? (chat?.id === person.id ? { text: t(chat.text) } : null);
                    return (
                        <button
                            key={person.id}
                            type="button"
                            ref={(elem) => {
                                tagRefs.current[person.id] = elem;
                            }}
                            className="group absolute -translate-x-1/2 -translate-y-full cursor-pointer"
                            aria-label={person.label}
                            onClick={() => onSelect(person.id)}
                            onDoubleClick={() => onOpen?.(person.id)}
                        >
                            <span
                                className={cn(
                                    "absolute top-full left-1/2 -translate-x-1/2 rounded px-1.5 text-xs whitespace-nowrap",
                                    person.selected ? "bg-accent-600" : "bg-black/80 group-hover:bg-accent-600"
                                )}
                            >
                                {person.name}
                            </span>
                            {bubble != null && (
                                <span
                                    className={cn(
                                        "absolute bottom-full left-1/2 z-10 -translate-x-1/2 rounded-md px-2 py-1 text-xs whitespace-nowrap text-black",
                                        "group-data-[below=true]:top-[calc(100%+20px)] group-data-[below=true]:bottom-auto",
                                        "group-data-[side=left]:left-0 group-data-[side=left]:translate-x-0",
                                        "group-data-[side=right]:right-0 group-data-[side=right]:left-auto group-data-[side=right]:translate-x-0",
                                        "ask" in bubble && bubble.ask ? "bg-warning font-medium" : "bg-white"
                                    )}
                                >
                                    {bubble.text}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export const Room = ({ model, run, visible }: { model: OfficeViewModel; run: OfficeRun; visible: boolean }) => {
    const sceneRef = React.useRef<OfficeScene>(null);
    const prevTurnsRef = React.useRef<string[]>(null);
    const [selected, setSelected] = jotai.useAtom(model.selectedAtom);
    const present = getPresent(run);
    React.useEffect(() => {
        const scene = sceneRef.current;
        scene.setState(
            getPresent(run).map((agent) => ({
                id: agent.id,
                look: getAgentLook(agent),
                screen: getAgentScreen(run, agent),
                pose: getAgentPose(run, agent),
                helpers: agent.helpers,
                isNew:
                    run.parts?.some((part) => part.agentid === agent.id) || run.suggestion?.agents?.includes(agent.id),
            })),
            getBoardTasks(run),
            canResume(run)
        );
        const turns = (run.turns ?? []).map((turn) => turn.agentid);
        if (turns.length > 0) {
            const prevTurns = prevTurnsRef.current ?? turns;
            const finished = prevTurns.find((id) => !turns.includes(id));
            const started = turns.find((id) => !prevTurns.includes(id));
            if (finished != null && started != null) {
                scene.visit(finished, started);
            }
            prevTurnsRef.current = turns;
        }
    }, [run]);
    return (
        <RoomFrame
            kind="work"
            seed={getRoomSeed(run.office?.id, getProjectName(run.dir, run.remote))}
            visible={visible}
            label={t("Office with the agents")}
            className="h-full w-full bg-black/30"
            sceneRef={sceneRef}
            people={present.map((agent) => ({
                id: agent.id,
                name: agent.name,
                label: `${agent.name}, ${getStatusLabel(run, agent)}`,
                selected: selected === agent.id,
                bubble: getAgentBubble(run, agent),
            }))}
            onSelect={setSelected}
            onOpen={(id) => model.openTerminal(id)}
        />
    );
};

// The wide room on top of the lobby, with everyone who takes part in the next goal.
export const LobbyRoom = ({
    team,
    seed,
    onSelect,
}: {
    team: OfficeAgent[];
    seed: number;
    onSelect?: (id: string) => void;
}) => {
    const sceneRef = React.useRef<OfficeScene>(null);
    const present = team.filter((agent) => getPresence(agent) !== "never");
    const key = present.map((agent) => `${agent.id}:${getAgentLook(agent)}`).join();
    React.useEffect(() => {
        const states = present.map((agent) => ({
            id: agent.id,
            look: getAgentLook(agent),
            pose: "resting" as const,
            isNew: true,
        }));
        sceneRef.current.setState(states, [], false);
    }, [key]);
    return (
        <RoomFrame
            kind="lobby"
            seed={seed}
            visible
            label={t("Lobby with the agents")}
            className="w-full"
            sceneRef={sceneRef}
            people={present.map((agent) => ({
                id: agent.id,
                name: agent.name,
                label: t("Settings of {0}", agent.name),
            }))}
            onSelect={(id) => onSelect?.(id)}
        />
    );
};
