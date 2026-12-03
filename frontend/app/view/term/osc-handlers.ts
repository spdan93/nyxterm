// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { getBlockMetaKeyAtom, getOverrideConfigAtom, globalStore, WOS } from "@/store/global";
import { base64ToString, fireAndForget } from "@/util/util";
import debug from "debug";
import { getAgentName } from "./agentresume-util";
import type { TermWrap } from "./termwrap";

const dlog = debug("wave:termwrap");

const Osc52MaxDecodedSize = 75 * 1024; // max clipboard size for OSC 52 (matches common terminal implementations)
const Osc52MaxRawLength = 128 * 1024; // includes selector + base64 + whitespace (rough check)

// OSC 16162 - Shell Integration Commands
// See aiprompts/wave-osc-16162.md for full documentation
export type ShellIntegrationStatus = "ready" | "running-command";

const ClaudeCodeRegex = /^claude\b/;

type Osc16162Command =
    | { command: "A"; data: Record<string, never> }
    | { command: "C"; data: { cmd64?: string; xcmd64?: string } }
    | {
          command: "M";
          data: {
              shell?: string;
              shellversion?: string;
              uname?: string;
              integration?: boolean;
              omz?: boolean;
              comp?: string;
          };
      }
    | { command: "D"; data: { exitcode?: number } }
    | { command: "I"; data: { inputempty?: boolean } }
    | { command: "R"; data: Record<string, never> };

