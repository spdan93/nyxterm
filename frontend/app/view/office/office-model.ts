// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { BlockNodeModel } from "@/app/block/blocktypes";
import { t } from "@/app/i18n/i18n";
import { getApi, getBlockComponentModel, globalStore } from "@/app/store/global";
import { modalsModel } from "@/app/store/modalmodel";
import type { TabModel } from "@/app/store/tab-model";
import { resolveTabDir } from "@/app/store/tabdir";
import * as WOS from "@/app/store/wos";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { fireAndForget, isBlank } from "@/util/util";
import * as jotai from "jotai";
import { getReadyLooks } from "./avatar";
import { makeCsv } from "./numbers";
import { OfficeView } from "./office";
import {
    applyPreset,
    getMainAgent,
    getProjectName,
    getTeamFileName,
    makeIssueGoal,
    makeRemoteDir,
    splitRemoteDir,
    type TeamPreset,
} from "./office-util";

// what the team may do by itself is chosen again for each goal
const AskEverything = { autonomous: false, autoplan: false, autochange: false };
const SlowRpcTimeoutMs = 30000;
// the first time, everything of the project comes from the server
const ServerRpcTimeoutMs = 20 * 60000;
const ModelsRpcTimeoutMs = 60000;
const StorageRpcTimeoutMs = 5 * 60000;
const ProjectInfoDebounceMs = 400;
const SaveOfficeDebounceMs = 800;

type LoadedRecords = { root: string; records: OfficeRecord[]; error?: string };

export type OfficeTab = "room" | "terminals" | "work";

export type OfficePanel = "" | "new" | "settings";

export type LobbyTab = "home" | "team" | "project";

export type EditorTab = "look" | "profile";
// an agent while the user creates or changes it, which the office only gets when it's saved
export type AgentDraft = { agent: OfficeAgent; isNew: boolean; isMain: boolean };

export type ChatTab = "you" | "team";

export type OfficeForm = {
    dir: string;
    goal: string;
    testcmd: string;
    setupcmd: string;
    // besides the tests
    checks: string[];
    rules: string;
    myrules: string;
    office: OfficeSetup;
    autonomous: boolean;
    autoplan: boolean;
    autochange: boolean;
    costlimit: number;
    // percentage of the plan, 0 for never
    planlimit: number;
    planresume: boolean;
    maxactive: number;
    fallback: string;
    oldfailures: string;
    // short or full, and empty for the main agent to choose
    path: string;
    issue: OfficeIssue;
    // waits for the result of the goal before it, when it goes into the queue
    afterlast: boolean;
};

