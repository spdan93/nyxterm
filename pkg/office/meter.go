// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/blockcontroller"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The meter only reads what the programs already write down: Claude Code tells its status line the cost and the plan
// limits, and both keep a file per conversation with the tokens of every answer. Nothing here talks to a model.

const (
	maxMeterStep = 2 * watchInterval
	// how much of a Codex file can come before our marker: its own instructions are written first
	maxMarkerSearch    = 1024 * 1024
	codexLongContext   = 272000
	codexLaunchSlackMs = 5000
	memoryStep         = 20 * 1024 * 1024
)

// the id goes into a command line, where a leading dash would make it an option
var sessionIdRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

var errNothingNew = errors.New("nothing new")

// US dollars per million tokens
type codexPrice struct {
	input, cached, cacheWrite, output                 float64
	longInput, longCached, longCacheWrite, longOutput float64
}

// https://developers.openai.com/api/docs/pricing, read on 2026-12-23
var codexPrices = map[string]codexPrice{
	"gpt-6.3-astra": {8, 0.4, 10, 40, 16, 0.8, 20, 60},
	"gpt-6.2-astra": {8, 0.4, 10, 40, 16, 0.8, 20, 60},
	"gpt-6-astra":   {10, 1, 12.5, 50, 20, 2, 25, 75},
	"gpt-6.2-sol":   {2, 0.1, 2.5, 10, 4, 0.2, 5, 15},
	"gpt-6.1-sol":   {2, 0.1, 2.5, 10, 4, 0.2, 5, 15},
	"gpt-6-sol":     {2, 0.2, 2.5, 10, 4, 0.4, 5, 15},
	"gpt-6.1-terra": {1, 0.05, 1.25, 5, 2, 0.1, 2.5, 7.5},
	"gpt-6-luna":    {0.1, 0.01, 0.125, 0.5, 0.2, 0.02, 0.25, 0.75},
	"gpt-5.6-sol":   {5, 0.5, 6.25, 30, 10, 1, 12.5, 45},
	"gpt-5.6-terra": {2, 0.2, 2.5, 12, 4, 0.4, 5, 18},
	"gpt-5.6-luna":  {0.2, 0.02, 0.25, 1.2, 0.4, 0.04, 0.5, 1.8},
	"gpt-5.5":       {5, 0.5, 5, 30, 10, 1, 10, 45},
	"gpt-5.4":       {2.5, 0.25, 2.5, 15, 5, 0.5, 5, 22.5},
	"gpt-5.4-mini":  {0.75, 0.075, 0.75, 4.5, 0.75, 0.075, 0.75, 4.5},
	"gpt-5.3-codex": {1.75, 0.175, 1.75, 14, 1.75, 0.175, 1.75, 14},
}

// usageReader adds up the tokens in one conversation file. It remembers where it stopped, because these files grow
// to many megabytes.
type usageReader struct {
	engine string
	path   string
	offset int64
	model  string
	usage  wshrpc.OfficeUsage
	limits []*wshrpc.OfficePlanLimit
	// Claude Code writes one line per part of an answer, all with the same id and with the usage so far
	messages map[string]claudeUsage
	total    codexUsage
	failure  *turnFailure
	// what happened since the last look, and what it takes to tell
	events     []programEvent
	heldBy     string
	gotPrompt  bool
	lastCall   string // of a tool, in Codex
	lastCallId string // empty once it has an answer
}

// turnFailure is why the last turn of a Codex conversation ended without an answer.
type turnFailure struct {
	ts   int64 // ms
	text string
}

type claudeUsage struct {
	InputTokens         int64 `json:"input_tokens"`
	CacheCreationTokens int64 `json:"cache_creation_input_tokens"`
	CacheReadTokens     int64 `json:"cache_read_input_tokens"`
	OutputTokens        int64 `json:"output_tokens"`
}

type codexUsage struct {
	InputTokens      int64 `json:"input_tokens"` // includes the cached and the cache write ones
	CachedTokens     int64 `json:"cached_input_tokens"`
	CacheWriteTokens int64 `json:"cache_write_input_tokens"`
	OutputTokens     int64 `json:"output_tokens"`
}

type codexWindow struct {
	UsedPercent   float64 `json:"used_percent"`
	WindowMinutes int64   `json:"window_minutes"`
	ResetsAt      int64   `json:"resets_at"`
}

func addUsage(sum *wshrpc.OfficeUsage, other *wshrpc.OfficeUsage) {
	if other == nil {
		return
	}
	sum.InputTokens += other.InputTokens
	sum.CachedTokens += other.CachedTokens
	sum.OutputTokens += other.OutputTokens
	sum.CostUsd += other.CostUsd
	sum.NoPrice = sum.NoPrice || other.NoPrice
}

