// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Every goal starts with the ones who always take part. Those who come when needed wait on the bench: the main agent
// suggests who the goal needs and the user decides.

func isOnCall(role string) bool {
	item := getProfile(role)
	return item != nil && item.info.OnCall
}

// pickTeam returns who is there from the start.
func pickTeam(roster []*wshrpc.OfficeAgent) ([]*wshrpc.OfficeAgent, error) {
	var rtn []*wshrpc.OfficeAgent
	for _, agent := range roster {
		if agent.Presence == wshrpc.OfficePresence_Always {
			member := *agent
			rtn = append(rtn, &member)
		}
	}
	if len(rtn) > maxTeamSize {
		return nil, fmt.Errorf("a team can have up to %d agents", maxTeamSize)
	}
	return rtn, nil
}

// makeBench returns who can still be called.
func makeBench(roster []*wshrpc.OfficeAgent, engines map[string]bool) []*wshrpc.OfficeAgent {
	var rtn []*wshrpc.OfficeAgent
	for _, agent := range roster {
		if agent.Presence != wshrpc.OfficePresence_Needed {
			continue
		}
		member := *agent
		if !engines[member.Engine] {
			if to := otherEngine(engines, "", member.Engine); to != "" {
				setEngine(&member, to)
			}
		}
		rtn = append(rtn, &member)
	}
	return rtn
}

// findMember also finds who wasn't called yet.
func findMember(run *wshrpc.OfficeRun, agentId string) *wshrpc.OfficeAgent {
	if agent := getAgent(run, agentId); agent != nil {
		return agent
	}
	for _, agent := range run.Bench {
		if agent.Id == agentId {
			return agent
		}
	}
	return nil
}

func (rs *runState) joinTeam(run *wshrpc.OfficeRun, agentId string) {
	if getAgent(run, agentId) != nil {
		return
	}
	agent := findMember(run, agentId)
	run.Bench = slices.DeleteFunc(run.Bench, func(item *wshrpc.OfficeAgent) bool { return item.Id == agentId })
	run.Team = append(run.Team, agent)
	rs.agents[agentId] = &agentRuntime{}
	addLog(run, fromOffice, logGood, fmt.Sprintf("%s joined the team.", agent.Name))
}

// canSuggest leaves out the ones who only make sense once there is a plan.
func canSuggest(run *wshrpc.OfficeRun) []*wshrpc.OfficeAgent {
	return slices.DeleteFunc(slices.Clone(run.Bench), func(agent *wshrpc.OfficeAgent) bool {
		return isOnCall(agent.Role) || agent.Role == wshrpc.OfficeRole_Manager || agent.Temporary
	})
}

// enterStart is where a goal begins, after the project's copy is ready.
func (rs *runState) enterStart(run *wshrpc.OfficeRun) effect {
	if isShort(run) {
		addLog(run, fromOffice, "", fmt.Sprintf("Short path: %s plans, does and reports this goal.", getPlanner(run).Name))
		return rs.enterPlanning(run, run.Feedback)
	}
	if run.Suggestion == nil && (len(canSuggest(run)) > 0 || canOfferShort(run)) {
		return rs.enterChoosing(run)
	}
	return rs.enterAdvising(run, wshrpc.OfficeMoment_BeforePlan, specialistsFor(run, wshrpc.OfficeMoment_BeforePlan))
}

func (rs *runState) enterChoosing(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_Choosing)
	return rs.giveTurns(run, getMain(run))
}

func (rs *runState) suggestTeam(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	reason := strings.TrimSpace(args.Reason)
	if reason == "" {
		return "", nil, fmt.Errorf("reason is required")
	}
	if err := takePath(run, args); err != nil {
		return "", nil, err
	}
	known := canSuggest(run)
	var agents []string
	for _, id := range args.Agents {
		if !slices.ContainsFunc(known, func(agent *wshrpc.OfficeAgent) bool { return agent.Id == id }) {
			return "", nil, fmt.Errorf("%q isn't one of the ids in your task", id)
		}
		if !slices.Contains(agents, id) {
			agents = append(agents, id)
		}
	}
	if len(run.Team)+len(agents) > maxTeamSize {
		return "", nil, fmt.Errorf("a team can have up to %d agents", maxTeamSize)
	}
	run.Suggestion = &wshrpc.OfficeSuggestion{Agents: agents, Reason: reason}
	addLog(run, agentId, "", reason)
	if len(agents) > 0 && !run.AutoPlan {
		rs.setStage(run, wshrpc.OfficeStage_TeamApproval)
		return "Received. The user decides about the team." + endTurnNote, nil, nil
	}
	return "Received." + endTurnNote, rs.bringTeam(run, agents), nil
}

func (rs *runState) bringTeam(run *wshrpc.OfficeRun, agents []string) effect {
	for _, agentId := range agents {
		rs.joinTeam(run, agentId)
	}
	return rs.enterStart(run)
}

// decideTeam takes the user's choice, which can only leave out some of the ones that were suggested.
func (rs *runState) decideTeam(run *wshrpc.OfficeRun, accepted bool, chosen []string, text string) effect {
	var agents []string
	if accepted {
		agents = slices.Clone(run.Suggestion.Agents)
		if chosen != nil {
			agents = slices.DeleteFunc(agents, func(id string) bool { return !slices.Contains(chosen, id) })
		}
	}
	if len(agents) > 0 {
		addLog(run, fromUser, logGood, "Team approved.")
	} else {
		addLog(run, fromUser, "", "Go on with the essential team.")
	}
	if text != "" {
		addLog(run, fromUser, "", text)
		run.Feedback = strings.TrimSpace(run.Feedback + "\n\nThe user said: " + text)
	}
	return rs.bringTeam(run, agents)
}
