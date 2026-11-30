// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { setBadge } from "@/app/store/badge";
import { isStaticTabActive } from "@/app/store/tabactive";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { getOverrideConfigAtom, globalStore, WOS } from "@/store/global";
import { fireAndForget } from "@/util/util";
import { TermNotification } from "./termnotifyparse";

const NotifyThrottleMs = 3000;
const AgentBadgeColor = "#2E9BFF";
const LastNotifyTs = new Map<string, number>();

function isTermVisibleToUser(): boolean {
    return document.hasFocus() && document.visibilityState === "visible" && isStaticTabActive();
}

function getTabName(tabId: string): string {
    const tab = WOS.getObjectValue<Tab>(WOS.makeORef("tab", tabId));
    return tab?.name;
}

function shouldThrottle(blockId: string): boolean {
    const now = Date.now();
    const last = LastNotifyTs.get(blockId) ?? 0;
    if (now - last < NotifyThrottleMs) {
        return true;
    }
    LastNotifyTs.set(blockId, now);
    return false;
}

function sendOsNotification(tabId: string, title: string, body: string) {
    fireAndForget(() =>
        RpcApi.NotifyCommand(TabRpcClient, { title, body, tabid: tabId }, { route: "electron", noresponse: true })
    );
}

export function handleTermNotification(blockId: string, tabId: string, notif: TermNotification) {
    if (notif == null) {
        return;
    }
    const enabled = globalStore.get(getOverrideConfigAtom(blockId, "term:notify")) ?? true;
    if (!enabled) {
        return;
    }
    if (isTermVisibleToUser()) {
        return;
    }
    setBadge(blockId, { icon: "bell", color: AgentBadgeColor, priority: 2 });
    if (shouldThrottle(blockId)) {
        return;
    }
    const tabName = getTabName(tabId);
    const title = notif.title || (tabName ? `NyxTerm · ${tabName}` : "NyxTerm");
    sendOsNotification(tabId, title, notif.body || tabName || "");
}

// Agents that only ring the bell (e.g. Claude Code's "terminal_bell" channel) still get an OS notification,
// but only when the user is not looking at the terminal, so shell tab-completion beeps don't spam.
export function handleTermBellNotification(blockId: string, tabId: string) {
    const enabled = globalStore.get(getOverrideConfigAtom(blockId, "term:bellnotify")) ?? true;
    if (!enabled || isTermVisibleToUser()) {
        return;
    }
    if (shouldThrottle(blockId)) {
        return;
    }
    const tabName = getTabName(tabId);
    sendOsNotification(tabId, tabName ? `NyxTerm · ${tabName}` : "NyxTerm", "The terminal needs your attention");
}
