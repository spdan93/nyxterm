// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { Block } from "@/app/block/block";
import * as React from "react";
import { makeMockNodeModel } from "../mock/mock-node-model";
import { ProjectExplorerBlockId } from "../mock/mockwaveenv";
import { useRpcOverride } from "../mock/use-rpc-override";

const MockGitStatus: GitStatusRtnData = {
    isrepo: true,
    root: "/Users/mike/waveterm",
    branch: "feature/project-explorer",
    upstream: "origin/feature/project-explorer",
    ahead: 2,
    files: [
        { path: "docs/connections.md", index: ".", worktree: "M" },
        { path: "docs/test-plan.md", index: "A", worktree: "." },
        { path: "package.json", index: "M", worktree: "M" },
        { path: "CHANGELOG.md", index: ".", worktree: "D" },
        { path: "notes.txt", index: ".", worktree: "?" },
    ],
};

export default function ProjectExplorerPreview() {
    const explorerNode = React.useMemo(
        () =>
            makeMockNodeModel({
                nodeId: "preview-projectexplorer-node",
                blockId: ProjectExplorerBlockId,
                innerRect: { width: "320px", height: "440px" },
                numLeafs: 2,
            }),
        []
    );
    useRpcOverride("RemoteGitStatusCommand", async () => MockGitStatus);
    useRpcOverride("RemoteGitBranchesCommand", async () => ({
        branches: [
            { name: "feature/project-explorer", current: true, committs: Date.now() / 1000 - 600 },
            { name: "main", committs: Date.now() / 1000 - 86400 * 3 },
            { name: "origin/release-1.0", remote: true, committs: Date.now() / 1000 - 86400 * 20 },
        ],
    }));

    return (
        <div className="flex w-full max-w-[400px] flex-col gap-2 px-6 py-6">
            <div className="text-xs text-muted font-mono">projectexplorer with files/changes tabs (mock filesystem and git)</div>
            <div className="flex flex-col gap-2 rounded-md border border-border bg-panel p-4">
                <div className="h-[460px]">
                    <Block preview={false} nodeModel={explorerNode} />
                </div>
            </div>
        </div>
    );
}