func totalUsage(run *wshrpc.OfficeRun) wshrpc.OfficeUsage {
	var rtn wshrpc.OfficeUsage
	for _, agent := range run.Team {
		addUsage(&rtn, agent.Usage)
	}
	return rtn
}

func overLimit(run *wshrpc.OfficeRun) bool {
	return run.CostLimit > 0 && totalUsage(run).CostUsd >= run.CostLimit
}

func (ur *usageReader) read() error {
	file, err := os.Open(ur.path)
	if err != nil {
		return err
	}
	defer file.Close()
	if _, err := file.Seek(ur.offset, io.SeekStart); err != nil {
		return err
	}
	reader := bufio.NewReaderSize(file, 256*1024)
	for {
		line, err := reader.ReadBytes('\n')
		if err == io.EOF {
			// the last line may still be on its way
			return nil
		}
		if err != nil {
			return err
		}
		ur.offset += int64(len(line))
		switch ur.engine {
		case wshrpc.OfficeEngine_Claude:
			ur.readClaudeLine(line)
		case wshrpc.OfficeEngine_OpenCode:
			ur.readOpencodeLine(line)
		default:
			ur.readCodexLine(line)
			ur.readCodexEvent(line)
		}
	}
}

func (ur *usageReader) readClaudeLine(line []byte) {
	var entry claudeEntry
	if json.Unmarshal(line, &entry) != nil {
		return
	}
	ur.readClaudeEvent(&entry)
	if entry.Type != "assistant" || entry.Message.Usage == nil {
		return
	}
	prev := ur.messages[entry.Message.Id]
	cur := *entry.Message.Usage
	ur.messages[entry.Message.Id] = cur
	ur.usage.InputTokens += cur.InputTokens + cur.CacheCreationTokens - prev.InputTokens - prev.CacheCreationTokens
	ur.usage.CachedTokens += cur.CacheReadTokens - prev.CacheReadTokens
	ur.usage.OutputTokens += cur.OutputTokens - prev.OutputTokens
}

func (ur *usageReader) readCodexLine(line []byte) {
	var entry struct {
		Type      string    `json:"type"`
		Timestamp time.Time `json:"timestamp"`
		Payload   struct {
			Type  string `json:"type"`
			Model string `json:"model"`
			Error *struct {
				Message string `json:"message"`
			} `json:"error"`
			Info *struct {
				Total codexUsage `json:"total_token_usage"`
				Last  codexUsage `json:"last_token_usage"`
			} `json:"info"`
			RateLimits struct {
				Primary   *codexWindow `json:"primary"`
				Secondary *codexWindow `json:"secondary"`
			} `json:"rate_limits"`
		} `json:"payload"`
	}
	if json.Unmarshal(line, &entry) != nil {
		return
	}
	if entry.Type == "turn_context" && entry.Payload.Model != "" {
		ur.model = entry.Payload.Model
	}
	if entry.Type == "event_msg" && entry.Payload.Type == "task_started" {
		ur.failure = nil
	}
	if entry.Type == "event_msg" && entry.Payload.Type == "task_complete" && entry.Payload.Error != nil {
		ur.failure = &turnFailure{ts: entry.Timestamp.UnixMilli(), text: unwrapError(entry.Payload.Error.Message)}
	}
	if entry.Type != "event_msg" || entry.Payload.Type != "token_count" {
		return
	}
	var limits []*wshrpc.OfficePlanLimit
	for _, window := range []*codexWindow{entry.Payload.RateLimits.Primary, entry.Payload.RateLimits.Secondary} {
		if window != nil {
			limits = append(limits, &wshrpc.OfficePlanLimit{
				Engine: wshrpc.OfficeEngine_Codex, Window: windowName(window.WindowMinutes), UsedPct: window.UsedPercent, ResetsTs: window.ResetsAt * 1000,
			})
		}
	}
	if len(limits) > 0 {
		ur.limits = limits
	}
	// the same totals come again when only the plan limits changed
	if entry.Payload.Info == nil || entry.Payload.Info.Total == ur.total {
		return
	}
	ur.total = entry.Payload.Info.Total
	addUsage(&ur.usage, priceCodex(ur.model, entry.Payload.Info.Last))
}

func windowName(minutes int64) string {
	if minutes >= 24*60 {
		return fmt.Sprintf("%dd", minutes/(24*60))
	}
	return fmt.Sprintf("%dh", max(minutes/60, 1))
}

