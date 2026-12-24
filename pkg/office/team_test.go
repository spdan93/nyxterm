// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"slices"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func makeSuggestRun(t *testing.T) *runState {
	t.Helper()
	rs := makeTeamRun(t)
	rs.run.SuggestTeam = true
	rs.run.Bench = makeBench(defaultRoster(), map[string]bool{"claude": true}, true)
	rs.enterStart(rs.run)
	expectStage(t, rs, wshrpc.OfficeStage_Choosing)
	return rs
}

func teamIds(run *wshrpc.OfficeRun) string {
	var rtn []string
	for _, agent := range run.Team {
		rtn = append(rtn, agent.Id)
	}
	return strings.Join(rtn, " ")
}

func TestTheMainAgentSuggestsTheTeam(t *testing.T) {
	rs := makeSuggestRun(t)
	brief := makeBrief(rs.run, getMain(rs.run))
	if !strings.Contains(brief, "designer: Nina") || strings.Contains(brief, "thirddev") {
		t.Fatal(brief)
	}
	for _, bad := range []toolArgs{{Agents: []string{"designer"}}, {Agents: []string{"developer"}, Reason: "x"}, {Agents: []string{"nobody"}, Reason: "x"}} {
		if err := callTool(rs, "planner", Tool_SuggestTeam, bad); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	if err := callTool(rs, "planner", Tool_SuggestTeam, toolArgs{Agents: []string{"designer", "cto"}, Reason: "Tem tela"}); err != nil {
		t.Fatal(err)
	}
	expectStage(t, rs, wshrpc.OfficeStage_TeamApproval)
	rs.lock.Lock()
	_, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Approve, Agents: []string{"designer", "coo"}})
	rs.lock.Unlock()
	if err != nil || teamIds(rs.run) != "planner builder reviewer designer" {
		t.Fatalf("err=%v team=%s", err, teamIds(rs.run))
	}
	expectTurns(t, playGoal(t, rs, nil), "designer planner")
}

func TestASmallGoalNeedsNobodyElse(t *testing.T) {
	rs := makeSuggestRun(t)
	expectTurns(t, playGoal(t, rs, nil), "planner planner")
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)

	rs = makeSuggestRun(t)
	if err := callTool(rs, "planner", Tool_SuggestTeam, toolArgs{Agents: []string{"cto"}, Reason: "Risco"}); err != nil {
		t.Fatal(err)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Reject, "")
	if teamIds(rs.run) != "planner builder reviewer" || rs.run.Stage != wshrpc.OfficeStage_Planning {
		t.Fatalf("stage=%s team=%s", rs.run.Stage, teamIds(rs.run))
	}

	rs = makeSuggestRun(t)
	rs.run.Autonomous = true
	if err := callTool(rs, "planner", Tool_SuggestTeam, toolArgs{Agents: []string{"cto"}, Reason: "Risco"}); err != nil {
		t.Fatal(err)
	}
	if teamIds(rs.run) != "planner builder reviewer cto" || rs.run.Stage != wshrpc.OfficeStage_Planning {
		t.Fatalf("stage=%s team=%s", rs.run.Stage, teamIds(rs.run))
	}
}

func TestOnlyTheMainAgentSpeaksWithTheUser(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Manager)
	rs.run.MaxActive = 2
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Quanto falta?")
	if turn := getTurn(rs.run, "planner"); turn == nil || turn.Task != wshrpc.OfficeTask_Chat || getTurn(rs.run, "manager") != nil {
		t.Fatal("the wrong agent answers")
	}
	if err := callTool(rs, "planner", Tool_ReplyUser, toolArgs{Text: "Pouco"}); err != nil {
		t.Fatal(err)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	playGoal(t, rs, nil)
	for _, entry := range rs.run.Log {
		if agent := getAgent(rs.run, entry.From); agent != nil && entry.Internal != (agent.Id != "planner") {
			t.Fatalf("%s: internal=%v", entry.From, entry.Internal)
		}
	}
}

func TestTheCoordinatorCanReachTheMainAgent(t *testing.T) {
	rs := makePartsRun(t, nil, wshrpc.OfficeRole_Manager)
	playTurn(rs, "manager", nil)
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	if err := callTool(rs, "builder", Tool_SendNote, toolArgs{To: "planner", Text: "Old format?"}); err != nil {
		t.Fatal(err)
	}
	if getTurn(rs.run, "manager") == nil || getTurn(rs.run, "planner") != nil {
		t.Fatal("a doubt of the team goes to the coordinator first")
	}
	if err := callTool(rs, "manager", Tool_SendNote, toolArgs{To: "planner", Text: "Old format?"}); err != nil {
		t.Fatal(err)
	}
	if getTurn(rs.run, "planner") == nil {
		t.Fatal("the main agent wasn't called")
	}
}

