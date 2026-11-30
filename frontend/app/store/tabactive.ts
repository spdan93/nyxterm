// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { atoms } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";

// Every tab has its own renderer and inactive ones are only moved off screen, so
// document.visibilityState stays "visible" for them. Pollers use this to stay idle in background tabs.
export function isStaticTabActive(): boolean {
    const tabId = globalStore.get(atoms.staticTabId);
    const workspace = globalStore.get(atoms.workspace);
    if (tabId == null || workspace == null) {
        return true;
    }
    return workspace.activetabid === tabId;
}
