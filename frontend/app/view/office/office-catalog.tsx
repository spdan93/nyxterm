// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import { canUseItem, filterItems, getFitting, getItemHint, uniqueNames } from "./catalog";
import type { OfficeViewModel } from "./office-model";
import { InputClass, PlainButton } from "./office-parts";
import { EngineLabels } from "./office-util";

const MinSearch = 8;
const MaxSkills = 12;

const ScopeLabels: Record<string, string> = {
    account: "Your account",
    project: "This project",
    plugin: "Plugin",
    company: "Your company",
};

const KindLabels: { kind: string; label: string; hint: string }[] = [
    {
        kind: "skill",
        label: "Skills: {0}",
        hint: "Instructions for a kind of work, which an agent opens when one fits.",
    },
    { kind: "server", label: "Servers with tools: {0}", hint: "Their tools ask you before the first use in a goal." },
    {
        kind: "hook",
        label: "Hooks: {0}",
        hint: "Your own checks. They run for the team as they do for you, and what they stop comes to you.",
    },
];

const ServerPermission = ({ model, item }: { model: OfficeViewModel; item: OfficeCatalogItem }) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    if (item.state !== "ask" && item.state !== "allowed") {
        return null;
    }
    const isAllowed = item.state === "allowed";
    return (
        <button
            type="button"
            className={cn(PlainButton, "shrink-0 px-2 py-0.5 text-xs")}
            disabled={busy}
            onClick={() => model.saveMemory({ servers: { [item.name]: !isAllowed } })}
        >
            {t(isAllowed ? "Don't allow anymore" : "Allow for the team")}
        </button>
    );
};

const CatalogRow = ({ model, item }: { model: OfficeViewModel; item: OfficeCatalogItem }) => (
    <li className="flex items-start gap-3 text-sm">
        <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn("break-words", item.kind !== "skill" && "font-mono text-xs")}>{item.name}</span>
            {!isBlank(item.about) && <span className="line-clamp-2 text-xs text-muted">{item.about}</span>}
            {item.state === "ask" && (
                <span className="text-xs text-warning">
                    {t("It came with the project and runs on your computer, so it waits for your ok.")}
                </span>
            )}
            {item.state === "manual" && (
                <span className="text-xs text-muted">
                    {t("Only a person can call it, so the agents don't use it.")}
                </span>
            )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-right text-xs text-muted">
            <span>{t(ScopeLabels[item.scope])}</span>
            <span>{item.engines.map((engine) => EngineLabels[engine]).join(", ")}</span>
            <ServerPermission model={model} item={item} />
        </span>
    </li>
);

const CatalogGroup = ({
    model,
    items,
    label,
    hint,
}: {
    model: OfficeViewModel;
    items: OfficeCatalogItem[];
    label: string;
    hint: string;
}) => {
    const needsOk = items.some((item) => item.state === "ask");
    const [isOpen, setOpen] = React.useState(false);
    const [text, setText] = React.useState("");
    return (
        <div className="flex flex-col gap-2 rounded border border-border px-3 py-2">
            <button
                type="button"
                className="flex cursor-pointer items-center gap-2 text-left text-sm"
                aria-expanded={isOpen}
                onClick={() => setOpen(!isOpen)}
            >
                <i
                    className={cn("fa-solid fa-chevron-right text-xs text-muted transition-transform", {
                        "rotate-90": isOpen,
                    })}
                    aria-hidden
                />
                {t(label, items.length)}
                {needsOk && <span className="text-xs text-warning">{t("something waits for your ok")}</span>}
            </button>
            {isOpen && (
                <>
                    <p className="text-xs text-muted">{t(hint)}</p>
                    {items.length > MinSearch && (
                        <input
                            className={InputClass}
                            aria-label={t("Search")}
                            placeholder={t("Search")}
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                        />
                    )}
                    <ul className="flex max-h-80 flex-col gap-2.5 overflow-y-auto pr-1">
                        {filterItems(items, text).map((item) => (
                            <CatalogRow
                                key={`${item.scope}:${item.name}:${item.about ?? ""}`}
                                model={model}
                                item={item}
                            />
                        ))}
                    </ul>
                </>
            )}
        </div>
    );
};