func TestTheReportClosesTheGoal(t *testing.T) {
	rs := makeTeamRun(t)
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	playGoal(t, rs, nil)
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if rs.run.Report == nil || !keepsOpen(rs.run, getMain(rs.run)) {
		t.Fatal("there is no report, or nobody to ask about it")
	}
	getMain(rs.run).SessionId = "0b9c1f0e-0000-4000-8000-000000000000"
	rs.run.Stage = wshrpc.OfficeStage_Done
	rs.resetAgent("planner")
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "E o tema escuro?")
	if getMain(rs.run).SessionId == "" || !strings.Contains(makeBrief(rs.run, getMain(rs.run)), "a tela nova") {
		t.Fatal("the answer doesn't continue from the report")
	}
	rs.run.Stage = wshrpc.OfficeStage_Delivery
	rs.enterBuilding(rs.run, "again")
	if rs.run.Report != nil {
		t.Fatal("the old report stayed")
	}
}

func TestAFailedReportDoesNotHoldTheWork(t *testing.T) {
	rs := makeTeamRun(t)
	rs.run.Fallback = wshrpc.OfficeFallback_Ask
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	rs.enterReporting(rs.run)
	rs.agents["planner"].launched = true
	rs.handleHook(rs.run, "planner", Hook_Failed, "no more credits")
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if rs.run.Interrupted != "" || rs.run.Report != nil {
		t.Fatalf("interrupted=%q", rs.run.Interrupted)
	}
}

func TestBenchFollowsTheUser(t *testing.T) {
	roster := defaultRoster()
	for _, agent := range roster {
		switch agent.Role {
		case wshrpc.OfficeRole_Builder:
			agent.Model = "opus"
		case wshrpc.OfficeRole_Developer:
			agent.Engine, agent.Model = "codex", codexSmallModel
		case wshrpc.OfficeRole_ThirdDev:
			agent.Out = true
		}
	}
	bench := makeBench(roster, map[string]bool{"claude": true}, false)
	if len(bench) != 1 || bench[0].Id != "developer" || bench[0].Engine != "claude" || bench[0].Model != claudeSmallModel {
		t.Fatalf("%+v", bench)
	}
}

func TestTheManagerOnlyComesForManyParts(t *testing.T) {
	two := []partArgs{{Agent: "developer", Tasks: []int{2}}, {Agent: "designer", Tasks: []int{3}}}
	plan := toolArgs{Summary: "plan", Tasks: []string{"api", "store", "screen", "docs"}, Criteria: []string{"c"}, Parts: two, PartsReason: "Separate files", CallManager: true}
	makeRun := func(maxActive int) *runState {
		rs := makeSuggestRun(t)
		rs.run.MaxActive = maxActive
		if strings.Contains(makeBrief(rs.run, getMain(rs.run)), "manager: Lia") {
			t.Fatal("the manager was offered before the plan")
		}
		if err := callTool(rs, "planner", Tool_SuggestTeam, toolArgs{Reason: "x"}); err != nil {
			t.Fatal(err)
		}
		return rs
	}
	rs := makeRun(4)
	if !strings.Contains(makeBrief(rs.run, getMain(rs.run)), "callmanager") {
		t.Fatal(makeBrief(rs.run, getMain(rs.run)))
	}
	small := plan
	small.Parts = two[:1]
	if err := callTool(rs, "planner", Tool_SubmitPlan, small); err == nil {
		t.Fatal("two people don't need a manager")
	}
	if err := callTool(rs, "planner", Tool_SubmitPlan, plan); err != nil {
		t.Fatal(err)
	}
	if getAgent(rs.run, "manager") != nil {
		t.Fatal("the manager came before the user approved the plan")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	if getTurn(rs.run, "manager") == nil || !strings.Contains(makeBrief(rs.run, getAgent(rs.run, "manager")), "developer: 2") {
		t.Fatalf("team=%s stage=%s", teamIds(rs.run), rs.run.Stage)
	}
	playTurn(rs, "manager", nil)
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	if getPart(rs.run, "designer") == nil || !isCoordinator(rs.run, "manager") {
		t.Fatal("the split of the plan was lost")
	}

	rs = makeRun(2)
	if strings.Contains(makeBrief(rs.run, getMain(rs.run)), "callmanager") {
		t.Fatal("three can't work at once here")
	}
}

func TestABlockedAgentIsntSuggested(t *testing.T) {
	roster := defaultRoster()
	for _, agent := range roster {
		agent.Blocked = agent.Id == "designer" || agent.Id == "thirddev"
		agent.Out = agent.Id == "developer"
	}
	for _, agent := range makeBench(roster, map[string]bool{"claude": true}, true) {
		if agent.Blocked {
			t.Fatalf("%s can still be called", agent.Name)
		}
	}
	// what was picked by hand doesn't count when the main agent suggests, and the other way around
	engines := map[string]bool{"claude": true}
	if !slices.ContainsFunc(makeBench(roster, engines, true), func(agent *wshrpc.OfficeAgent) bool { return agent.Id == "developer" }) {
		t.Fatal("the second developer can't be called")
	}
	if bench := makeBench(roster, engines, false); len(bench) != 1 || bench[0].Id != "thirddev" {
		t.Fatalf("%d on the bench", len(bench))
	}
}
