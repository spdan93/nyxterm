// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { getBlockMetaKeyAtom } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { fireAndForget, isBlank, stringToBase64 } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { getAgentInfo, getAutonomyFlag, withAutonomy } from "./agentresume-util";
import type { TermWrap } from "./termwrap";

const PrimaryBtnClass =
    "shrink-0 cursor-pointer rounded bg-accent/80 px-2 py-0.5 text-primary transition-colors hover:bg-accent";
const SecondaryBtnClass =
    "shrink-0 cursor-pointer rounded px-2 py-0.5 text-secondary transition-colors hover:bg-muted/30 hover:text-foreground";
const BannerClass =
    "absolute right-3 top-2 z-[5] flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-modalbg/95 py-1 pl-2.5 pr-1 text-xs shadow-lg";

function sendToTerminal(blockId: string, text: string) {
    return RpcApi.ControllerInputCommand(TabRpcClient, { blockid: blockId, inputdata64: stringToBase64(text) });
}

// Unchecked every time on purpose: running an agent without permission prompts is a choice made per start.
function AutonomyCheckbox({
    agentCmd,
    checked,
    onChange,
}: {
    agentCmd: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) {
    const flag = getAutonomyFlag(agentCmd);
    if (flag == null) {
        return null;
    }
    return (
        <label
            className="flex shrink-0 cursor-pointer select-none items-center gap-1 text-secondary hover:text-foreground"
            title={`Adds ${flag}: the agent runs commands and edits files without asking for permission.`}
        >
            <input
                type="checkbox"
                className="cursor-pointer accent-accent"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
            />
            Full autonomy
            {checked && <span className="text-warning">(no permission prompts)</span>}
        </label>
    );
}

function DismissButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-muted/30 hover:text-foreground"
            title="Dismiss"
            onClick={onClick}
        >
            <i className="fa-solid fa-xmark" />
        </button>
    );
}

const AgentResumeBannerInner = React.memo(function AgentResumeBannerInner({ termWrap }: { termWrap: TermWrap }) {
    const agentCmd = jotai.useAtomValue(termWrap.resumeAgentCmdAtom);
    const [autonomy, setAutonomy] = React.useState(false);
    const info = React.useMemo(() => getAgentInfo(agentCmd), [agentCmd]);
    if (agentCmd == null || info == null) {
        return null;
    }
    const blockId = termWrap.blockId;
    const resume = (cmd: string) => {
        globalStore.set(termWrap.resumeAgentCmdAtom, null);
        fireAndForget(() => sendToTerminal(blockId, (autonomy ? withAutonomy(cmd) : cmd) + "\r"));
        termWrap.terminal.focus();
    };
    const dismiss = () => {
        globalStore.set(termWrap.resumeAgentCmdAtom, null);
        fireAndForget(() =>
            RpcApi.SetMetaCommand(TabRpcClient, { oref: `block:${blockId}`, meta: { "term:agentcmd": null } })
        );
    };
    return (
        <div className={BannerClass}>
            <i className="fa-solid fa-clock-rotate-left text-accent" />
            <span className="min-w-0 truncate text-secondary" title={agentCmd}>
                {info.name} was running here when NyxTerm closed.
            </span>
            {info.options.map((opt, idx) => (
                <button
                    key={opt.cmd}
                    className={idx === 0 ? PrimaryBtnClass : SecondaryBtnClass}
                    title={autonomy ? withAutonomy(opt.cmd) : opt.cmd}
                    onClick={() => resume(opt.cmd)}
                >
                    {opt.label}
                </button>
            ))}
            <AutonomyCheckbox agentCmd={info.options[0]?.cmd} checked={autonomy} onChange={setAutonomy} />
            <DismissButton onClick={dismiss} />
        </div>
    );
});
AgentResumeBannerInner.displayName = "AgentResumeBannerInner";

// The agent a trusted .nyxterm/workspace.json suggests. It is kept in the block's meta so the offer
// survives a reload, and cleared once the agent is started or the offer dismissed.
const SuggestedAgentBanner = React.memo(function SuggestedAgentBanner({ termWrap }: { termWrap: TermWrap }) {
    const blockId = termWrap.blockId;
    const agentCmd = jotai.useAtomValue(getBlockMetaKeyAtom(blockId, "term:suggestagent"));
    const resumeCmd = jotai.useAtomValue(termWrap.resumeAgentCmdAtom);
    const shellState = jotai.useAtomValue(termWrap.shellIntegrationStatusAtom);
    const [autonomy, setAutonomy] = React.useState(false);
    // both banners sit in the same corner and the resume offer is the more specific one; while a command
    // runs (maybe the agent, started by hand) Start would type into it
    if (isBlank(agentCmd) || resumeCmd != null || shellState === "running-command") {
        return null;
    }
    const name = getAgentInfo(agentCmd)?.name ?? agentCmd.split(/\s+/)[0];
    const cmd = autonomy ? withAutonomy(agentCmd) : agentCmd;
    const clear = () =>
        RpcApi.SetMetaCommand(TabRpcClient, { oref: `block:${blockId}`, meta: { "term:suggestagent": null } });
    const start = () => {
        fireAndForget(async () => {
            await clear();
            await sendToTerminal(blockId, cmd + "\r");
        });
        termWrap.terminal.focus();
    };
    return (
        <div className={BannerClass}>
            <i className="fa-solid fa-robot text-accent" />
            <span className="min-w-0 truncate text-secondary" title={agentCmd}>
                This project uses {name}.
            </span>
            <button className={PrimaryBtnClass} title={cmd} onClick={start}>
                Start {name}
            </button>
            <AutonomyCheckbox agentCmd={agentCmd} checked={autonomy} onChange={setAutonomy} />
            <DismissButton onClick={() => fireAndForget(clear)} />
        </div>
    );
});
SuggestedAgentBanner.displayName = "SuggestedAgentBanner";

export const AgentResumeBanner = React.memo(function AgentResumeBanner({ termWrap }: { termWrap: TermWrap }) {
    if (termWrap == null) {
        return null;
    }
    return (
        <>
            <AgentResumeBannerInner termWrap={termWrap} />
            <SuggestedAgentBanner termWrap={termWrap} />
        </>
    );
});
AgentResumeBanner.displayName = "AgentResumeBanner";
