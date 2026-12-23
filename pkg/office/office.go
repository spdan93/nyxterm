// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Package office runs a small team of coding agents through a fixed workflow: plan, build, test, review, deliver.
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
	"runtime"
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
	maxDoneGoals  = 5
	runFileName   = "run.json"
	teamFileName  = "team.json"
	prefsFileName = "prefs.json"
	fromOffice    = "office"
	fromUser      = "user"
	logGood       = "good"
	logBad        = "bad"

	defaultCostLimit = 15.0
)

// agentRuntime is what we know about an agent's terminal in this app session; it isn't persisted.
type agentRuntime struct {
	launched bool
	idle     bool
	pending  bool // has a turn it wasn't told about yet
	seen     bool // the agent reported in since it was launched
	nudges   int
	turnSeq  int
	relaunch bool // resuming needs a new terminal, because this one stopped reacting

	outputStart  int64 // where the current turn starts in the terminal's output, or -1 for "from now on"
	outputTs     int64
	quietChecks  int
	noTaskChecks int
	gotTask      bool

	resumed  bool            // continues an earlier conversation
	launchTs int64           // ms
	procs    map[int32]int64 // every process seen under this terminal, with its start time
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
	resuming    bool
	// terminals that are being closed
	closing sync.WaitGroup

	meterLock  sync.Mutex
	readers    map[string]*usageReader // by file
	meterTs    time.Time
	meterShown string
}

type manager struct {
	lock sync.Mutex
	// held while deciding who may work in a project's folder, so two goals can't both take it
	startLock sync.Mutex
	runs      map[string]*runState
}

var mgr = &manager{runs: make(map[string]*runState)}

func getOfficeDir() string {
	return filepath.Join(wavebase.GetWaveDataDir(), "office")
}

func getRunDir(runId string) string {
	return filepath.Join(getOfficeDir(), "runs", runId)
}

func Init() {
	mgr.loadRuns()
	rpcClient := wshclient.GetBareRpcClient()
	rpcClient.EventListener.On(wps.Event_BlockClose, handleBlockClose)
	rpcClient.EventListener.On(wps.Event_ControllerStatus, handleControllerStatus)
	for _, event := range []string{wps.Event_BlockClose, wps.Event_ControllerStatus} {
		wshclient.EventSubCommand(rpcClient, wps.SubscriptionRequest{Event: event, AllScopes: true}, nil)
	}
	go watchAgents()
}

func (m *manager) loadRuns() {
	m.lock.Lock()
	defer m.lock.Unlock()
	files, _ := filepath.Glob(filepath.Join(getOfficeDir(), "runs", "*", runFileName))
	for _, fileName := range files {
		data, err := os.ReadFile(fileName)
		if err != nil {
			log.Printf("[office] error reading %s: %v\n", fileName, err)
			continue
		}
		var run wshrpc.OfficeRun
		if err := json.Unmarshal(data, &run); err != nil || run.RunId == "" {
			log.Printf("[office] skipping invalid run file %s: %v\n", fileName, err)
			continue
		}
		if run.OpenedTs == 0 {
			run.OpenedTs = run.CreatedTs
		}
		rs := makeRunState(&run)
		rs.markRestarted()
		m.runs[run.RunId] = rs
	}
}

func makeRunState(run *wshrpc.OfficeRun) *runState {
	rs := &runState{run: run, agents: make(map[string]*agentRuntime), readers: make(map[string]*usageReader)}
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
	}
	if isRunning(rs.run) {
		rs.run.Interrupted = "NyxTerm was closed while this was running."
	}
}

func isRunningStage(stage string) bool {
	switch stage {
	case wshrpc.OfficeStage_Preparing, wshrpc.OfficeStage_Planning, wshrpc.OfficeStage_Building,
		wshrpc.OfficeStage_Testing, wshrpc.OfficeStage_Reviewing:
		return true
	}
	return false
}

// isRunning is about the work moving on by itself. A run that waits for an answer isn't running.
func isRunning(run *wshrpc.OfficeRun) bool {
	return isRunningStage(run.Stage) && run.Interrupted == "" && run.Question == nil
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
		if other.RunId == run.RunId || isFinishedStage(other.Stage) {
			continue
		}
		if other.BlockId == run.BlockId && !other.Parked {
			return fmt.Errorf("this office is already working on something")
		}
		if other.Worktree == run.Worktree && rs.isBusy() {
			return fmt.Errorf("another office is already working on %s (goal: %s)", run.Dir, firstLine(other.Goal, 60))
		}
	}
	return nil
}

