// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Package office runs a team of coding agents through a fixed workflow: plan, build, test, review, deliver.
// The workflow lives here and not in a "manager" agent, so the rules (who may approve what, how many correction
// rounds, when the user is asked) hold no matter what an agent answers.
package office

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/blockcontroller"
	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/util/fileutil"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wps"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wshrpc/wshclient"
)

const (
	maxAttempts   = 3
	maxGoalLen    = 20000
	maxLogEntries = 300
	maxDoneGoals  = 10
	// Raise it when a goal saved by the new version can't be read by the old one, and teach upgradeRun the difference.
	runVersion    = 2
	runFileName   = "run.json"
	prefsFileName = "prefs.json"
	fromOffice    = "office"
	fromUser      = "user"
	logGood       = "good"
	logBad        = "bad"
)

// agentRuntime is what we know about an agent's terminal in this app session; it isn't persisted.
type agentRuntime struct {
	launched bool
	idle     bool
	pending  bool // has a turn it wasn't told about yet
	seen     bool // the agent reported in since it was launched
	nudges   int
	turnSeq  int
	// what the files of the work looked like at the last check
	workPrint string
	launchId  int // tells apart the terminals an agent had
	blockId   string
	again     bool // its next turn is one that was cut short
	canEdit   bool // what its program was started with
	relaunch  bool // resuming needs a new terminal, because this one stopped reacting

	turnTs       int64 // ms, when the current turn was handed over
	promptTs     int64 // ms, when the last message was typed
	outputStart  int64 // where the current turn starts in the terminal's output, or -1 for "from now on"
	outputTs     int64
	quietChecks  int
	noTaskChecks int
	gotTask      bool

	resumed  bool            // continues an earlier conversation
	launchTs int64           // ms
	procs    map[int32]int64 // every process seen under this terminal, with its start time

	helpers      map[string]bool // subagents at work
	helperStarts []time.Time     // subagents that were allowed and didn't start yet

	startSession string            // the id of the conversation, when the office chose it
	hooked       bool              // the office's hooks work in this program, and not only its tools
	reports      bool              // the program tells when its turn ends, so what it hands in can wait for that
	endingTs     int64             // ms, when it said that it is done, while the user's own checks still run
	words        string            // of the user, to type once the program can read them
	stuckText    bool              // a hook refused the last message, which is still in the program's input
	holds        int               // how often the user's checks sent the agent back in this turn
	askStart     int64             // up to where the terminal was read for questions of the program
	polls        map[string]int64  // ms, when the program last asked for the answer, by question
	permissions  map[string]string // answers of the user that the program didn't get yet, by question
}

// effect is slow work started by a state change. It runs after the lock is released, and epoch tells it which
// state it belongs to: results for an older epoch are dropped.
type effect func(epoch int)

type runState struct {
	lock   sync.Mutex
	run    *wshrpc.OfficeRun
	epoch  int
	agents map[string]*agentRuntime
	// cancelled when the stage changes, which kills commands the old stage left running
	stageCtx    context.Context
	stageCancel context.CancelFunc
	launches    int
	recordShown string // the numbers that were kept last
	needKey     string // what the user was last told that the office needs
	// terminals that are being closed
	closing sync.WaitGroup

	printTs   time.Time
	isStopped bool               // at the last look of the queue
	shown     *wshrpc.OfficeGoal // what the lists have of it
	// the file on disk is of an older version, and is kept the first time the new one is written
	isOldFile bool

	commandLock sync.Mutex
	commands    map[string]*projectCommand // by agent

	meterLock  sync.Mutex
	readers    map[string]*usageReader // by file
	meterTs    time.Time
	meterShown string
}

type manager struct {
	lock sync.Mutex
	// held while deciding who may work in a copy of a project, so two goals can't both take it
	startLock sync.Mutex
	runs      map[string]*runState
	broken    []*wshrpc.OfficeGoal // saved goals that can't be read

	workingLock sync.Mutex
	working     map[string]int // agents at work, by goal
}

const stageUnreadable = "unreadable"

var mgr = &manager{runs: make(map[string]*runState)}

func getOfficeDir() string {
	return filepath.Join(wavebase.GetWaveDataDir(), "office")
}

