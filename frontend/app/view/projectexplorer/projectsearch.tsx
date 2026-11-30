// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { splitPath } from "@/app/view/git/git-util";
import { cn, fireAndForget } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { ProjectExplorerViewModel } from "./projectexplorer-model";
import { groupSearchMatches, splitSearchLine } from "./projectexplorer-util";

const SearchDebounceMs = 300;

const ToggleButton = ({
    active,
    title,
    label,
    onClick,
}: {
    active: boolean;
    title: string;
    label: string;
    onClick: () => void;
}) => {
    return (
        <button
            className={cn(
                "flex h-5 min-w-5 cursor-pointer items-center justify-center rounded px-1 font-mono text-[11px] transition-colors",
                active ? "bg-accent/30 text-primary" : "text-muted hover:text-primary"
            )}
            title={title}
            onClick={onClick}
        >
            {label}
        </button>
    );
};

const SearchMatchRow = React.memo(function SearchMatchRow({
    model,
    root,
    match,
}: {
    model: ProjectExplorerViewModel;
    root: string;
    match: SearchTextMatch;
}) {
    const { before, hit, after } = splitSearchLine(match);
    return (
        <div
            className="flex h-6 cursor-pointer select-none items-center gap-2 pl-6 pr-2 text-xs hover:bg-muted/20"
            title={`${match.path}:${match.line}`}
            onClick={() => model.openSearchMatch(root, match)}
        >
            <span className="w-8 shrink-0 text-right font-mono text-muted">{match.line}</span>
            <span className="min-w-0 flex-1 truncate font-mono">
                <span className="text-secondary">{before}</span>
                <span className="rounded-sm bg-accent/30 text-primary">{hit}</span>
                <span className="text-secondary">{after}</span>
            </span>
        </div>
    );
});
SearchMatchRow.displayName = "SearchMatchRow";

const SearchResults = React.memo(function SearchResults({ model }: { model: ProjectExplorerViewModel }) {
    const result = jotai.useAtomValue(model.searchResultAtom);
    const error = jotai.useAtomValue(model.searchErrorAtom);
    const loading = jotai.useAtomValue(model.searchLoadingAtom);
    const query = jotai.useAtomValue(model.searchQueryAtom);
    const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>({});
    const groups = React.useMemo(() => groupSearchMatches(result?.matches), [result]);

    if (error != null) {
        return <div className="break-all px-3 py-2 text-xs text-error">{error}</div>;
    }
    if (query.trim() === "") {
        return (
            <div className="px-3 py-2 text-xs text-muted">
                Search text in every file of the project (respects .gitignore).
            </div>
        );
    }
    if (result == null) {
        return <div className="px-3 py-2 text-xs text-muted">{loading ? "Searching…" : null}</div>;
    }
    if (groups.length === 0) {
        return <div className="px-3 py-2 text-xs text-muted">No results.</div>;
    }
    const total = result.matches.length;
    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-auto pb-1">
            <div className="px-3 py-1 text-xs text-muted">
                {total} {total === 1 ? "result" : "results"} in {groups.length} {groups.length === 1 ? "file" : "files"}
                {result.truncated ? " (stopped early, refine the search)" : ""}
            </div>
            {groups.map((group) => {
                const { name, dir } = splitPath(group.path);
                const isCollapsed = !!collapsed[group.path];
                return (
                    <div key={group.path}>
                        <div
                            className="flex h-6 cursor-pointer select-none items-center gap-1.5 px-2 text-xs hover:bg-muted/20"
                            title={group.path}
                            onClick={() => setCollapsed((prev) => ({ ...prev, [group.path]: !prev[group.path] }))}
                        >
                            <i
                                className={cn(
                                    "fa-solid w-3 text-[10px] text-muted",
                                    isCollapsed ? "fa-chevron-right" : "fa-chevron-down"
                                )}
                            />
                            <span className="shrink-0 font-semibold text-primary">{name}</span>
                            <span className="min-w-0 flex-1 truncate text-muted">{dir}</span>
                            <span className="rounded bg-muted/30 px-1.5 text-[10px] text-foreground">
                                {group.matches.length}
                            </span>
                        </div>
                        {isCollapsed
                            ? null
                            : group.matches.map((match) => (
                                  <SearchMatchRow
                                      key={`${match.line}:${match.col}`}
                                      model={model}
                                      root={result.root}
                                      match={match}
                                  />
                              ))}
                    </div>
                );
            })}
        </div>
    );
});
SearchResults.displayName = "SearchResults";

export const ProjectSearch = React.memo(function ProjectSearch({ model }: { model: ProjectExplorerViewModel }) {
    const [query, setQuery] = jotai.useAtom(model.searchQueryAtom);
    const [caseSensitive, setCaseSensitive] = jotai.useAtom(model.searchCaseSensitiveAtom);
    const [regex, setRegex] = jotai.useAtom(model.searchRegexAtom);
    const loading = jotai.useAtomValue(model.searchLoadingAtom);
    const focusVersion = jotai.useAtomValue(model.searchFocusVersionAtom);
    const rootPath = jotai.useAtomValue(model.rootPath);
    const connection = jotai.useAtomValue(model.connection);
    const inputRef = React.useRef<HTMLInputElement>(null);

    React.useEffect(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
    }, [focusVersion]);

    React.useEffect(() => {
        const timer = setTimeout(() => fireAndForget(() => model.runSearch()), SearchDebounceMs);
        return () => clearTimeout(timer);
    }, [model, query, caseSensitive, regex, rootPath, connection]);

    return (
        <div className="flex h-full w-full flex-col">
            <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded border border-border bg-panel px-1.5 focus-within:border-accent">
                    <i
                        className={cn(
                            "fa-solid text-[11px] text-muted",
                            loading ? "fa-spinner fa-spin" : "fa-magnifying-glass"
                        )}
                    />
                    <input
                        ref={inputRef}
                        className="h-6 min-w-0 flex-1 bg-transparent text-xs text-primary outline-none placeholder:text-muted"
                        placeholder="Search in project"
                        value={query}
                        spellCheck={false}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                fireAndForget(() => model.runSearch());
                            }
                            if (e.key === "Escape" && query !== "") {
                                e.stopPropagation();
                                setQuery("");
                            }
                        }}
                    />
                    <ToggleButton
                        active={caseSensitive}
                        title="Match case"
                        label="Aa"
                        onClick={() => setCaseSensitive(!caseSensitive)}
                    />
                    <ToggleButton
                        active={regex}
                        title="Use regular expression"
                        label=".*"
                        onClick={() => setRegex(!regex)}
                    />
                </div>
            </div>
            <SearchResults model={model} />
        </div>
    );
});
ProjectSearch.displayName = "ProjectSearch";
