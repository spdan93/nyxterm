// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import { isStaticTabActive } from "@/app/store/tabactive";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { DiffViewer } from "@/app/view/codeeditor/lazyeditors";
import { MetaKeyAtomFnType, WaveEnv, WaveEnvSubset } from "@/app/waveenv/waveenv";
import { base64ToString, fireAndForget, isBlank, makeConnRoute } from "@/util/util";
import { formatRemoteUri } from "@/util/waveutil";
import * as jotai from "jotai";
import * as React from "react";
import { splitPath } from "./git-util";

type GitDiffKeys =
    | "file"
    | "connection"
    | "gitdiff:root"
    | "gitdiff:path"
    | "gitdiff:staged"
    | "gitdiff:status"
    | "gitdiff:rev";

export type GitDiffEnv = WaveEnvSubset<{
    rpc: {
        RemoteGitShowCommand: WaveEnv["rpc"]["RemoteGitShowCommand"];
        FileReadCommand: WaveEnv["rpc"]["FileReadCommand"];
        FileInfoCommand: WaveEnv["rpc"]["FileInfoCommand"];
    };
    getBlockMetaKeyAtom: MetaKeyAtomFnType<GitDiffKeys>;
}>;

const LiveDiffPollMs = 2000;

type GitDiffData = {
    original: string;
    modified: string;
    fileName: string;
    binary: boolean;
};

export class GitDiffViewModel implements ViewModel {
    viewType = "gitdiff";
    blockId: string;
    env: GitDiffEnv;

    viewIcon = jotai.atom<string>("code-compare");
    viewName = jotai.atom<string>("Diff");
    noPadding = jotai.atom<boolean>(true);

    diffAtom: jotai.PrimitiveAtom<GitDiffData> = jotai.atom<GitDiffData>(null) as jotai.PrimitiveAtom<GitDiffData>;
    errorAtom: jotai.PrimitiveAtom<string> = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    reloadVersionAtom: jotai.PrimitiveAtom<number> = jotai.atom<number>(0);

    viewText: jotai.Atom<HeaderElem[]>;
    endIconButtons: jotai.Atom<IconButtonDecl[]>;
    loadEpoch = 0;
    lastWorkingModTime: number = null;

    constructor({ blockId, waveEnv }: ViewModelInitType) {
        this.blockId = blockId;
        this.env = waveEnv;
        this.viewText = jotai.atom((get) => {
            const path = get(this.env.getBlockMetaKeyAtom(blockId, "gitdiff:path"));
            const staged = get(this.env.getBlockMetaKeyAtom(blockId, "gitdiff:staged"));
            const rev = get(this.env.getBlockMetaKeyAtom(blockId, "gitdiff:rev"));
            if (isBlank(path)) {
                return [];
            }
            const where = !isBlank(rev) ? `@ ${rev.slice(0, 7)}` : staged ? "(Index)" : "(Working Tree)";
            const label = `${splitPath(path).name} ${where}`;
            return [{ elemtype: "text", text: label }] as HeaderElem[];
        });
        this.endIconButtons = jotai.atom(() => {
            return [
                {
                    elemtype: "iconbutton",
                    icon: "arrows-rotate",
                    title: "Reload Diff",
                    click: () => globalStore.set(this.reloadVersionAtom, (v) => v + 1),
                },
            ] as IconButtonDecl[];
        });
    }

    get viewComponent(): ViewComponent {
        return GitDiffView;
    }

    getMeta<K extends GitDiffKeys>(key: K): MetaType[K] {
        return globalStore.get(this.env.getBlockMetaKeyAtom(this.blockId, key));
    }

    async showRev(rev: string): Promise<{ text: string; notFound: boolean; binary: boolean }> {
        const rtn = await this.env.rpc.RemoteGitShowCommand(
            TabRpcClient,
            { root: this.getMeta("gitdiff:root"), path: this.getMeta("gitdiff:path"), rev },
            { route: makeConnRoute(this.getMeta("connection")), timeout: 20000 }
        );
        return {
            text: rtn?.data64 ? base64ToString(rtn.data64) : "",
            notFound: !!rtn?.notfound,
            binary: !!rtn?.binary,
        };
    }

    async readWorkingFile(): Promise<string> {
        const uri = formatRemoteUri(this.getMeta("file"), this.getMeta("connection"));
        const data = await this.env.rpc.FileReadCommand(TabRpcClient, { info: { path: uri } });
        return data?.data64 ? base64ToString(data.data64) : "";
    }

