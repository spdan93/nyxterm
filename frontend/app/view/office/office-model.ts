// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { BlockNodeModel } from "@/app/block/blocktypes";
import { t } from "@/app/i18n/i18n";
import { getBlockComponentModel, globalStore } from "@/app/store/global";
import { modalsModel } from "@/app/store/modalmodel";
import type { TabModel } from "@/app/store/tab-model";
import { resolveTabDir } from "@/app/store/tabdir";
import * as WOS from "@/app/store/wos";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { fireAndForget, isBlank } from "@/util/util";
import * as jotai from "jotai";
import { CustomLooks } from "./characters";
import { OfficeView } from "./office";
import { isCore, isOnCall } from "./office-util";

const SlowRpcTimeoutMs = 30000;
const ModelsRpcTimeoutMs = 60000;
const StorageRpcTimeoutMs = 5 * 60000;
const ProjectInfoDebounceMs = 400;
const SaveTeamDebounceMs = 800;

export type OfficeTab = "room" | "terminals" | "work";

export type ChatTab = "you" | "team";

export type OfficeForm = {
    dir: string;
    goal: string;
    testcmd: string;
    setupcmd: string;
    rules: string;
    team: OfficeAgent[];
    suggestteam: boolean;
    autonomous: boolean;
    costlimit: number;
    maxactive: number;
    fallback: string;
    oldfailures: string;
};

export class OfficeViewModel implements ViewModel {
    viewType = "office";
    blockId: string;
    nodeModel: BlockNodeModel;
    tabModel: TabModel;
    unsubFns: (() => void)[] = [];
    childNodeModels = new Map<string, BlockNodeModel>();
    infoTimer: ReturnType<typeof setTimeout> = null;
    teamTimer: ReturnType<typeof setTimeout> = null;
    infoSeq = 0;
    // commands and rules the user typed by hand must survive a refresh of the project's guesses
    editedCmds = new Set<string>();

    viewIcon = jotai.atom("building-user");
    viewName = jotai.atom("Office");
    noPadding = jotai.atom(true);
    manageConnection = jotai.atom(false);

    loadedAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    runAtom: jotai.PrimitiveAtom<OfficeRun> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeRun>;
    formAtom: jotai.PrimitiveAtom<OfficeForm> = jotai.atom<OfficeForm>({
        dir: "",
        goal: "",
        testcmd: "",
        setupcmd: "",
        rules: "",
        team: [],
        suggestteam: true,
        autonomous: false,
        costlimit: 0,
        maxactive: 0,
        fallback: "",
        oldfailures: "",
    });
    infoAtom: jotai.PrimitiveAtom<OfficeProjectInfo> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeProjectInfo>;
    editedAgentAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    goalsAtom: jotai.PrimitiveAtom<OfficeGoal[]> = jotai.atom<OfficeGoal[]>([]);
    meterOpenAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    tabAtom: jotai.PrimitiveAtom<OfficeTab> = jotai.atom<OfficeTab>("room");
    chatTabAtom: jotai.PrimitiveAtom<ChatTab> = jotai.atom<ChatTab>("you");
    messageAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    selectedAtom: jotai.PrimitiveAtom<string> = jotai.atom("planner");
    busyAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    storageAtom: jotai.PrimitiveAtom<OfficeStorage> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeStorage>;
    diagnosticsAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    errorAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    diffAtom: jotai.PrimitiveAtom<string> = jotai.atom(null) as jotai.PrimitiveAtom<string>;
    modelsAtom: jotai.PrimitiveAtom<OfficeModels> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeModels>;
    findingModelsAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    modelsErrorAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    showFormAtom: jotai.Atom<boolean>;

    constructor({ blockId, nodeModel, tabModel }: ViewModelInitType) {
        this.blockId = blockId;
        this.nodeModel = nodeModel;
        this.tabModel = tabModel;
        this.showFormAtom = jotai.atom((get) => {
            const run = get(this.runAtom);
            return run == null || (run.parked ?? false);
        });
        this.unsubFns.push(
            waveEventSubscribeSingle({
                eventType: "office:run",
                scope: WOS.makeORef("block", blockId),
                handler: (event) => this.setRun(event.data),
            })
        );
        fireAndForget(() => this.load());
    }

    get viewComponent(): ViewComponent {
        return OfficeView;
    }

    async load() {
        try {
            this.setRun(await RpcApi.OfficeGetRunCommand(TabRpcClient, this.blockId));
        } catch (e) {
            globalStore.set(this.errorAtom, String(e?.message ?? e));
        }
        globalStore.set(this.loadedAtom, true);
        const run = globalStore.get(this.runAtom);
        this.updateForm({ dir: run?.dir ?? this.getDefaultDir() });
        fireAndForget(() => this.loadProjectInfo());
        fireAndForget(() => this.loadGoals());
        await this.loadModels();
    }