func getRunDir(runId string) string {
	return filepath.Join(getOfficeDir(), "runs", runId)
}

func Init() {
	endLeftovers()
	endEnvPlaces()
	mgr.loadRuns()
	rpcClient := wshclient.GetBareRpcClient()
	rpcClient.EventListener.On(wps.Event_BlockClose, handleBlockClose)
	rpcClient.EventListener.On(wps.Event_ControllerStatus, handleControllerStatus)
	for _, event := range []string{wps.Event_BlockClose, wps.Event_ControllerStatus} {
		wshclient.EventSubCommand(rpcClient, wps.SubscriptionRequest{Event: event, AllScopes: true}, nil)
	}
	go watchAgents()
	go watchBase()
	go watchPrs()
	go watchQueue()
}

func (m *manager) loadRuns() {
	m.lock.Lock()
	defer m.lock.Unlock()
	files, _ := filepath.Glob(filepath.Join(getOfficeDir(), "runs", "*", runFileName))
	for _, fileName := range files {
		data, err := os.ReadFile(fileName)
		if err != nil {
			m.addBroken_nolock(fileName, "", err.Error())
			continue
		}
		var run wshrpc.OfficeRun
		if err := json.Unmarshal(data, &run); err != nil || run.RunId == "" {
			m.addBroken_nolock(fileName, "", "This saved goal is damaged and can't be read.")
			continue
		}
		if run.Version > runVersion {
			m.addBroken_nolock(fileName, run.Goal, "This goal was saved by a newer version of NyxTerm. Update the app to open it.")
			continue
		}
		isOldFile := run.Version < runVersion
		if run.MaxActive == 0 {
			run.MaxActive = autoActive()
		}
		if run.OpenedTs == 0 {
			run.OpenedTs = run.CreatedTs
		}
		upgradeRun(&run)
		rs := makeRunState(&run)
		rs.isOldFile = isOldFile
		rs.markRestarted()
		rs.needKey = getNeedKey(rs.run)
		rs.isStopped = rs.run.Interrupted != ""
		m.runs[run.RunId] = rs
	}
}

// addBroken_nolock keeps the goal in the list, so the user knows that it exists and where its file is.
func (m *manager) addBroken_nolock(fileName string, goal string, reason string) {
	log.Printf("[office] can't read %s: %s\n", fileName, reason)
	item := &wshrpc.OfficeGoal{RunId: filepath.Base(filepath.Dir(fileName)), Goal: firstLine(goal, 200), Dir: fileName, Stage: stageUnreadable, Error: reason}
	if finfo, err := os.Stat(fileName); err == nil {
		item.UpdatedTs = finfo.ModTime().UnixMilli()
	}
	m.broken = append(m.broken, item)
}

func (m *manager) listBroken() []*wshrpc.OfficeGoal {
	m.lock.Lock()
	defer m.lock.Unlock()
	return slices.Clone(m.broken)
}

func makeRunState(run *wshrpc.OfficeRun) *runState {
	rs := &runState{run: run, agents: make(map[string]*agentRuntime), readers: make(map[string]*usageReader), commands: make(map[string]*projectCommand)}
	for _, agent := range run.Team {
		rs.agents[agent.Id] = &agentRuntime{}
	}
	return rs
}

// The agents' terminals died with the app. Nothing is started again until the user asks for it.
func (rs *runState) markRestarted() {
	for _, agent := range rs.run.Team {
		agent.Status = wshrpc.OfficeAgentStatus_Offline
		agent.Says = ""
		agent.MemoryBytes = 0
		agent.Helpers = 0
	}
	rs.run.Turns = slices.DeleteFunc(rs.run.Turns, func(turn *wshrpc.OfficeTurn) bool { return turn.Task != wshrpc.OfficeTask_Stage })
	if isRunning(rs.run) {
		rs.run.Interrupted = "NyxTerm was closed while this was running."
	}
	if rs.run.Stage == wshrpc.OfficeStage_Queued {
		rs.run.Interrupted = queueClosed
	}
}

func isRunningStage(stage string) bool {
	switch stage {
	case wshrpc.OfficeStage_Preparing, wshrpc.OfficeStage_Choosing, wshrpc.OfficeStage_Planning, wshrpc.OfficeStage_Building,
		wshrpc.OfficeStage_Testing, wshrpc.OfficeStage_Reviewing, wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Merging, wshrpc.OfficeStage_Reporting:
		return true
	}
	return false
}