func priceCodex(model string, tokens codexUsage) *wshrpc.OfficeUsage {
	fresh := tokens.InputTokens - tokens.CachedTokens
	rtn := &wshrpc.OfficeUsage{InputTokens: fresh, CachedTokens: tokens.CachedTokens, OutputTokens: tokens.OutputTokens}
	price, ok := codexPrices[model]
	if !ok {
		rtn.NoPrice = true
		return rtn
	}
	input, cached, cacheWrite, output := price.input, price.cached, price.cacheWrite, price.output
	if tokens.InputTokens > codexLongContext {
		input, cached, cacheWrite, output = price.longInput, price.longCached, price.longCacheWrite, price.longOutput
	}
	rtn.CostUsd = (float64(fresh-tokens.CacheWriteTokens)*input + float64(tokens.CachedTokens)*cached +
		float64(tokens.CacheWriteTokens)*cacheWrite + float64(tokens.OutputTokens)*output) / 1e6
	return rtn
}

// codexMarker is how the file of an agent's conversation is found, since Codex doesn't say which one it is.
func codexMarker(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	return fmt.Sprintf("(office conversation %s/%s)", run.RunId, agent.Id)
}

type codexMeta struct {
	Id        string `json:"id"`
	SessionId string `json:"session_id"` // of the conversation that started it, for a subagent
	Cwd       string `json:"cwd"`
}

func readCodexMeta(path string) *codexMeta {
	file, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer file.Close()
	line, _ := bufio.NewReader(io.LimitReader(file, maxMarkerSearch)).ReadBytes('\n')
	var entry struct {
		Type    string    `json:"type"`
		Payload codexMeta `json:"payload"`
	}
	if json.Unmarshal(line, &entry) != nil || entry.Type != "session_meta" {
		return nil
	}
	return &entry.Payload
}

func hasMarker(path string, marker string) bool {
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	data, _ := io.ReadAll(io.LimitReader(file, maxMarkerSearch))
	return strings.Contains(string(data), marker)
}

func listCodexFiles(sinceTs int64) []string {
	root := os.Getenv("CODEX_HOME")
	if root == "" {
		root = filepath.Join(wavebase.GetHomeDir(), ".codex")
	}
	var rtn []string
	for day := time.UnixMilli(sinceTs).AddDate(0, 0, -1); !day.After(time.Now().AddDate(0, 0, 1)); day = day.AddDate(0, 0, 1) {
		files, _ := filepath.Glob(filepath.Join(root, "sessions", day.Format("2006/01/02"), "rollout-*.jsonl"))
		for _, path := range files {
			if finfo, err := os.Stat(path); err == nil && finfo.ModTime().UnixMilli() >= sinceTs {
				rtn = append(rtn, path)
			}
		}
	}
	return rtn
}

// findCodexSession returns the id and the file of the conversation an agent opened, or empty strings.
func findCodexSession(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, launchTs int64) (string, string) {
	for _, path := range listCodexFiles(launchTs - codexLaunchSlackMs) {
		meta := readCodexMeta(path)
		if meta == nil || meta.Id == "" || (meta.SessionId != "" && meta.SessionId != meta.Id) {
			continue
		}
		if hasMarker(path, codexMarker(run, agent)) {
			return meta.Id, path
		}
	}
	return "", ""
}

func hasConversation(agent *wshrpc.OfficeAgent) bool {
	return sessionIdRe.MatchString(agent.SessionId) && fileExists(agent.Transcript)
}

func sumAgentUsage(agent *wshrpc.OfficeAgent) {
	var usage wshrpc.OfficeUsage
	addUsage(&usage, agent.PastUsage)
	addUsage(&usage, agent.SessionUsage)
	agent.Usage = &usage
}

func forgetSession(agent *wshrpc.OfficeAgent) {
	var past wshrpc.OfficeUsage
	addUsage(&past, agent.PastUsage)
	addUsage(&past, agent.SessionUsage)
	agent.PastUsage = &past
	agent.SessionUsage = nil
	agent.SessionId = ""
	agent.Transcript = ""
}

func setSession(agent *wshrpc.OfficeAgent, sessionId string, transcript string) {
	if agent.SessionId != sessionId {
		forgetSession(agent)
	}
	agent.SessionId = sessionId
	agent.Transcript = transcript
	if agent.SessionUsage == nil {
		agent.SessionUsage = &wshrpc.OfficeUsage{}
	}
}

