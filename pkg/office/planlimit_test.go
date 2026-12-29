// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func forgetPlans(t *testing.T) {
	t.Helper()
	plans = planBook{loaded: true}
	t.Cleanup(func() { plans = planBook{loaded: true} })
}

func makeLimit(engine string, window string, pct float64, resets time.Time) *wshrpc.OfficePlanLimit {
	return &wshrpc.OfficePlanLimit{Engine: engine, Window: window, UsedPct: pct, ResetsTs: resets.UnixMilli()}
}

func TestTheNewestNumbersOfAPlanCount(t *testing.T) {
	forgetPlans(t)
	now := time.Now()
	resets := now.Add(time.Hour)
	tell := func(pct float64, resets time.Time) {
		plans.remember([]*wshrpc.OfficePlanLimit{makeLimit("claude", "5h", pct, resets)}, now)
	}
	expect := func(want float64) {
		t.Helper()
		if list := plans.list(now); len(list) != 1 || list[0].UsedPct != want {
			t.Fatalf("%+v, not %v", list, want)
		}
	}
	tell(40, resets)
	tell(60, resets.Add(time.Second))
	expect(60)
	// a conversation from before
	tell(50, resets)
	expect(60)
	tell(90, now.Add(-time.Minute))
	expect(60)
	tell(5, resets.Add(5*time.Hour))
	expect(5)
	tell(60, resets)
	expect(5)
	if list := plans.list(now.Add(7 * time.Hour)); len(list) != 0 {
		t.Fatalf("%+v", list)
	}
}

func TestAGoalPausesAtTheLimitOfThePlan(t *testing.T) {
	forgetPlans(t)
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	rs.run.PlanLimit, rs.run.PlanResume = 80, true
	builder := getAgentByRole(rs.run, wshrpc.OfficeRole_Builder)
	builder.Engine = wshrpc.OfficeEngine_Claude
	rs.run.Turns = []*wshrpc.OfficeTurn{{AgentId: builder.Id}}
	now := time.Now()
	resets := now.Add(2 * time.Hour)
	plans.remember([]*wshrpc.OfficePlanLimit{makeLimit("codex", "5h", 99, resets), makeLimit("claude", "5h", 79, resets)}, now)
	rs.tickMeter(now)
	if rs.run.Interrupted != "" {
		t.Fatalf("paused too early: %s", rs.run.Interrupted)
	}
	plans.remember([]*wshrpc.OfficePlanLimit{makeLimit("claude", "5h", 81, resets)}, now)
	rs.tickMeter(now)
	if rs.run.Stopped != wshrpc.OfficeStopped_Plan || rs.run.ResumeTs <= resets.UnixMilli() || rs.run.PlanReached == nil {
		t.Fatalf("%q %d", rs.run.Stopped, rs.run.ResumeTs)
	}
	rs.resumeLater(now)
	if rs.run.Interrupted == "" {
		t.Fatal("went on before the plan renewed")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
	rs.tickMeter(now.Add(time.Second))
	if rs.run.Interrupted != "" || rs.run.ResumeTs != 0 {
		t.Fatal("the user went on in spite of the limit")
	}
	next := resets.Add(5 * time.Hour)
	later := resets.Add(3 * time.Hour)
	plans.remember([]*wshrpc.OfficePlanLimit{makeLimit("claude", "5h", 85, next)}, later)
	rs.tickMeter(later)
	if rs.run.Stopped != wshrpc.OfficeStopped_Plan {
		t.Fatal("the yes of the user was about another window")
	}
	rs.resumeLater(next.Add(2 * time.Minute))
	if rs.run.Interrupted != "" || rs.run.Stopped != "" {
		t.Fatalf("still paused: %s", rs.run.Interrupted)
	}
}

func TestAPauseWaitsForTheUser(t *testing.T) {
	forgetPlans(t)
	now := time.Now()
	pause := func(resets time.Time, resume bool) *runState {
		rs := makeTestRun(t, wshrpc.OfficeStage_Building)
		rs.run.PlanLimit, rs.run.PlanResume = 80, resume
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			return rs.pauseForPlan(run, makeLimit("claude", "7d", 90, resets), now), nil
		})
		return rs
	}
	if rs := pause(now.Add(time.Hour), false); rs.run.ResumeTs != 0 {
		t.Fatal("the user wanted to be asked")
	}
	if rs := pause(now.Add(72*time.Hour), true); rs.run.ResumeTs != 0 {
		t.Fatal("it would start days later")
	}
	rs := pause(now.Add(time.Hour), true)
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")
	if rs.run.ResumeTs != 0 {
		t.Fatal("the user stopped it")
	}
}