// isRunning is about the work moving on by itself. A run where everyone waits for an answer isn't running.
func isRunning(run *wshrpc.OfficeRun) bool {
	if !isRunningStage(run.Stage) || run.Interrupted != "" {
		return false
	}
	turns := stageTurns(run)
	return len(turns) == 0 || slices.ContainsFunc(turns, func(turn *wshrpc.OfficeTurn) bool {
		return turn.Waiting || isWorkingTurn(run, turn)
	})
}

func isFinishedStage(stage string) bool {
	return stage == wshrpc.OfficeStage_Done || stage == wshrpc.OfficeStage_Cancelled
}

func (m *manager) getRun(runId string) *runState {
	m.lock.Lock()
	defer m.lock.Unlock()
	return m.runs[runId]
}

func (m *manager) allRuns() []*runState {
	m.lock.Lock()
	defer m.lock.Unlock()
	rtn := make([]*runState, 0, len(m.runs))
	for _, rs := range m.runs {
		rtn = append(rtn, rs)
	}
	return rtn
}

func (m *manager) latestRunForBlock(blockId string) *runState {
	var rtn *runState
	var rtnTs int64
	for _, rs := range m.allRuns() {
		run := rs.snapshot()
		if run.BlockId == blockId && run.OpenedTs > rtnTs {
			rtn, rtnTs = rs, run.OpenedTs
		}
	}
	return rtn
}

func (m *manager) findAgent(agentBlockId string) (*runState, string) {
	if agentBlockId == "" {
		return nil, ""
	}
	for _, rs := range m.allRuns() {
		if agentId := rs.agentIdForBlock(agentBlockId); agentId != "" {
			return rs, agentId
		}
	}
	return nil, ""
}

// isBusy says if a run has agents open or work going on.
func (rs *runState) isBusy() bool {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	for _, rt := range rs.agents {
		if rt.launched {
			return true
		}
	}
	return isRunning(rs.run)
}

// checkFree must be called with startLock held.
func (m *manager) checkFree(run *wshrpc.OfficeRun) error {
	for _, rs := range m.allRuns() {
		other := rs.snapshot()
		if other.RunId != run.RunId && other.Worktree != "" && other.Worktree == run.Worktree && rs.isBusy() {
			return fmt.Errorf("another goal is at work on the same copy of the project: %s", firstLine(other.Goal, 60))
		}
	}
	return nil
}

func (m *manager) addRun(run *wshrpc.OfficeRun) *runState {
	m.lock.Lock()
	defer m.lock.Unlock()
	rs := makeRunState(run)
	m.runs[run.RunId] = rs
	return rs
}

func cloneRun(run *wshrpc.OfficeRun) *wshrpc.OfficeRun {
	data, _ := json.Marshal(run)
	var rtn wshrpc.OfficeRun
	json.Unmarshal(data, &rtn)
	return &rtn
}

func (rs *runState) snapshot() *wshrpc.OfficeRun {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return cloneRun(rs.run)
}

func (rs *runState) agentIdForBlock(agentBlockId string) string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	for _, agent := range rs.run.Team {
		if agent.BlockId == agentBlockId {
			return agent.Id
		}
	}
	return ""
}

func (rs *runState) getStageCtx() context.Context {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	if rs.stageCtx == nil {
		return context.Background()
	}
	return rs.stageCtx
}

func (rs *runState) saveAndPublish_nolock() {
	rs.run.UpdatedTs = time.Now().UnixMilli()
	if len(rs.run.Log) > maxLogEntries {
		rs.run.Log = rs.run.Log[len(rs.run.Log)-maxLogEntries:]
	}
	clone := cloneRun(rs.run)
	if shown := recordShown(clone); isFinishedStage(clone.Stage) && shown != rs.recordShown {
		rs.recordShown = shown
		keepRecord(clone)
	}
	data, err := json.MarshalIndent(clone, "", "  ")
	if err == nil {
		err = os.MkdirAll(getRunDir(clone.RunId), 0700)
	}
	if err == nil && rs.isOldFile {
		if err = keepOldFile(clone.RunId); err == nil {
			rs.isOldFile = false
		}
	}
	if err == nil {
		err = fileutil.AtomicWriteFile(filepath.Join(getRunDir(clone.RunId), runFileName), data, 0600)
	}
	if err != nil {
		log.Printf("[office] error saving run %s: %v\n", clone.RunId, err)
	}
	wps.Broker.Publish(wps.WaveEvent{
		Event:  wps.Event_OfficeRun,
		Scopes: []string{waveobj.MakeORef(waveobj.OType_Block, clone.BlockId).String()},
		Data:   clone,
	})
}

