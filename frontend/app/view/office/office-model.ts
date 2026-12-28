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
import { applyPreset, getMainAgent, type TeamPreset } from "./office-util";

const SlowRpcTimeoutMs = 30000;
const ModelsRpcTimeoutMs = 60000;
const StorageRpcTimeoutMs = 5 * 60000;
const ProjectInfoDebounceMs = 400;
const SaveOfficeDebounceMs = 800;

export type OfficeTab = "room" | "terminals" | "work";

export type OfficePanel = "" | "new" | "settings";

export type ChatTab = "you" | "team";

export type OfficeForm = {
    dir: string;
    goal: string;
    testcmd: string;
    setupcmd: string;
    rules: string;
    myrules: string;
    office: OfficeSetup;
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
    officeTimer: ReturnType<typeof setTimeout> = null;
    infoSeq = 0;
    // the project whose last office is on screen
    officeRoot = "";
    // commands and rules the user typed by hand must survive a refresh of the project's guesses
    editedTexts = new Set<string>();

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
        myrules: "",
        office: null,
        autonomous: false,
        costlimit: 0,
        maxactive: 0,
        fallback: "",
        oldfailures: "",
    });
    infoAtom: jotai.PrimitiveAtom<OfficeProjectInfo> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeProjectInfo>;
    // the hash of the project's rules that the user read and accepted for the next goal
    acceptedRulesAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    otherProjectsAtom: jotai.PrimitiveAtom<OfficeOtherProject[]> = jotai.atom(null) as jotai.PrimitiveAtom<
        OfficeOtherProject[]
    >;
    // what is open under the list of offices
    officePanelAtom: jotai.PrimitiveAtom<OfficePanel> = jotai.atom<OfficePanel>("");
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
            fireAndForget(() => this.loadProjectInfo());
        }
        if (prev?.runid !== run.runid) {
            globalStore.set(this.selectedAtom, getMainAgent(run)?.id ?? "");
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

    setText(key: "testcmd" | "setupcmd" | "rules" | "myrules", value: string) {
        this.editedTexts.add(key);
        this.updateForm({ [key]: value });
    }

    acceptRules(accepted: boolean) {
        const { memory } = globalStore.get(this.infoAtom);
        globalStore.set(this.acceptedRulesAtom, accepted ? memory.ruleshash : "");
    }

    setMemory(memory: OfficeMemory) {
        globalStore.set(this.infoAtom, { ...globalStore.get(this.infoAtom), memory });
    }

    saveMemory(changes: Omit<CommandOfficeSaveMemoryData, "dir">, onDone?: () => void) {
        fireAndForget(() =>
            this.runBusy(async () => {
                const { dir } = globalStore.get(this.formAtom);
                this.setMemory(await RpcApi.OfficeSaveMemoryCommand(TabRpcClient, { ...changes, dir }));
                onDone?.();
            })
        );
    }

    loadOtherProjects() {
        fireAndForget(() =>
            this.runBusy(async () => {
                const { dir } = globalStore.get(this.formAtom);
                globalStore.set(this.otherProjectsAtom, await RpcApi.OfficeOtherProjectsCommand(TabRpcClient, dir));
            })
        );
    }

    closeOtherProjects() {
        globalStore.set(this.otherProjectsAtom, null);
    }

    bringMemory(data: Omit<CommandOfficeBringMemoryData, "dir">, onDone: () => void) {
        fireAndForget(() =>
            this.runBusy(async () => {
                const { dir } = globalStore.get(this.formAtom);
                this.setMemory(await RpcApi.OfficeBringMemoryCommand(TabRpcClient, { ...data, dir }));
                onDone();
            })
        );
    }

    decideProposal(proposalId: string, choice: string) {
        this.act("decide", { askid: proposalId, text: choice }, () => fireAndForget(() => this.loadProjectInfo()));
    }

    setOffice(changes: Partial<OfficeSetup>) {
        const office = { ...globalStore.get(this.formAtom).office, ...changes };
        this.updateForm({ office });
        const info = globalStore.get(this.infoAtom);
        const offices = info.offices.some((item) => item.id === office.id)
            ? info.offices.map((item) => (item.id === office.id ? office : item))
            : [...info.offices, office];
        globalStore.set(this.infoAtom, { ...info, offices });
        clearTimeout(this.officeTimer);
        this.officeTimer = setTimeout(() => this.saveOffice(), SaveOfficeDebounceMs);
    }

    // An office that can't be saved yet, such as one with an agent without a name, is reported when the goal starts.
    saveOffice() {
        if (this.officeTimer == null) {
            return;
        }
        clearTimeout(this.officeTimer);
        this.officeTimer = null;
        const { office } = globalStore.get(this.formAtom);
        fireAndForget(async () => {
            try {
                await RpcApi.OfficeSaveSetupCommand(TabRpcClient, { office });
            } catch (e) {
                console.log("office: not saved:", String(e?.message ?? e));
            }
        });
    }

    chooseOffice(officeId: string) {
        this.saveOffice();
        this.closeEditor();
        globalStore.set(this.officePanelAtom, "");
        this.updateForm({ office: globalStore.get(this.infoAtom).offices.find((item) => item.id === officeId) });
    }

    addOffice(office: Omit<OfficeSetup, "id" | "kind">) {
        this.saveOffice();
        this.closeEditor();
        globalStore.set(this.officePanelAtom, "");
        this.setOffice({ ...office, id: crypto.randomUUID(), kind: "own" });
    }

    confirmDeleteOffice(office: OfficeSetup) {
        modalsModel.pushModal("ConfirmModal", {
            message: t("Delete the office {0} and its agents? Goals that already started keep theirs.", office.name),
            okLabel: t("Delete"),
            cancelLabel: t("Cancel"),
            onOk: () =>
                fireAndForget(() =>
                    this.runBusy(async () => {
                        clearTimeout(this.officeTimer);
                        this.officeTimer = null;
                        await RpcApi.OfficeDeleteSetupCommand(TabRpcClient, office.id);
                        const info = globalStore.get(this.infoAtom);
                        const offices = info.offices.filter((item) => item.id !== office.id);
                        globalStore.set(this.infoAtom, { ...info, offices });
                        this.chooseOffice(offices[0].id);
                    })
                ),
        });
    }

    updateAgent(agentId: string, changes: Partial<OfficeAgent>) {
        const { team } = globalStore.get(this.formAtom).office;
        this.setOffice({ team: team.map((agent) => (agent.id === agentId ? { ...agent, ...changes } : agent)) });
    }

    choosePreset(preset: TeamPreset) {
        this.setOffice({ team: applyPreset(globalStore.get(this.formAtom).office, preset) });
    }

    // Who coordinates decides for everyone, so it starts with the stronger model of the app's own main agent.
    getMainModels(): { [engine: string]: OfficeModelChoice } {
        return globalStore.get(this.infoAtom)?.profiles?.find((item) => item.role === "planner")?.models;
    }

    makeAgent(changes: Partial<OfficeAgent>, index: number): OfficeAgent {
        const looks = Object.keys(CustomLooks);
        return {
            id: `custom-${crypto.randomUUID()}`,
            role: "custom",
            name: "",
            look: looks[index % looks.length],
            presence: "always",
            engine: "claude",
            ...globalStore.get(this.infoAtom)?.custommodels?.claude,
            ...changes,
        };
    }

    // Whoever stops being the main agent goes on taking part, now with an opinion.
    chooseMainAgent(agentId: string) {
        const { office } = globalStore.get(this.formAtom);
        const team = office.team.map((agent) => {
            const isIdle = agent.role === "custom" && !agent.moments?.length && !agent.duties?.length;
            if (agent.id === office.coreid && isIdle) {
                return { ...agent, moments: ["beforeplan"] };
            }
            return agent.id === agentId ? { ...agent, presence: "always" } : agent;
        });
        this.setOffice({ coreid: agentId, team });
    }

    addAgent() {
        const { team } = globalStore.get(this.formAtom).office;
        const agent = this.makeAgent(
            { name: t("New agent"), title: t("Specialist"), moments: ["review"] },
            team.length
        );
        this.setOffice({ team: [...team, agent] });
        globalStore.set(this.editedAgentAtom, agent.id);
    }

    setTools(tools: OfficeExtraTool[]) {
        globalStore.set(this.infoAtom, { ...globalStore.get(this.infoAtom), tools });
    }

    saveTool(tool: OfficeExtraTool, values: Record<string, string>, onDone: () => void) {
        fireAndForget(() =>
            this.runBusy(async () => {
                this.setTools(await RpcApi.OfficeSaveExtraToolCommand(TabRpcClient, { tool, values }));
                onDone();
            })
        );
    }

    confirmDeleteTool(tool: OfficeExtraTool) {
        modalsModel.pushModal("ConfirmModal", {
            message: t("Delete the tool {0} and its passwords? No agent can use it anymore.", tool.name),
            okLabel: t("Delete"),
            cancelLabel: t("Cancel"),
            onOk: () =>
                fireAndForget(() =>
                    this.runBusy(async () => {
                        this.setTools(await RpcApi.OfficeDeleteExtraToolCommand(TabRpcClient, tool.id));
                    })
                ),
        });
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
                const { team } = globalStore.get(this.formAtom).office;
                this.setOffice({ team: team.filter((item) => item.id !== agent.id) });
                globalStore.set(this.editedAgentAtom, "");
            },
        });
    }

    setDir(dir: string) {
        this.editedTexts.clear();
        this.updateForm({ dir, autonomous: false });
        globalStore.set(this.acceptedRulesAtom, "");
        this.closeOtherProjects();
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
        const isLoaded = form.office != null;
        const isOtherProject = !isBlank(info.root) && info.root !== this.officeRoot;
        const officeId = isLoaded && !isOtherProject ? form.office.id : info.officeid;
        if (isOtherProject) {
            this.officeRoot = info.root;
        }
        // goals can keep new agents in an office, so what is saved is newer unless the user is changing it right now
        const saved = info.offices.find((item) => item.id === officeId) ?? form.office ?? info.offices[0];
        this.updateForm({
            office: this.officeTimer != null ? form.office : saved,
            costlimit: isLoaded ? form.costlimit : info.costlimit,
            maxactive: isLoaded ? form.maxactive : info.maxactive,
            fallback: isLoaded ? form.fallback : (info.fallback ?? ""),
            oldfailures: isLoaded ? form.oldfailures : (info.oldfailures ?? ""),
            testcmd: this.editedTexts.has("testcmd") ? form.testcmd : (info.testcmd ?? ""),
            setupcmd: this.editedTexts.has("setupcmd") ? form.setupcmd : (info.setupcmd ?? ""),
            rules: this.editedTexts.has("rules") ? form.rules : (info.rules ?? ""),
            myrules: this.editedTexts.has("myrules") ? form.myrules : (info.myrules ?? ""),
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
                clearTimeout(this.officeTimer);
                this.officeTimer = null;
                const run = await RpcApi.OfficeStartCommand(
                    TabRpcClient,
                    {
                        ...form,
                        // left out when untouched, because another office may have changed them since
                        rules: this.editedTexts.has("rules") ? form.rules : undefined,
                        myrules: this.editedTexts.has("myrules") ? form.myrules : undefined,
                        accepted: globalStore.get(this.acceptedRulesAtom) || undefined,
                        blockid: this.blockId,
                        tabid: this.tabModel?.tabId,
                    },
                    { timeout: SlowRpcTimeoutMs }
                );
                globalStore.set(this.tabAtom, "room");
                this.setRun(run);
                this.updateForm({ goal: "", autonomous: false });
                this.editedTexts.clear();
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

    confirmDismiss(agent: OfficeAgent) {
        modalsModel.pushModal("ConfirmModal", {
            message: t(
                "Send {0} away from this goal? What they already did stays, and somebody else goes on.",
                agent.name
            ),
            okLabel: t("Send away"),
            cancelLabel: t("Cancel"),
            onOk: () => this.act("dismiss", { agentid: agent.id }),
        });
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
        if (this.officeTimer != null) {
            this.saveOffice();
        }
        this.unsubFns.forEach((fn) => fn());
        this.unsubFns = [];
    }
}
