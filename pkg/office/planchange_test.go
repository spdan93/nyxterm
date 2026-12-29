// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func makeChangeRun(t *testing.T) *runState {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	rs.run.Plan = &wshrpc.OfficePlan{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b"}}
	setTurn(rs, wshrpc.OfficeRole_Builder)
	return rs
}

var testChange = toolArgs{Change: "Usa SQLite no lugar de Postgres", Reason: "Não há Postgres aqui"}

func TestTheUserDecidesAboutAChangeOfThePlan(t *testing.T) {
	for _, accepted := range []bool{true, false} {
		rs := makeChangeRun(t)
		// what lets commands run has nothing to do with the plan
		rs.run.Autonomous, rs.run.AutoPlan = true, true
		if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_ChangePlan, testChange); err != nil {
			t.Fatal(err)
		}
		if kind, _ := getNeed(rs.run); kind != notify_Change || len(rs.run.PlanChanges) != 0 {
			t.Fatalf("need=%q changes=%d", kind, len(rs.run.PlanChanges))
		}
		if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_SubmitWork, toolArgs{Summary: "done"}); err == nil {
			t.Fatal("the work goes on without the answer")
		}
		action := wshrpc.OfficeAction_Deny
		if accepted {
			action = wshrpc.OfficeAction_Allow
		}
		data := wshrpc.CommandOfficeActionData{Action: action, AgentId: wshrpc.OfficeRole_Builder, Text: "Só desta vez"}
		if _, err := rs.userAction(rs.run, data); err != nil {
			t.Fatal(err)
		}
		if len(rs.run.Questions) != 0 || (len(rs.run.PlanChanges) == 1) != accepted || (accepted && !rs.run.PlanChanges[0].ByUser) {
			t.Fatalf("accepted=%v %+v", accepted, rs.run.PlanChanges)
		}
		brief := makeBrief(rs.run, getAgent(rs.run, wshrpc.OfficeRole_Builder))
		if !strings.Contains(brief, "Só desta vez") || strings.Contains(brief, "Accepted changes") != accepted {
			t.Fatal(brief)
		}
		if _, err := rs.userAction(rs.run, data); err == nil {
			t.Fatal("it can be answered twice")
		}
	}
}

func TestTheTeamChangesThePlanWhenTheUserLetsIt(t *testing.T) {
	rs := makeChangeRun(t)
	rs.run.AutoChange = true
	if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_ChangePlan, testChange); err != nil {
		t.Fatal(err)
	}
	if len(rs.run.Questions) != 0 || len(rs.run.PlanChanges) != 1 || rs.run.PlanChanges[0].ByUser {
		t.Fatalf("%+v %+v", rs.run.Questions, rs.run.PlanChanges)
	}
	if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_ChangePlan, toolArgs{Change: "x"}); err == nil {
		t.Fatal("a change without a reason")
	}
}

func TestThePlanOnlyChangesDuringTheWork(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, wshrpc.OfficeRole_Planner)
	if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_ChangePlan, testChange); err == nil {
		t.Fatal("there is no approved plan yet")
	}
}

func TestTheReviewerKnowsWhatTheUserAskedLater(t *testing.T) {
	rs := makeChangeRun(t)
	addLog(rs.run, fromUser, "", "before")
	addLog(rs.run, fromUser, logGood, planApprovedText)
	addLog(rs.run, fromUser, "", "Agora em azul")
	rs.run.Stage = wshrpc.OfficeStage_Testing
	rs.enterReviewing(rs.run)
	brief := makeBrief(rs.run, getReviewer(rs.run))
	if !strings.Contains(brief, "Agora em azul") || strings.Contains(brief, "before") {
		t.Fatal(brief)
	}
}