    async loadGoals() {
        globalStore.set(this.goalsAtom, await RpcApi.OfficeGoalsCommand(TabRpcClient, this.blockId));
    }

    async loadModels() {
        const models = await RpcApi.OfficeModelsCommand(TabRpcClient, false, { timeout: ModelsRpcTimeoutMs });
        globalStore.set(this.modelsAtom, models);
        if (!models.updatedts) {
            await this.findModels();
        }
    }

    async findModels() {
        if (globalStore.get(this.findingModelsAtom)) {
            return;
        }
        globalStore.set(this.findingModelsAtom, true);
        globalStore.set(this.modelsErrorAtom, "");
        try {
            const models = await RpcApi.OfficeModelsCommand(TabRpcClient, true, { timeout: ModelsRpcTimeoutMs });
            globalStore.set(this.modelsAtom, models);
        } catch (e) {
            globalStore.set(this.modelsErrorAtom, String(e?.message ?? e));
        } finally {
            globalStore.set(this.findingModelsAtom, false);
        }
    }

    getDefaultDir(): string {
        const tabId = this.tabModel?.tabId;
        if (tabId == null) {
            return "";
        }
        const tabMeta = globalStore.get(WOS.getWaveObjectAtom<Tab>(WOS.makeORef("tab", tabId)))?.meta;
        const tabDir = resolveTabDir(null, tabMeta);
        return isBlank(tabDir?.connection) ? (tabDir?.dir ?? "") : "";
    }

    setRun(run: OfficeRun) {
        const prev = globalStore.get(this.runAtom);
        if (run == null || (prev != null && prev.runid === run.runid && prev.updatedts > run.updatedts)) {
            return;
        }
        // a goal that was put away can still change, while another one is on screen
        if (prev != null && prev.runid !== run.runid && prev.openedts > run.openedts) {
            return;
        }
        globalStore.set(this.runAtom, run);
        if (run.parked) {
            fireAndForget(() => this.loadGoals());
        }
        const turns = run.turns ?? [];
        const isOnTurn = turns.some((turn) => turn.agentid === globalStore.get(this.selectedAtom));
        const newTurn = turns.find((turn) => !prev?.turns?.some((item) => item.agentid === turn.agentid));
        if (newTurn != null && (!isOnTurn || prev?.stage !== run.stage)) {
            globalStore.set(this.selectedAtom, newTurn.agentid);
        }
        if (prev?.testedtree !== run.testedtree || prev?.commit !== run.commit) {
            globalStore.set(this.diffAtom, null);
        }
    }

    updateForm(changes: Partial<OfficeForm>) {
        globalStore.set(this.formAtom, { ...globalStore.get(this.formAtom), ...changes });
    }

    setCmd(key: "testcmd" | "setupcmd" | "rules", value: string) {
        this.editedCmds.add(key);
        this.updateForm({ [key]: value });
    }

    setTeam(team: OfficeAgent[]) {
        this.updateForm({ team });
        clearTimeout(this.teamTimer);
        this.teamTimer = setTimeout(() => this.saveTeam(), SaveTeamDebounceMs);
    }

    // A team that can't be saved yet, such as an agent without a name, is reported when the goal starts.
    saveTeam() {
        this.teamTimer = null;
        const { team } = globalStore.get(this.formAtom);
        fireAndForget(async () => {
            try {
                await RpcApi.OfficeSaveTeamCommand(TabRpcClient, { team });
            } catch (e) {
                console.log("office: team not saved:", String(e?.message ?? e));
            }
        });
    }

    updateAgent(agentId: string, changes: Partial<OfficeAgent>) {
        const { team } = globalStore.get(this.formAtom);
        this.setTeam(team.map((agent) => (agent.id === agentId ? { ...agent, ...changes } : agent)));
    }

    choosePreset(roles: string[]) {
        const { team } = globalStore.get(this.formAtom);
        this.setTeam(
            team.map((agent) =>
                isCore(agent) ? agent : { ...agent, out: !isOnCall(agent) && !roles.includes(agent.role) }
            )
        );
        this.updateForm({ suggestteam: false });
    }

