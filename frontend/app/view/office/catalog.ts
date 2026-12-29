// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { isBlank } from "@/util/util";

const MaxFitting = 6;
const NameWeight = 3;
const MinScore = 3;

const Topics = {
    plan: "plan spec requirement roadmap product brainstorm prioriti scope discover intake stakeholder interview prd backlog",
    code: "code implement refactor debug backend api server database sql migration typescript javascript react golang python java php flutter dotnet test tdd commit git deploy build dependenc performance",
    look: "design ui ux frontend css tailwind component animation motion transition layout figma accessib a11y responsive theme icon typograph brand visual shadcn landing",
    check: "review test qa lint audit verif validat coverage security quality playwright e2e accessib regression bug",
    structure: "architect system pattern scal integration database schema api infra cloud performance adr diagram",
    lead: "architect strateg risk decision infra cost security vendor adr",
    sell: "marketing market brand copy content seo campaign social newsletter landing email audience launch blog",
    run: "process operation deploy release support runbook incident monitor compliance checklist document",
};

const RoleTopics: Record<string, (keyof typeof Topics)[]> = {
    planner: ["plan"],
    builder: ["code"],
    developer: ["code"],
    thirddev: ["code"],
    reviewer: ["check"],
    manager: ["plan", "run"],
    architect: ["structure"],
    designer: ["look"],
    cto: ["lead", "structure"],
    cpo: ["plan"],
    cmo: ["sell"],
    coo: ["run"],
};

function getWords(text: string): string[] {
    return (text ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 1);
}

// What the user wrote about an agent of their own, which can be in any language. Many technical words are the same.
function getStems(agent: OfficeAgent): Set<string> {
    const topics = RoleTopics[agent.role] ?? [];
    const stems = new Set(topics.flatMap((topic) => Topics[topic].split(" ")));
    if (agent.role !== "custom") {
        return stems;
    }
    const own = getWords(`${agent.title ?? ""} ${agent.persona ?? ""}`);
    for (const word of own.filter((item) => item.length > 4)) {
        stems.add(word.slice(0, 8));
    }
    for (const text of Object.values(Topics)) {
        const topic = text.split(" ");
        const isAbout = getWords(agent.title).some((word) => topic.some((stem) => word.startsWith(stem)));
        if (isAbout) {
            topic.forEach((stem) => stems.add(stem));
        }
    }
    return stems;
}

function scoreItem(item: OfficeCatalogItem, stems: Set<string>): number {
    const nameWords = getWords(item.name);
    const aboutWords = getWords(item.about);
    let score = 0;
    for (const stem of stems) {
        if (nameWords.some((word) => word.startsWith(stem))) {
            score += NameWeight;
        } else if (aboutWords.some((word) => word.startsWith(stem))) {
            score++;
        }
    }
    return score;
}

export function canUseItem(agent: OfficeAgent, item: OfficeCatalogItem): boolean {
    return item.engines.includes(agent.engine) && item.state !== "manual" && item.state !== "ask";
}

// The best ones for the work of an agent. It only looks at words, so it is a hint, and the others stay in the list.
export function getFitting(agent: OfficeAgent, items: OfficeCatalogItem[], kind: string): OfficeCatalogItem[] {
    const stems = getStems(agent);
    return (items ?? [])
        .filter((item) => item.kind === kind && canUseItem(agent, item))
        .map((item) => ({ item, score: scoreItem(item, stems) }))
        .filter(({ score }) => score >= MinScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, MaxFitting)
        .map(({ item }) => item);
}

export function filterItems(items: OfficeCatalogItem[], text: string): OfficeCatalogItem[] {
    const words = getWords(text);
    if (words.length === 0) {
        return items;
    }
    return items.filter((item) => {
        const own = getWords(`${item.name} ${item.about ?? ""}`).join(" ");
        return words.every((word) => own.includes(word));
    });
}

export function uniqueNames(items: OfficeCatalogItem[]): OfficeCatalogItem[] {
    return items.filter((item, idx) => items.findIndex((other) => other.name === item.name) === idx);
}

export function getItemHint(item: OfficeCatalogItem): string {
    return isBlank(item.about) ? item.name : `${item.name}: ${item.about}`;
}
