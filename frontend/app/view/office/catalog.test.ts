// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { filterItems, getFitting } from "./catalog";

const skill = (name: string, about: string, state?: string): OfficeCatalogItem => ({
    kind: "skill",
    scope: "account",
    engines: ["claude"],
    name,
    about,
    state,
});

const Items = [
    skill("ui-design", "Interfaces with care"),
    skill("code-review", "Finds bugs in a change"),
    skill("invoices", "Fills in invoices"),
    skill("seo-audit", "Marketing of a page"),
    skill("release-review", "Reviews a release", "manual"),
];

const agent = (role: string, more?: Partial<OfficeAgent>): OfficeAgent => ({
    id: role,
    name: role,
    role,
    engine: "claude",
    ...more,
});

const getNames = (who: OfficeAgent) => getFitting(who, Items, "skill").map((item) => item.name);

describe("catalog", () => {
    it("suggests what fits the role", () => {
        expect(getNames(agent("designer"))).toEqual(["ui-design"]);
        expect(getNames(agent("reviewer"))).toContain("code-review");
        expect(getNames(agent("reviewer"))).not.toContain("release-review");
    });

    it("reads what the user wrote about their own agent", () => {
        expect(getNames(agent("custom", { title: "Invoices" }))).toEqual(["invoices"]);
        expect(getNames(agent("custom", { title: "Marketing" }))).toContain("seo-audit");
        expect(getNames(agent("custom", { title: "Cozinheiro" }))).toEqual([]);
    });

    it("leaves out what the agent's program doesn't know", () => {
        expect(getNames(agent("designer", { engine: "codex" }))).toEqual([]);
    });

    it("finds by all the words", () => {
        expect(filterItems(Items, "bugs change").map((item) => item.name)).toEqual(["code-review"]);
        expect(filterItems(Items, " ")).toHaveLength(Items.length);
    });
});
