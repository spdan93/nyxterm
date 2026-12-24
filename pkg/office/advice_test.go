// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func makeTeamRun(t *testing.T, roles ...string) *runState {
	t.Helper()
	rs := makeTestRun(t, wshrpc.OfficeStage_Preparing)
	roster := defaultRoster()
	for _, agent := range roster {
		agent.Out = !isCore(agent.Role) && !slices.Contains(roles, agent.Role)
	}
	team, err := pickTeam(roster)
	if err != nil {
		t.Fatal(err)
	}
	rs.run.Team = team
	return makeRunState(rs.run)
}

func allRoles() []string {
	var rtn []string
	for _, item := range profiles {
		rtn = append(rtn, item.info.Role)
	}
	return rtn
}

// playGoal hands in something for whoever is on turn until the office waits for the user, and returns who worked.
// answers replace the default "all fine", in order, by agent.
func playGoal(t *testing.T, rs *runState, answers map[string][]toolArgs) []string {
	t.Helper()
	run := rs.run
	var turns []string
	for i := 0; i < 60; i++ {
		if run.Stage == wshrpc.OfficeStage_Testing {
			run.TestedTree, run.DiffStat = "tree", "a.txt | 1 +"
			rs.enterReviewing(run)
		}
		id := onTurn(run)
		if id == "" {
			return turns
		}
		turns = append(turns, id)
		if brief := makeBrief(run, getAgent(run, id)); !strings.Contains(brief, "then call submit_") && !strings.Contains(brief, "Then call submit_") && !strings.Contains(brief, "and call submit_") {
			t.Fatalf("%s has no task at %s/%s:\n%s", id, run.Stage, run.Moment, brief)
		}
		var args *toolArgs
		if len(answers[id]) > 0 {
			args = &answers[id][0]
			answers[id] = answers[id][1:]
		}
		if err := playTurn(rs, id, args); err != nil {
			t.Fatalf("%s at %s/%s: %v", id, run.Stage, run.Moment, err)
		}
	}
	t.Fatalf("the goal never ends: %v", turns)
	return nil
}

func playTurn(rs *runState, id string, args *toolArgs) error {
	yes := true
	switch rs.run.Stage {
	case wshrpc.OfficeStage_Planning:
		if args == nil {
			args = &toolArgs{Summary: "plan", Tasks: []string{"a", "b"}, Criteria: []string{"c"}}
		}
		return callTool(rs, id, Tool_SubmitPlan, *args)
	case wshrpc.OfficeStage_Building:
		return callTool(rs, id, Tool_SubmitWork, toolArgs{Summary: "work"})
	case wshrpc.OfficeStage_Reviewing:
		if args == nil {
			args = &toolArgs{Summary: "fine", Approved: &yes}
		}
		review := *args
		for idx := range rs.run.Plan.Criteria {
			review.Checks = append(review.Checks, &wshrpc.OfficeCheck{Criterion: idx + 1, Result: wshrpc.OfficeCheck_Unsure, Evidence: "read it"})
		}
		if err := callTool(rs, id, Tool_SubmitReview, review); err != nil {
			return err
		}
		rs.applyReview(rs.run, &wshrpc.OfficeReview{Approved: *args.Approved, Summary: args.Summary, Issues: args.Issues}, "tree")
		return nil
	}
	if args == nil {
		args = &toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: id + " agrees", Notes: []string{id + " note"}}
	}
	return callTool(rs, id, Tool_SubmitOpinion, *args)
}

func startGoal(rs *runState) {
	rs.enterAdvising(rs.run, wshrpc.OfficeMoment_BeforePlan, specialistsFor(rs.run, wshrpc.OfficeMoment_BeforePlan))
}

func expectTurns(t *testing.T, got []string, want string) {
	t.Helper()
	if strings.Join(got, " ") != want {
		t.Fatalf("turns:\n got %s\nwant %s", strings.Join(got, " "), want)
	}
}

func expectStage(t *testing.T, rs *runState, stage string) {
	t.Helper()
	if rs.run.Stage != stage {
		t.Fatalf("stage=%s moment=%s, want %s", rs.run.Stage, rs.run.Moment, stage)
	}
}

func TestTheCycleFollowsTheTeam(t *testing.T) {
	for _, test := range []struct {
		roles               []string
		beforeUser, afterOk string
	}{
		{nil, "planner", "builder reviewer"},
		{[]string{"architect", "designer"}, "architect designer planner", "builder reviewer architect designer"},
		{allRoles(), "architect designer cpo coo planner", "manager cmo builder reviewer architect designer cpo cmo coo"},
	} {
		rs := makeTeamRun(t, test.roles...)
		startGoal(rs)
		expectTurns(t, playGoal(t, rs, nil), test.beforeUser)
		expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
		mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
		expectTurns(t, playGoal(t, rs, nil), test.afterOk)
		expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	}
}