func (m *manager) addRun(run *wshrpc.OfficeRun) (*runState, error) {
	if err := m.checkFree(run); err != nil {
		return nil, err
	}
	m.lock.Lock()
	defer m.lock.Unlock()
	rs := makeRunState(run)
	m.runs[run.RunId] = rs
	return rs, nil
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
	data, err := json.MarshalIndent(clone, "", "  ")
	if err == nil {
		err = os.MkdirAll(getRunDir(clone.RunId), 0700)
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

func (rs *runState) lockedUpdate(epoch int, fn func(run *wshrpc.OfficeRun) (effect, error)) (effect, int, error) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	if epoch >= 0 && epoch != rs.epoch {
		return nil, 0, fmt.Errorf("the office has moved on")
	}
	eff, err := fn(rs.run)
	if err != nil {
		return nil, 0, err
	}
	rs.saveAndPublish_nolock()
	return eff, rs.epoch, nil
}

// update is the only way to change a run. Pass epoch -1 for changes that are valid in any state.
func (rs *runState) update(epoch int, fn func(run *wshrpc.OfficeRun) (effect, error)) error {
	eff, newEpoch, err := rs.lockedUpdate(epoch, fn)
	if err != nil || eff == nil {
		return err
	}
	go func() {
		defer func() {
			panichandler.PanicHandler("office:effect", recover())
		}()
		eff(newEpoch)
	}()
	return nil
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
		if agent.Role == role {
			return agent
		}
	}
	return nil
}

func addLog(run *wshrpc.OfficeRun, from string, kind string, text string) {
	run.Log = append(run.Log, &wshrpc.OfficeLogEntry{Ts: time.Now().UnixMilli(), From: from, Kind: kind, Text: text})
	if agent := getAgent(run, from); agent != nil {
		agent.Says = firstLine(text, 140)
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

func validateTeam(team []*wshrpc.OfficeAgent) ([]*wshrpc.OfficeAgent, error) {
	var rtn []*wshrpc.OfficeAgent
	for _, role := range []string{wshrpc.OfficeRole_Planner, wshrpc.OfficeRole_Builder, wshrpc.OfficeRole_Reviewer} {
		var found *wshrpc.OfficeAgent
		for _, agent := range team {
			if agent != nil && agent.Role == role {
				found = agent
			}
		}
		if found == nil {
			return nil, fmt.Errorf("the team needs a %s", role)
		}
		if found.Engine != wshrpc.OfficeEngine_Claude && found.Engine != wshrpc.OfficeEngine_Codex {
			return nil, fmt.Errorf("unknown agent program %q", found.Engine)
		}
		name := firstLine(found.Name, 24)
		if name == "" {
			name = role
		}
		rtn = append(rtn, &wshrpc.OfficeAgent{
			Id: role, Role: role, Name: name, Engine: found.Engine,
			Model: resolveModel(found.Engine, found.Model), Persona: strings.TrimSpace(found.Persona),
			Status: wshrpc.OfficeAgentStatus_Offline,
		})
	}
	return rtn, nil
}

func defaultTeam() []*wshrpc.OfficeAgent {
	return []*wshrpc.OfficeAgent{
		{Id: wshrpc.OfficeRole_Planner, Role: wshrpc.OfficeRole_Planner, Name: "Ana", Engine: wshrpc.OfficeEngine_Claude, Persona: defaultPersonas[wshrpc.OfficeRole_Planner]},
		{Id: wshrpc.OfficeRole_Builder, Role: wshrpc.OfficeRole_Builder, Name: "Beto", Engine: wshrpc.OfficeEngine_Claude, Persona: defaultPersonas[wshrpc.OfficeRole_Builder]},
		{Id: wshrpc.OfficeRole_Reviewer, Role: wshrpc.OfficeRole_Reviewer, Name: "Duda", Engine: wshrpc.OfficeEngine_Codex, Persona: defaultPersonas[wshrpc.OfficeRole_Reviewer]},
	}
}

func loadTeam() []*wshrpc.OfficeAgent {
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), teamFileName))
	if err != nil {
		return defaultTeam()
	}
	var team []*wshrpc.OfficeAgent
	if err := json.Unmarshal(data, &team); err != nil {
		return defaultTeam()
	}
	team, err = validateTeam(team)
	if err != nil {
		return defaultTeam()
	}
	for _, agent := range team {
		if agent.Persona == "" {
			agent.Persona = defaultPersonas[agent.Role]
		}
	}
	return team
}

type officePrefs struct {
	Autonomous bool    `json:"autonomous"`
	CostLimit  float64 `json:"costlimit"`
}

func loadPrefs() officePrefs {
	rtn := officePrefs{CostLimit: defaultCostLimit}
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), prefsFileName))
	if err == nil {
		json.Unmarshal(data, &rtn)
	}
	return rtn
}

func saveTeam(team []*wshrpc.OfficeAgent) {
	saveOfficeFile(teamFileName, team)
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
	rtn := &wshrpc.OfficeProjectInfo{Team: loadTeam(), Autonomous: prefs.Autonomous, CostLimit: prefs.CostLimit}
	dir, err := wavebase.ExpandHomeDir(strings.TrimSpace(dir))
	if err != nil || !filepath.IsAbs(dir) {
		rtn.Error = "Enter the full path of a project folder."
		return rtn
	}
	if finfo, err := os.Stat(dir); err != nil || !finfo.IsDir() {
		rtn.Error = "This folder doesn't exist."
		return rtn
	}
	rtn.Root, err = gitLine(ctx, dir, "rev-parse", "--show-toplevel")
	if err != nil {
		rtn.Error = "This folder isn't a Git repository. The office needs Git to work on a separate copy."
		return rtn
	}
	rtn.IsRepo = true
	if _, err := gitLine(ctx, dir, "rev-parse", "HEAD"); err != nil {
		rtn.Error = "This repository has no commits yet."
		return rtn
	}
	rtn.Branch, _ = gitLine(ctx, dir, "rev-parse", "--abbrev-ref", "HEAD")
	status, _ := gitLine(ctx, dir, "status", "--porcelain")
	rtn.Dirty = status != ""
	rtn.TestCmd, rtn.SetupCmd = guessCommands(dir)
	rtn.Engines = findEngines(ctx)
	return rtn
}

