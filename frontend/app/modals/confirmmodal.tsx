// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { Modal } from "@/app/modals/modal";
import { modalsModel } from "@/app/store/modalmodel";

type ConfirmModalProps = {
    message: string;
    okLabel?: string;
    onOk: () => void;
};

const ConfirmModal = ({ message, okLabel, onOk }: ConfirmModalProps) => {
    const close = () => modalsModel.popModal();
    return (
        <Modal
            className="message-modal pt-6 pb-4 px-5"
            okLabel={okLabel ?? "OK"}
            cancelLabel="Cancel"
            onOk={() => {
                close();
                onOk();
            }}
            onCancel={close}
            onClose={close}
        >
            {message}
        </Modal>
    );
};

ConfirmModal.displayName = "ConfirmModal";

export { ConfirmModal };
