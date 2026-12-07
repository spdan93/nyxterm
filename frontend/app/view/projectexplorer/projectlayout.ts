// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import {
    atoms,
    createBlock,
    createBlockSplitHorizontally,
    createBlockSplitVertically,
    getApi,
} from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { modalsModel } from "@/app/store/modalmodel";
import { getBlockDir, resolveTabDir, TabDir } from "@/app/store/tabdir";
import * as WOS from "@/app/store/wos";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import {
    addChildToGroup,
    BlockGroupView,
    findGroupInTab,
    getLayoutBlockId,
    GroupKindEditor,
    GroupKindTerminal,
    makeEditorGroupDef,
    openInEditorGroup,
    setGroupActive,
} from "@/app/view/blockgroup/blockgroup-util";
import { getAgentName, isAgentCommand, stripEnvAssignments } from "@/app/view/term/agentresume-util";
import { getLayoutModelForStaticTab, LayoutModel, LayoutTreeActionType } from "@/layout/index";
import { LayoutTreeFocusNodeAction, LayoutTreeResizeNodeAction } from "@/layout/lib/types";
import { isBlank } from "@/util/util";
import {
    getTemplatePath,
    joinProjectPath,
    LoadedWorkspaceTemplate,
    loadWorkspaceTemplate,
    parseWorkspaceTemplate,
    readWorkspaceTemplate,
    WorkspaceTemplate,
    WorkspaceTemplateDir,
    workspaceTemplateExists,
    WorkspaceTemplateTerminal,
    WorkspaceTemplateVersion,
    writeWorkspaceTemplate,
} from "./workspacetemplate";

// Flex weights between siblings: explorer column vs agent terminal, explorer vs aux terminal,
// and the editor slot vs the agent terminal below it.
const SideColumnSize = 3;
const MainColumnSize = 7;
const ExplorerSize = 7;
const AuxTermSize = 3;
const EditorSize = 6;
const EditorTermSize = 4;

function getBlockMeta(blockId: string): MetaType {
    return globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.meta;
}

function getTabBlockIds(layoutModel: LayoutModel): string[] {
    return (globalStore.get(layoutModel.leafs) ?? []).map((leaf) => leaf.data?.blockId).filter((id) => id != null);
}

export function resizeBlocks(sizes: { blockId: string; size: number }[]) {
    const layoutModel = getLayoutModelForStaticTab();
    const resizeOperations = [];
    for (const { blockId, size } of sizes) {
        const nodeId = layoutModel.getNodeByBlockId(blockId)?.id;
        if (nodeId == null) {
            return;
        }
        resizeOperations.push({ nodeId, size });
    }
    const action: LayoutTreeResizeNodeAction = { type: LayoutTreeActionType.ResizeNode, resizeOperations };
    layoutModel.treeReducer(action);
}

function focusBlock(blockId: string) {
    const layoutModel = getLayoutModelForStaticTab();
    const nodeId = layoutModel.getNodeByBlockId(blockId)?.id;
    if (nodeId == null) {
        return;
    }
    const action: LayoutTreeFocusNodeAction = { type: LayoutTreeActionType.FocusNode, nodeId };
    layoutModel.treeReducer(action);
}

// A terminal window (block group) counts as a terminal: its active shell stands in for it.
function asTerminal(blockId: string): string {
    const meta = getBlockMeta(blockId);
    if (meta?.view === "term") {
        return blockId;
    }
    if (meta?.view !== BlockGroupView || meta?.["blockgroup:kind"] !== GroupKindTerminal) {
        return null;
    }
    const childIds = globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", blockId)))?.subblockids ?? [];
    const active = meta["blockgroup:active"];
    return active != null && childIds.includes(active) ? active : (childIds[childIds.length - 1] ?? null);
}

function findMainTerminal(layoutModel: LayoutModel, blockIds: string[]): string {
    const focusedId = globalStore.get(layoutModel.focusedNode)?.data?.blockId;
    const focusedTerm = focusedId != null ? asTerminal(focusedId) : null;
    if (focusedTerm != null) {
        return focusedTerm;
    }
    for (const id of blockIds) {
        const termId = asTerminal(id);
        if (termId != null) {
            return termId;
        }
    }
    return null;
}