func TestWhoHasNothingToDoIsNotCalled(t *testing.T) {
	rs := makeTeamRun(t, allRoles()...)
	startGoal(rs)
	answers := map[string][]toolArgs{
		"designer": {{Verdict: wshrpc.OfficeVerdict_Nothing}},
		"planner":  {{Summary: "plan", Tasks: []string{"only one"}, Criteria: []string{"c"}, Skip: []string{"cmo", "builder", "nobody"}}},
	}
	playGoal(t, rs, answers)
	if strings.Join(rs.run.Plan.Skip, " ") != "cmo" {
		t.Fatalf("skip=%v", rs.run.Plan.Skip)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectTurns(t, playGoal(t, rs, nil), "builder reviewer architect cpo coo")
}

func TestTheCtoDecidesAboutThePlan(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Cto)
	plan := toolArgs{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b"}, Decision: "A new database?"}
	startGoal(rs)
	answers := map[string][]toolArgs{
		"planner": {plan, plan},
		"cto":     {{Verdict: wshrpc.OfficeVerdict_Block, Summary: "No.", Issues: []string{"use files"}}},
	}
	expectTurns(t, playGoal(t, rs, answers), "planner cto planner")
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
	if !strings.Contains(rs.run.Feedback, "use files") {
		t.Fatalf("feedback=%q", rs.run.Feedback)
	}
}

func TestOnlyWhoObjectedLooksAgain(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect, wshrpc.OfficeRole_Designer)
	block := toolArgs{Verdict: wshrpc.OfficeVerdict_Block, Summary: "No error state.", Issues: []string{"form.tsx: add it"}}
	ok := toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "fine"}
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectTurns(t, playGoal(t, rs, map[string][]toolArgs{"designer": {block, ok}}),
		"builder reviewer architect designer builder reviewer designer")
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	mustAct(t, rs, wshrpc.OfficeAction_Reject, "Change the title")
	expectTurns(t, playGoal(t, rs, nil), "builder reviewer architect designer")
}

func TestTheSecondObjectionIsSettled(t *testing.T) {
	block := toolArgs{Verdict: wshrpc.OfficeVerdict_Block, Summary: "No error state.", Issues: []string{"form.tsx: add it"}}
	ok := toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "fine"}

	rs := makeTeamRun(t, wshrpc.OfficeRole_Designer)
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	playGoal(t, rs, map[string][]toolArgs{"designer": {block, block}})
	expectStage(t, rs, wshrpc.OfficeStage_Blocked)
	if !rs.run.CanAccept || !strings.Contains(rs.run.Blocked, "Nina") {
		t.Fatalf("canaccept=%v blocked=%q", rs.run.CanAccept, rs.run.Blocked)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Accept, "")
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)

	rs = makeTeamRun(t, wshrpc.OfficeRole_Designer, wshrpc.OfficeRole_Cto, wshrpc.OfficeRole_Coo)
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectTurns(t, playGoal(t, rs, map[string][]toolArgs{"designer": {block, block}, "cto": {ok}}),
		"builder reviewer designer builder reviewer designer cto coo")
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
}

func TestTheReviewerCanBeOverruled(t *testing.T) {
	no := false
	reject := toolArgs{Summary: "No.", Approved: &no, Issues: []string{"a.txt: rename"}}
	rs := makeTeamRun(t, wshrpc.OfficeRole_Cto, wshrpc.OfficeRole_Manager)
	startGoal(rs)
	playGoal(t, rs, nil)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	fix := toolArgs{Verdict: wshrpc.OfficeVerdict_Block, Summary: "Rename it.", Issues: []string{"a.txt"}}
	expectTurns(t, playGoal(t, rs, map[string][]toolArgs{"reviewer": {reject, reject, reject}, "cto": {fix}}),
		"manager builder reviewer builder reviewer cto manager builder reviewer manager")
	expectStage(t, rs, wshrpc.OfficeStage_Blocked)
}

func TestOpinionsFollowTheRules(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect)
	startGoal(rs)
	for _, args := range []toolArgs{
		{Verdict: "maybe", Summary: "x"},
		{Verdict: wshrpc.OfficeVerdict_Ok},
		{Verdict: wshrpc.OfficeVerdict_Block, Summary: "x", Issues: []string{"too early"}},
		{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "x", Document: strings.Repeat("x", maxDocumentLen+1)},
	} {
		if err := callTool(rs, "architect", Tool_SubmitOpinion, args); err == nil {
			t.Fatalf("accepted: %+v", args)
		}
	}
	if err := callTool(rs, "planner", Tool_SubmitOpinion, toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "x"}); err == nil {
		t.Fatal("the planner spoke for the architect")
	}
	if err := callTool(rs, "architect", Tool_SubmitPlan, toolArgs{Summary: "x", Tasks: []string{"a"}, Criteria: []string{"b"}}); err == nil {
		t.Fatal("the architect wrote the plan")
	}
}

func TestResumeKeepsTheQueue(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect, wshrpc.OfficeRole_Designer)
	startGoal(rs)
	if err := playTurn(rs, "architect", nil); err != nil {
		t.Fatal(err)
	}
	getAgent(rs.run, "designer").SessionId = "0b9c1f0e-0000-4000-8000-000000000000"
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
	if onTurn(rs.run) != "designer" || getAgent(rs.run, "designer").SessionId == "" {
		t.Fatalf("turn=%s", onTurn(rs.run))
	}
	expectTurns(t, playGoal(t, rs, nil), "designer planner")
}

