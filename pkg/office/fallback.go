// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"regexp"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// When the plan of a program runs out, its agents can go on with another program that the user has. This only
// happens with the user's permission: chosen when the goal starts, or when resuming.

var officeEngines = []string{wshrpc.OfficeEngine_Claude, wshrpc.OfficeEngine_Codex, wshrpc.OfficeEngine_OpenCode}

var engineNames = map[string]string{
	wshrpc.OfficeEngine_Claude:   "Claude Code",
	wshrpc.OfficeEngine_Codex:    "Codex",
	wshrpc.OfficeEngine_OpenCode: "OpenCode",
}

var planLimitRe = regexp.MustCompile(`(?i)(usage|session|weekly|5-hour|spending) limit|(hit|reached|exceeded) your [^.]{0,40}limit|quota|insufficient[ _](credits|balance|funds)|out of (credits|extra usage)|credit balance is too low`)

func isPlanLimit(text string) bool {
	return planLimitRe.MatchString(text)
}

// switchEngine moves everyone who uses a program to another one, for this goal only. It closes the old programs and
// leaves who was working in the queue.
func (rs *runState) switchEngine(run *wshrpc.OfficeRun, from string, to string) effect {
	var stops []effect
	for _, agent := range run.Team {
		if agent.Engine != from {
			continue
		}
		forgetSession(agent)
		agent.Engine = to
		agent.Model = ""
		stops = append(stops, rs.stopAgent(run, agent.Id))
		if turn := getTurn(run, agent.Id); turn != nil && !turn.Waiting && getQuestion(run, agent.Id) == nil {
			turn.Problem = ""
			turn.Waiting = true
			rs.agents[agent.Id].again = true
		}
	}
	for _, agent := range run.Bench {
		if agent.Engine == from {
			agent.Engine, agent.Model = to, ""
		}
	}
	addLog(run, fromOffice, "", fmt.Sprintf("Whoever used %s now works with %s, until the end of this goal.", engineNames[from], engineNames[to]))
	return joinEffects(stops...)
}

func checkFallback(engine string, installed map[string]bool) error {
	if engine == "" {
		return nil
	}
	if engineNames[engine] == "" {
		return fmt.Errorf("unknown agent program %q", engine)
	}
	if !installed[engine] {
		return fmt.Errorf("%s isn't installed on this computer", engineNames[engine])
	}
	return nil
}
