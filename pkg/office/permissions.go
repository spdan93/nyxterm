// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// When a program asks if it may use a tool, the question is in its terminal and in the office at the same time. The
// first answer counts.

const (
	maxPermissionInput = 20000
	maxBlockedInput    = 600
	maxAllowedTools    = 50

	Permission_Wait     = "wait"
	Permission_Allow    = "allow"
	Permission_AllowAll = "allowall" // until the goal ends
	Permission_Deny     = "deny"

	// the program stopped waiting, because the user answered in its terminal
	maxPollGap = 15 * time.Second

	codexAskMark = "\x1b]9;Approval requested"
	keyEsc       = "\x1b"
)

type permissionAsk struct {
	Tool  string `json:"tool"`
	Input string `json:"input"`
	Text  string `json:"text,omitempty"`
	Cut   bool   `json:"cut,omitempty"`
}

func readPermissionAsk(run *wshrpc.OfficeRun, text string) permissionAsk {
	var ask permissionAsk
	json.Unmarshal([]byte(text), &ask)
	runes := []rune(hideValues(ask.Input, envSecrets(run.Dir)))
	if len(runes) > maxPermissionInput {
		runes, ask.Cut = runes[:maxPermissionInput], true
	}
	ask.Input = string(runes)
	return ask
}

// isServerTool is about what comes from an MCP server. The name says enough for the user to allow all of its uses.
func isServerTool(tool string) bool {
	return strings.HasPrefix(tool, "mcp__")
}

// askPermission returns the id of the question, or an answer right away.
func (rs *runState) askPermission(run *wshrpc.OfficeRun, agentId string, text string) (string, effect) {
	ask := readPermissionAsk(run, text)
	if slices.Contains(run.AllowedTools, ask.Tool) {
		return Permission_Allow, nil
	}
	question := &wshrpc.OfficeQuestion{AgentId: agentId, Kind: wshrpc.OfficeAsk_Permission, Tool: ask.Tool, Input: ask.Input, Text: ask.Text, Cut: ask.Cut}
	eff := rs.askUser(run, question)
	return question.Id, eff
}

func (rs *runState) getPermission(run *wshrpc.OfficeRun, agentId string, questionId string) string {
	rt := rs.agents[agentId]
	if answer := rt.permissions[questionId]; answer != "" {
		delete(rt.permissions, questionId)
		return answer
	}
	if questionId == "" || findQuestion(run, questionId, "") == nil {
		return ""
	}
	if rt.polls == nil {
		rt.polls = make(map[string]int64)
	}
	rt.polls[questionId] = time.Now().UnixMilli()
	return Permission_Wait
}

func (rs *runState) isLeft(question *wshrpc.OfficeQuestion, now int64) bool {
	poll := rs.agents[question.AgentId].polls[question.Id]
	return question.Kind == wshrpc.OfficeAsk_Permission && poll != 0 && now-poll > maxPollGap.Milliseconds()
}

func (rs *runState) dropLeftAsks() {
	now := time.Now().UnixMilli()
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		count := len(run.Questions)
		for _, question := range slices.Clone(run.Questions) {
			if !rs.isLeft(question, now) {
				continue
			}
			dropQuestion(run, question)
			if agent := getAgent(run, question.AgentId); getQuestion(run, agent.Id) == nil && agent.Status == wshrpc.OfficeAgentStatus_NeedsYou {
				agent.Status = wshrpc.OfficeAgentStatus_Working
			}
		}
		if len(run.Questions) == count {
			return nil, errNothingNew
		}
		return nil, nil
	})
}

// toolUsed takes the question away that the user answered in the terminal.
func (rs *runState) toolUsed(run *wshrpc.OfficeRun, agentId string, text string) {
	ask := readPermissionAsk(run, text)
	for _, question := range run.Questions {
		if question.AgentId == agentId && question.Kind == wshrpc.OfficeAsk_Permission && (question.Tool == "" || (question.Tool == ask.Tool && question.Input == ask.Input)) {
			dropQuestion(run, question)
			return
		}
	}
}

func hasPermissionQuestion(run *wshrpc.OfficeRun, agentId string) bool {
	return slices.ContainsFunc(run.Questions, func(question *wshrpc.OfficeQuestion) bool {
		return question.AgentId == agentId && question.Kind == wshrpc.OfficeAsk_Permission
	})
}

