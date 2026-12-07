// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { Modal } from "@/app/modals/modal";
import { createBlock, getApi } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { modalsModel } from "@/app/store/modalmodel";
import { AgentRow, AgentsEnv, loadAgentRows } from "@/app/view/agents/agents";
import { useWaveEnv } from "@/app/waveenv/waveenv";
import { getLayoutModelForStaticTab } from "@/layout/index";
import { PLATFORM, PlatformWindows } from "@/util/platformutil";
import { fireAndForget } from "@/util/util";
import { useEffect, useState } from "react";

export const UpdateModalName = "UpdateModal";

type UpdateModalProps = {
    info: AppUpdateInfo;
};

const UpdateCommand = ({ command }: { command: string }) => {
    const [copied, setCopied] = useState(false);
    const copy = () => {
        fireAndForget(async () => {
            await navigator.clipboard.writeText(command);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        });
    };
    return (
        <div className="flex items-center gap-2 rounded bg-black/40 border border-border pl-3 pr-1 py-1">
            <code className="flex-1 font-mono text-[13px] select-text break-all">{command}</code>
            <button
                className="shrink-0 px-2 py-1 rounded text-xs bg-accent/80 text-primary hover:bg-accent transition-colors cursor-pointer"
                onClick={copy}
            >
                <i className={copied ? "fa fa-check mr-1" : "fa fa-copy mr-1"} />
                {copied ? "Copied" : "Copy"}
            </button>
        </div>
    );
};

function describeBusyAgents(rows: AgentRow[]): string {
    const busy = rows.filter((r) => r.status == "working" || r.status == "waiting");
    if (busy.length == 0) {
        return null;
    }
    const where = Array.from(new Set(busy.map((r) => r.project))).join(", ");
    const what =
        busy.length == 1
            ? "1 agent is still working or waiting for you"
            : `${busy.length} agents are still working or waiting for you`;
    return `${what} (${where}). Restarting stops them; you can continue their sessions afterwards.`;
}

const InstalledUpdate = ({ info }: UpdateModalProps) => {
    const env = useWaveEnv<AgentsEnv>();
    const [busyText, setBusyText] = useState<string>(null);
    useEffect(() => {
        fireAndForget(async () => {
            const { rows } = await loadAgentRows(env);
            setBusyText(describeBusyAgents(rows));
        });
    }, []);
    const close = () => modalsModel.popModal();
    const restart = () => {
        modalsModel.popModal();
        getApi().restartAfterUpdate();
    };
    const title = info.latestversion
        ? `NyxTerm ${info.latestversion} is installed`
        : "A new version of NyxTerm is installed";
    return (
        <Modal
            className="w-[560px] max-w-[90vw] pt-6 pb-4 px-5"
            okLabel="Restart now"
            cancelLabel="Later"
            onOk={restart}
            onCancel={close}
            onClose={close}
        >
            <div className="flex flex-col gap-3 pb-3 text-sm">
                <div className="text-lg font-semibold">{title}</div>
                <div className="text-secondary">
                    You're still running version {info.currentversion}. Restart NyxTerm to start using the new one. Your
                    windows and tabs come back after the restart.
                </div>
                {busyText != null && (
                    <div className="flex gap-2 rounded border border-warning/50 bg-warning/10 px-3 py-2 text-warning">
                        <i className="fa-solid fa-triangle-exclamation mt-0.5" />
                        <span>{busyText}</span>
                    </div>
                )}
            </div>
        </Modal>
    );
};

// Settings (and anything else floating) would cover the new terminal, hiding brew's [y/n] prompt
async function clearOverlaysForUpdate() {
    modalsModel.closeAllModals();
    const layoutModel = getLayoutModelForStaticTab();
    if (layoutModel == null) {
        return;
    }
    const ephemeralNode = globalStore.get(layoutModel.ephemeralNode);
    if (ephemeralNode != null) {
        await layoutModel.closeNode(ephemeralNode.id);
    }
    const magnifiedNodeId = globalStore.get(layoutModel.magnifiedNodeIdAtom);
    if (magnifiedNodeId != null) {
        layoutModel.magnifyNodeToggle(magnifiedNodeId);
    }
}

