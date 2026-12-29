// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/filestore"
	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	watchInterval = 5 * time.Second
	// Counted in checks and not in clock time, so that a computer waking from sleep doesn't look like a stuck agent.
	// Both programs keep redrawing a spinner while they work, so a silent terminal means that they stopped.
	maxQuietChecks  = 12
	maxNoTaskChecks = 36
)

func watchAgents() {
	defer func() {
		panichandler.PanicHandler("office:watchAgents", recover())
	}()
	for {
		time.Sleep(watchInterval)
		var procs procTable
		for _, rs := range mgr.allRuns() {
			rs.resumeLater(time.Now())
			if rs.isBusy() {
				if procs == nil {
					procs = makeProcTable()
				}
				rs.updateMeter(procs)
				rs.checkProgress()
				rs.checkConcern(time.Now())
				rs.checkCodexAsks()
				rs.dropLeftAsks()
				rs.startFree()
			}
			for _, blockId := range rs.watchedBlocks() {
				rs.checkStalled(blockId, getOutputState(blockId))
			}
			for _, blockId := range rs.startingBlocks() {
				rs.checkStart(blockId, getOutputState(blockId))
			}
		}
	}
}

type outputState struct {
	ts   int64
	size int64
}

func getOutputState(blockId string) outputState {
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	file, err := filestore.WFS.Stat(ctx, blockId, wavebase.BlockFile_Term)
	if err != nil {
		return outputState{}
	}
	return outputState{ts: file.ModTs, size: file.Size}
}

func readOutput(blockId string, start int64) string {
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	offset, data, err := filestore.WFS.ReadFile(ctx, blockId, wavebase.BlockFile_Term)
	if err != nil {
		return ""
	}
	if skip := start - offset; skip > 0 {
		data = data[min(skip, int64(len(data))):]
	}
	return string(data)
}

// Codex has no hook for a turn that fails. It writes the error in the file of the conversation. The terminal is for
// versions that don't, and for errors that come before there is a conversation: it is printed in red after this mark.
var codexErrorRe = regexp.MustCompile(`\x1b\[(?:38;5;1|31)[;\d]*m■ `)
var cursorMoveRe = regexp.MustCompile(`\x1b\[[\d;]*H`)
var escapeRe = regexp.MustCompile(`\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[\d;?<>= ]*[A-Za-z]|\x1b.`)
var errorMessageRe = regexp.MustCompile(`"message":\s*("(?:[^"\\]|\\.)*")`)

func findCodexError(output string) string {
	marks := codexErrorRe.FindAllStringIndex(output, -1)
	if len(marks) == 0 {
		return ""
	}
	text := output[marks[len(marks)-1][1]:]
	text = escapeRe.ReplaceAllString(cursorMoveRe.ReplaceAllString(text, "\n"), "")
	var lines []string
	for _, line := range strings.Split(strings.ReplaceAll(text, "\r", ""), "\n") {
		if line = strings.TrimSpace(line); line == "" {
			break
		}
		lines = append(lines, line)
	}
	return unwrapError(strings.Join(lines, " "))
}

// unwrapError takes the message out of an answer that Codex passes on as it came.
func unwrapError(text string) string {
	if m := errorMessageRe.FindStringSubmatch(text); m != nil {
		var message string
		if json.Unmarshal([]byte(m[1]), &message) == nil {
			return message
		}
	}
	return text
}

// getWrittenFailure returns why the current turn of a Codex agent failed, or an empty string.
func (rs *runState) getWrittenFailure(blockId string) string {
	transcript, turnTs := rs.getCodexTurn(blockId)
	if transcript == "" {
		return ""
	}
	rs.meterLock.Lock()
	defer rs.meterLock.Unlock()
	reader := rs.readers[transcript]
	if reader == nil || reader.failure == nil || reader.failure.ts < turnTs {
		return ""
	}
	return reader.failure.text
}

func (rs *runState) getCodexTurn(blockId string) (string, int64) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	for _, agent := range rs.run.Team {
		if agent.BlockId == blockId && agent.Engine == wshrpc.OfficeEngine_Codex {
			return agent.Transcript, rs.agents[agent.Id].turnTs
		}
	}
	return "", 0
}

func (rs *runState) isWatched_nolock(turn *wshrpc.OfficeTurn) bool {
	rt := rs.agents[turn.AgentId]
	return (rs.run.Interrupted == "" || turn.Task == wshrpc.OfficeTask_Chat) && isWorkingTurn(rs.run, turn) && rt.launched && rt.seen && !rt.pending &&
		getAgent(rs.run, turn.AgentId).Status == wshrpc.OfficeAgentStatus_Working
}

// watchedAgent_nolock returns the agent of a terminal, if it should be working now.
func (rs *runState) watchedAgent_nolock(blockId string) *wshrpc.OfficeAgent {
	for _, turn := range rs.run.Turns {
		if agent := getAgent(rs.run, turn.AgentId); agent.BlockId == blockId && rs.isWatched_nolock(turn) {
			return agent
		}
	}
	return nil
}

func (rs *runState) watchedBlocks() []string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	var rtn []string
	for _, turn := range rs.run.Turns {
		if rs.isWatched_nolock(turn) {
			rtn = append(rtn, getAgent(rs.run, turn.AgentId).BlockId)
		}
	}
	return rtn
}

func (rs *runState) setOutputStart(blockId string, start int64) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	for _, agent := range rs.run.Team {
		if agent.BlockId == blockId {
			rs.agents[agent.Id].outputStart = start
		}
	}
}

