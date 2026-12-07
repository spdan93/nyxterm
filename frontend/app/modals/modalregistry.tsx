// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { CommandPaletteModal } from "@/app/commands/commandpalette";
import { ShortcutHelpModal } from "@/app/commands/shortcuthelp";
import { ConfirmModal } from "@/app/modals/confirmmodal";
import { MessageModal } from "@/app/modals/messagemodal";
import { UpdateModal } from "@/app/modals/updatemodal";
import { WhatsNewModal } from "@/app/modals/whatsnewmodal";
import { WorkspaceTrustModal } from "@/app/modals/workspacetrustmodal";
import { AboutModal } from "./about";
import { UserInputModal } from "./userinputmodal";

const modalRegistry: { [key: string]: React.ComponentType<any> } = {
    [UserInputModal.displayName || "UserInputModal"]: UserInputModal,
    [AboutModal.displayName || "AboutModal"]: AboutModal,
    [MessageModal.displayName || "MessageModal"]: MessageModal,
    [ConfirmModal.displayName]: ConfirmModal,
    [UpdateModal.displayName]: UpdateModal,
    [WorkspaceTrustModal.displayName]: WorkspaceTrustModal,
    [WhatsNewModal.displayName]: WhatsNewModal,
    [CommandPaletteModal.displayName]: CommandPaletteModal,
    [ShortcutHelpModal.displayName]: ShortcutHelpModal,
};

export const getModalComponent = (key: string): React.ComponentType<any> | undefined => {
    return modalRegistry[key];
};