func Start(ctx context.Context, data wshrpc.CommandOfficeStartData) (*wshrpc.OfficeRun, error) {
	if runtime.GOOS == "windows" {
		return nil, fmt.Errorf("the office pilot runs on macOS and Linux only")
	}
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
	if data.CostLimit < 0 {
		return nil, fmt.Errorf("the cost limit can't be negative")
	}
	team, err := validateTeam(data.Team)
	if err != nil {
		return nil, err
	}
	info := GetProjectInfo(ctx, data.Dir)
	if info.Error != "" {
		return nil, fmt.Errorf("%s", info.Error)
	}
	for _, agent := range team {
		if !info.Engines[agent.Engine] {
			return nil, fmt.Errorf("%s uses %s, which isn't installed on this computer", agent.Name, agent.Engine)
		}
	}
	subDir, err := gitLine(ctx, wavebase.ExpandHomeDirSafe(strings.TrimSpace(data.Dir)), "rev-parse", "--show-prefix")
	if err != nil {
		return nil, err
	}
	baseCommit, err := gitLine(ctx, info.Root, "rev-parse", "HEAD")
	if err != nil {
		return nil, err
	}
	runId := uuid.NewString()
	now := time.Now().UnixMilli()
	run := &wshrpc.OfficeRun{
		RunId: runId, BlockId: data.BlockId, TabId: data.TabId,
		Dir: info.Root, SubDir: strings.TrimSuffix(subDir, "/"), Goal: goal,
		TestCmd: strings.TrimSpace(data.TestCmd), SetupCmd: strings.TrimSpace(data.SetupCmd),
		Attempt: 1, MaxAttempts: maxAttempts,
		Worktree: worktreePath(info.Root), Branch: fmt.Sprintf("office/%s-%s", makeSlug(goal), runId[:6]),
		BaseBranch: info.Branch, BaseCommit: baseCommit,
		Team: team, Autonomous: data.Autonomous, CostLimit: data.CostLimit, CreatedTs: now, OpenedTs: now,
	}
	mgr.startLock.Lock()
	defer mgr.startLock.Unlock()
	oldRun := GetRunForBlock(data.BlockId)
	rs, err := mgr.addRun(run)
	if err != nil {
		return nil, err
	}
	saveTeam(team)
	saveOfficeFile(prefsFileName, officePrefs{Autonomous: data.Autonomous, CostLimit: data.CostLimit})
	if oldRun != nil {
		removeAgentBlocks(oldRun)
	}
	err = rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		addLog(run, fromUser, "", goal)
		return rs.enterPreparing(run), nil
	})
	if err != nil {
		return nil, err
	}
	return rs.snapshot(), nil
}

// ListGoals returns the goals that can be opened in an office: everything unfinished that was put away, and the
// last ones that ended.
func ListGoals(blockId string) []*wshrpc.OfficeGoal {
	rtn := []*wshrpc.OfficeGoal{}
	var runs []*wshrpc.OfficeRun
	for _, rs := range mgr.allRuns() {
		if run := rs.snapshot(); run.Parked || run.BlockId == blockId {
			runs = append(runs, run)
		}
	}
	sort.Slice(runs, func(i, j int) bool { return runs[i].UpdatedTs > runs[j].UpdatedTs })
	numDone := 0
	for _, run := range runs {
		if isFinishedStage(run.Stage) {
			if numDone++; numDone > maxDoneGoals {
				continue
			}
		}
		rtn = append(rtn, &wshrpc.OfficeGoal{
			RunId: run.RunId, Goal: firstLine(run.Goal, 200), Dir: run.Dir, Stage: run.Stage, HasQuestion: run.Question != nil,
			CostUsd: totalUsage(run).CostUsd, UpdatedTs: run.UpdatedTs,
		})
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
	if run.BlockId != data.BlockId && !run.Parked {
		return nil, fmt.Errorf("this goal is open in another office")
	}
	current := mgr.latestRunForBlock(data.BlockId)
	if current != nil && current != rs {
		if other := current.snapshot(); !other.Parked && !isFinishedStage(other.Stage) {
			return nil, fmt.Errorf("this office is already working on something")
		}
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
		rs.agentGone(agentId, true)
		return
	}
	for _, rs := range mgr.allRuns() {
		run := rs.snapshot()
		if run.BlockId == blockId && !isFinishedStage(run.Stage) {
			rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
				return rs.park(run, "The Office was closed while this was running."), nil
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
		rs.agentGone(agentId, false)
	}
}