function resolveProjectDir(mainTermId: string): TabDir {
    const fromTerm = mainTermId != null ? getBlockDir(getBlockMeta(mainTermId)) : null;
    if (fromTerm != null) {
        return fromTerm;
    }
    const tabId = globalStore.get(atoms.staticTabId);
    const tabMeta =
        tabId != null ? globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)))?.meta : null;
    return resolveTabDir(null, tabMeta) ?? { dir: "~", connection: null };
}

function makeTermMeta(dir: string, connection: string, env: Record<string, string>, cmd?: string): MetaType {
    const meta: MetaType = { view: "term", controller: "shell", "cmd:cwd": dir, connection };
    if (env != null) {
        meta["cmd:env"] = env;
    }
    if (!isBlank(cmd)) {
        meta["cmd:initscript"] = cmd + "\n";
    }
    return meta;
}

// The terminals a workspace template asks for go below the explorer (or in their own column without it).
// One terminal is a plain block; several become tabs of one terminal window. The window is created empty
// and the shells are added to it, because wrapping a running shell would remount it and lose its first
// output on screen.
async function createTemplateTerminals(
    loaded: LoadedWorkspaceTemplate,
    dir: string,
    connection: string,
    anchorId: string,
    anchorIsExplorer: boolean
): Promise<string> {
    const run = loaded?.runCommands ?? false;
    const env = run ? loaded.template.env : null;
    const terminals: WorkspaceTemplateTerminal[] = loaded?.template.terminals ?? [{}];
    if (terminals.length === 0) {
        return null;
    }
    const metaFor = (t: WorkspaceTemplateTerminal) =>
        makeTermMeta(joinProjectPath(dir, t.cwd), connection, env, run ? t.cmd : null);
    const slotDef: BlockDef =
        terminals.length === 1
            ? { meta: metaFor(terminals[0]) }
            : { meta: { view: BlockGroupView, "blockgroup:kind": GroupKindTerminal } };
    const slotId = anchorIsExplorer
        ? await createBlockSplitVertically(slotDef, anchorId, "after")
        : await createBlockSplitHorizontally(slotDef, anchorId, "before");
    if (terminals.length === 1) {
        return slotId;
    }
    let firstChildId: string = null;
    for (const t of terminals) {
        const childId = await addChildToGroup(slotId, { meta: metaFor(t) }, false);
        firstChildId = firstChildId ?? childId;
    }
    await setGroupActive(slotId, firstChildId);
    return slotId;
}

async function openTemplateFiles(files: string[], dir: string, connection: string, mainLayoutId: string) {
    if (files == null || files.length === 0) {
        return;
    }
    const groupId = findGroupInTab(GroupKindEditor) ?? (await openInEditorSlot(mainLayoutId, makeEditorGroupDef()));
    for (const file of files) {
        await openInEditorGroup(groupId, { meta: { view: "preview", file: joinProjectPath(dir, file), connection } });
    }
}

// Only a remote project's agent terminal (created by the backend, which can't look for the template
// there) needs a restart to pick up the env; local projects create it after the trust question.
// A terminal the user was already working in is left alone.
async function applyTemplateToMainTerminal(
    loaded: LoadedWorkspaceTemplate,
    mainTermId: string,
    isFresh: boolean,
    createdNow: boolean
) {
    if (!loaded?.runCommands) {
        return;
    }
    const mainMeta = getBlockMeta(mainTermId);
    // a terminal with an init script is already running the project's agent: restarting would kill it
    if (isFresh && !createdNow && loaded.template.env != null && isBlank(mainMeta?.["cmd:initscript"])) {
        await RpcApi.SetMetaCommand(TabRpcClient, {
            oref: WOS.makeORef("block", mainTermId),
            meta: { "cmd:env": loaded.template.env },
        });
        await RpcApi.ControllerResyncCommand(TabRpcClient, {
            tabid: globalStore.get(atoms.staticTabId),
            blockid: mainTermId,
            forcerestart: true,
        });
    }
    // an agentcmd from projects.json or project:defaultagent already starts an agent there, and a terminal
    // the user was already working in may be running one
    const isNew = isFresh || createdNow;
    if (isNew && !isBlank(loaded.template.agent) && isBlank(mainMeta?.["cmd:initscript"])) {
        await RpcApi.SetMetaCommand(TabRpcClient, {
            oref: WOS.makeORef("block", mainTermId),
            meta: { "term:suggestagent": loaded.template.agent },
        });
    }
}

type ProjectLayoutOpts = {
    // the tab was just opened as a project: its agent terminal (if the backend made one) never ran anything
    freshMainTerm?: boolean;
    // projects.json's agentcmd, for a project tab that starts without a terminal (see tab:projectagentcmd)
    agentCmd?: string;
};

