// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";

const subCalls: any[] = [];
const unsubCalls: string[] = [];
vi.mock("@/app/store/wshclientapi", () => ({
    RpcApi: {
        EventSubCommand: (_client: any, req: any) => subCalls.push(req),
        EventUnsubCommand: (_client: any, eventType: string) => unsubCalls.push(eventType),
    },
}));
vi.mock("@/app/store/windowtype", () => ({ isPreviewWindow: () => false }));

import { getFileSubject, handleWaveEvent } from "./wps";

function fileEvent(zoneid: string, data64: string): WaveEvent {
    return {
        event: "blockfile",
        scopes: [`block:${zoneid}`],
        data: { zoneid, filename: "term", fileop: "append", data64 },
    } as WaveEvent;
}

describe("getFileSubject", () => {
    beforeEach(() => {
        subCalls.length = 0;
        unsubCalls.length = 0;
    });

    it("subscribes to its own block's file events only and unsubscribes on release", () => {
        const subject = getFileSubject("b1", "term");
        expect(subCalls.at(-1)).toEqual({ event: "blockfile", scopes: ["block:b1"], allscopes: false });
        const received: string[] = [];
        subject.subscribe((d) => received.push(d.data64));
        handleWaveEvent(fileEvent("b1", "AA=="));
        handleWaveEvent(fileEvent("b2", "BB=="));
        expect(received).toEqual(["AA=="]);
        subject.release();
        expect(unsubCalls).toEqual(["blockfile"]);
    });
});