    addAgent() {
        const { team } = globalStore.get(this.formAtom);
        const id = `custom-${crypto.randomUUID()}`;
        const looks = Object.keys(CustomLooks);
        const numCustom = team.filter((agent) => agent.role === "custom").length;
        const agent: OfficeAgent = {
            id,
            role: "custom",
            name: t("New agent"),
            title: t("Specialist"),
            look: looks[numCustom % looks.length],
            moments: ["review"],
            engine: "claude",
            ...globalStore.get(this.infoAtom)?.custommodels?.claude,
        };
        this.setTeam([...team, agent]);
        globalStore.set(this.editedAgentAtom, id);
    }

    closeEditor() {
        globalStore.set(this.editedAgentAtom, "");
    }

    confirmDeleteAgent(agent: OfficeAgent) {
        modalsModel.pushModal("ConfirmModal", {
            message: t("Delete {0}? Goals that already have this agent keep it.", agent.name),
            okLabel: t("Delete"),
            cancelLabel: t("Cancel"),
            onOk: () => {
                this.setTeam(globalStore.get(this.formAtom).team.filter((item) => item.id !== agent.id));
                globalStore.set(this.editedAgentAtom, "");
            },
        });
    }

    setDir(dir: string) {
        this.editedCmds.clear();
        this.updateForm({ dir, autonomous: false });
        clearTimeout(this.infoTimer);
        this.infoTimer = setTimeout(() => fireAndForget(() => this.loadProjectInfo()), ProjectInfoDebounceMs);
    }

    async loadProjectInfo() {
        const seq = ++this.infoSeq;
        const { dir } = globalStore.get(this.formAtom);
        const info = await RpcApi.OfficeProjectInfoCommand(TabRpcClient, { dir }, { timeout: SlowRpcTimeoutMs });
        if (seq !== this.infoSeq) {
            return;
        }
        globalStore.set(this.infoAtom, info);
        const form = globalStore.get(this.formAtom);
        this.updateForm({
            team: form.team.length > 0 ? form.team : info.team,
            suggestteam: form.team.length > 0 ? form.suggestteam : !info.ownteam,
            costlimit: form.team.length > 0 ? form.costlimit : info.costlimit,
            maxactive: form.team.length > 0 ? form.maxactive : info.maxactive,
            fallback: form.team.length > 0 ? form.fallback : (info.fallback ?? ""),
            oldfailures: form.team.length > 0 ? form.oldfailures : (info.oldfailures ?? ""),
            testcmd: this.editedCmds.has("testcmd") ? form.testcmd : (info.testcmd ?? ""),
            setupcmd: this.editedCmds.has("setupcmd") ? form.setupcmd : (info.setupcmd ?? ""),
            rules: this.editedCmds.has("rules") ? form.rules : (info.rules ?? ""),
        });
    }

    async runBusy(fn: () => Promise<void>) {
        if (globalStore.get(this.busyAtom)) {
            return;
        }
        globalStore.set(this.busyAtom, true);
        globalStore.set(this.errorAtom, "");
        try {
            await fn();
        } catch (e) {
            globalStore.set(this.errorAtom, String(e?.message ?? e));
        } finally {
            globalStore.set(this.busyAtom, false);
        }
    }

    start() {
        fireAndForget(() =>
            this.runBusy(async () => {
                const form = globalStore.get(this.formAtom);
                const run = await RpcApi.OfficeStartCommand(
                    TabRpcClient,
                    {
                        ...form,
                        // left out when untouched, because another office may have changed them since
                        rules: this.editedCmds.has("rules") ? form.rules : undefined,
                        blockid: this.blockId,
                        tabid: this.tabModel?.tabId,
                    },
                    { timeout: SlowRpcTimeoutMs }
                );
                globalStore.set(this.tabAtom, "room");
                this.setRun(run);
                this.updateForm({ goal: "", autonomous: false });
                this.editedCmds.clear();
                this.closeEditor();
            })
        );
    }

