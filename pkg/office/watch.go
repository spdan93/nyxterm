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
			if rs.isBusy() {
				if procs == nil {
					procs = makeProcTable()
				}
				rs.updateMeter(procs)
			}
			if blockId := rs.watchedBlock(); blockId != "" {
				rs.checkStalled(blockId, getOutputState(blockId))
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

// Codex has no hook for a turn that fails. It prints the error in red after this mark, and then waits for the user.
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
	text = strings.Join(lines, " ")
	if m := errorMessageRe.FindStringSubmatch(text); m != nil {
		var message string
		if json.Unmarshal([]byte(m[1]), &message) == nil {
			return message
		}
	}
	return text
}

func (rs *runState) watchedAgent_nolock() *wshrpc.OfficeAgent {
	run := rs.run
	if run.TurnAgentId == "" || run.Interrupted != "" || run.Question != nil {
		return nil
	}
	agent := getAgent(run, run.TurnAgentId)
	rt := rs.agents[agent.Id]
	if !rt.launched || !rt.seen || rt.pending || agent.Status != wshrpc.OfficeAgentStatus_Working {
		return nil
	}
	return agent
}

func (rs *runState) watchedBlock() string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	agent := rs.watchedAgent_nolock()
	if agent == nil {
		return ""
	}
	return agent.BlockId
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
	agent := rs.watchedAgent_nolock()
	if agent == nil || agent.BlockId != blockId || agent.Engine != wshrpc.OfficeEngine_Codex {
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
	agent := rs.watchedAgent_nolock()
	if agent == nil || agent.BlockId != blockId {
		return ""
	}
	rt := rs.agents[agent.Id]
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
	if reason == "" {
		return
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := rs.watchedAgent_nolock()
		if agent == nil || agent.BlockId != blockId {
			return nil, fmt.Errorf("the office has moved on")
		}
		if !stalled {
			reason = failureReason(agent, reason)
		}
		rs.agents[agent.Id].relaunch = stalled
		rs.agentFailed(run, agent.Id, reason)
		return nil, nil
	})
}

func (rs *runState) resetWatch(agentId string) {
	rt := rs.agents[agentId]
	rt.quietChecks = 0
	rt.noTaskChecks = 0
	rt.gotTask = false
}

func failureReason(agent *wshrpc.OfficeAgent, text string) string {
	if text = firstLine(text, 300); text != "" {
		return fmt.Sprintf("%s had to stop: %s", agent.Name, text)
	}
	return fmt.Sprintf("%s had to stop.", agent.Name)
}

// agentFailed pauses the work of the agent on turn, so that the user sees the reason and can resume.
func (rs *runState) agentFailed(run *wshrpc.OfficeRun, agentId string, reason string) {
	agent := getAgent(run, agentId)
	rs.agents[agentId].idle = true
	if run.TurnAgentId != agentId || run.Interrupted != "" {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return
	}
	rs.epoch++
	agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
	run.Interrupted = reason
	addLog(run, fromOffice, logBad, reason)
}

// agentRecovered continues the run when the agent on turn works again without Resume, because the user fixed it in
// the terminal or because it was only slow.
func (rs *runState) agentRecovered(run *wshrpc.OfficeRun, agentId string) {
	rt := rs.agents[agentId]
	if run.Interrupted == "" || run.TurnAgentId != agentId || !rt.launched {
		return
	}
	run.Interrupted = ""
	run.Stopped = ""
	rt.relaunch = false
	rt.outputStart = -1
	rs.resetWatch(agentId)
	addLog(run, fromOffice, "", fmt.Sprintf("%s is working again.", getAgent(run, agentId).Name))
}
