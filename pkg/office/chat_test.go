// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func lastLog(run *wshrpc.OfficeRun) *wshrpc.OfficeLogEntry {
	return run.Log[len(run.Log)-1]
}

func TestTheLeaderAnswersAfterTheDelivery(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Done)
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Como eu testo?")
	if turn := getTurn(rs.run, "planner"); turn == nil || turn.Task != wshrpc.OfficeTask_Chat || turn.Waiting {
		t.Fatalf("turn=%+v", turn)
	}
	brief := makeBrief(rs.run, getAgent(rs.run, "planner"))
	if !strings.Contains(brief, "Como eu testo?") || !strings.Contains(brief, "is a commit on branch") {
		t.Fatal(brief)
	}
	if err := callTool(rs, "planner", Tool_SubmitPlan, toolArgs{Summary: "x", Tasks: []string{"a"}, Criteria: []string{"b"}}); err == nil {
		t.Fatal("the chat changed the plan")
	}
	if err := callTool(rs, "planner", Tool_ReplyUser, toolArgs{Text: "Rode npm test", NeedsWork: true}); err != nil {
		t.Fatal(err)
	}
	if entry := lastLog(rs.run); entry.From != "planner" || entry.Request != "Como eu testo?" {
		t.Fatalf("entry=%+v", entry)
	}
	if rs.run.Stage != wshrpc.OfficeStage_Done || len(rs.run.Turns) != 0 || len(rs.run.Messages) != 0 {
		t.Fatalf("stage=%s turns=%d", rs.run.Stage, len(rs.run.Turns))
	}
	if err := callTool(rs, "planner", Tool_ReplyUser, toolArgs{Text: "again"}); err == nil {
		t.Fatal("answered twice")
	}
}

func TestChatDoesNotWaitForAFreePlace(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	rs.run.MaxActive = 1
	setTurn(rs, "builder")
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Quanto falta?")
	if workingIds(rs.run) != "builder planner" {
		t.Fatalf("working=%s", workingIds(rs.run))
	}
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")
	if len(rs.run.Messages) != 0 || getTurn(rs.run, "planner") != nil || getTurn(rs.run, "builder") == nil {
		t.Fatal("stopping should end the chat and keep the work")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "O que parou?")
	if turn := getTurn(rs.run, "planner"); turn == nil || turn.Waiting || rs.run.Interrupted == "" {
		t.Fatal("no answer while the work is stopped")
	}
	if err := callTool(rs, "planner", Tool_ReplyUser, toolArgs{Text: "Você parou tudo."}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Interrupted == "" || getTurn(rs.run, "builder") == nil {
		t.Fatal("answering started the work again")
	}
}

func TestAWorkingLeaderAnswersBeforeReporting(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, "planner")
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Use inglês no README")
	if len(rs.run.Turns) != 1 {
		t.Fatalf("turns=%d", len(rs.run.Turns))
	}
	plan := toolArgs{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b"}}
	callTool(rs, "planner", Tool_SubmitPlan, plan)
	expectStage(t, rs, wshrpc.OfficeStage_Planning)
	if err := callTool(rs, "planner", Tool_ReplyUser, toolArgs{Text: "Certo"}); err != nil {
		t.Fatal(err)
	}
	if err := callTool(rs, "planner", Tool_SubmitPlan, plan); err != nil {
		t.Fatal(err)
	}
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
}

func TestApprovingDuringAnAnswerKeepsIt(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_PlanApproval)
	rs.run.Plan = &wshrpc.OfficePlan{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b"}}
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Por quê?")
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	if workingIds(rs.run) != "planner builder" {
		t.Fatalf("working=%s", workingIds(rs.run))
	}
}

func TestAMessageAnswersTheQuestionOfTheLeader(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, "planner")
	if err := callTool(rs, "planner", Tool_AskUser, toolArgs{Question: "Which one?"}); err != nil {
		t.Fatal(err)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "A primeira")
	if len(rs.run.Questions) != 0 || len(rs.run.Messages) != 0 || !strings.Contains(rs.run.Feedback, "A primeira") {
		t.Fatalf("questions=%d messages=%d", len(rs.run.Questions), len(rs.run.Messages))
	}
}

func TestTheEndOfAnOldTerminalIsIgnored(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Done)
	rs.run.Fallback = wshrpc.OfficeFallback_Ask
	mustAct(t, rs, wshrpc.OfficeAction_Chat, "Como eu testo?")
	rs.agentGone("planner", "old", false)
	if getTurn(rs.run, "planner") == nil {
		t.Fatal("closing the old terminal ended the answer")
	}
	rs.agents["planner"].blockId = "new"
	rs.agentGone("planner", "new", false)
	if getTurn(rs.run, "planner") != nil || len(rs.run.Messages) != 0 {
		t.Fatal("losing the terminal wasn't noticed")
	}
}