function normalizeCmd(decodedCmd: string): string {
    let normalizedCmd = decodedCmd.trim();
    normalizedCmd = normalizedCmd.replace(/^env\s+/, "");
    normalizedCmd = normalizedCmd.replace(/^(?:\w+=(?:"[^"]*"|'[^']*'|\S+)\s+)*/, "");
    return normalizedCmd;
}

export function isClaudeCodeCommand(decodedCmd: string): boolean {
    if (!decodedCmd) {
        return false;
    }
    return ClaudeCodeRegex.test(normalizeCmd(decodedCmd));
}

// The shell also sends the line with aliases expanded ("cy" -> "claude --dangerously-skip-permissions"), which
// is only used to recognize agents; the typed line stays what the terminal shows.
export function getAgentCmdLine(decodedCmd: string, xcmd64: string): string {
    if (getAgentName(decodedCmd) != null || !xcmd64) {
        return decodedCmd;
    }
    try {
        const expanded = base64ToString(xcmd64);
        return getAgentName(expanded) != null ? expanded : decodedCmd;
    } catch (e) {
        return decodedCmd;
    }
}

// Persisted in block meta (unlike rtinfo) so that after the app restarts the terminal knows an agent
// was running and can offer to resume it.
function setAgentCmdMeta(blockId: string, agentCmd: string) {
    const current = globalStore.get(getBlockMetaKeyAtom(blockId, "term:agentcmd")) ?? null;
    if (current === agentCmd) {
        return;
    }
    fireAndForget(() =>
        RpcApi.SetMetaCommand(TabRpcClient, { oref: `block:${blockId}`, meta: { "term:agentcmd": agentCmd } })
    );
}

function handleShellIntegrationCommandStart(
    termWrap: TermWrap,
    blockId: string,
    cmd: { command: "C"; data: { cmd64?: string; xcmd64?: string } },
    rtInfo: ObjRTInfo // this is passed by reference and modified inside of this function
): void {
    rtInfo["shell:state"] = "running-command";
    globalStore.set(termWrap.shellIntegrationStatusAtom, "running-command");
    if (cmd.data.cmd64) {
        const decodedLen = Math.ceil(cmd.data.cmd64.length * 0.75);
        if (decodedLen > 8192) {
            rtInfo["shell:lastcmd"] = `# command too large (${decodedLen} bytes)`;
            globalStore.set(termWrap.lastCommandAtom, rtInfo["shell:lastcmd"]);
        } else {
            try {
                const decodedCmd = base64ToString(cmd.data.cmd64);
                rtInfo["shell:lastcmd"] = decodedCmd;
                globalStore.set(termWrap.lastCommandAtom, decodedCmd);
                const agentCmd = getAgentCmdLine(decodedCmd, cmd.data.xcmd64);
                const isCC = isClaudeCodeCommand(agentCmd);
                globalStore.set(termWrap.claudeCodeActiveAtom, isCC);
                setAgentCmdMeta(blockId, getAgentName(agentCmd));
                termWrap.agentStatus.commandStart(agentCmd);
                globalStore.set(termWrap.resumeAgentCmdAtom, null);
            } catch (e) {
                console.error("Error decoding cmd64:", e);
                rtInfo["shell:lastcmd"] = null;
                globalStore.set(termWrap.lastCommandAtom, null);
                globalStore.set(termWrap.claudeCodeActiveAtom, false);
            }
        }
    } else {
        rtInfo["shell:lastcmd"] = null;
        globalStore.set(termWrap.lastCommandAtom, null);
        globalStore.set(termWrap.claudeCodeActiveAtom, false);
        termWrap.agentStatus.commandStart(null);
    }
    rtInfo["shell:lastcmdexitcode"] = null;
}

// for xterm OSC handlers, we return true always because we "own" the OSC number.
// even if data is invalid we don't want to propagate to other handlers.
export function handleOsc52Command(data: string, blockId: string, loaded: boolean, termWrap: TermWrap): boolean {
    if (!loaded) {
        return true;
    }
    const osc52Mode = globalStore.get(getOverrideConfigAtom(blockId, "term:osc52")) ?? "focus";
    if (osc52Mode === "focus") {
        const isBlockFocused = termWrap.nodeModel ? globalStore.get(termWrap.nodeModel.isFocused) : false;
        if (!document.hasFocus() || !isBlockFocused) {
            console.log("OSC 52: rejected, window or block not focused");
            return true;
        }
    }
    if (!data || data.length === 0) {
        console.log("OSC 52: empty data received");
        return true;
    }
    if (data.length > Osc52MaxRawLength) {
        console.log("OSC 52: raw data too large", data.length);
        return true;
    }

    const semicolonIndex = data.indexOf(";");
    if (semicolonIndex === -1) {
        console.log("OSC 52: invalid format (no semicolon)", data.substring(0, 50));
        return true;
    }

    const clipboardSelection = data.substring(0, semicolonIndex);
    const base64Data = data.substring(semicolonIndex + 1);

    // clipboard query ("?") is not supported for security (prevents clipboard theft)
    if (base64Data === "?") {
        console.log("OSC 52: clipboard query not supported");
        return true;
    }

    if (base64Data.length === 0) {
        return true;
    }

    if (clipboardSelection.length > 10) {
        console.log("OSC 52: clipboard selection too long", clipboardSelection);
        return true;
    }

    const estimatedDecodedSize = Math.ceil(base64Data.length * 0.75);
    if (estimatedDecodedSize > Osc52MaxDecodedSize) {
        console.log("OSC 52: data too large", estimatedDecodedSize, "bytes");
        return true;
    }

    try {
        // strip whitespace from base64 data (some terminals chunk with newlines per RFC 4648)
        const cleanBase64Data = base64Data.replace(/\s+/g, "");
        const decodedText = base64ToString(cleanBase64Data);

        // validate actual decoded size (base64 estimate can be off for multi-byte UTF-8)
        const actualByteSize = new TextEncoder().encode(decodedText).length;
        if (actualByteSize > Osc52MaxDecodedSize) {
            console.log("OSC 52: decoded text too large", actualByteSize, "bytes");
            return true;
        }

        fireAndForget(async () => {
            try {
                await navigator.clipboard.writeText(decodedText);
                dlog("OSC 52: copied", decodedText.length, "characters to clipboard");
            } catch (err) {
                console.error("OSC 52: clipboard write failed:", err);
            }
        });
    } catch (e) {
        console.error("OSC 52: base64 decode error:", e);
    }

    return true;
}

// for xterm handlers, we return true always because we "own" OSC 7.
// even if it is invalid we dont want to propagate to other handlers
export function handleOsc7Command(data: string, blockId: string, loaded: boolean, termWrap?: TermWrap): boolean {
    if (!loaded) {
        return true;
    }
    if (data == null || data.length == 0) {
        console.log("Invalid OSC 7 command received (empty)");
        return true;
    }
    if (data.length > 1024) {
        console.log("Invalid OSC 7, data length too long", data.length);
        return true;
    }

    let pathPart: string;
    try {
        const url = new URL(data);
        if (url.protocol !== "file:") {
            console.log("Invalid OSC 7 command received (non-file protocol)", data);
            return true;
        }
        pathPart = decodeURIComponent(url.pathname);

        // Normalize double slashes at the beginning to single slash
        if (pathPart.startsWith("//")) {
            pathPart = pathPart.substring(1);
        }

        // Handle Windows paths (e.g., /C:/... or /D:\...)
        if (/^\/[a-zA-Z]:[\\/]/.test(pathPart)) {
            // Strip leading slash and normalize to forward slashes
            pathPart = pathPart.substring(1).replace(/\\/g, "/");
        }

        // Handle UNC paths (e.g., /\\server\share)
        if (pathPart.startsWith("/\\\\")) {
            // Strip leading slash but keep backslashes for UNC
            pathPart = pathPart.substring(1);
        }
    } catch (e) {
        console.log("Invalid OSC 7 command received (parse error)", data, e);
        return true;
    }

    // With shell integration, output of a running program (cat of a file, a remote log) could otherwise move the
    // block's cwd. The shell emits its own OSC 7 before reporting the command ended, so keep only the last one.
    if (termWrap != null && globalStore.get(termWrap.shellIntegrationStatusAtom) === "running-command") {
        termWrap.pendingOsc7Cwd = pathPart;
        return true;
    }
    applyOsc7Cwd(blockId, pathPart);
    return true;
}

function applyPendingOsc7Cwd(termWrap: TermWrap, blockId: string) {
    const pendingCwd = termWrap.pendingOsc7Cwd;
    if (pendingCwd == null) {
        return;
    }
    termWrap.pendingOsc7Cwd = null;
    applyOsc7Cwd(blockId, pendingCwd);
}

function applyOsc7Cwd(blockId: string, pathPart: string) {
    setTimeout(() => {
        fireAndForget(async () => {
            await RpcApi.SetMetaCommand(TabRpcClient, {
                oref: WOS.makeORef("block", blockId),
                meta: { "cmd:cwd": pathPart },
            });

            const rtInfo = { "shell:hascurcwd": true };
            const rtInfoData: CommandSetRTInfoData = {
                oref: WOS.makeORef("block", blockId),
                data: rtInfo,
            };
            await RpcApi.SetRTInfoCommand(TabRpcClient, rtInfoData).catch((e) =>
                console.log("error setting RT info", e)
            );
        });
    }, 0);
}

export function handleOsc16162Command(data: string, blockId: string, loaded: boolean, termWrap: TermWrap): boolean {
    const terminal = termWrap.terminal;
    if (!loaded) {
        return true;
    }
    if (!data || data.length === 0) {
        return true;
    }

    const parts = data.split(";");
    const commandStr = parts[0];
    const jsonDataStr = parts.length > 1 ? parts.slice(1).join(";") : null;
    let parsedData: Record<string, any> = {};
    if (jsonDataStr) {
        try {
            parsedData = JSON.parse(jsonDataStr);
        } catch (e) {
            console.error("Error parsing OSC 16162 JSON data:", e);
        }
    }

    const cmd: Osc16162Command = { command: commandStr, data: parsedData } as Osc16162Command;
    const rtInfo: ObjRTInfo = {};
    switch (cmd.command) {
        case "A": {
            applyPendingOsc7Cwd(termWrap, blockId);
            rtInfo["shell:state"] = "ready";
            globalStore.set(termWrap.shellIntegrationStatusAtom, "ready");
            globalStore.set(termWrap.claudeCodeActiveAtom, false);
            const marker = terminal.registerMarker(0);
            if (marker) {
                termWrap.promptMarkers.push(marker);
                // addTestMarkerDecoration(terminal, marker, termWrap);
                marker.onDispose(() => {
                    const idx = termWrap.promptMarkers.indexOf(marker);
                    if (idx !== -1) {
                        termWrap.promptMarkers.splice(idx, 1);
                    }
                });
            }
            break;
        }
        case "C":
            handleShellIntegrationCommandStart(termWrap, blockId, cmd, rtInfo);
            break;
        case "M":
            if (cmd.data.shell) {
                rtInfo["shell:type"] = cmd.data.shell;
                globalStore.set(termWrap.shellTypeAtom, cmd.data.shell);
            }
            if (cmd.data.shellversion) {
                rtInfo["shell:version"] = cmd.data.shellversion;
            }
            if (cmd.data.uname) {
                rtInfo["shell:uname"] = cmd.data.uname;
            }
            if (cmd.data.integration != null) {
                rtInfo["shell:integration"] = cmd.data.integration;
            }
            if (cmd.data.omz != null) {
                rtInfo["shell:omz"] = cmd.data.omz;
            }
            if (cmd.data.comp != null) {
                rtInfo["shell:comp"] = cmd.data.comp;
            }
            break;
        case "D":
            applyPendingOsc7Cwd(termWrap, blockId);
            globalStore.set(termWrap.claudeCodeActiveAtom, false);
            setAgentCmdMeta(blockId, null);
            termWrap.agentStatus.commandDone(cmd.data.exitcode);
            if (cmd.data.exitcode != null) {
                rtInfo["shell:lastcmdexitcode"] = cmd.data.exitcode;
            } else {
                rtInfo["shell:lastcmdexitcode"] = null;
            }
            break;
        case "I":
            if (cmd.data.inputempty != null) {
                rtInfo["shell:inputempty"] = cmd.data.inputempty;
            }
            break;
        case "R":
            applyPendingOsc7Cwd(termWrap, blockId);
            globalStore.set(termWrap.shellIntegrationStatusAtom, null);
            globalStore.set(termWrap.claudeCodeActiveAtom, false);
            if (terminal.buffer.active.type === "alternate") {
                terminal.write("\x1b[?1049l");
            }
            break;
    }

    if (Object.keys(rtInfo).length > 0) {
        setTimeout(() => {
            fireAndForget(async () => {
                const rtInfoData: CommandSetRTInfoData = {
                    oref: WOS.makeORef("block", blockId),
                    data: rtInfo,
                };
                await RpcApi.SetRTInfoCommand(TabRpcClient, rtInfoData).catch((e) =>
                    console.log("error setting RT info (OSC 16162)", e)
                );
            });
        }, 0);
    }

    return true;
}