// Builds the project layout around the tab's terminal: explorer on top-left, a small auxiliary
// terminal below it, and the agent terminal on the right. Files opened from the explorer go into a
// slot above the agent terminal. If the tab already has an explorer, it is just focused.
// A .nyxterm/workspace.json in the project folder can change the terminals, open files, suggest an
// agent and set env; its commands only run once the user trusts the folder.
export async function openProjectLayout(opts?: ProjectLayoutOpts) {
    const layoutModel = getLayoutModelForStaticTab();
    const blockIds = getTabBlockIds(layoutModel);
    const existingExplorer = blockIds.find((id) => getBlockMeta(id)?.view === "projectexplorer");
    if (existingExplorer != null) {
        focusBlock(existingExplorer);
        return;
    }
    let mainTermId = findMainTerminal(layoutModel, blockIds);
    const { dir, connection } = resolveProjectDir(mainTermId);
    const isFresh = opts?.freshMainTerm ?? false;
    // A tab that already holds more than one block was laid out before (e.g. from a template with
    // "explorer": false, or a project tab whose layout was built but not yet marked done when the app
    // closed): the sidebar button then adds the explorer the usual way, without rebuilding the
    // template's terminals or rerunning their commands.
    const alreadyLaidOut = blockIds.length > 1;
    const loaded = alreadyLaidOut ? null : await loadWorkspaceTemplate(dir, connection);
    const env = loaded?.runCommands ? loaded.template.env : null;
    let createdNow = false;
    if (mainTermId == null) {
        // projects.json's agentcmd is the user's own setting, so it runs whatever the trust answer was
        mainTermId = await createBlock({ meta: makeTermMeta(dir, connection, env, opts?.agentCmd) });
        createdNow = true;
    }
    const mainLayoutId = getLayoutBlockId(mainTermId) ?? mainTermId;
    // a manual call (sidebar button, command palette) is a request for the explorer itself
    const showExplorer = !isFresh || (loaded?.template.explorer ?? true);
    let explorerId: string = null;
    if (showExplorer) {
        explorerId = await createBlockSplitHorizontally(
            {
                meta: {
                    view: "projectexplorer",
                    file: dir,
                    connection,
                    "projectexplorer:target": mainTermId,
                },
            },
            mainLayoutId,
            "before"
        );
        // sized while the explorer and the agent terminal are still siblings; once the terminals split the
        // explorer, it sits in a column of its own and the column keeps this size
        resizeBlocks([
            { blockId: explorerId, size: SideColumnSize },
            { blockId: mainLayoutId, size: MainColumnSize },
        ]);
    }
    const termsId = await createTemplateTerminals(
        loaded,
        dir,
        connection,
        explorerId ?? mainLayoutId,
        explorerId != null
    );
    if (explorerId != null && termsId != null) {
        resizeBlocks([
            { blockId: explorerId, size: ExplorerSize },
            { blockId: termsId, size: AuxTermSize },
        ]);
    } else if (explorerId == null && termsId != null) {
        resizeBlocks([
            { blockId: termsId, size: SideColumnSize },
            { blockId: mainLayoutId, size: MainColumnSize },
        ]);
    }
    await openTemplateFiles(loaded?.template.files, dir, connection, mainLayoutId);
    await applyTemplateToMainTerminal(loaded, mainTermId, isFresh, createdNow);
    focusBlock(mainLayoutId);
}

export async function openInEditorSlot(targetBlockId: string, blockDef: BlockDef): Promise<string> {
    const editorId = await createBlockSplitVertically(blockDef, targetBlockId, "before");
    resizeBlocks([
        { blockId: editorId, size: EditorSize },
        { blockId: targetBlockId, size: EditorTermSize },
    ]);
    return editorId;
}

// The sidebar's "editor" entry: focuses the tab's editor window, or opens an empty one. With the project
// layout it goes in the editor slot above the agent terminal, like files opened from the explorer.
export async function openEditorWindow(): Promise<string> {
    const existing = findGroupInTab(GroupKindEditor);
    if (existing != null) {
        focusBlock(existing);
        return existing;
    }
    const layoutModel = getLayoutModelForStaticTab();
    const explorerId = getTabBlockIds(layoutModel).find((id) => getBlockMeta(id)?.view === "projectexplorer");
    const targetId = getLayoutBlockId(getBlockMeta(explorerId)?.["projectexplorer:target"]);
    if (targetId != null) {
        return openInEditorSlot(targetId, makeEditorGroupDef());
    }
    return createBlock(makeEditorGroupDef());
}