function startUpdateInTerminal(info: AppUpdateInfo) {
    // runonce: the restored layout after the restart must not run the upgrade again
    const blockDef: BlockDef = {
        meta: {
            view: "term",
            controller: "cmd",
            cmd: info.updatecmd,
            "cmd:runonce": true,
            "cmd:closeonexit": true,
            "cmd:closeonexitdelay": 3000,
        },
    };
    fireAndForget(async () => {
        await clearOverlaysForUpdate();
        await createBlock(blockDef);
    });
}

const AvailableUpdate = ({ info }: UpdateModalProps) => {
    const env = useWaveEnv<AgentsEnv>();
    const [busyText, setBusyText] = useState<string>(null);
    const quitMode = info.updatemode == "quit";
    useEffect(() => {
        if (!quitMode) {
            return;
        }
        fireAndForget(async () => {
            const { rows } = await loadAgentRows(env);
            setBusyText(describeBusyAgents(rows));
        });
    }, []);
    const close = () => modalsModel.popModal();
    const isWindows = PLATFORM == PlatformWindows;
    const whatsNew = (
        <a className="text-accent hover:underline cursor-pointer w-fit" onClick={() => getApi().openExternal(info.url)}>
            See what's new
        </a>
    );
    if (info.updatemode == null) {
        return (
            <Modal className="w-[560px] max-w-[90vw] pt-6 pb-4 px-5" okLabel="Close" onOk={close} onClose={close}>
                <div className="flex flex-col gap-3 pb-3 text-sm">
                    <div className="text-lg font-semibold">NyxTerm {info.latestversion} is available</div>
                    <div className="text-secondary">
                        {isWindows
                            ? `You have version ${info.currentversion}. Scoop can't update NyxTerm while it's open, so quit NyxTerm and run in PowerShell:`
                            : `You have version ${info.currentversion}. To update, run in a terminal:`}
                    </div>
                    <UpdateCommand command={info.command} />
                    <div className="text-secondary">
                        {isWindows
                            ? "When it finishes, open NyxTerm again."
                            : "When it finishes, NyxTerm offers to restart into the new version."}
                    </div>
                    {whatsNew}
                </div>
            </Modal>
        );
    }
    const onUpdate = () => {
        if (quitMode) {
            modalsModel.popModal();
            getApi().quitAndUpdate();
            return;
        }
        startUpdateInTerminal(info);
    };
    return (
        <Modal
            className="w-[560px] max-w-[90vw] pt-6 pb-4 px-5"
            okLabel={quitMode ? "Quit and update" : "Update now"}
            cancelLabel="Later"
            onOk={onUpdate}
            onCancel={close}
            onClose={close}
        >
            <div className="flex flex-col gap-3 pb-3 text-sm">
                <div className="text-lg font-semibold">NyxTerm {info.latestversion} is available</div>
                <div className="text-secondary">
                    {quitMode
                        ? `You have version ${info.currentversion}. NyxTerm will close, update itself with scoop in a PowerShell window and open again.`
                        : `You have version ${info.currentversion}. The update runs in a new terminal here; when it finishes, NyxTerm offers to restart into the new version.`}
                </div>
                {busyText != null && (
                    <div className="flex gap-2 rounded border border-warning/50 bg-warning/10 px-3 py-2 text-warning">
                        <i className="fa-solid fa-triangle-exclamation mt-0.5" />
                        <span>{busyText}</span>
                    </div>
                )}
                <div className="text-secondary">Or run it yourself:</div>
                <UpdateCommand command={info.command} />
                {whatsNew}
            </div>
        </Modal>
    );
};

const UpdateModal = ({ info }: UpdateModalProps) => {
    const close = () => modalsModel.popModal();
    if (info.status == "installed") {
        return <InstalledUpdate info={info} />;
    }
    if (info.status != "available") {
        const message =
            info.status == "error"
                ? `Could not check for updates: ${info.error ?? "unknown error"}`
                : `You're on the latest version (${info.currentversion}).`;
        return (
            <Modal className="message-modal pt-6 pb-4 px-5" onOk={close} onClose={close}>
                {message}
            </Modal>
        );
    }
    return <AvailableUpdate info={info} />;
};

UpdateModal.displayName = UpdateModalName;

export async function checkForUpdatesAndShow() {
    const info = await getApi().checkForAppUpdate();
    modalsModel.pushModal(UpdateModalName, { info });
}

export { UpdateModal };
