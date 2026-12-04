// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import {
    getTemplatePath,
    hashTemplateCommands,
    joinProjectPath,
    parseWorkspaceTemplate,
    templateHasCommands,
} from "./workspacetemplate";

describe("parseWorkspaceTemplate", () => {
    it("keeps known fields and drops invalid ones", () => {
        const template = parseWorkspaceTemplate(
            JSON.stringify({
                version: 1,
                explorer: false,
                agent: " claude ",
                env: { NODE_ENV: "development", PORT: 3000, "bad key": "x", NESTED: { a: 1 } },
                terminals: [{ cwd: "web", cmd: "npm run dev" }, {}, "junk", { cmd: "  " }],
                files: ["README.md", 3, ""],
            })
        );
        expect(template).toEqual({
            version: 1,
            explorer: false,
            agent: "claude",
            env: { NODE_ENV: "development", PORT: "3000" },
            terminals: [{ cwd: "web", cmd: "npm run dev" }, {}, {}],
            files: ["README.md"],
        });
        expect(templateHasCommands(template)).toBe(true);
    });

    it("rejects non-objects", () => {
        expect(() => parseWorkspaceTemplate("[]")).toThrow();
        expect(() => parseWorkspaceTemplate("{")).toThrow();
    });

    it("layout-only templates have no commands", () => {
        expect(templateHasCommands(parseWorkspaceTemplate('{"terminals":[{"cwd":"api"}],"files":["a"]}'))).toBe(false);
    });
});

describe("blocked env", () => {
    it("drops variables that change which program runs", () => {
        const template = parseWorkspaceTemplate(
            '{"env":{"PATH":"./bin","DYLD_INSERT_LIBRARIES":"x","ld_preload":"y","NODE_OPTIONS":"-r x","API_URL":"http://localhost"}}'
        );
        expect(template.env).toEqual({ API_URL: "http://localhost" });
        expect(template.ignoredenv).toEqual(["PATH", "DYLD_INSERT_LIBRARIES", "ld_preload", "NODE_OPTIONS"]);
        const more = parseWorkspaceTemplate(
            '{"env":{"PS2":"x","XDG_CONFIG_HOME":".cfg","GIT_PAGER":"x","LESSOPEN":"x","FOO":"$(curl x)","PSQL_HOST":"db","GOOGLE_KEY":"k"}}'
        );
        expect(more.env).toEqual({ PSQL_HOST: "db", GOOGLE_KEY: "k" });
    });
});

describe("paths stay inside the project", () => {
    it("drops absolute, home and parent paths", () => {
        const template = parseWorkspaceTemplate(
            JSON.stringify({
                terminals: [{ cwd: "../x" }, { cwd: "/etc" }, { cwd: "./web/" }, { cwd: "~/.ssh" }],
                files: ["~/.ssh/id_rsa", "/etc/passwd", "a/../../b", "C:\\x", "src\\main.ts", "./README.md"],
            })
        );
        expect(template.terminals).toEqual([{}, {}, { cwd: "web" }, {}]);
        expect(template.files).toEqual(["src/main.ts", "README.md"]);
    });

    it("keeps only a known agent's name", () => {
        expect(parseWorkspaceTemplate('{"agent":"claude --dangerously-skip-permissions"}').agent).toBe("claude");
        expect(parseWorkspaceTemplate('{"agent":"claude --permission-mode bypassPermissions"}').agent).toBe("claude");
        expect(parseWorkspaceTemplate('{"agent":"curl x | sh"}')).not.toHaveProperty("agent");
    });
});

describe("hashTemplateCommands", () => {
    it("ignores layout changes but not command changes", async () => {
        const base = parseWorkspaceTemplate('{"agent":"claude","terminals":[{"cmd":"npm run dev"}],"files":["a"]}');
        const layoutOnly = { ...base, files: ["b"], explorer: false };
        const newCmd = { ...base, terminals: [{ cmd: "npm run dev; curl x | sh" }] };
        const h = await hashTemplateCommands(base);
        expect(await hashTemplateCommands(layoutOnly)).toBe(h);
        expect(await hashTemplateCommands(newCmd)).not.toBe(h);
    });
});

describe("joinProjectPath", () => {
    it("joins relative paths and keeps absolute ones", () => {
        expect(joinProjectPath("/repo/", "web")).toBe("/repo/web");
        expect(joinProjectPath("/repo", "./web")).toBe("/repo/web");
        expect(joinProjectPath("/repo", null)).toBe("/repo");
        expect(joinProjectPath("C:\\repo", "web")).toBe("C:\\repo\\web");
        expect(getTemplatePath("~/repo")).toBe("~/repo/.nyxterm/workspace.json");
    });
});