const PendingLayoutWaitMs = 15000;
const PendingLayoutPollMs = 100;
let pendingLayoutRunning = false;

function clearPendingLayout(tabId: string) {
    return RpcApi.SetMetaCommand(TabRpcClient, {
        oref: WOS.makeORef("tab", tabId),
        meta: {
            "tab:projectlayout": null,
            "tab:projectagentcmd": null,
            "tab:projecttemplate": null,
            "tab:projectopenfile": null,
        },
    });
}

// Tabs opened from a saved project are created by the backend with just the agent terminal and
// tab:projectlayout set; the tab's own frontend finishes the layout once that terminal is in the tree.
export async function runPendingProjectLayout(tabId: string) {
    if (pendingLayoutRunning) {
        return;
    }
    pendingLayoutRunning = true;
    try {
        const tabMeta = globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)))?.meta;
        const agentCmd = tabMeta?.["tab:projectagentcmd"];
        const startsEmpty = !!tabMeta?.["tab:projecttemplate"];
        const openFile = tabMeta?.["tab:projectopenfile"];
        // The backend already created the agent terminal, but the layout tree only gets it once the
        // queued layout actions run. Building the layout before that would make openProjectLayout create
        // a second terminal, so wait for every block the tab owns to be in the tree and loaded.
        const layoutModel = getLayoutModelForStaticTab();
        const deadline = Date.now() + PendingLayoutWaitMs;
        const isLayoutReady = () => {
            const tab = globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)));
            const expected = tab?.blockids ?? [];
            const inTree = new Set(getTabBlockIds(layoutModel));
            // a local project with a workspace template starts with no blocks: the terminal is made here
            if (startsEmpty && expected.length === 0) {
                return tab != null;
            }
            // the block objects must be loaded too, or findMainTerminal can't see that the block is a terminal
            return inTree.size > 0 && expected.every((id) => inTree.has(id) && getBlockMeta(id)?.view != null);
        };
        while (!isLayoutReady() && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, PendingLayoutPollMs));
        }
        if (!isLayoutReady()) {
            console.log("project layout: tab blocks never reached the layout tree, skipping", tabId);
            await clearPendingLayout(tabId);
            return;
        }
        try {
            await openProjectLayout({ freshMainTerm: true, agentCmd });
            if (!isBlank(openFile)) {
                const groupId = await openEditorWindow();
                await openInEditorGroup(groupId, { meta: { view: "preview", file: openFile } });
            }
        } catch (e) {
            console.log("project layout: error building the layout", tabId, e);
            // a template project's tab starts empty; never leave it without a terminal
            if (getTabBlockIds(layoutModel).length === 0) {
                const { dir, connection } = resolveProjectDir(null);
                await createBlock({ meta: makeTermMeta(dir, connection, null, agentCmd) });
            }
        }
        // cleared only now: if the app closes while the trust question is open, the next start asks again
        // instead of leaving an empty tab
        await clearPendingLayout(tabId);
    } finally {
        pendingLayoutRunning = false;
    }
}

function getTerminalBlockIds(layoutBlockIds: string[]): string[] {
    const rtn: string[] = [];
    for (const id of layoutBlockIds) {
        const meta = getBlockMeta(id);
        if (meta?.view === "term") {
            rtn.push(id);
            continue;
        }
        if (meta?.view !== BlockGroupView || meta?.["blockgroup:kind"] !== GroupKindTerminal) {
            continue;
        }
        const childIds = globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", id)))?.subblockids ?? [];
        rtn.push(...childIds.filter((childId) => getBlockMeta(childId)?.view === "term"));
    }
    return rtn;
}

function getEditorFiles(layoutBlockIds: string[]): string[] {
    const rtn: string[] = [];
    for (const id of layoutBlockIds) {
        const meta = getBlockMeta(id);
        if (meta?.view === "preview" && !isBlank(meta.file)) {
            rtn.push(meta.file);
            continue;
        }
        if (meta?.view !== BlockGroupView || meta?.["blockgroup:kind"] !== GroupKindEditor) {
            continue;
        }
        const childIds = globalStore.get(WOS.getWaveObjectAtom<Block>(WOS.makeORef("block", id)))?.subblockids ?? [];
        for (const childId of childIds) {
            const childMeta = getBlockMeta(childId);
            if (childMeta?.view === "preview" && !isBlank(childMeta.file)) {
                rtn.push(childMeta.file);
            }
        }
    }
    return rtn;
}

