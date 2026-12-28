// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { t, tMessage } from "@/app/i18n/i18n";
import { cn, isBlank } from "@/util/util";
import * as jotai from "jotai";
import * as React from "react";
import type { OfficeViewModel } from "./office-model";
import { AccentButton, Field, InputClass, PlainButton } from "./office-parts";
import { makeRemoteDir, splitRemoteDir } from "./office-util";

// Picks the project, on this computer or on a server that the user has a connection to. A server is only asked when the
// user wants it, because that can need a password.
export const ProjectFolder = ({ model }: { model: OfficeViewModel }) => {
    const form = jotai.useAtomValue(model.formAtom);
    const info = jotai.useAtomValue(model.infoAtom);
    const connections = jotai.useAtomValue(model.connectionsAtom);
    const reading = jotai.useAtomValue(model.readingAtom);
    const { conn, path } = splitRemoteDir(form.dir);
    const isRemote = !isBlank(conn);
    const isRead = !isBlank(info?.root);
    React.useEffect(() => {
        model.loadConnections();
    }, [model]);
    const names = isRemote && !connections.includes(conn) ? [conn, ...connections] : connections;
    return (
        <>
            {names.length > 0 && (
                <Field label={t("Where the project is")}>
                    <select
                        className={cn(InputClass, "cursor-pointer")}
                        value={conn}
                        onChange={(e) => model.setDir(makeRemoteDir(e.target.value, ""))}
                    >
                        <option value="">{t("On this computer")}</option>
                        {names.map((name) => (
                            <option key={name} value={name}>
                                {t("On the server {0}", name)}
                            </option>
                        ))}
                    </select>
                </Field>
            )}
            <Field label={t("Project folder")}>
                <input
                    className={cn(InputClass, "font-mono")}
                    placeholder={isRemote ? "/home/me/project" : t("/path/to/project")}
                    value={path}
                    onChange={(e) => model.setDir(makeRemoteDir(conn, e.target.value))}
                />
            </Field>
            {isRemote && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                    <button
                        type="button"
                        className={isRead ? PlainButton : AccentButton}
                        disabled={isBlank(path) || reading}
                        onClick={() => model.readServer()}
                    >
                        {t(reading ? "Reading the project…" : isRead ? "Read it again" : "Read the project")}
                    </button>
                    <span className="min-w-0 flex-1">
                        {t(
                            "The team works on this computer, in a copy that comes through your connection. Tests and other commands run on the server, and its files with passwords stay there."
                        )}
                    </span>
                </div>
            )}
            {!isBlank(path) && !isBlank(info?.error) && (
                <div className="text-xs whitespace-pre-wrap text-warning">{tMessage(info.error)}</div>
            )}
        </>
    );
};
