// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import type { ProjectExplorerViewModel } from "@/app/view/projectexplorer/projectexplorer-model";
import { getLayoutModelForStaticTab } from "@/layout/index";
import { createBlockSplitHorizontally, getBlockComponentModel, globalStore, WOS } from "@/store/global";
import { fireAndForget } from "@/util/util";
import { formatRemoteUri } from "@/util/waveutil";
import type { IBufferCellPosition, ILink, ILinkProvider, Terminal } from "@xterm/xterm";
import { parseTermFileRefs, resolveTermFilePath, TermFileRef } from "./termfilelinks-parse";

function getBlockMeta(blockId: string): MetaType {
    return globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.meta;
}

function findTabExplorer(): ProjectExplorerViewModel {
    const layoutModel = getLayoutModelForStaticTab();
    const leafs = globalStore.get(layoutModel?.leafs) ?? [];
    for (const leaf of leafs) {
        const blockId = leaf.data?.blockId;
        if (blockId == null || getBlockMeta(blockId)?.view !== "projectexplorer") {
            continue;
        }
        const vm = getBlockComponentModel(blockId)?.viewModel as ProjectExplorerViewModel;
        if (vm?.openFileAt != null) {
            return vm;
        }
    }
    return null;
}

async function openTermFileRef(blockId: string, ref: TermFileRef) {
    const meta = getBlockMeta(blockId);
    const connection = meta?.connection;
    const path = resolveTermFilePath(ref.path, meta?.["cmd:cwd"]);
    // text that only looks like a path (log lines, prose) must not open an error block
    const info = await RpcApi.FileInfoCommand(TabRpcClient, { info: { path: formatRemoteUri(path, connection) } });
    if (info == null || info.notfound || info.isdir) {
        return;
    }
    const explorer = findTabExplorer();
    if (explorer != null && (explorer.connection == null || globalStore.get(explorer.connection) == connection)) {
        explorer.openFileAt(path, ref.line ?? 1, ref.col ?? 1);
        return;
    }
    await createBlockSplitHorizontally(
        {
            meta: {
                view: "preview",
                file: path,
                connection,
                "preview:line": ref.line ?? 1,
                "preview:col": ref.col ?? 1,
                "preview:gotots": Date.now(),
            },
        },
        blockId,
        "after"
    );
}

// Cmd+click (Ctrl+click elsewhere) on "path/file.ts:42:7" in terminal output opens the file at that line,
// in the project explorer's editor slot when the tab has one.
export function makeTermFileLinkProvider(
    terminal: Terminal,
    blockId: string,
    isMacOS: boolean,
    onHover: (text: string, x: number, y: number) => void,
    onLeave: () => void
): ILinkProvider {
    return {
        provideLinks(y: number, callback: (links: ILink[] | undefined) => void) {
            const bufLine = terminal.buffer.active.getLine(y - 1);
            if (bufLine == null) {
                callback(undefined);
                return;
            }
            const text = bufLine.translateToString(true);
            const refs = parseTermFileRefs(text);
            if (refs.length === 0) {
                callback(undefined);
                return;
            }
            const links: ILink[] = refs.map((ref) => {
                const start: IBufferCellPosition = { x: ref.start + 1, y };
                const end: IBufferCellPosition = { x: ref.end, y };
                const label = text.slice(ref.start, ref.end);
                return {
                    range: { start, end },
                    text: label,
                    decorations: { pointerCursor: true, underline: true },
                    activate: (event: MouseEvent) => {
                        if (!(isMacOS ? event.metaKey : event.ctrlKey)) {
                            return;
                        }
                        event.preventDefault();
                        fireAndForget(() => openTermFileRef(blockId, ref));
                    },
                    hover: (event: MouseEvent) => onHover(label, event.clientX, event.clientY),
                    leave: () => onLeave(),
                };
            });
            callback(links);
        },
    };
}