func TestOnlyTheDeveloperCanEdit(t *testing.T) {
	rs := makeTeamRun(t, allRoles()...)
	for _, agent := range rs.run.Team {
		args, err := makeClaudeArgs(rs.run, agent, t.TempDir(), "go")
		if err != nil {
			t.Fatal(err)
		}
		canEdit := !slices.Contains(args, "NotebookEdit")
		if canEdit != (agent.Role == wshrpc.OfficeRole_Builder) {
			t.Fatalf("%s: canEdit=%v", agent.Id, canEdit)
		}
		readOnly := slices.Contains(makeCodexArgs(rs.run, agent, "go"), "read-only")
		if readOnly == (agent.Role == wshrpc.OfficeRole_Builder) {
			t.Fatalf("%s: codex readOnly=%v", agent.Id, readOnly)
		}
	}
}

func TestRoster(t *testing.T) {
	makeTestRepo(t)
	old := `[{"id":"planner","role":"planner","name":"Zoe","engine":"codex","persona":"A calm architect who asks \"what\""},
		{"id":"builder","role":"builder","name":"Beto","engine":"claude","persona":"Mine"},{"id":"reviewer","role":"reviewer","name":"Duda","engine":"codex"}]`
	os.MkdirAll(getOfficeDir(), 0700)
	os.WriteFile(filepath.Join(getOfficeDir(), teamFileName), []byte(old), 0600)
	roster := loadRoster()
	if len(roster) != len(profiles) || roster[0].Name != "Zoe" || roster[0].Engine != "codex" ||
		roster[0].Persona != profiles[0].info.Persona || roster[1].Persona != "Mine" || !roster[4].Out {
		t.Fatalf("%+v", roster[0])
	}
	custom := &wshrpc.OfficeAgent{Id: "custom-1", Role: wshrpc.OfficeRole_Custom, Name: "Leo", Title: "Reports", Engine: "claude",
		Look: "../x", Moments: []string{wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Ruling}}
	roster[0].Out = true
	saved, err := SaveTeam(append(roster, custom))
	if err != nil {
		t.Fatal(err)
	}
	last := loadRoster()[len(profiles)]
	if saved[0].Out || last.Name != "Leo" || last.Look != "" || strings.Join(last.Moments, " ") != wshrpc.OfficeMoment_Review {
		t.Fatalf("%+v", last)
	}
	for _, change := range []func(agent *wshrpc.OfficeAgent){
		func(agent *wshrpc.OfficeAgent) { agent.Id = "custom-../../x" },
		func(agent *wshrpc.OfficeAgent) { agent.Id = "planner" },
		func(agent *wshrpc.OfficeAgent) { agent.Title = " " },
		func(agent *wshrpc.OfficeAgent) { agent.Moments = nil },
		func(agent *wshrpc.OfficeAgent) { agent.Engine = "sh" },
	} {
		bad := *custom
		change(&bad)
		if _, err := SaveTeam([]*wshrpc.OfficeAgent{&bad}); err == nil {
			t.Fatalf("accepted: %+v", bad)
		}
	}
}

func TestCustomAgentIsCalledWhenTheUserChose(t *testing.T) {
	rs := makeTeamRun(t)
	leo := &wshrpc.OfficeAgent{Id: "custom-1", Role: wshrpc.OfficeRole_Custom, Name: "Leo", Title: "Reports", Engine: "claude",
		Moments: []string{wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery}}
	rs.run.Team = append(rs.run.Team, leo)
	rs = makeRunState(rs.run)
	startGoal(rs)
	playGoal(t, rs, map[string][]toolArgs{"planner": {{Summary: "p", Tasks: []string{"a"}, Criteria: []string{"b"}, Skip: []string{"custom-1"}}}})
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectTurns(t, playGoal(t, rs, map[string][]toolArgs{"custom-1": {{Verdict: wshrpc.OfficeVerdict_Nothing}}}), "builder reviewer custom-1 custom-1")
}

func TestHighEffortIsForLargerTeams(t *testing.T) {
	makeTestRepo(t)
	models := &wshrpc.OfficeModels{Engines: map[string]*wshrpc.OfficeEngineModels{"claude": {DefaultModel: "claude-opus-5-6",
		Models: []*wshrpc.OfficeModel{{Id: "opus", ResolvedId: "claude-opus-5-6", Efforts: []string{"low", "high", "xhigh", "max"}}, {Id: "haiku", Efforts: nil}}}}}
	for model, want := range map[string]string{"": "xhigh", "Opus 5.6": "xhigh", "haiku": "", "unknown": ""} {
		if got := highEffort(models, "claude", model); got != want {
			t.Fatalf("%q: got %q, want %q", model, got, want)
		}
	}
	small, large := makeTeamRun(t), makeTeamRun(t, allRoles()...)
	if usesHighEffort(small.run, small.run.Team[0]) || !usesHighEffort(large.run, large.run.Team[0]) || usesHighEffort(large.run, large.run.Team[1]) {
		t.Fatal("wrong effort")
	}
}