// keepOldFile copies a goal as the older version saved it, for the user who goes back to that version.
func keepOldFile(runId string) error {
	data, err := os.ReadFile(filepath.Join(getRunDir(runId), runFileName))
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	return fileutil.AtomicWriteFile(filepath.Join(getRunDir(runId), "run.before-v2.json"), data, 0600)
}

func (rs *runState) lockedUpdate(epoch int, fn func(run *wshrpc.OfficeRun) (effect, error)) (effect, int, error) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	if epoch >= 0 && epoch != rs.epoch {
		return nil, 0, fmt.Errorf("the office has moved on")
	}
	countStep(rs.run)
	eff, err := fn(rs.run)
	if err != nil {
		return nil, 0, err
	}
	rs.saveAndPublish_nolock()
	rs.checkNeed_nolock()
	rs.tellGoals_nolock()
	return eff, rs.epoch, nil
}

// update is the only way to change a run. Pass epoch -1 for changes that are valid in any state.
func (rs *runState) update(epoch int, fn func(run *wshrpc.OfficeRun) (effect, error)) error {
	eff, newEpoch, err := rs.lockedUpdate(epoch, fn)
	if err != nil || eff == nil {
		return err
	}
	runEffect(eff, newEpoch)
	return nil
}

func runEffect(eff effect, epoch int) {
	go func() {
		defer func() {
			panichandler.PanicHandler("office:effect", recover())
		}()
		eff(epoch)
	}()
}

func getAgent(run *wshrpc.OfficeRun, agentId string) *wshrpc.OfficeAgent {
	for _, agent := range run.Team {
		if agent.Id == agentId {
			return agent
		}
	}
	return nil
}

func getAgentByRole(run *wshrpc.OfficeRun, role string) *wshrpc.OfficeAgent {
	for _, agent := range run.Team {
		if agent.Role == role && !agent.Dismissed {
			return agent
		}
	}
	return nil
}

func addLog(run *wshrpc.OfficeRun, from string, kind string, text string) {
	run.Log = append(run.Log, &wshrpc.OfficeLogEntry{Ts: time.Now().UnixMilli(), From: from, Kind: kind, Text: text})
	if agent := getAgent(run, from); agent != nil {
		agent.Says = firstLine(text, 140)
		run.Log[len(run.Log)-1].Internal = !speaksToUser(run, from)
	}
}

func firstLine(text string, maxLen int) string {
	text = strings.TrimSpace(text)
	if idx := strings.IndexByte(text, '\n'); idx >= 0 {
		text = strings.TrimSpace(text[:idx])
	}
	runes := []rune(text)
	if len(runes) > maxLen {
		return string(runes[:maxLen-1]) + "…"
	}
	return text
}

type officePrefs struct {
	PlanLimit   float64 `json:"planlimit,omitempty"`
	WaitForMe   bool    `json:"waitforme,omitempty"` // a goal that paused for the plan doesn't go on by itself
	CostLimit   float64 `json:"costlimit"`
	MaxActive   int     `json:"maxactive"`
	Fallback    string  `json:"fallback,omitempty"`
	OldFailures string  `json:"oldfailures,omitempty"`
	Rules       string  `json:"rules,omitempty"`   // of the user for every project
	OwnTeam     bool    `json:"ownteam,omitempty"` // only read to take over the team of an older version
}

func loadPrefs() officePrefs {
	var rtn officePrefs
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), prefsFileName))
	if err == nil {
		json.Unmarshal(data, &rtn)
	}
	return rtn
}