func (rs *runState) answerPermission(run *wshrpc.OfficeRun, question *wshrpc.OfficeQuestion, action string, remember bool) (effect, error) {
	if question.Tool == "" {
		return nil, fmt.Errorf("this one can only be answered in the terminal")
	}
	if question.Cut && action == wshrpc.OfficeAction_Allow {
		return nil, fmt.Errorf("this is too long to show here, so look at all of it in the terminal before you allow it")
	}
	agent, rt := getAgent(run, question.AgentId), rs.agents[question.AgentId]
	answer := Permission_Deny
	if action == wshrpc.OfficeAction_Allow {
		answer = Permission_Allow
		if remember && isServerTool(question.Tool) {
			answer = Permission_AllowAll
			run.AllowedTools = append(run.AllowedTools[max(len(run.AllowedTools)-maxAllowedTools+1, 0):], question.Tool)
		}
		addLog(run, fromUser, logGood, fmt.Sprintf("Allowed: %s", question.Tool))
	} else {
		addLog(run, fromUser, logBad, fmt.Sprintf("Not allowed: %s", question.Tool))
		addBlock(run, agent.Id, wshrpc.OfficeBlock_Permission, programEvent{tool: question.Tool, text: firstLine(question.Input, maxBlockedInput)})
	}
	dropQuestion(run, question)
	if getQuestion(run, agent.Id) == nil {
		agent.Status = wshrpc.OfficeAgentStatus_Working
	}
	if agent.Engine == wshrpc.OfficeEngine_Codex {
		return pickCodexAnswer(rt.blockId, answer), nil
	}
	if rt.permissions == nil {
		rt.permissions = make(map[string]string)
	}
	rt.permissions[question.Id] = answer
	return nil, nil
}

// pickCodexAnswer answers the menu that Codex shows in its terminal. The options in the middle change with the kind of
// question, so it only uses the first one and Esc. The office itself remembers what the user allowed for the goal.
func pickCodexAnswer(blockId string, answer string) effect {
	keys := "\r"
	if answer == Permission_Deny {
		keys = keyEsc
	}
	return func(epoch int) { typeKeys(blockId, keys) }
}

func (rs *runState) codexBlocks() map[string]string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	rtn := make(map[string]string)
	for _, agent := range rs.run.Team {
		if rt := rs.agents[agent.Id]; agent.Engine == wshrpc.OfficeEngine_Codex && rt.launched && rt.blockId != "" && getTurn(rs.run, agent.Id) != nil {
			rtn[agent.Id] = rt.blockId
		}
	}
	return rtn
}

// getOpenCall is the tool that Codex wants to use and that has no result yet.
func (rs *runState) getOpenCall(agentId string) (string, string) {
	_, agent, _ := rs.getAgentInfo(agentId)
	rs.meterLock.Lock()
	defer rs.meterLock.Unlock()
	reader := rs.readers[agent.Transcript]
	if reader == nil || reader.lastCallId == "" {
		return "", ""
	}
	name, input, _ := strings.Cut(reader.lastCall, " ")
	return name, input
}

// checkCodexAsks finds the questions of Codex, which only tells the terminal about them.
func (rs *runState) checkCodexAsks() {
	for agentId, blockId := range rs.codexBlocks() {
		start := rs.getAskStart(agentId)
		output := readOutput(blockId, start)
		idx := strings.LastIndex(output, codexAskMark)
		tool, input := rs.getOpenCall(agentId)
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			rt := rs.agents[agentId]
			if !rt.launched || rt.blockId != blockId || rt.askStart != start {
				return nil, errNothingNew
			}
			if idx < 0 && tool == "" && hasPermissionQuestion(run, agentId) {
				dropPermissions(run, agentId)
				getAgent(run, agentId).Status = wshrpc.OfficeAgentStatus_Working
				return nil, nil
			}
			if idx < 0 || tool == "" || hasPermissionQuestion(run, agentId) {
				return nil, errNothingNew
			}
			rt.askStart = start + int64(idx+len(codexAskMark))
			answer, eff := rs.askPermission(run, agentId, jsonStr(permissionAsk{Tool: tool, Input: input}))
			if answer == Permission_Allow {
				return pickCodexAnswer(blockId, answer), nil
			}
			return eff, nil
		})
	}
}

func (rs *runState) getAskStart(agentId string) int64 {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return rs.agents[agentId].askStart
}