func setLimits(run *wshrpc.OfficeRun, engine string, limits []*wshrpc.OfficePlanLimit) {
	if len(limits) == 0 {
		return
	}
	var rtn []*wshrpc.OfficePlanLimit
	for _, limit := range run.Limits {
		if limit.Engine != engine {
			rtn = append(rtn, limit)
		}
	}
	run.Limits = append(rtn, limits...)
	plans.remember(limits, time.Now())
}

func (rs *runState) handleStatusLine(agentId string, text string) error {
	var status wshrpc.OfficeStatusLine
	if err := json.Unmarshal([]byte(text), &status); err != nil {
		return fmt.Errorf("invalid status: %w", err)
	}
	if status.SessionId == "" {
		return nil
	}
	err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := getAgent(run, agentId)
		sameSession := agent.SessionId == status.SessionId && agent.Transcript == status.Transcript
		if agent.Engine != wshrpc.OfficeEngine_Claude {
			// the cost is in the file with the tokens
			setSession(agent, status.SessionId, status.Transcript)
			return nil, nil
		}
		setLimits(run, wshrpc.OfficeEngine_Claude, status.Limits)
		if sameSession && agent.SessionUsage != nil && agent.SessionUsage.CostUsd == status.CostUsd {
			return nil, errNothingNew
		}
		setSession(agent, status.SessionId, status.Transcript)
		if status.CostUsd == 0 {
			// Claude Code normally goes on from the cost so far when it opens a conversation again, at most without
			// the last answer. Only a count that starts from zero has to be added to the earlier one.
			if agent.PastUsage == nil {
				agent.PastUsage = &wshrpc.OfficeUsage{}
			}
			agent.PastUsage.CostUsd += agent.SessionUsage.CostUsd
		}
		agent.SessionUsage.CostUsd = status.CostUsd
		sumAgentUsage(agent)
		return nil, nil
	})
	if err == errNothingNew {
		return nil
	}
	return err
}

func (rs *runState) getAgentInfo(agentId string) (*wshrpc.OfficeRun, *wshrpc.OfficeAgent, int64) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	run := cloneRun(rs.run)
	return run, getAgent(run, agentId), rs.agents[agentId].launchTs
}

func (rs *runState) getReader_nolock(engine string, path string) *usageReader {
	reader := rs.readers[path]
	if reader == nil {
		reader = &usageReader{engine: engine, path: path, messages: make(map[string]claudeUsage)}
		rs.readers[path] = reader
	}
	return reader
}

func listSubagentFiles(agent *wshrpc.OfficeAgent, sinceTs int64) []string {
	if agent.Engine == wshrpc.OfficeEngine_Claude {
		files, _ := filepath.Glob(filepath.Join(strings.TrimSuffix(agent.Transcript, ".jsonl"), "subagents", "*.jsonl"))
		return files
	}
	if agent.Engine != wshrpc.OfficeEngine_Codex {
		return nil
	}
	var rtn []string
	for _, path := range listCodexFiles(sinceTs) {
		if meta := readCodexMeta(path); meta != nil && meta.Id != agent.SessionId && meta.SessionId == agent.SessionId {
			rtn = append(rtn, path)
		}
	}
	return rtn
}

// readUsage brings the tokens of an agent up to date from the files of its conversation, and acts on what they say.
func (rs *runState) readUsage(agentId string) {
	if events := rs.readFiles(agentId); len(events) > 0 {
		rs.handleEvents(agentId, events)
	}
}

func (rs *runState) readFiles(agentId string) []programEvent {
	rs.meterLock.Lock()
	defer rs.meterLock.Unlock()
	run, agent, launchTs := rs.getAgentInfo(agentId)
	if agent.Engine == wshrpc.OfficeEngine_Codex && agent.SessionId == "" {
		if launchTs == 0 {
			return nil
		}
		agent.SessionId, agent.Transcript = findCodexSession(run, agent, launchTs)
	}
	if startId := rs.getStartSession(agentId); agent.Engine == wshrpc.OfficeEngine_Claude && startId != "" && !hasConversation(agent) {
		// normally the status line tells, but a company can turn it off
		if file := findClaudeSession(startId); file != "" {
			setSession(agent, startId, file)
		}
	}
	if !hasConversation(agent) {
		return nil
	}
	var usage wshrpc.OfficeUsage
	main := rs.getReader_nolock(agent.Engine, agent.Transcript)
	for _, path := range append([]string{agent.Transcript}, listSubagentFiles(agent, run.CreatedTs)...) {
		reader := rs.getReader_nolock(agent.Engine, path)
		if err := reader.read(); err != nil {
			return nil
		}
		addUsage(&usage, &reader.usage)
		if reader != main {
			reader.takeEvents()
		}
	}
	rs.setSessionUsage(agentId, agent.SessionId, agent.Transcript, usage, main.limits)
	return main.takeEvents()
}

