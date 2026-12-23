// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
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
		for _, rs := range mgr.allRuns() {
			if blockId := rs.watchedBlock(); blockId != "" {
				rs.checkStalled(blockId, getLastOutputTs(blockId))
			}
		}
	}
}

func getLastOutputTs(blockId string) int64 {
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	file, err := filestore.WFS.Stat(ctx, blockId, wavebase.BlockFile_Term)
	if err != nil {
		return 0
	}
	return file.ModTs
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

func (rs *runState) checkStalled(blockId string, outputTs int64) {
	reason := rs.countChecks(blockId, outputTs)
	if reason == "" {
		return
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := rs.watchedAgent_nolock()
		if agent == nil || agent.BlockId != blockId {
			return nil, fmt.Errorf("the office has moved on")
		}
		rs.agents[agent.Id].relaunch = true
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
	rt.relaunch = false
	rs.resetWatch(agentId)
	addLog(run, fromOffice, "", fmt.Sprintf("%s is working again.", getAgent(run, agentId).Name))
}
