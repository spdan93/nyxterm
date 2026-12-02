// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { Modal } from "@/app/modals/modal";
import { modalsModel } from "@/app/store/modalmodel";

import { ReactNode } from "react";
import "./messagemodal.scss";

const MessageModal = ({ children }: { children: ReactNode }) => {
    function closeModal() {
        modalsModel.popModal();
    }

    return (
        <Modal className="message-modal pt-6 pb-4 px-5" onOk={() => closeModal()} onClose={() => closeModal()}>
            {children}
        </Modal>
    );
};

MessageModal.displayName = "MessageModal";

export { MessageModal };