// getStartSession is the id that the office gave to a new conversation of Claude Code.
func (rs *runState) getStartSession(agentId string) string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return rs.agents[agentId].startSession
}

func (rs *runState) setSessionUsage(agentId string, sessionId string, transcript string, usage wshrpc.OfficeUsage, limits []*wshrpc.OfficePlanLimit) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	agent := getAgent(rs.run, agentId)
	if agent.SessionId != "" && agent.SessionId != sessionId {
		return
	}
	setSession(agent, sessionId, transcript)
	if agent.Engine == wshrpc.OfficeEngine_Claude {
		usage.CostUsd = agent.SessionUsage.CostUsd
	}
	agent.SessionUsage = &usage
	setLimits(rs.run, agent.Engine, limits)
	sumAgentUsage(agent)
}

// updateMeter runs on every check of a busy run.
func (rs *runState) updateMeter(table procTable) {
	for agentId, blockId := range rs.getLaunchedAgents() {
		procs := table.tree(blockcontroller.GetLocalPid(blockId))
		rs.setProcs(agentId, blockId, procs, getMemory(procs))
		rs.readUsage(agentId)
	}
	rs.tickMeter(time.Now())
}

func (rs *runState) getLaunchedAgents() map[string]string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	rtn := make(map[string]string)
	for _, agent := range rs.run.Team {
		if rs.agents[agent.Id].launched && agent.BlockId != "" {
			rtn[agent.Id] = agent.BlockId
		}
	}
	return rtn
}

func (rs *runState) setProcs(agentId string, blockId string, procs map[int32]int64, memory int64) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	agent := getAgent(rs.run, agentId)
	rt := rs.agents[agentId]
	if !rt.launched || agent.BlockId != blockId {
		return
	}
	agent.MemoryBytes = memory
	if rt.procs == nil {
		rt.procs = make(map[int32]int64)
	}
	maps.Copy(rt.procs, procs)
	procBook.setOwned(blockId, rt.procs)
}

// isWaitingForUser is about what only the user can answer in a terminal, such as whether they trust the folder.
func isWaitingForUser(run *wshrpc.OfficeRun) bool {
	needsUser := false
	for _, turn := range run.Turns {
		if !isWorkingTurn(run, turn) {
			continue
		}
		if getAgent(run, turn.AgentId).Status != wshrpc.OfficeAgentStatus_NeedsYou {
			return false
		}
		needsUser = true
	}
	return needsUser
}

func (rs *runState) moveClock(run *wshrpc.OfficeRun, now time.Time) {
	if isRunning(run) && !isWaitingForUser(run) && !rs.meterTs.IsZero() {
		// a computer that slept wasn't working
		run.ActiveMs += max(min(now.Sub(rs.meterTs), maxMeterStep), 0).Milliseconds()
	}
	rs.meterTs = now
}

func (rs *runState) tickMeter(now time.Time) {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		rs.moveClock(run, now)
		if isRunning(run) && overLimit(run) && run.Stage == wshrpc.OfficeStage_Reporting {
			return joinEffects(rs.skipReport(run), rs.stopAgents(run)), nil
		}
		if isRunning(run) && overLimit(run) {
			reason := fmt.Sprintf("This goal reached its cost limit of US$ %.2f, so I stopped the office. Everything is closed and the work so far is kept.", run.CostLimit)
			addLog(run, fromOffice, logBad, reason)
			return rs.stopAll(run, wshrpc.OfficeStopped_Limit, reason), nil
		}
		if isRunning(run) {
			if limit := findReachedLimit(run, plans.list(now)); limit != nil {
				return rs.pauseForPlan(run, limit, now), nil
			}
		}
		shown := meterText(run)
		if shown == rs.meterShown {
			return nil, errNothingNew
		}
		rs.meterShown = shown
		return nil, nil
	})
}

// meterText changes only when the user could see a difference, which avoids a save and an event on every check.
func meterText(run *wshrpc.OfficeRun) string {
	text := fmt.Sprintf("%d min", run.ActiveMs/60000)
	for _, agent := range run.Team {
		text += fmt.Sprintf(" %d", agent.MemoryBytes/memoryStep)
		if agent.Usage != nil {
			text += fmt.Sprintf(" %.2f %d", agent.Usage.CostUsd, (agent.Usage.InputTokens+agent.Usage.CachedTokens+agent.Usage.OutputTokens)/1000)
		}
	}
	for _, limit := range run.Limits {
		text += fmt.Sprintf(" %.0f%%", limit.UsedPct)
	}
	return text
}
