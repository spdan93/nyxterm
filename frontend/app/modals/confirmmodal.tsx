// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { Modal } from "@/app/modals/modal";
import { modalsModel } from "@/app/store/modalmodel";
import { useEffect, useRef } from "react";

type ConfirmModalProps = {
    message: string;
    okLabel?: string;
    cancelLabel?: string;
    onOk: () => void;
    onCancel?: () => void;
};

const ConfirmModal = ({ message, okLabel, cancelLabel, onOk, onCancel }: ConfirmModalProps) => {
    const settledRef = useRef(false);
    const close = () => modalsModel.popModal();
    const cancel = () => {
        settledRef.current = true;
        close();
        onCancel?.();
    };
    // Escape pops the modal without calling onClose, so a caller waiting for an answer gets "cancel" here
    useEffect(
        () => () => {
            if (!settledRef.current) {
                settledRef.current = true;
                onCancel?.();
            }
        },
        []
    );
    return (
        <Modal
            className="message-modal max-w-[560px] pt-6 pb-4 px-5"
            okLabel={okLabel ?? "OK"}
            cancelLabel={cancelLabel ?? "Cancel"}
            onOk={() => {
                settledRef.current = true;
                close();
                onOk();
            }}
            onCancel={cancel}
            onClose={cancel}
        >
            {message}
        </Modal>
    );
};

ConfirmModal.displayName = "ConfirmModal";

export { ConfirmModal };