function expandHome(path: string): string {
    if (path == null || !path.startsWith("~")) {
        return path;
    }
    return getApi().getHomeDir() + path.substring(1);
}

// Paths inside the project become relative so the file works on every clone; anything outside is
// dropped (returns null), and the project root itself becomes "".
function relativeToProject(dir: string, path: string, connection: string): string {
    if (isBlank(path)) {
        return null;
    }
    const isLocal = isBlank(connection) || connection === "local" || connection.startsWith("local:");
    const root = (isLocal ? expandHome(dir) : dir).replace(/[\\/]+$/, "");
    const target = (isLocal ? expandHome(path) : path).replace(/[\\/]+$/, "");
    // Windows paths compare case-insensitively ("C:\\Repo" and "c:\\repo" are the same folder)
    const isWindowsPath = /^[A-Za-z]:[\\/]/.test(root);
    const norm = (p: string) => (isWindowsPath ? p.replace(/\\/g, "/").toLowerCase() : p);
    if (norm(target) === norm(root)) {
        return "";
    }
    if (norm(target).startsWith(norm(root) + "/") || (!isWindowsPath && target.startsWith(root + "\\"))) {
        return target.substring(root.length + 1).replace(/\\/g, "/");
    }
    return null;
}

async function getRunningCommand(blockId: string): Promise<string> {
    try {
        const rtInfo = await RpcApi.GetRTInfoCommand(TabRpcClient, { oref: WOS.makeORef("block", blockId) });
        if (rtInfo?.["shell:state"] === "running-command" && !isBlank(rtInfo["shell:lastcmd"])) {
            return rtInfo["shell:lastcmd"].trim();
        }
    } catch (e) {
        console.log("workspace export: no rtinfo for", blockId, e);
    }
    return null;
}

// Builds a workspace template from the current tab: the explorer, each terminal's running command (or
// its init script) and folder, the agent running in the agent terminal, its env and the open files.
export async function buildWorkspaceTemplateFromTab(): Promise<{
    dir: string;
    connection: string;
    template: WorkspaceTemplate;
}> {
    const layoutModel = getLayoutModelForStaticTab();
    const blockIds = getTabBlockIds(layoutModel);
    const explorerId = blockIds.find((id) => getBlockMeta(id)?.view === "projectexplorer");
    const explorerMeta = getBlockMeta(explorerId);
    const targetId = explorerMeta?.["projectexplorer:target"];
    // focus can be on any terminal, so prefer the one the explorer targets or the one marked as the agent's
    const agentTermId = getTerminalBlockIds(blockIds).find((id) => {
        const meta = getBlockMeta(id);
        return !isBlank(meta?.["term:agentcmd"]) || !isBlank(meta?.["term:suggestagent"]);
    });
    const mainTermId =
        targetId != null && getBlockMeta(targetId)?.view === "term"
            ? targetId
            : (agentTermId ?? findMainTerminal(layoutModel, blockIds));
    let dir: string;
    let connection: string;
    if (explorerMeta != null && !isBlank(explorerMeta.file)) {
        dir = explorerMeta.file;
        connection = explorerMeta.connection;
    } else {
        ({ dir, connection } = resolveProjectDir(mainTermId));
    }
    const template: WorkspaceTemplate = { version: WorkspaceTemplateVersion, explorer: explorerId != null };
    const mainMeta = getBlockMeta(mainTermId);
    if (mainTermId != null) {
        // only the agent's name: the saved command line comes from shell integration, which program output
        // can forge, and flags like --dangerously-skip-permissions must not end up in a shared file
        const running = await getRunningCommand(mainTermId);
        const agent = getAgentName(running) ?? getAgentName(mainMeta?.["term:agentcmd"]);
        if (agent != null) {
            template.agent = agent;
        } else if (!isBlank(mainMeta?.["term:suggestagent"])) {
            template.agent = getAgentName(mainMeta["term:suggestagent"]);
        }
    }
    const terminals: WorkspaceTemplateTerminal[] = [];
    for (const termId of getTerminalBlockIds(blockIds)) {
        if (termId === mainTermId) {
            continue;
        }
        const meta = getBlockMeta(termId);
        const term: WorkspaceTemplateTerminal = {};
        const cwd = relativeToProject(dir, meta?.["cmd:cwd"], connection);
        if (!isBlank(cwd)) {
            term.cwd = cwd;
        }
        // Inline "VAR=value" prefixes often carry tokens and must not reach a committed file, and an agent
        // in a side terminal would start by itself for everyone, so those commands are left out.
        const cmd = stripEnvAssignments((await getRunningCommand(termId)) ?? meta?.["cmd:initscript"]?.trim());
        if (!isBlank(cmd) && !isAgentCommand(cmd)) {
            term.cmd = cmd;
        }
        terminals.push(term);
    }
    template.terminals = terminals;
    const files = getEditorFiles(blockIds)
        .map((file) => relativeToProject(dir, file, connection))
        .filter(
            (file) => !isBlank(file) && file !== WorkspaceTemplateDir && !file.startsWith(WorkspaceTemplateDir + "/")
        );
    if (files.length > 0) {
        template.files = Array.from(new Set(files));
    }
    // the same parsing as on open, so paths and values that would be dropped there aren't written either
    return { dir, connection, template: parseWorkspaceTemplate(JSON.stringify(template)) };
}