    act(action: string, opts: Omit<Partial<CommandOfficeActionData>, "runid" | "action"> = {}, onDone?: () => void) {
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = globalStore.get(this.runAtom);
                this.setRun(await RpcApi.OfficeActionCommand(TabRpcClient, { ...opts, runid: run.runid, action }));
                onDone?.();
            })
        );
    }

    // The text stays in the box until it was taken, and what was typed in the meantime stays too.
    sendMessage() {
        const text = globalStore.get(this.messageAtom);
        if (isBlank(text)) {
            return;
        }
        this.act("chat", { text }, () => {
            if (globalStore.get(this.messageAtom) === text) {
                globalStore.set(this.messageAtom, "");
            }
        });
    }

    startNewGoal(goal: string) {
        this.act("lobby", {}, () => {
            this.setDir(globalStore.get(this.runAtom).dir);
            this.updateForm({ goal });
        });
    }

    // Doesn't wait for another request, because stopping must always work.
    stopAll() {
        fireAndForget(async () => {
            globalStore.set(this.errorAtom, "");
            try {
                const run = globalStore.get(this.runAtom);
                this.setRun(await RpcApi.OfficeActionCommand(TabRpcClient, { runid: run.runid, action: "stop" }));
            } catch (e) {
                globalStore.set(this.errorAtom, String(e?.message ?? e));
            }
        });
    }

    openGoal(runId: string) {
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = await RpcApi.OfficeOpenGoalCommand(TabRpcClient, {
                    runid: runId,
                    blockid: this.blockId,
                    tabid: this.tabModel?.tabId,
                });
                globalStore.set(this.tabAtom, "room");
                this.setRun(run);
            })
        );
    }

    confirmCancel() {
        modalsModel.pushModal("ConfirmModal", {
            message: t(
                "End this goal? It can't be resumed after this. The agents close, and any unfinished work is kept on the office branch."
            ),
            okLabel: t("End goal"),
            cancelLabel: t("Cancel"),
            onOk: () => this.act("cancel"),
        });
    }

    // The path stays on screen, so the user can find the file.
    saveDiagnostics() {
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = globalStore.get(this.runAtom);
                const path = await RpcApi.OfficeDiagnosticsCommand(TabRpcClient, run.runid, {
                    timeout: SlowRpcTimeoutMs,
                });
                globalStore.set(this.diagnosticsAtom, path);
            })
        );
    }

    loadStorage() {
        fireAndForget(async () => {
            globalStore.set(
                this.storageAtom,
                await RpcApi.OfficeStorageCommand(TabRpcClient, { timeout: StorageRpcTimeoutMs })
            );
        });
    }

    cleanStorage(ids: string[], withWork: string[]) {
        fireAndForget(() =>
            this.runBusy(async () => {
                const storage = await RpcApi.OfficeCleanCommand(
                    TabRpcClient,
                    { ids, withwork: withWork },
                    { timeout: StorageRpcTimeoutMs }
                );
                globalStore.set(this.storageAtom, storage);
            })
        );
    }

    loadDiff() {
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = globalStore.get(this.runAtom);
                const diff = await RpcApi.OfficeDiffCommand(TabRpcClient, run.runid, { timeout: SlowRpcTimeoutMs });
                globalStore.set(this.diffAtom, diff);
            })
        );
    }

    openTerminal(agentId: string) {
        globalStore.set(this.selectedAtom, agentId);
        this.openTab("terminals");
    }

    openTab(tab: OfficeTab) {
        globalStore.set(this.tabAtom, tab);
        // a terminal can't take the keyboard until it is drawn as visible
        setTimeout(() => this.giveFocus(), 50);
    }

    getChildNodeModel(agentId: string, childId: string): BlockNodeModel {
        let nodeModel = this.childNodeModels.get(childId);
        if (nodeModel != null) {
            return nodeModel;
        }
        nodeModel = {
            blockId: childId,
            isFocused: jotai.atom(
                (get) =>
                    get(this.nodeModel.isFocused) &&
                    get(this.tabAtom) === "terminals" &&
                    get(this.selectedAtom) === agentId
            ),
            isMagnified: this.nodeModel.isMagnified,
            onClose: () => fireAndForget(() => RpcApi.DeleteSubBlockCommand(TabRpcClient, { blockid: childId })),
            focusNode: () => this.nodeModel.focusNode(),
            toggleMagnify: () => this.nodeModel.toggleMagnify(),
        };
        this.childNodeModels.set(childId, nodeModel);
        return nodeModel;
    }

    getActiveTerminalModel(): ViewModel {
        if (globalStore.get(this.tabAtom) !== "terminals" || globalStore.get(this.showFormAtom)) {
            return null;
        }
        const agent = globalStore.get(this.runAtom)?.team?.find((a) => a.id === globalStore.get(this.selectedAtom));
        return isBlank(agent?.blockid) ? null : getBlockComponentModel(agent.blockid)?.viewModel;
    }

    giveFocus(): boolean {
        return this.getActiveTerminalModel()?.giveFocus?.() ?? false;
    }

    keyDownHandler(e: WaveKeyboardEvent): boolean {
        return this.getActiveTerminalModel()?.keyDownHandler?.(e) ?? false;
    }

    dispose() {
        clearTimeout(this.infoTimer);
        if (this.teamTimer != null) {
            clearTimeout(this.teamTimer);
            this.saveTeam();
        }
        this.unsubFns.forEach((fn) => fn());
        this.unsubFns = [];
    }
}