// getErrorStart says from where to look for an error in the agent's terminal, or -1 when there is no need to look.
func (rs *runState) getErrorStart(blockId string, output outputState) int64 {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	agent := rs.watchedAgent_nolock(blockId)
	if agent == nil || agent.Engine != wshrpc.OfficeEngine_Codex {
		return -1
	}
	rt := rs.agents[agent.Id]
	if rt.outputStart < 0 {
		rt.outputStart = output.size
	}
	// while the terminal still changes, Codex is working or trying again
	if rt.quietChecks != 1 {
		return -1
	}
	return rt.outputStart
}

// countChecks returns why the agent looks stuck, or an empty string.
func (rs *runState) countChecks(blockId string, outputTs int64) string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	agent := rs.watchedAgent_nolock(blockId)
	if agent == nil {
		return ""
	}
	rt := rs.agents[agent.Id]
	if agent.Engine == wshrpc.OfficeEngine_OpenCode && !rt.seen && time.Now().UnixMilli()-rt.launchTs < opencodeStartupGrace.Milliseconds() {
		return ""
	}
	rt.quietChecks++
	if outputTs != rt.outputTs {
		rt.outputTs = outputTs
		rt.quietChecks = 0
	}
	if !rt.gotTask {
		rt.noTaskChecks++
	}
	if rt.quietChecks >= maxQuietChecks {
		return fmt.Sprintf("%s stopped responding. Open the terminal to see why.", agent.Name)
	}
	if rt.noTaskChecks >= maxNoTaskChecks {
		return fmt.Sprintf("%s didn't pick up the task. Open the terminal to see why.", agent.Name)
	}
	return ""
}

func (rs *runState) checkStalled(blockId string, output outputState) {
	reason := rs.countChecks(blockId, output.ts)
	stalled := reason != ""
	if start := rs.getErrorStart(blockId, output); start >= 0 {
		reason = findCodexError(readOutput(blockId, start))
	}
	if written := rs.getWrittenFailure(blockId); written != "" {
		reason, stalled = written, false
	}
	if reason == "" {
		return
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := rs.watchedAgent_nolock(blockId)
		if agent == nil {
			return nil, fmt.Errorf("the office has moved on")
		}
		if !stalled {
			reason = failureReason(agent, reason)
		}
		rs.agents[agent.Id].relaunch = stalled
		return rs.programFailed(run, agent.Id, reason), nil
	})
}

// startingAgent_nolock returns the agent of a terminal whose program should work but didn't report anything yet.
func (rs *runState) startingAgent_nolock(blockId string) *wshrpc.OfficeAgent {
	for _, turn := range rs.run.Turns {
		agent := getAgent(rs.run, turn.AgentId)
		if agent.BlockId == blockId && rs.isStarting_nolock(turn) {
			return agent
		}
	}
	return nil
}

func (rs *runState) isStarting_nolock(turn *wshrpc.OfficeTurn) bool {
	rt := rs.agents[turn.AgentId]
	return rs.run.Interrupted == "" && isWorkingTurn(rs.run, turn) && rt.launched && !rt.seen && rt.blockId != "" &&
		getAgent(rs.run, turn.AgentId).Engine != wshrpc.OfficeEngine_OpenCode
}

func (rs *runState) startingBlocks() []string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	var rtn []string
	for _, turn := range rs.run.Turns {
		if rs.isStarting_nolock(turn) {
			rtn = append(rtn, rs.agents[turn.AgentId].blockId)
		}
	}
	return rtn
}

// isQuietStart says if a starting terminal stayed the same since the last check.
func (rs *runState) isQuietStart(blockId string, outputTs int64) bool {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	agent := rs.startingAgent_nolock(blockId)
	if agent == nil {
		return false
	}
	rt := rs.agents[agent.Id]
	isQuiet := outputTs == rt.outputTs
	rt.outputTs = outputTs
	return isQuiet
}

// checkStart finds a program that can't work before its first report: it asks for a login, or Codex shows an error.
func (rs *runState) checkStart(blockId string, output outputState) {
	isQuiet := rs.isQuietStart(blockId, output.ts)
	if output.size == 0 {
		return
	}
	text := readOutput(blockId, 0)
	needsLogin := showsLogin(text)
	reason := rs.getWrittenFailure(blockId)
	if isQuiet && reason == "" {
		reason = findCodexError(text)
	}
	if !needsLogin && reason == "" {
		return
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := rs.startingAgent_nolock(blockId)
		if agent == nil {
			return nil, errNothingNew
		}
		if needsLogin && pickFallback(run, agent) == "" {
			// the user can log in right there, and is told about it when the terminal stays silent
			return nil, errNothingNew
		}
		if needsLogin {
			return rs.programFailed(run, agent.Id, fmt.Sprintf("%s couldn't start, because %s isn't logged in.", agent.Name, engineNames[agent.Engine])), nil
		}
		return rs.programFailed(run, agent.Id, failureReason(agent, reason)), nil
	})
}

func (rs *runState) resetWatch(agentId string) {
	rt := rs.agents[agentId]
	rt.quietChecks = 0
	rt.noTaskChecks = 0
	rt.gotTask = false
	rt.turnTs = time.Now().UnixMilli()
}

func failureReason(agent *wshrpc.OfficeAgent, text string) string {
	if text = firstLine(text, 300); text != "" {
		return fmt.Sprintf("%s had to stop: %s", agent.Name, text)
	}
	return fmt.Sprintf("%s had to stop.", agent.Name)
}
