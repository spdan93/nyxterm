// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { Markdown } from "@/app/element/markdown";
import { Modal } from "@/app/modals/modal";
import { getApi } from "@/app/store/global";
import { modalsModel } from "@/app/store/modalmodel";
import { fireAndForget } from "@/util/util";

export const WhatsNewModalName = "WhatsNewModal";

type WhatsNewModalProps = {
    info: WhatsNewInfo;
};

const WhatsNewModal = ({ info }: WhatsNewModalProps) => {
    const close = () => modalsModel.popModal();
    const entries = info.entries ?? [];
    const several = entries.length > 1;
    return (
        <Modal className="w-[640px] max-w-[90vw] pt-6 pb-4 px-5" okLabel="Got it" onOk={close} onClose={close}>
            <div className="flex flex-col gap-3 pb-3 text-sm">
                <div className="flex items-center gap-2 text-lg font-semibold">
                    <i className="fa-solid fa-gift text-accent" />
                    What's new in NyxTerm {info.currentversion}
                </div>
                {several && (
                    <div className="text-secondary">
                        You skipped some versions, so here is everything since the one you had.
                    </div>
                )}
                {entries.length == 0 ? (
                    <div className="text-secondary">There are no notes for this version.</div>
                ) : (
                    <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
                        {entries.map((entry) => (
                            <div key={entry.version} className="flex flex-col gap-1">
                                {several && (
                                    <div className="flex items-baseline gap-2 border-b border-border pb-1">
                                        <span className="font-semibold">{entry.version}</span>
                                        {entry.date && <span className="text-xs text-secondary">{entry.date}</span>}
                                    </div>
                                )}
                                <Markdown text={entry.body} scrollable={false} />
                            </div>
                        ))}
                    </div>
                )}
                <a
                    className="text-accent hover:underline cursor-pointer w-fit"
                    onClick={() => getApi().openExternal(info.url)}
                >
                    Open the release on GitHub
                </a>
            </div>
        </Modal>
    );
};

WhatsNewModal.displayName = WhatsNewModalName;

export function showWhatsNewOnStartup() {
    fireAndForget(async () => {
        const info = await getApi().getWhatsNewOnStartup();
        if (info == null) {
            return;
        }
        modalsModel.pushModal(WhatsNewModalName, { info });
    });
}

export { WhatsNewModal };
