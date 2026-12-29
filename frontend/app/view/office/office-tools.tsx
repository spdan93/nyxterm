// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, PlainButton } from "./office-parts";

type ToolPreset = { label: string; hint: string; tool: Omit<OfficeExtraTool, "id"> };

const ToolPresets: ToolPreset[] = [
    {
        label: "Figma",
        hint: "Reads the file that is open in the Figma app. In Figma, turn on Dev Mode and then the desktop MCP server. It needs a Dev or Full seat in a paid plan.",
        tool: { name: "Figma", kind: "http", url: "http://127.0.0.1:3845/mcp" },
    },
    {
        label: "Browser",
        hint: "Opens pages, clicks and takes screenshots in a separate browser, without your accounts. It needs Node.js, and Chrome or the browser of Playwright.",
        tool: {
            name: "Browser",
            kind: "command",
            command: "npx -y @playwright/mcp@latest --headless --isolated",
        },
    },
    {
        label: "Database",
        hint: "Runs queries on PostgreSQL, MySQL, MariaDB, SQL Server or SQLite. The address goes in DSN, such as postgres://user:password@host:5432/database. It can also write, so prefer a user of the database that can only read.",
        tool: {
            name: "Database",
            kind: "command",
            command: "npx -y @bytebase/dbhub@latest --transport stdio",
            secrets: ["DSN"],
        },
    },
    {
        label: "Another one",
        hint: "Any tool with an MCP server. Its page says the command or the address, and which passwords it asks for.",
        tool: { name: "", kind: "command", command: "" },
    },
];

function makeToolId(name: string): string {
    const letters = name
        .normalize("NFD")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^[^a-z]+|-+$/g, "")
        .slice(0, 20);
    return `${letters || "tool"}-${crypto.randomUUID().slice(0, 6)}`;
}

const SecretRow = ({
    name,
    value,
    isSaved,
    isHttp,
    onChange,
    onRemove,
}: {
    name: string;
    value: string;
    isSaved: boolean;
    isHttp: boolean;
    onChange: (name: string, value: string) => void;
    onRemove: () => void;
}) => (
    <div className="flex items-center gap-1.5">
        <input
            className={cn(InputClass, "w-2/5 font-mono")}
            aria-label={t("Name of the password")}
            placeholder={isHttp ? "Authorization" : "API_KEY"}
            value={name}
            onChange={(e) => onChange(e.target.value, value)}
        />
        <input
            type="password"
            autoComplete="off"
            className={cn(InputClass, "flex-1 font-mono")}
            aria-label={t("Value of {0}", name)}
            placeholder={isSaved ? t("Saved. Type to change it.") : t("Value")}
            value={value}
            onChange={(e) => onChange(name, e.target.value)}
        />
        <button
            type="button"
            className="cursor-pointer px-1 text-muted hover:text-primary"
            aria-label={t("Remove {0}", name)}
            onClick={onRemove}
        >
            <i className="fa-solid fa-xmark" aria-hidden />
        </button>
    </div>
);

type SecretDraft = { name: string; value: string };

const ToolForm = ({
    model,
    tool,
    hint,
    onClose,
}: {
    model: OfficeViewModel;
    tool: OfficeExtraTool;
    hint?: string;
    onClose: () => void;
}) => {
    const busy = jotai.useAtomValue(model.busyAtom);
    const [draft, setDraft] = React.useState(tool);
    const [secrets, setSecrets] = React.useState<SecretDraft[]>(
        (tool.secrets ?? []).map((name) => ({ name, value: "" }))
    );
    const isNew = isBlank(tool.id);
    const isHttp = draft.kind === "http";
    const isSaved = (name: string) =>
        !isNew && (tool.secrets?.includes(name) ?? false) && !(tool.missing?.includes(name) ?? false);
    const save = () => {
        const named = secrets.filter((item) => !isBlank(item.name.trim()));
        const values = Object.fromEntries(
            named.filter((item) => item.value !== "").map((item) => [item.name.trim(), item.value])
        );
        const id = isNew ? makeToolId(draft.name) : tool.id;
        model.saveTool({ ...draft, id, secrets: named.map((item) => item.name.trim()) }, values, onClose);
    };
    return (
        <div className="flex flex-col gap-3 rounded border border-accent p-3">
            {hint != null && <div className="text-xs text-secondary">{t(hint)}</div>}
            <div className="grid grid-cols-1 gap-3 @w600:grid-cols-2">
                <Field label={t("Name")}>
                    <input
                        className={InputClass}
                        maxLength={40}
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                </Field>
                <Field label={t("How it runs")}>
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={draft.kind}
                        onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
                    >
                        <option value="command">{t("A command on this computer")}</option>
                        <option value="http">{t("An address")}</option>
                    </select>
                </Field>
            </div>
            {isHttp ? (
                <Field label={t("Address")}>
                    <input
                        className={cn(InputClass, "font-mono")}
                        placeholder="https://"
                        value={draft.url ?? ""}
                        onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                    />
                </Field>
            ) : (
                <Field
                    label={t("Command")}
                    hint={t("It runs with your user, outside the limits of the agents. Only add what you trust.")}
                >
                    <input
                        className={cn(InputClass, "font-mono")}
                        value={draft.command ?? ""}
                        onChange={(e) => setDraft({ ...draft, command: e.target.value })}
                    />
                </Field>
            )}
            <fieldset className="flex min-w-0 flex-col gap-1.5 text-xs text-secondary">
                <legend className="mb-1">
                    {t(isHttp ? "Passwords, sent as headers" : "Passwords, given as environment variables")}
                </legend>
                {secrets.map((item, idx) => (
                    <SecretRow
                        key={idx}
                        name={item.name}
                        value={item.value}
                        isSaved={isSaved(item.name)}
                        isHttp={isHttp}
                        onChange={(name, value) =>
                            setSecrets(secrets.map((other, i) => (i === idx ? { name, value } : other)))
                        }
                        onRemove={() => setSecrets(secrets.filter((_, i) => i !== idx))}
                    />
                ))}
                <button
                    type="button"
                    className="cursor-pointer self-start text-accent-300 hover:underline"
                    onClick={() => setSecrets([...secrets, { name: "", value: "" }])}
                >
                    {t("Add a password")}
                </button>
                <span className="text-muted">
                    {t("They stay encrypted on this computer. The agents use the tool and never see them.")}
                </span>
            </fieldset>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    className={AccentButton}
                    disabled={busy || isBlank(draft.name.trim())}
                    onClick={save}
                >
                    {t("Save tool")}
                </button>
                <button type="button" className={PlainButton} onClick={onClose}>
                    {t("Cancel")}
                </button>
                {!isNew && (
                    <button type="button" className={PlainButton} onClick={() => model.confirmDeleteTool(tool)}>
                        {t("Delete")}
                    </button>
                )}
            </div>
        </div>
    );
};