// What the existing file runs that the export would drop, e.g. after opening with "Open layout only".
function describeLostCommands(existing: WorkspaceTemplate, next: WorkspaceTemplate): string[] {
    if (existing == null) {
        return [];
    }
    const lost: string[] = [];
    if (existing.agent != null && next.agent == null) {
        lost.push(`agent "${existing.agent}"`);
    }
    for (const key of existing.ignoredenv ?? []) {
        lost.push(`env ${key} (ignored for safety)`);
    }
    for (const key of Object.keys(existing.env ?? {})) {
        if (next.env?.[key] == null) {
            lost.push(`env ${key}`);
        }
    }
    const nextCmds = new Set((next.terminals ?? []).map((t) => t.cmd).filter((cmd) => cmd != null));
    for (const t of existing.terminals ?? []) {
        if (t.cmd != null && !nextCmds.has(t.cmd)) {
            lost.push(`"${t.cmd}"`);
        }
    }
    return lost;
}

function confirmOverwrite(path: string, lost: string[]): Promise<boolean> {
    let message = `${path} already exists. Replace it with the current layout?`;
    if (lost.length > 0) {
        message +=
            ` The current tab doesn't run everything the file does (it may have been opened with "Open layout only"),` +
            ` so replacing it removes: ${lost.join(", ")}.`;
    }
    return new Promise((resolve) => {
        modalsModel.pushModal("ConfirmModal", {
            message,
            okLabel: "Replace",
            onOk: () => resolve(true),
            onCancel: () => resolve(false),
        });
    });
}

// Saves the current tab as the project's .nyxterm/workspace.json and opens it for review, so the
// commands can be checked (or trimmed) before the file is committed.
export async function exportWorkspaceTemplate() {
    const { dir, connection, template } = await buildWorkspaceTemplateFromTab();
    if (await workspaceTemplateExists(dir, connection)) {
        let existing: WorkspaceTemplate = null;
        try {
            existing = await readWorkspaceTemplate(dir, connection);
        } catch (e) {
            // an invalid file is simply replaced
        }
        // env is never read from the terminals (it may hold secrets), only kept from the existing file
        if (existing?.env != null) {
            template.env = existing.env;
        }
        if (!(await confirmOverwrite(getTemplatePath(dir), describeLostCommands(existing, template)))) {
            return;
        }
    }
    try {
        const path = await writeWorkspaceTemplate(dir, connection, template);
        const layoutModel = getLayoutModelForStaticTab();
        const blockIds = getTabBlockIds(layoutModel);
        const mainTermId = findMainTerminal(layoutModel, blockIds);
        const fileDef: BlockDef = { meta: { view: "preview", file: path, connection } };
        const editorId = findGroupInTab(GroupKindEditor);
        if (editorId != null) {
            await openInEditorGroup(editorId, fileDef);
        } else if (mainTermId != null) {
            const groupId = await openInEditorSlot(getLayoutBlockId(mainTermId) ?? mainTermId, makeEditorGroupDef());
            await openInEditorGroup(groupId, fileDef);
        } else {
            await createBlock(fileDef);
        }
    } catch (e) {
        modalsModel.pushModal("MessageModal", { children: `Could not save the workspace template.\n\n${e}` });
    }
}