// What the user's programs and the project bring along. Whoever has nothing of this doesn't see the section.
export const Catalog = ({ model }: { model: OfficeViewModel }) => {
    const catalog = jotai.useAtomValue(model.infoAtom)?.memory?.catalog;
    const busy = jotai.useAtomValue(model.busyAtom);
    if (!catalog?.items?.length && !catalog?.hasownconfig) {
        return null;
    }
    return (
        <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{t("What your programs bring to the team")}</h3>
            <p className="text-xs text-muted">
                {t(
                    "Every agent works with it, as you do in your own terminal. In the profile of an agent you can take a server away or point out skills."
                )}
            </p>
            {KindLabels.map(({ kind, label, hint }) => {
                const items = catalog.items?.filter((item) => item.kind === kind) ?? [];
                return items.length === 0 ? null : (
                    <CatalogGroup key={kind} model={model} items={items} label={label} hint={hint} />
                );
            })}
            {catalog.hooksoff && (
                <p className="text-xs text-warning">
                    {t(
                        "The settings of Claude Code on this computer turn hooks off, or only allow those of your company. The office works without its own, and notices some things a little later."
                    )}
                </p>
            )}
            {catalog.hasownconfig && (
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="mt-1 cursor-pointer"
                        checked={catalog.ownconfig ?? false}
                        disabled={busy}
                        onChange={(e) => model.saveMemory({ ownconfig: e.target.checked })}
                    />
                    <span>
                        {t("Let OpenCode use the settings that came with the project")}
                        <span className="flex text-xs text-muted">
                            {t("They can run code on your computer, so only turn it on for a project that you trust.")}
                        </span>
                    </span>
                </label>
            )}
        </section>
    );
};

const Choice = ({
    item,
    checked,
    disabled,
    onChange,
}: {
    item: OfficeCatalogItem;
    checked: boolean;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
}) => (
    <label className="flex max-w-full cursor-pointer items-center gap-1.5" title={getItemHint(item)}>
        <input
            type="checkbox"
            className="cursor-pointer"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
        />
        <span className="truncate">{item.name}</span>
    </label>
);

function toggleName(names: string[], name: string, isIn: boolean): string[] {
    const others = (names ?? []).filter((item) => item !== name);
    return isIn ? [...others, name] : others;
}

const SkillChoices = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => {
    const items = jotai.useAtomValue(model.infoAtom)?.memory?.catalog?.items;
    const [text, setText] = React.useState("");
    const [showAll, setShowAll] = React.useState(false);
    const usable = uniqueNames((items ?? []).filter((item) => item.kind === "skill" && canUseItem(agent, item)));
    if (usable.length === 0) {
        return null;
    }
    const chosen = agent.skills ?? [];
    const fitting = uniqueNames(getFitting(agent, usable, "skill"));
    const shown = showAll
        ? filterItems(usable, text)
        : usable.filter((item) => chosen.includes(item.name) || fitting.includes(item));
    return (
        <fieldset className="flex min-w-0 flex-col gap-1.5 text-xs text-secondary">
            <legend className="mb-1">{t("Skills to think of first")}</legend>
            {!showAll && fitting.length > 0 && (
                <span className="text-muted">
                    {t("These look right for the role. The agent can still use the others.")}
                </span>
            )}
            {showAll && usable.length > MinSearch && (
                <input
                    className={InputClass}
                    aria-label={t("Search")}
                    placeholder={t("Search")}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
            )}
            <div className="grid max-h-60 grid-cols-1 gap-x-4 gap-y-1 overflow-y-auto text-sm @w600:grid-cols-2">
                {shown.map((item) => (
                    <Choice
                        key={item.name}
                        item={item}
                        checked={chosen.includes(item.name)}
                        disabled={!chosen.includes(item.name) && chosen.length >= MaxSkills}
                        onChange={(isIn) => model.changeDraft({ skills: toggleName(chosen, item.name, isIn) })}
                    />
                ))}
            </div>
            {usable.length > shown.length || showAll ? (
                <button
                    type="button"
                    className="cursor-pointer self-start text-accent-300 hover:underline"
                    aria-expanded={showAll}
                    onClick={() => setShowAll(!showAll)}
                >
                    {showAll ? t("Show fewer") : t("Show all {0}", usable.length)}
                </button>
            ) : null}
        </fieldset>
    );
};

const ServerChoices = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => {
    const items = jotai.useAtomValue(model.infoAtom)?.memory?.catalog?.items;
    const usable = uniqueNames((items ?? []).filter((item) => item.kind === "server" && canUseItem(agent, item)));
    if (usable.length === 0) {
        return null;
    }
    const removed = agent.noservers ?? [];
    return (
        <fieldset className="flex min-w-0 flex-col gap-1.5 text-xs text-secondary">
            <legend className="mb-1">{t("Servers of your programs that this agent can use")}</legend>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm @w600:grid-cols-2">
                {usable.map((item) => (
                    <Choice
                        key={item.name}
                        item={item}
                        checked={!removed.includes(item.name)}
                        onChange={(isIn) => model.changeDraft({ noservers: toggleName(removed, item.name, !isIn) })}
                    />
                ))}
            </div>
        </fieldset>
    );
};

export const AgentEnvironment = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => (
    <>
        <ServerChoices model={model} agent={agent} />
        {agent.engine !== "codex" && (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                    type="checkbox"
                    className="cursor-pointer"
                    checked={!agent.noskills}
                    onChange={(e) => model.changeDraft({ noskills: !e.target.checked })}
                />
                {t("Uses the skills of your account and of the project")}
            </label>
        )}
        {(!agent.noskills || agent.engine === "codex") && <SkillChoices model={model} agent={agent} />}
    </>
);
