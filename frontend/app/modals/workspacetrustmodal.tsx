// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { Modal } from "@/app/modals/modal";
import { modalsModel } from "@/app/store/modalmodel";
import type { WorkspaceTemplate, WorkspaceTrustChoice } from "@/app/view/projectexplorer/workspacetemplate";
import { useEffect } from "react";

type WorkspaceTrustModalProps = {
    dir: string;
    path: string;
    template: WorkspaceTemplate;
    changed: boolean;
    onChoice: (choice: WorkspaceTrustChoice) => void;
};

function CommandLine({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex min-w-0 items-baseline gap-2">
            <span className="w-20 shrink-0 text-xs text-secondary">{label}</span>
            <code className="min-w-0 break-all rounded bg-black/30 px-1.5 py-0.5 font-mono text-xs text-primary">
                {value}
            </code>
        </div>
    );
}

const WorkspaceTrustModal = ({ dir, path, template, changed, onChoice }: WorkspaceTrustModalProps) => {
    const choose = (choice: WorkspaceTrustChoice) => {
        modalsModel.popModal();
        onChoice(choice);
    };
    // Escape pops the modal without a choice; the project must still open, just without commands.
    // A second call after a real choice is a no-op on the already-settled promise.
    useEffect(() => () => onChoice("layout"), [onChoice]);
    const envKeys = Object.keys(template.env ?? {});
    const terminals = (template.terminals ?? []).filter((t) => t.cmd != null);
    return (
        <Modal
            className="message-modal max-w-[640px] px-5 pb-4 pt-6"
            okLabel="Trust and run"
            cancelLabel="Open layout only"
            onOk={() => choose("trust")}
            onCancel={() => choose("layout")}
            onClose={() => choose("layout")}
        >
            <div className="flex flex-col gap-3 text-sm">
                <div className="flex items-center gap-2 text-base font-semibold">
                    <i className="fa-solid fa-shield-halved text-accent" />
                    {changed ? "This project's workspace commands changed" : "Trust this project's workspace?"}
                </div>
                <div className="text-secondary">
                    <span className="break-all font-mono text-xs text-primary">{path}</span> wants to run the commands
                    below when <span className="break-all font-mono text-xs text-primary">{dir}</span> opens. Only trust
                    repositories you know: these run in your shell with your permissions.
                </div>
                <div className="flex flex-col gap-1.5 rounded-md border border-border bg-black/20 p-3">
                    {terminals.map((t, idx) => (
                        <CommandLine key={idx} label={t.cwd ? `terminal (${t.cwd})` : "terminal"} value={t.cmd} />
                    ))}
                    {template.agent && <CommandLine label="agent" value={template.agent} />}
                    {envKeys.map((key) => (
                        <CommandLine key={`env-${key}`} label="env" value={`${key}=${template.env[key]}`} />
                    ))}
                </div>
                {template.ignoredenv?.length > 0 && (
                    <div className="text-xs text-warning">
                        <i className="fa-solid fa-triangle-exclamation mr-1" />
                        Ignored for safety (they change which programs run): {template.ignoredenv.join(", ")}
                    </div>
                )}
                <div className="text-xs text-secondary">
                    NyxTerm remembers your answer for this folder and asks again if these commands change. The agent
                    never starts by itself: its terminal shows a button to start it.
                </div>
            </div>
        </Modal>
    );
};

WorkspaceTrustModal.displayName = "WorkspaceTrustModal";

export { WorkspaceTrustModal };
