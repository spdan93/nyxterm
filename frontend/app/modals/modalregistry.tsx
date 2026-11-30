// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { CommandPaletteModal } from "@/app/commands/commandpalette";
import { ShortcutHelpModal } from "@/app/commands/shortcuthelp";
import { MessageModal } from "@/app/modals/messagemodal";
import { AboutModal } from "./about";
import { UserInputModal } from "./userinputmodal";

const modalRegistry: { [key: string]: React.ComponentType<any> } = {
    [UserInputModal.displayName || "UserInputModal"]: UserInputModal,
    [AboutModal.displayName || "AboutModal"]: AboutModal,
    [MessageModal.displayName || "MessageModal"]: MessageModal,
    [CommandPaletteModal.displayName]: CommandPaletteModal,
    [ShortcutHelpModal.displayName]: ShortcutHelpModal,
};

export const getModalComponent = (key: string): React.ComponentType<any> | undefined => {
    return modalRegistry[key];
};
