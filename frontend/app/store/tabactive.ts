// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { atoms } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import * as jotai from "jotai";

// Every tab has its own renderer and inactive ones are only moved off screen, so
// document.visibilityState stays "visible" for them. Pollers use this to stay idle in background tabs.
export const staticTabActiveAtom: jotai.Atom<boolean> = jotai.atom((get) => {
    const tabId = get(atoms.staticTabId);
    const workspace = get(atoms.workspace);
    if (tabId == null || workspace == null) {
        return true;
    }
    return workspace.activetabid === tabId;
});

export function isStaticTabActive(): boolean {
    return globalStore.get(staticTabActiveAtom);
}

// Calls fn each time this renderer's tab goes from inactive to active. Returns an unsubscribe function.
export function onStaticTabActivated(fn: () => void): () => void {
    let wasActive = globalStore.get(staticTabActiveAtom);
    return globalStore.sub(staticTabActiveAtom, () => {
        const active = globalStore.get(staticTabActiveAtom);
        if (active && !wasActive) {
            fn();
        }
        wasActive = active;
    });
}

// Pollers back off while the app window is in the background but still refresh now and then, since agents
// keep changing files while the user is in another app.
export function isAppFocused(): boolean {
    return document.hasFocus();
}