const ToolManager = ({ model }: { model: OfficeViewModel }) => {
    const tools = jotai.useAtomValue(model.infoAtom)?.tools ?? [];
    const [edited, setEdited] = React.useState<{ tool: OfficeExtraTool; hint?: string }>(null);
    const wasDeleted = !isBlank(edited?.tool.id) && !tools.some((tool) => tool.id === edited.tool.id);
    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
                {tools.map((tool) => (
                    <button
                        key={tool.id}
                        type="button"
                        className={cn(
                            PlainButton,
                            "px-2 py-0.5 text-xs",
                            edited?.tool.id === tool.id && "border-accent"
                        )}
                        onClick={() => setEdited({ tool })}
                    >
                        <i className="fa-solid fa-pen mr-1.5 text-muted" aria-hidden />
                        {tool.name}
                    </button>
                ))}
                {ToolPresets.map((preset) => (
                    <button
                        key={preset.label}
                        type="button"
                        className={cn(PlainButton, "border-dashed px-2 py-0.5 text-xs text-secondary")}
                        onClick={() =>
                            setEdited({
                                tool: { ...preset.tool, id: "", name: t(preset.tool.name) },
                                hint: preset.hint,
                            })
                        }
                    >
                        <i className="fa-solid fa-plus mr-1.5 text-muted" aria-hidden />
                        {t(preset.label)}
                    </button>
                ))}
            </div>
            {edited != null && !wasDeleted && (
                <ToolForm
                    key={edited.tool.id || edited.hint}
                    model={model}
                    tool={edited.tool}
                    hint={edited.hint}
                    onClose={() => setEdited(null)}
                />
            )}
        </div>
    );
};

// The tools that one agent can use. Whoever isn't marked here can't reach them, whatever the instructions say.
export const AgentTools = ({ model, agent }: { model: OfficeViewModel; agent: OfficeAgent }) => {
    const tools = jotai.useAtomValue(model.infoAtom)?.tools ?? [];
    const [showManager, setShowManager] = React.useState(false);
    const chosen = agent.tools ?? [];
    return (
        <fieldset className="flex min-w-0 flex-col gap-1.5 text-xs text-secondary">
            <legend className="mb-1">{t("Extra tools")}</legend>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                {tools.map((tool) => (
                    <label key={tool.id} className="flex cursor-pointer items-center gap-1.5">
                        <input
                            type="checkbox"
                            className="cursor-pointer"
                            checked={chosen.includes(tool.id)}
                            onChange={(e) =>
                                model.updateAgent(agent.id, {
                                    tools: e.target.checked
                                        ? [...chosen, tool.id]
                                        : chosen.filter((id) => id !== tool.id),
                                })
                            }
                        />
                        {tool.name}
                        {tool.missing?.length > 0 && (
                            <span className="text-xs text-warning">{t("password missing")}</span>
                        )}
                    </label>
                ))}
                <button
                    type="button"
                    className="cursor-pointer text-xs text-accent-300 hover:underline"
                    aria-expanded={showManager}
                    onClick={() => setShowManager(!showManager)}
                >
                    {t(showManager ? "Done with the tools" : "Add or change tools")}
                </button>
            </div>
            {showManager && <ToolManager model={model} />}
        </fieldset>
    );
};
