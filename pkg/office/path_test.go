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

func chooseShort(t *testing.T) *runState {
	t.Helper()
	rs := makeSuggestRun(t)
	mustCall(t, rs, "planner", Tool_SuggestTeam, toolArgs{Reason: "É um pedido pequeno", Path: wshrpc.OfficePath_Short})
	expectStage(t, rs, wshrpc.OfficeStage_Planning)
	return rs
}

func TestTheMainAgentChoosesThePath(t *testing.T) {
	rs := makeSuggestRun(t)
	if brief := makeBrief(rs.run, getMain(rs.run)); !strings.Contains(brief, `"short": Beto plans it`) || !strings.Contains(brief, "Duda reviews it") {
		t.Fatal(brief)
	}
	if err := callTool(rs, "planner", Tool_SuggestTeam, toolArgs{Agents: []string{"designer"}, Reason: "x", Path: wshrpc.OfficePath_Short}); err == nil {
		t.Fatal("somebody else joined the short path")
	}
	mustCall(t, rs, "planner", Tool_SuggestTeam, toolArgs{Reason: "x"})
	if rs.run.Path != wshrpc.OfficePath_Full || onTurn(rs.run) != "planner" {
		t.Fatalf("path=%q turn=%s", rs.run.Path, onTurn(rs.run))
	}
}

func TestTheShortPathSkipsTheSpecialists(t *testing.T) {
	rs := chooseShort(t)
	builder := getAgent(rs.run, "builder")
	if onTurn(rs.run) != "builder" || canEdit(rs.run, builder) || !slices.Contains(makeMcpArgs(rs.run, builder), "--plan") {
		t.Fatalf("turn=%s args=%v", onTurn(rs.run), makeMcpArgs(rs.run, builder))
	}
	brief := makeBrief(rs.run, builder)
	if !strings.Contains(brief, "# How to plan") || !strings.Contains(brief, "submit_plan") || strings.Contains(brief, "Who is called after the plan") {
		t.Fatal(brief)
	}
	if err := callTool(rs, "planner", Tool_SubmitPlan, toolArgs{Summary: "x", Tasks: []string{"a"}, Criteria: []string{"b"}}); err == nil {
		t.Fatal("the main agent planned too")
	}
	expectTurns(t, playGoal(t, rs, nil), "builder")
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
	if lastLog(rs.run).Internal {
		t.Fatal("the user doesn't see the plan in the chat")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	if !canEdit(rs.run, builder) {
		t.Fatal("the builder can't build")
	}
	expectTurns(t, playGoal(t, rs, nil), "builder reviewer builder")
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if rs.run.Report == nil || lastLog(rs.run).Internal {
		t.Fatal("the user doesn't see the report in the chat")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Como eu testo?")
	if turn := getTurn(rs.run, "planner"); turn == nil {
		t.Fatal("the main agent should answer the user")
	}
}

func TestTheUserChangesThePathWithThePlan(t *testing.T) {
	rs := chooseShort(t)
	expectTurns(t, playGoal(t, rs, nil), "builder")
	mustAct(t, rs, wshrpc.OfficeAction_Path, "")
	expectStage(t, rs, wshrpc.OfficeStage_Choosing)
	if brief := makeBrief(rs.run, getMain(rs.run)); strings.Contains(brief, "choose the path") || !strings.Contains(brief, "Beto wrote the plan so far") {
		t.Fatal(brief)
	}
	mustCall(t, rs, "planner", Tool_SuggestTeam, toolArgs{Agents: []string{"designer"}, Reason: "Tem tela"})
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectTurns(t, playGoal(t, rs, nil), "designer planner")
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)

	mustAct(t, rs, wshrpc.OfficeAction_Path, "")
	rs.closing.Wait()
	if !isShort(rs.run) {
		t.Fatal("still the whole team")
	}
	expectTurns(t, playGoal(t, rs, nil), "builder reviewer builder")
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
}

func TestAStuckShortPathReachesTheMainAgent(t *testing.T) {
	rs := chooseShort(t)
	expectTurns(t, playGoal(t, rs, nil), "builder")
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	rs.run.Attempt = maxAttempts - 1
	rs.enterCorrection(rs.run, wshrpc.OfficeRework_Tests, "The tests still fail", "sum is wrong")
	if onTurn(rs.run) != "planner" || rs.run.Moment != wshrpc.OfficeMoment_Direction {
		t.Fatalf("turn=%s moment=%s", onTurn(rs.run), rs.run.Moment)
	}
}

func TestWhenThereIsNoShortPath(t *testing.T) {
	alone := makeOwnRun(t, "", makeOwnAgent("a", "Ana", wshrpc.OfficeDuty_Make))
	if canShorten(alone.run) {
		t.Fatal("one agent has only one path")
	}
	if _, err := alone.switchPath(alone.run); err == nil {
		t.Fatal("switched to a path that doesn't exist")
	}
	always := makeTeamRun(t, "architect")
	if canOfferShort(always.run) || !canShorten(always.run) {
		t.Fatal("the user wants the architect in every goal, and only the user can leave that out")
	}
	if checkPath("fast") == nil {
		t.Fatal("accepted an unknown path")
	}
}