func saveOfficeFile(fileName string, val any) {
	data, err := json.MarshalIndent(val, "", "  ")
	if err == nil {
		err = os.MkdirAll(getOfficeDir(), 0700)
	}
	if err == nil {
		err = fileutil.AtomicWriteFile(filepath.Join(getOfficeDir(), fileName), data, 0600)
	}
	if err != nil {
		log.Printf("[office] error saving %s: %v\n", fileName, err)
	}
}

func GetRunForBlock(blockId string) *wshrpc.OfficeRun {
	rs := mgr.latestRunForBlock(blockId)
	if rs == nil {
		return nil
	}
	return rs.snapshot()
}

func GetProjectInfo(ctx context.Context, dir string) *wshrpc.OfficeProjectInfo {
	prefs := loadPrefs()
	rtn := &wshrpc.OfficeProjectInfo{Offices: loadSetups(), OfficeId: softwareId, Tools: listExtraTools(), Profiles: listProfiles(), CustomModels: suggestModels(wshrpc.OfficeRole_Custom), CostLimit: prefs.CostLimit, PlanLimit: prefs.PlanLimit, PlanResume: !prefs.WaitForMe,
		MaxActive: prefs.MaxActive, AutoActive: autoActive()}
	dir, err := openRemote(ctx, dir, true)
	if err != nil {
		rtn.Error = err.Error()
		return rtn
	}
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	project, err := findProject(ctx, dir)
	if err == nil {
		rtn.Root = project.root
		rtn.Remote = remoteSpec(project.root)
		err = describeProject(ctx, project, rtn)
	}
	if err != nil {
		rtn.Error = err.Error()
		return rtn
	}
	if project.isRepo {
		rtn.Branch, _ = gitLine(ctx, project.root, "symbolic-ref", "--short", "-q", "HEAD")
	}
	found := project.findCommands()
	rtn.TestCmd, rtn.SetupCmd, rtn.Checks, rtn.Found = found.test, found.setup, found.defaults(), found.checks
	saved := loadProject(rtn.Root)
	rtn.Rules = saved.Rules
	rtn.MyRules = prefs.Rules
	rtn.Memory = makeMemory(ctx, project)
	if findSetup(rtn.Offices, saved.OfficeId) != nil {
		rtn.OfficeId = saved.OfficeId
	}
	if saved.TestCmd != nil {
		rtn.TestCmd = *saved.TestCmd
	}
	if saved.Checks != nil {
		rtn.Checks = *saved.Checks
	}
	if saved.SetupCmd != nil {
		rtn.SetupCmd = *saved.SetupCmd
	}
	rtn.Engines = findEngines(ctx)
	rtn.Programs = GetPrograms(ctx)
	rtn.OldFailures = prefs.OldFailures
	if prefs.Fallback == wshrpc.OfficeFallback_Ask || rtn.Engines[prefs.Fallback] {
		rtn.Fallback = prefs.Fallback
	}
	return rtn
}

