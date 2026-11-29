// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { applyTabDir, resolveTabDir } from "./tabdir";

const Proj = "~/Documents/Projetos/belay";

describe("tabdir", () => {
    it("prefers the focused terminal's cwd, then the explorer root, then tab:cwd", () => {
        expect(resolveTabDir({ view: "term", "cmd:cwd": "/a" }, { "tab:cwd": "/t" })).toEqual({
            dir: "/a",
            connection: null,
        });
        expect(resolveTabDir({ view: "projectexplorer", file: Proj }, null)).toEqual({ dir: Proj, connection: null });
        expect(resolveTabDir({ view: "web" }, { "tab:cwd": "/t" })).toEqual({ dir: "/t", connection: null });
        expect(resolveTabDir({ view: "web" }, {})).toBeNull();
        expect(resolveTabDir({ view: "term", connection: "srv", "cmd:cwd": "/r" }, null)).toEqual({
            dir: "/r",
            connection: "srv",
        });
    });

    it("fills the directory for terminal, files and explorer blocks", () => {
        const dir = { dir: Proj, connection: null };
        expect(applyTabDir({ meta: { view: "term", controller: "shell" } }, dir).meta["cmd:cwd"]).toBe(Proj);
        expect(applyTabDir({ meta: { view: "preview", file: "~" } }, dir).meta.file).toBe(Proj);
        expect(applyTabDir({ meta: { view: "projectexplorer" } }, dir).meta.file).toBe(Proj);
    });

    it("keeps explicit directories and other views untouched", () => {
        const dir = { dir: Proj, connection: null };
        expect(applyTabDir({ meta: { view: "term", "cmd:cwd": "/x" } }, dir).meta["cmd:cwd"]).toBe("/x");
        expect(applyTabDir({ meta: { view: "preview", file: "/x/readme.md" } }, dir).meta.file).toBe("/x/readme.md");
        const web = { meta: { view: "web", url: "https://example.com" } };
        expect(applyTabDir(web, dir)).toBe(web);
        expect(applyTabDir(web, null)).toBe(web);
    });

    it("does not mix directories across connections", () => {
        const remote = { dir: "/srv/app", connection: "prod" };
        expect(applyTabDir({ meta: { view: "term" } }, remote).meta).toEqual({
            view: "term",
            "cmd:cwd": "/srv/app",
            connection: "prod",
        });
        expect(applyTabDir({ meta: { view: "term", connection: "other" } }, remote).meta["cmd:cwd"]).toBeUndefined();
    });
});
