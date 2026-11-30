// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { fireAndForget, stringToBase64 } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { getAgentInfo } from "./agentresume-util";
import type { TermWrap } from "./termwrap";

function sendToTerminal(blockId: string, text: string) {
    return RpcApi.ControllerInputCommand(TabRpcClient, { blockid: blockId, inputdata64: stringToBase64(text) });
}

const AgentResumeBannerInner = React.memo(function AgentResumeBannerInner({ termWrap }: { termWrap: TermWrap }) {
    const agentCmd = jotai.useAtomValue(termWrap.resumeAgentCmdAtom);
    const info = React.useMemo(() => getAgentInfo(agentCmd), [agentCmd]);
    if (agentCmd == null || info == null) {
        return null;
    }
    const blockId = termWrap.blockId;
    const resume = (cmd: string) => {
        globalStore.set(termWrap.resumeAgentCmdAtom, null);
        fireAndForget(() => sendToTerminal(blockId, cmd + "\r"));
        termWrap.terminal.focus();
    };
    const dismiss = () => {
        globalStore.set(termWrap.resumeAgentCmdAtom, null);
        fireAndForget(() =>
            RpcApi.SetMetaCommand(TabRpcClient, { oref: `block:${blockId}`, meta: { "term:agentcmd": null } })
        );
    };
    return (
        <div className="absolute right-3 top-2 z-[5] flex max-w-[calc(100%-24px)] items-center gap-2 rounded-md border border-accent/40 bg-modalbg/95 py-1 pl-2.5 pr-1 text-xs shadow-lg">
            <i className="fa-solid fa-clock-rotate-left text-accent" />
            <span className="min-w-0 truncate text-secondary" title={agentCmd}>
                {info.name} was running here when NyxTerm closed.
            </span>
            {info.options.map((opt, idx) => (
                <button
                    key={opt.cmd}
                    className={
                        idx === 0
                            ? "shrink-0 cursor-pointer rounded bg-accent/80 px-2 py-0.5 text-primary transition-colors hover:bg-accent"
                            : "shrink-0 cursor-pointer rounded px-2 py-0.5 text-secondary transition-colors hover:bg-muted/30 hover:text-foreground"
                    }
                    title={opt.cmd}
                    onClick={() => resume(opt.cmd)}
                >
                    {opt.label}
                </button>
            ))}
            <button
                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-muted/30 hover:text-foreground"
                title="Dismiss"
                onClick={dismiss}
            >
                <i className="fa-solid fa-xmark" />
            </button>
        </div>
    );
});
AgentResumeBannerInner.displayName = "AgentResumeBannerInner";

export const AgentResumeBanner = React.memo(function AgentResumeBanner({ termWrap }: { termWrap: TermWrap }) {
    if (termWrap == null) {
        return null;
    }
    return <AgentResumeBannerInner termWrap={termWrap} />;
});
AgentResumeBanner.displayName = "AgentResumeBanner";