export class OfficeViewModel implements ViewModel {
    viewType = "office";
    blockId: string;
    nodeModel: BlockNodeModel;
    tabModel: TabModel;
    unsubFns: (() => void)[] = [];
    childNodeModels = new Map<string, BlockNodeModel>();
    infoTimer: ReturnType<typeof setTimeout> = null;
    openedDraft: AgentDraft = null;
    officeTimer: ReturnType<typeof setTimeout> = null;
    infoSeq = 0;
    // the project on a server that the user wanted to have read
    serverDir = "";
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
        checks: [],
        rules: "",
        myrules: "",
        office: null,
        ...AskEverything,
        costlimit: 0,
        planlimit: 0,
        planresume: true,
        maxactive: 0,
        fallback: "",
        oldfailures: "",
        path: "",
        issue: null,
        afterlast: false,
    });
    infoAtom: jotai.PrimitiveAtom<OfficeProjectInfo> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeProjectInfo>;
    connectionsAtom: jotai.PrimitiveAtom<string[]> = jotai.atom<string[]>([]);
    readingAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    // the hash of the project's rules that the user read and accepted for the next goal
    acceptedRulesAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    otherProjectsAtom: jotai.PrimitiveAtom<OfficeOtherProject[]> = jotai.atom(null) as jotai.PrimitiveAtom<
        OfficeOtherProject[]
    >;
    // what is open under the list of offices
    officePanelAtom: jotai.PrimitiveAtom<OfficePanel> = jotai.atom<OfficePanel>("");
    lobbyTabAtom: jotai.PrimitiveAtom<LobbyTab> = jotai.atom<LobbyTab>("home");
    editorTabAtom: jotai.PrimitiveAtom<EditorTab> = jotai.atom<EditorTab>("profile");
    draftAtom: jotai.PrimitiveAtom<AgentDraft> = jotai.atom(null) as jotai.PrimitiveAtom<AgentDraft>;
    // null while the list is closed
    issuesAtom: jotai.PrimitiveAtom<OfficeIssue[]> = jotai.atom(null) as jotai.PrimitiveAtom<OfficeIssue[]>;
    issuesErrorAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    // the last thing that went into the queue
    noticeAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    meterOpenAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    tabAtom: jotai.PrimitiveAtom<OfficeTab> = jotai.atom<OfficeTab>("room");
    chatTabAtom: jotai.PrimitiveAtom<ChatTab> = jotai.atom<ChatTab>("you");
    messageAtom: jotai.PrimitiveAtom<string> = jotai.atom("");
    selectedAtom: jotai.PrimitiveAtom<string> = jotai.atom("planner");
    busyAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false);
    recordsAtom: jotai.PrimitiveAtom<LoadedRecords> = jotai.atom(null) as jotai.PrimitiveAtom<LoadedRecords>;
    planLimitsAtom: jotai.PrimitiveAtom<OfficePlanLimit[]> = jotai.atom<OfficePlanLimit[]>([]);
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
                handler: (event) => this.handleRunEvent(event.data),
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
        this.updateForm({ dir: run != null ? this.getRunDir(run) : this.getDefaultDir() });
        fireAndForget(() => this.loadProjectInfo());
        await this.loadModels();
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
        // others than servers, such as wsl://
        return tabDir?.connection?.includes("://") ? "" : makeRemoteDir(tabDir?.connection, tabDir?.dir ?? "");
    }

    getRunDir(run: OfficeRun): string {
        return isBlank(run.remote) ? run.dir : run.remote;
    }

    getProjectName(): string {
        const info = globalStore.get(this.infoAtom);
        return isBlank(info?.root) ? "" : getProjectName(info.root, info.remote);
    }

    isOnServer(): boolean {
        return !isBlank(splitRemoteDir(globalStore.get(this.formAtom).dir).conn);
    }

    getProjectTimeout(): number {
        return this.isOnServer() ? ServerRpcTimeoutMs : SlowRpcTimeoutMs;
    }

    loadConnections() {
        fireAndForget(async () => {
            globalStore.set(this.connectionsAtom, (await RpcApi.ConnListCommand(TabRpcClient)) ?? []);
        });
    }

    readServer() {
        clearTimeout(this.infoTimer);
        this.serverDir = globalStore.get(this.formAtom).dir;
        fireAndForget(async () => {
            globalStore.set(this.readingAtom, true);
            try {
                await this.loadProjectInfo();
            } catch (e) {
                globalStore.set(this.infoAtom, { ...globalStore.get(this.infoAtom), error: String(e?.message ?? e) });
            } finally {
                globalStore.set(this.readingAtom, false);
            }
        });
    }

    // Other goals of this office go on in the background. One of them only takes the screen when it was opened later,
    // which the dashboard can do.
    handleRunEvent(run: OfficeRun) {
        const shown = globalStore.get(this.runAtom);
        if (shown == null || shown.runid === run?.runid || (!run.parked && run.openedts > shown.openedts)) {
            this.setRun(run);
        }
    }

    setRun(run: OfficeRun) {
        const prev = globalStore.get(this.runAtom);
        if (run == null || (prev != null && prev.runid === run.runid && prev.updatedts > run.updatedts)) {
            return;
        }
        globalStore.set(this.runAtom, run);
        if (run.parked && !prev?.parked) {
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

    setChecks(checks: string[]) {
        this.editedTexts.add("checks");
        this.updateForm({ checks });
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
                this.setMemory(
                    await RpcApi.OfficeSaveMemoryCommand(
                        TabRpcClient,
                        { ...changes, dir },
                        { timeout: this.getProjectTimeout() }
                    )
                );
                onDone?.();
            })
        );
    }

    // which repositories take part also changes the commands and the notes about the project
    saveRepos(skiprepos: string[]) {
        this.saveMemory({ skiprepos }, () => fireAndForget(() => this.loadProjectInfo()));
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
                this.setMemory(
                    await RpcApi.OfficeBringMemoryCommand(
                        TabRpcClient,
                        { ...data, dir },
                        { timeout: this.getProjectTimeout() }
                    )
                );
                onDone();
            })
        );
    }

    decideProposal(proposalId: string, choice: string) {
        this.act("decide", { askid: proposalId, text: choice }, () => fireAndForget(() => this.loadProjectInfo()));
    }

    allowSkills() {
        const { office } = globalStore.get(this.formAtom);
        this.setOffice({
            team: office.team.map((agent) => ({ ...agent, noskills: false })),
        });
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
        fireAndForget(async () => {
            try {
                await this.flushOffice();
            } catch (e) {
                console.log("office: not saved:", String(e?.message ?? e));
            }
        });
    }

    async flushOffice() {
        if (this.officeTimer == null) {
            return;
        }
        clearTimeout(this.officeTimer);
        this.officeTimer = null;
        const { office } = globalStore.get(this.formAtom);
        await RpcApi.OfficeSaveSetupCommand(TabRpcClient, { office });
    }

    shareWithProject(office: OfficeSetup) {
        fireAndForget(() =>
            this.runBusy(async () => {
                await this.flushOffice();
                const { dir } = globalStore.get(this.formAtom);
                const data = { dir, shareteam: office.id };
                this.setMemory(
                    await RpcApi.OfficeSaveMemoryCommand(TabRpcClient, data, { timeout: this.getProjectTimeout() })
                );
            })
        );
    }

    exportTeam(office: OfficeSetup) {
        fireAndForget(() =>
            this.runBusy(async () => {
                await this.flushOffice();
                const text = await RpcApi.OfficeExportTeamCommand(TabRpcClient, office.id);
                await getApi().saveTextFile(getTeamFileName(office), text);
            })
        );
    }

    readTeam(text: string, onDone: (text: string, shared: OfficeSharedTeam) => void) {
        fireAndForget(() =>
            this.runBusy(async () => onDone(text, await RpcApi.OfficeReadTeamCommand(TabRpcClient, text)))
        );
    }

    takeProjectTeam(team: OfficeSharedTeam, tools: string[]) {
        const { root } = globalStore.get(this.infoAtom);
        this.takeTeam({ root, hash: team.hash, tools }, () => {
            const { memory } = globalStore.get(this.infoAtom);
            this.setMemory({ ...memory, team: { ...team, state: "" } });
        });
    }

    takeTeam(data: CommandOfficeTakeTeamData, onDone?: () => void) {
        fireAndForget(() =>
            this.runBusy(async () => {
                await this.flushOffice();
                const { office, tools } = await RpcApi.OfficeTakeTeamCommand(TabRpcClient, data);
                const info = globalStore.get(this.infoAtom);
                const offices = [...info.offices.filter((item) => item.id !== office.id), office];
                globalStore.set(this.infoAtom, { ...info, offices, tools: tools ?? [] });
                this.chooseOffice(office.id);
                globalStore.set(this.lobbyTabAtom, "home");
                onDone?.();
            })
        );
    }

    chooseOffice(officeId: string) {
        this.saveOffice();
        this.closeEditor();
        globalStore.set(this.officePanelAtom, "");
        this.updateForm({ office: globalStore.get(this.infoAtom).offices.find((item) => item.id === officeId) });
    }

    addOffice(office: Omit<OfficeSetup, "id" | "kind">, id: string = crypto.randomUUID()) {
        this.saveOffice();
        this.closeEditor();
        globalStore.set(this.officePanelAtom, "");
        this.setOffice({ about: "", ...office, id, kind: "own" });
        globalStore.set(this.lobbyTabAtom, "home");
    }

    // The team and its habits come along, and what each project remembers stays there.
    copyOffice(office: OfficeSetup) {
        const ids = new Map(office.team.map((agent) => [agent.id, `custom-${crypto.randomUUID()}`]));
        this.addOffice({
            name: t("{0} (copy)", office.name),
            about: office.about,
            coreid: ids.get(office.coreid),
            newagents: office.newagents,
            team: office.team.map((agent) => ({ ...agent, id: ids.get(agent.id) })),
        });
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

    makeAgent(changes: Partial<OfficeAgent>, index: number, id = `custom-${crypto.randomUUID()}`): OfficeAgent {
        const looks = getReadyLooks();
        return {
            id,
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
        const look = getReadyLooks().find((item) => !team.some((agent) => agent.look === item));
        const agent = this.makeAgent(
            { name: t("New agent"), title: t("Specialist"), moments: ["review"], ...(look != null && { look }) },
            team.length
        );
        this.openEditor({ agent, isNew: true, isMain: false }, "look");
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

    openEditor(draft: AgentDraft, tab: EditorTab) {
        this.openedDraft = draft;
        globalStore.set(this.editorTabAtom, tab);
        globalStore.set(this.draftAtom, draft);
    }

    editAgent(agentId: string) {
        const { office } = globalStore.get(this.formAtom);
        const agent = office.team.find((item) => item.id === agentId);
        if (agent == null) {
            return;
        }
        this.openEditor({ agent, isNew: false, isMain: agentId === office.coreid }, "profile");
    }

    setDraft(changes: Partial<AgentDraft>) {
        globalStore.set(this.draftAtom, { ...globalStore.get(this.draftAtom), ...changes });
    }

    changeDraft(changes: Partial<OfficeAgent>) {
        this.setDraft({ agent: { ...globalStore.get(this.draftAtom).agent, ...changes } });
    }

    saveDraft() {
        const { agent, isMain } = globalStore.get(this.draftAtom);
        const { office } = globalStore.get(this.formAtom);
        const isInTeam = office.team.some((item) => item.id === agent.id);
        const team = isInTeam
            ? office.team.map((item) => (item.id === agent.id ? agent : item))
            : [...office.team, agent];
        this.setOffice({ team });
        if (isMain && agent.id !== office.coreid) {
            this.chooseMainAgent(agent.id);
        }
        this.closeEditor();
    }

    // Esc and a click outside are easy to do by accident, so they don't throw away changes without asking.
    leaveEditor() {
        if (globalStore.get(this.draftAtom) === this.openedDraft) {
            this.closeEditor();
            return;
        }
        modalsModel.pushModal("ConfirmModal", {
            message: t("Close without saving? The changes to {0} will be lost.", this.openedDraft.agent.name),
            okLabel: t("Close without saving"),
            cancelLabel: t("Keep editing"),
            onOk: () => this.closeEditor(),
        });
    }

    openLobbyTab(tab: LobbyTab) {
        globalStore.set(this.officePanelAtom, "");
        globalStore.set(this.lobbyTabAtom, tab);
    }

    closeEditor() {
        this.openedDraft = null;
        globalStore.set(this.draftAtom, null);
    }

    confirmDeleteAgent(agent: OfficeAgent) {
        modalsModel.pushModal("ConfirmModal", {
            message: t("Delete {0}? Goals that already have this agent keep it.", agent.name),
            okLabel: t("Delete"),
            cancelLabel: t("Cancel"),
            onOk: () => {
                const { team } = globalStore.get(this.formAtom).office;
                this.setOffice({ team: team.filter((item) => item.id !== agent.id) });
                this.closeEditor();
            },
        });
    }

    setDir(dir: string) {
        this.editedTexts.clear();
        this.updateForm({ dir, ...AskEverything, issue: null });
        this.closeIssues();
        globalStore.set(this.acceptedRulesAtom, "");
        this.closeOtherProjects();
        clearTimeout(this.infoTimer);
        this.infoTimer = setTimeout(() => fireAndForget(() => this.loadProjectInfo()), ProjectInfoDebounceMs);
    }

    // Until the user has a server read, only what doesn't depend on it comes, such as the offices.
    async loadProjectInfo() {
        const seq = ++this.infoSeq;
        const isSkipped = this.isOnServer() && this.serverDir !== globalStore.get(this.formAtom).dir;
        const dir = isSkipped ? "" : globalStore.get(this.formAtom).dir;
        const info = await RpcApi.OfficeProjectInfoCommand(
            TabRpcClient,
            { dir },
            { timeout: this.getProjectTimeout() }
        );
        if (seq !== this.infoSeq) {
            return;
        }
        if (isSkipped) {
            info.error = "";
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
            planlimit: isLoaded ? form.planlimit : (info.planlimit ?? 0),
            planresume: isLoaded ? form.planresume : (info.planresume ?? false),
            maxactive: isLoaded ? form.maxactive : info.maxactive,
            fallback: isLoaded ? form.fallback : (info.fallback ?? ""),
            oldfailures: isLoaded ? form.oldfailures : (info.oldfailures ?? ""),
            testcmd: this.editedTexts.has("testcmd") ? form.testcmd : (info.testcmd ?? ""),
            setupcmd: this.editedTexts.has("setupcmd") ? form.setupcmd : (info.setupcmd ?? ""),
            checks: this.editedTexts.has("checks") ? form.checks : (info.checks ?? []),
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

    async sendGoal(form: OfficeForm, queue: boolean): Promise<OfficeRun> {
        clearTimeout(this.officeTimer);
        this.officeTimer = null;
        return await RpcApi.OfficeStartCommand(
            TabRpcClient,
            {
                ...form,
                // left out when untouched, because another office may have changed them since
                rules: this.editedTexts.has("rules") ? form.rules : undefined,
                myrules: this.editedTexts.has("myrules") ? form.myrules : undefined,
                accepted: globalStore.get(this.acceptedRulesAtom) || undefined,
                queue,
                afterlast: queue && form.afterlast,
                blockid: this.blockId,
                tabid: this.tabModel?.tabId,
            },
            { timeout: this.getProjectTimeout() }
        );
    }

    start() {
        globalStore.set(this.noticeAtom, "");
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = await this.sendGoal(globalStore.get(this.formAtom), false);
                globalStore.set(this.tabAtom, "room");
                this.setRun(run);
                this.updateForm({ goal: "", ...AskEverything, path: "", issue: null });
                this.editedTexts.clear();
                this.closeEditor();
            })
        );
    }

    // The rest of the form stays, because the next goal of the queue is often for the same team.
    addToQueue() {
        globalStore.set(this.noticeAtom, "");
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = await this.sendGoal(globalStore.get(this.formAtom), true);
                this.updateForm({ goal: "", path: "", issue: null });
                globalStore.set(this.noticeAtom, t("In the queue: {0}", run.goal.split("\n")[0]));
            })
        );
    }

    findIssues(search: string) {
        globalStore.set(this.issuesErrorAtom, "");
        fireAndForget(() =>
            this.runBusy(async () => {
                const { dir } = globalStore.get(this.formAtom);
                try {
                    const issues = await RpcApi.OfficeIssuesCommand(
                        TabRpcClient,
                        { dir, search },
                        { timeout: ModelsRpcTimeoutMs }
                    );
                    globalStore.set(this.issuesAtom, issues);
                } catch (e) {
                    globalStore.set(this.issuesAtom, []);
                    globalStore.set(this.issuesErrorAtom, String(e?.message ?? e));
                }
            })
        );
    }

    closeIssues() {
        globalStore.set(this.issuesAtom, null);
        globalStore.set(this.issuesErrorAtom, "");
    }

    chooseIssue(issue: OfficeIssue) {
        this.updateForm({ issue, goal: makeIssueGoal(issue) });
        this.closeIssues();
    }

    queueIssues(issues: OfficeIssue[]) {
        globalStore.set(this.noticeAtom, "");
        fireAndForget(() =>
            this.runBusy(async () => {
                const form = globalStore.get(this.formAtom);
                for (const issue of issues) {
                    await this.sendGoal({ ...form, issue, goal: makeIssueGoal(issue) }, true);
                }
                this.closeIssues();
                globalStore.set(this.noticeAtom, t("Issues that went into the queue: {0}", issues.length));
            })
        );
    }

    actOnGoal(runId: string, action: string) {
        fireAndForget(() =>
            this.runBusy(async () => {
                const run = await RpcApi.OfficeActionCommand(TabRpcClient, { runid: runId, action });
                if (globalStore.get(this.runAtom)?.runid === runId) {
                    this.setRun(run);
                }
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
            this.setDir(this.getRunDir(globalStore.get(this.runAtom)));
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

    loadPlanLimits() {
        fireAndForget(async () => {
            globalStore.set(this.planLimitsAtom, (await RpcApi.OfficePlanLimitsCommand(TabRpcClient)) ?? []);
        });
    }

    loadRecords(root: string) {
        if (isBlank(root)) {
            return;
        }
        fireAndForget(async () => {
            let loaded: LoadedRecords = { root, records: [] };
            try {
                loaded.records = (await RpcApi.OfficeListRecordsCommand(TabRpcClient, root)) ?? [];
            } catch (e) {
                loaded = { root, records: [], error: String(e?.message ?? e) };
            }
            globalStore.set(this.recordsAtom, loaded);
        });
    }

    deleteRecords(root: string) {
        fireAndForget(() =>
            this.runBusy(async () => {
                await RpcApi.OfficeDeleteRecordsCommand(TabRpcClient, root);
                this.loadRecords(root);
            })
        );
    }

    exportRecords() {
        const { records } = globalStore.get(this.recordsAtom);
        const name = this.getProjectName().replace(/[^\p{L}\p{N}]+/gu, "-");
        fireAndForget(async () => {
            await getApi().saveTextFile(`goals-${name}.csv`, makeCsv(records));
        });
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
