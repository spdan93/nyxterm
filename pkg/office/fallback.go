// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// When a program can't do the work, because of the connection, the login, the plan or anything else, its agent goes on
// with an equivalent model in another program. The user can choose to be asked instead when the goal starts.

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

// Everyone with the same account is affected. Other failures may be about one model or one request.
var accountRe = regexp.MustCompile(`(?i)/login|log ?in again|(?:not|isn't) logged in|sign in|signed out|unauthorized|\b401\b|authentication|api key|billing|payment|subscription`)

// The user has to look at these: stopping was on purpose, or the company of the model refused the request.
var notForAnotherRe = regexp.MustCompile(`(?i)conversation interrupted|usage polic|safety|content policy|violat`)

// A program that asks for a login prints this before it reports anything. Compared without spaces, because the
// programs often move the cursor instead of writing them.
var loginScreenRe = regexp.MustCompile(`(?i)signinwithchatgpt|selectloginmethod|let'sgetstarted`)

func showsLogin(output string) bool {
	return loginScreenRe.MatchString(strings.Join(strings.Fields(escapeRe.ReplaceAllString(output, " ")), ""))
}

// otherEngine never goes to OpenCode by itself, because the office can't know what its models cost.
func otherEngine(engines map[string]bool, preferred string, from string) string {
	for _, engine := range []string{preferred, wshrpc.OfficeEngine_Claude, wshrpc.OfficeEngine_Codex} {
		// goals of older versions don't say what was installed
		if engineNames[engine] != "" && engine != from && (engines == nil || engines[engine]) {
			return engine
		}
	}
	return ""
}

// pickFallback returns the program for an agent whose own one failed, or an empty string to stop and ask the user.
func pickFallback(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	if run.Fallback == wshrpc.OfficeFallback_Ask || agent.FellBack {
		return ""
	}
	return otherEngine(run.Engines, run.Fallback, agent.Engine)
}

func setEngine(agent *wshrpc.OfficeAgent, to string) {
	choice := equivalentModel(wshrpc.OfficeModelChoice{Model: agent.Model, Effort: agent.Effort}, to)
	if agent.SwitchedFrom == "" {
		agent.SwitchedFrom = agent.Engine
	}
	agent.Engine, agent.Model, agent.Effort = to, choice.Model, choice.Effort
}

func isSameCompany(run *wshrpc.OfficeRun) bool {
	reviewer, lead := getAgentByRole(run, wshrpc.OfficeRole_Reviewer), getTechLead(run)
	return reviewer != nil && lead != nil && reviewer.Engine == lead.Engine
}

// logSameCompany says when a change of program took away what a review by another company gives.
func logSameCompany(run *wshrpc.OfficeRun, before bool) {
	reviewer, lead := getAgentByRole(run, wshrpc.OfficeRole_Reviewer), getTechLead(run)
	if before || !isSameCompany(run) || (reviewer.SwitchedFrom == "" && lead.SwitchedFrom == "") {
		return
	}
	addLog(run, fromOffice, "", fmt.Sprintf("%s and %s now use the same program, so the review is less independent in this goal.", lead.Name, reviewer.Name))
}

// programFailed goes on with another program when it can, and otherwise leaves the agent for the user.
func (rs *runState) programFailed(run *wshrpc.OfficeRun, agentId string, reason string) effect {
	agent := getAgent(run, agentId)
	turn := getTurn(run, agentId)
	to := pickFallback(run, agent)
	if to == "" || turn == nil || turn.Problem != "" || run.Interrupted != "" || notForAnotherRe.MatchString(reason) {
		return rs.agentFailed(run, agentId, reason)
	}
	addLog(run, fromOffice, logBad, reason)
	from, wasSame := agent.Engine, isSameCompany(run)
	var stops effect
	if isPlanLimit(reason) || accountRe.MatchString(reason) {
		stops = rs.switchEngine(run, from, to)
		addLog(run, fromOffice, "", fmt.Sprintf("Whoever used %s now works with %s, until the end of this goal.", engineNames[from], engineNames[to]))
	} else {
		stops = rs.switchAgent(run, agent, to)
		addLog(run, fromOffice, "", fmt.Sprintf("%s now works with %s instead of %s, until the end of this goal.", agent.Name, engineNames[to], engineNames[from]))
	}
	agent.FellBack = true
	logSameCompany(run, wasSame)
	return joinEffects(stops, rs.startWaiting(run))
}

// switchAgent closes the old program and leaves the agent in the queue if it was working.
func (rs *runState) switchAgent(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, to string) effect {
	forgetSession(agent)
	setEngine(agent, to)
	stop := rs.stopAgent(run, agent.Id)
	if turn := getTurn(run, agent.Id); turn != nil && !turn.Waiting && getQuestion(run, agent.Id) == nil {
		turn.Problem = ""
		turn.Waiting = true
		rs.agents[agent.Id].again = true
	}
	return stop
}

// switchEngine moves everyone who uses a program to another one, for this goal only.
func (rs *runState) switchEngine(run *wshrpc.OfficeRun, from string, to string) effect {
	var stops []effect
	for _, agent := range run.Team {
		if agent.Engine == from {
			agent.FellBack = true
			stops = append(stops, rs.switchAgent(run, agent, to))
		}
	}
	for _, agent := range run.Bench {
		if agent.Engine == from {
			setEngine(agent, to)
		}
	}
	return joinEffects(stops...)
}

// canUseModel is false for an empty name, which would be the program's own default. Only OpenCode may use that.
func canUseModel(engine string, model string) bool {
	return strings.TrimSpace(model) != "" || engine == wshrpc.OfficeEngine_OpenCode
}

func checkFallback(fallback string, installed map[string]bool) error {
	if fallback == wshrpc.OfficeFallback_Auto || fallback == wshrpc.OfficeFallback_Ask {
		return nil
	}
	return checkEngine(fallback, installed)
}

func checkEngine(engine string, installed map[string]bool) error {
	if engineNames[engine] == "" {
		return fmt.Errorf("unknown agent program %q", engine)
	}
	if !installed[engine] {
		return fmt.Errorf("%s isn't installed on this computer", engineNames[engine])
	}
	return nil
}
