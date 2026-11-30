// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { parseOsc777, parseOsc9, parseOsc99 } from "./termnotifyparse";

describe("terminal notification parsers", () => {
    it("parses OSC 9 messages but ignores ConEmu subcommands", () => {
        expect(parseOsc9("Claude is waiting for your input")).toEqual({ body: "Claude is waiting for your input" });
        expect(parseOsc9("4;1;50")).toBeNull();
        expect(parseOsc9("9")).toBeNull();
        expect(parseOsc9("")).toBeNull();
    });

    it("parses OSC 777 notify with title and body", () => {
        expect(parseOsc777("notify;Codex;Task finished")).toEqual({ title: "Codex", body: "Task finished" });
        expect(parseOsc777("notify;Only title")).toEqual({ body: "Only title" });
        expect(parseOsc777("other;x;y")).toBeNull();
    });

    it("parses OSC 99 plain payloads", () => {
        expect(parseOsc99(";Build done")).toEqual({ body: "Build done" });
        expect(parseOsc99("i=1:p=title;Agent")).toEqual({ title: "Agent", body: "" });
        expect(parseOsc99("e=1;QnVpbGQ=")).toBeNull();
    });
});