    // Working-tree diffs follow the file while an agent edits it; staged diffs only change on "git add".
    async checkWorkingFileChanged() {
        if (
            !isStaticTabActive() ||
            this.getMeta("gitdiff:staged") ||
            this.getMeta("gitdiff:status") === "D" ||
            !isBlank(this.getMeta("gitdiff:rev"))
        ) {
            return;
        }
        const uri = formatRemoteUri(this.getMeta("file"), this.getMeta("connection"));
        const info = await this.env.rpc.FileInfoCommand(TabRpcClient, { info: { path: uri } });
        const modTime = info?.modtime ?? 0;
        if (this.lastWorkingModTime == null) {
            this.lastWorkingModTime = modTime;
            return;
        }
        if (modTime === this.lastWorkingModTime) {
            return;
        }
        this.lastWorkingModTime = modTime;
        globalStore.set(this.reloadVersionAtom, (v) => v + 1);
    }

    async load() {
        const epoch = ++this.loadEpoch;
        const path = this.getMeta("gitdiff:path");
        if (isBlank(path) || isBlank(this.getMeta("gitdiff:root"))) {
            globalStore.set(this.errorAtom, "No file selected");
            return;
        }
        const staged = !!this.getMeta("gitdiff:staged");
        const status = this.getMeta("gitdiff:status");
        const rev = this.getMeta("gitdiff:rev");
        try {
            let original: { text: string; notFound: boolean; binary: boolean };
            let modified: string;
            let binary = false;
            if (!isBlank(rev)) {
                // a commit from the file history: its parent's version vs the commit's version
                original = await this.showRev(`${rev}^`);
                const commitRev = await this.showRev(rev);
                modified = commitRev.text;
                binary = original.binary || commitRev.binary;
            } else if (staged) {
                original = await this.showRev("HEAD");
                const indexRev = status === "D" ? null : await this.showRev("index");
                modified = indexRev?.text ?? "";
                binary = original.binary || !!indexRev?.binary;
            } else {
                // unstaged changes are shown against the index, like "git diff" does; untracked files have no base
                original = status === "U" ? { text: "", notFound: true, binary: false } : await this.showRev("index");
                modified = status === "D" ? "" : await this.readWorkingFile();
                binary = original.binary;
            }
            if (epoch !== this.loadEpoch) {
                return;
            }
            globalStore.set(this.diffAtom, { original: original.text, modified, fileName: path, binary });
            globalStore.set(this.errorAtom, null);
        } catch (e) {
            if (epoch !== this.loadEpoch) {
                return;
            }
            globalStore.set(this.errorAtom, e instanceof Error ? e.message : String(e));
        }
    }
}

export const GitDiffView: React.FC<ViewComponentProps<GitDiffViewModel>> = React.memo(function GitDiffView({
    blockId,
    model,
}) {
    const root = jotai.useAtomValue(model.env.getBlockMetaKeyAtom(blockId, "gitdiff:root"));
    const path = jotai.useAtomValue(model.env.getBlockMetaKeyAtom(blockId, "gitdiff:path"));
    const staged = jotai.useAtomValue(model.env.getBlockMetaKeyAtom(blockId, "gitdiff:staged"));
    const status = jotai.useAtomValue(model.env.getBlockMetaKeyAtom(blockId, "gitdiff:status"));
    const rev = jotai.useAtomValue(model.env.getBlockMetaKeyAtom(blockId, "gitdiff:rev"));
    const reloadVersion = jotai.useAtomValue(model.reloadVersionAtom);
    const diff = jotai.useAtomValue(model.diffAtom);
    const error = jotai.useAtomValue(model.errorAtom);

    React.useEffect(() => {
        fireAndForget(() => model.load());
    }, [model, root, path, staged, status, rev, reloadVersion]);

    React.useEffect(() => {
        model.lastWorkingModTime = null;
        const timer = setInterval(() => fireAndForget(() => model.checkWorkingFileChanged()), LiveDiffPollMs);
        return () => clearInterval(timer);
    }, [model, root, path, staged, status]);

    if (error != null) {
        return (
            <div className="flex h-full w-full items-center justify-center p-4 text-center text-sm text-error">
                {error}
            </div>
        );
    }
    if (diff == null) {
        return <div className="flex h-full w-full items-center justify-center text-sm text-muted">Loading diff…</div>;
    }
    if (diff.binary) {
        return (
            <div className="flex h-full w-full items-center justify-center text-sm text-muted">
                Binary file, no text diff available.
            </div>
        );
    }
    return (
        <DiffViewer
            blockId={blockId}
            original={diff.original}
            modified={diff.modified}
            fileName={`${!isBlank(rev) ? rev.slice(0, 7) : staged ? "index" : "worktree"}/${diff.fileName}`}
        />
    );
});
GitDiffView.displayName = "GitDiffView";