func Start(ctx context.Context, data wshrpc.CommandOfficeStartData) (*wshrpc.OfficeRun, error) {
	if data.BlockId == "" || data.TabId == "" {
		return nil, fmt.Errorf("blockid and tabid are required")
	}
	goal := strings.TrimSpace(data.Goal)
	if goal == "" {
		return nil, fmt.Errorf("write the goal first")
	}
	if len(goal) > maxGoalLen {
		return nil, fmt.Errorf("the goal is too long")
	}
	if !slices.Contains([]string{wshrpc.OfficeOldFailures_Ask, wshrpc.OfficeOldFailures_Fix, wshrpc.OfficeOldFailures_Compare}, data.OldFailures) {
		return nil, fmt.Errorf("unknown choice %q for tests that already fail", data.OldFailures)
	}
	if data.CostLimit < 0 {
		return nil, fmt.Errorf("the cost limit can't be negative")
	}
	if err := checkPlanLimit(data.PlanLimit); err != nil {
		return nil, err
	}
	maxActive, err := cleanMaxActive(data.MaxActive)
	if err != nil {
		return nil, err
	}
	setup, err := cleanSetup(data.Office)
	if err != nil {
		return nil, err
	}
	team, err := pickTeam(setup.Team)
	if err != nil {
		return nil, err
	}
	info := GetProjectInfo(ctx, data.Dir)
	if info.Error != "" {
		return nil, fmt.Errorf("%s", info.Error)
	}
	for _, agent := range team {
		if info.Engines[agent.Engine] {
			continue
		}
		to := ""
		if data.Fallback != wshrpc.OfficeFallback_Ask {
			to = otherEngine(info.Engines, data.Fallback, agent.Engine)
		}
		if to == "" {
			return nil, fmt.Errorf("%s uses %s, which isn't installed on this computer", agent.Name, engineNames[agent.Engine])
		}
		setEngine(agent, to)
	}
	if err := checkFallback(data.Fallback, info.Engines); err != nil {
		return nil, err
	}
	folder, err := findProject(ctx, data.Dir)
	if err != nil {
		return nil, err
	}
	subDir, err := filepath.Rel(folder.root, folder.dir)
	if err != nil {
		return nil, err
	}
	if subDir == "." {
		subDir = ""
	}
	myRules := info.MyRules
	if data.MyRules != nil {
		myRules = strings.TrimSpace(*data.MyRules)
	}
	if err := checkRules(myRules); err != nil {
		return nil, err
	}
	projectRules, err := checkAccepted(info.Root, data.Accepted)
	if err != nil {
		return nil, err
	}
	if err := checkPath(data.Path); err != nil {
		return nil, err
	}
	repos, err := makeRepos(folder.root, folder.repos)
	if err != nil {
		return nil, err
	}
	project, err := rememberStart(folder, data)
	if err != nil {
		return nil, err
	}
	issue, err := checkIssue(data.Issue)
	if err != nil {
		return nil, err
	}
	office := *setup
	office.Team = nil
	runId := uuid.NewString()
	now := time.Now().UnixMilli()
	run := &wshrpc.OfficeRun{
		Version: runVersion, RunId: runId, BlockId: data.BlockId, TabId: data.TabId, OldFailures: data.OldFailures, Path: data.Path,
		Dir: info.Root, Remote: info.Remote, SubDir: filepath.ToSlash(subDir), Goal: goal, Issue: issue, Rules: project.Rules, MyRules: myRules, ProjectRules: projectRules,
		TestCmd: strings.TrimSpace(data.TestCmd), SetupCmd: strings.TrimSpace(data.SetupCmd), Checks: cleanCommands(data.Checks),
		Attempt: 1, MaxAttempts: maxAttempts,
		Branch:     fmt.Sprintf("office/%s-%s", makeSlug(goal), runId[:6]),
		BaseBranch: info.Branch, Repos: repos,
		Team: team, Bench: makeBench(setup.Team, info.Engines), Office: &office, Autonomous: data.Autonomous, AutoPlan: data.AutoPlan, AutoChange: data.AutoChange, CostLimit: data.CostLimit, PlanLimit: data.PlanLimit, PlanResume: data.PlanResume, MaxActive: maxActive, Fallback: data.Fallback, Engines: info.Engines, CreatedTs: now, OpenedTs: now,
	}
	mgr.startLock.Lock()
	defer mgr.startLock.Unlock()
	run.Servers, run.OwnConfig = allowedServers(run.Dir, project), project.OwnConfig
	if isShort(run) && !canShorten(run) {
		run.Path = wshrpc.OfficePath_Full
	}
	if data.Queue {
		if data.AfterLast {
			run.AfterId = mgr.findLast(run.Dir)
		}
	} else if run.Worktree, err = mgr.pickCopy(run); err != nil {
		return nil, err
	}
	ended := mgr.listEnded(data.BlockId)
	rs := mgr.addRun(run)
	if _, err := SaveSetup(setup); err != nil {
		log.Printf("[office] error saving the office: %v\n", err)
	}
	saveOfficeFile(prefsFileName, officePrefs{CostLimit: data.CostLimit, PlanLimit: data.PlanLimit, WaitForMe: !data.PlanResume, MaxActive: data.MaxActive, Fallback: data.Fallback, OldFailures: data.OldFailures, Rules: myRules})
	for _, oldRun := range ended {
		removeAgentBlocks(oldRun)
	}
	err = rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		addLog(run, fromUser, "", goal)
		for _, agent := range run.Team {
			if agent.SwitchedFrom != "" {
				addLog(run, fromOffice, "", fmt.Sprintf("%s isn't installed on this computer, so %s works with %s in this goal.", engineNames[agent.SwitchedFrom], agent.Name, engineNames[agent.Engine]))
			}
		}
		logSameCompany(run, false)
		if data.Queue {
			// the office goes on showing what it shows now
			run.Parked, run.OpenedTs = true, 1
			rs.enterQueued(run)
			return nil, nil
		}
		return rs.enterPreparing(run), nil
	})
	if err != nil {
		return nil, err
	}
	return rs.snapshot(), nil
}

// listEnded returns the goals of an office whose terminals nobody needs any more.
func (m *manager) listEnded(blockId string) []*wshrpc.OfficeRun {
	var rtn []*wshrpc.OfficeRun
	for _, rs := range m.allRuns() {
		if run := rs.snapshot(); run.BlockId == blockId && isFinishedStage(run.Stage) && len(run.Turns) == 0 {
			rtn = append(rtn, run)
		}
	}
	return rtn
}

// ListGoals returns everything unfinished, and the last goals that ended.
func ListGoals() []*wshrpc.OfficeGoal {
	rtn := append([]*wshrpc.OfficeGoal{}, mgr.listBroken()...)
	var runs []*wshrpc.OfficeRun
	for _, rs := range mgr.allRuns() {
		runs = append(runs, rs.snapshot())
	}
	sort.Slice(runs, func(i, j int) bool { return runs[i].UpdatedTs > runs[j].UpdatedTs })
	numDone := 0
	for _, run := range runs {
		if isFinishedStage(run.Stage) {
			if numDone++; numDone > maxDoneGoals {
				continue
			}
		}
		info := makeGoalInfo(run)
		info.HasOffice = officeExists(run.BlockId)
		rtn = append(rtn, info)
	}
	return rtn
}

// OpenGoal shows a goal in an office. It doesn't start anything.
func OpenGoal(data wshrpc.CommandOfficeOpenGoalData) (*wshrpc.OfficeRun, error) {
	if data.BlockId == "" || data.TabId == "" {
		return nil, fmt.Errorf("blockid and tabid are required")
	}
	mgr.startLock.Lock()
	defer mgr.startLock.Unlock()
	rs := mgr.getRun(data.RunId)
	if rs == nil {
		return nil, fmt.Errorf("run not found")
	}
	run := rs.snapshot()
	if run.BlockId != data.BlockId && officeExists(run.BlockId) && (!run.Parked || rs.isBusy()) {
		return nil, fmt.Errorf("this goal is open in another office")
	}
	err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Parked = false
		run.OpenedTs = time.Now().UnixMilli()
		run.TabId = data.TabId
		if run.BlockId == data.BlockId {
			return nil, nil
		}
		// terminals live inside the office that opened them
		old := cloneRun(run)
		run.BlockId = data.BlockId
		for _, agent := range run.Team {
			agent.BlockId = ""
		}
		return func(epoch int) { removeAgentBlocks(old) }, nil
	})
	if err != nil {
		return nil, err
	}
	return rs.snapshot(), nil
}

func GetDiff(ctx context.Context, runId string) (string, error) {
	rs := mgr.getRun(runId)
	if rs == nil {
		return "", fmt.Errorf("run not found")
	}
	return fullDiff(ctx, rs.snapshot())
}

func handleBlockClose(event *wps.WaveEvent) {
	blockId, ok := event.Data.(string)
	if !ok {
		return
	}
	if rs, agentId := mgr.findAgent(blockId); rs != nil {
		rs.agentGone(agentId, blockId, true)
		return
	}
	for _, rs := range mgr.allRuns() {
		run := rs.snapshot()
		if run.BlockId == blockId && !isFinishedStage(run.Stage) {
			rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
				return rs.putAway(run, "The Office was closed while this was running."), nil
			})
		}
	}
}

func handleControllerStatus(event *wps.WaveEvent) {
	var status blockcontroller.BlockControllerRuntimeStatus
	data, err := json.Marshal(event.Data)
	if err != nil || json.Unmarshal(data, &status) != nil {
		return
	}
	if status.ShellProcStatus != blockcontroller.Status_Done {
		return
	}
	if rs, agentId := mgr.findAgent(status.BlockId); rs != nil {
		rs.agentGone(agentId, status.BlockId, false)
	}
}
