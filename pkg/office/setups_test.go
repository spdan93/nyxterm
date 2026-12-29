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

func makeOwnAgent(id string, name string, duties ...string) *wshrpc.OfficeAgent {
	return &wshrpc.OfficeAgent{Id: "custom-" + id, Role: wshrpc.OfficeRole_Custom, Name: name, Title: "Role of " + name, Engine: "claude", Duties: duties}
}

// makeOwnRun starts a goal in an office of the user, whose first agent is the main one.
func makeOwnRun(t *testing.T, newAgents string, agents ...*wshrpc.OfficeAgent) *runState {
	t.Helper()
	rs := makeTestRun(t, wshrpc.OfficeStage_Preparing)
	setup, err := SaveSetup(&wshrpc.OfficeSetup{Id: "blog", Name: "Blog", About: "Texts about cooking", CoreId: agents[0].Id, NewAgents: newAgents, Team: agents})
	if err != nil {
		t.Fatal(err)
	}
	if rs.run.Team, err = pickTeam(setup.Team); err != nil {
		t.Fatal(err)
	}
	engines := map[string]bool{"claude": true}
	rs.run.Bench, rs.run.Engines, rs.run.MaxActive = makeBench(setup.Team, engines), engines, 4
	office := *setup
	office.Team = nil
	rs.run.Office, rs.run.Path = &office, wshrpc.OfficePath_Full
	rs = makeRunState(rs.run)
	rs.enterStart(rs.run)
	return rs
}

func mustCall(t *testing.T, rs *runState, agentId string, tool string, args toolArgs) {
	t.Helper()
	if err := callTool(rs, agentId, tool, args); err != nil {
		t.Fatalf("%s: %v", tool, err)
	}
}

func createdId(rs *runState, name string) string {
	for _, agent := range slices.Concat(rs.run.Team, rs.run.Bench) {
		if agent.Name == name {
			return agent.Id
		}
	}
	return ""
}

func newAgentArgs(name string, duty string) toolArgs {
	return toolArgs{Name: name, Title: "Writer", Duty: duty, Reason: "Faltava alguém", Instructions: "Writes short texts"}
}

func TestTheMainAgentCanDoEverythingAlone(t *testing.T) {
	rs := makeOwnRun(t, wshrpc.OfficeNewAgents_Never, makeOwnAgent("a", "Ana"))
	main := getMain(rs.run)
	expectStage(t, rs, wshrpc.OfficeStage_Planning)
	if canEdit(rs.run, main) || strings.Contains(strings.Join(makeMcpArgs(rs.run, main), " "), "--create") {
		t.Fatal("too many permissions for a plan")
	}
	prompt := makeSystemPrompt(rs.run, main)
	if !strings.Contains(prompt, "Texts about cooking") || strings.Contains(prompt, "software") || !strings.Contains(prompt, "You can't edit files now") {
		t.Fatal(prompt)
	}
	if err := callTool(rs, main.Id, Tool_CreateAgent, newAgentArgs("Bia", "make")); err == nil {
		t.Fatal("the user didn't want new agents")
	}
	playGoal(t, rs, nil)
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	if !canEdit(rs.run, main) || !strings.Contains(makeSystemPrompt(rs.run, main), "You produce the approved plan") {
		t.Fatal("nobody can do the work")
	}
	playGoal(t, rs, nil)
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if len(rs.run.Reviews) != 0 || canEdit(rs.run, main) {
		t.Fatalf("%d reviews", len(rs.run.Reviews))
	}
}

func TestTheMainAgentPutsTheTeamTogether(t *testing.T) {
	rs := makeOwnRun(t, wshrpc.OfficeNewAgents_Free, makeOwnAgent("a", "Ana"))
	main := getMain(rs.run)
	for _, bad := range []toolArgs{
		newAgentArgs("Bia", "lead"), newAgentArgs("Bia", "advise"), newAgentArgs("ana", "make"), {Name: "Bia", Duty: "make", Title: "x", Instructions: "y"},
		{Name: "Bia", Duty: "make", Title: "x", Instructions: "y", Reason: "z", Tools: []string{"figma"}},
	} {
		if err := callTool(rs, main.Id, Tool_CreateAgent, bad); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	mustCall(t, rs, main.Id, Tool_CreateAgent, newAgentArgs("Bia", "make"))
	mustCall(t, rs, main.Id, Tool_CreateAgent, newAgentArgs("Caio", "make"))
	mustCall(t, rs, main.Id, Tool_CreateAgent, newAgentArgs("Duda", "check"))
	bia, caio, duda := createdId(rs, "Bia"), createdId(rs, "Caio"), createdId(rs, "Duda")
	plan := toolArgs{Summary: "plan", Tasks: []string{"text", "images"}, Criteria: []string{"c"}, Parts: []partArgs{{Agent: caio, Tasks: []int{2}}}, PartsReason: "Separate"}
	mustCall(t, rs, main.Id, Tool_SubmitPlan, plan)
	if len(rs.run.Team) != 1 {
		t.Fatal("somebody came before the user approved the plan")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	if rs.run.LeadId != bia || !hasOpenCopy(rs.run, caio) || !isReviewer(rs.run, duda) || canEdit(rs.run, main) {
		t.Fatalf("lead=%s stage=%s", rs.run.LeadId, rs.run.Stage)
	}
	if part := getPart(rs.run, caio); part.Worktree != rs.run.Worktree+"-5" {
		t.Fatal(part.Worktree)
	}
	setup := findSetup(loadSetups(), "blog")
	if len(setup.Team) != 4 || setup.Team[1].Temporary || setup.Team[1].Presence != wshrpc.OfficePresence_Always {
		t.Fatalf("the office has %d agents", len(setup.Team))
	}
	playTurn(rs, bia, nil)
	playTurn(rs, caio, nil)
	expectStage(t, rs, wshrpc.OfficeStage_Merging)
	rs.run.Parts[0].State = wshrpc.OfficePart_Merged
	rs.enterTesting(rs.run)
	if turns := playGoal(t, rs, nil); strings.Join(turns, " ") != duda+" "+main.Id {
		t.Fatal(turns)
	}
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
}

func TestTheUserCanLeaveOutSomebodyNew(t *testing.T) {
	rs := makeOwnRun(t, wshrpc.OfficeNewAgents_Free, makeOwnAgent("a", "Ana"), makeOwnAgent("b", "Bia", "make"))
	mustCall(t, rs, "custom-a", Tool_CreateAgent, newAgentArgs("Caio", "make"))
	plan := toolArgs{Summary: "plan", Tasks: []string{"a", "b"}, Criteria: []string{"c"}, Parts: []partArgs{{Agent: createdId(rs, "Caio"), Tasks: []int{2}}}, PartsReason: "x"}
	mustCall(t, rs, "custom-a", Tool_SubmitPlan, plan)
	rs.lock.Lock()
	_, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Approve, Agents: []string{}})
	rs.lock.Unlock()
	rs.closing.Wait()
	if err != nil || createdId(rs, "Caio") != "" || len(rs.run.Parts) != 0 || onTurn(rs.run) != "custom-b" {
		t.Fatalf("err=%v turn=%s", err, onTurn(rs.run))
	}
}

func makeBuildingRun(t *testing.T, newAgents string) *runState {
	t.Helper()
	rs := makeOwnRun(t, newAgents, makeOwnAgent("a", "Ana"), makeOwnAgent("b", "Bia", "make"))
	mustCall(t, rs, "custom-a", Tool_SubmitPlan, toolArgs{Summary: "plan", Tasks: []string{"a", "b"}, Criteria: []string{"c"}})
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	rs.callLeader(rs.run, getMain(rs.run), "look")
	return rs
}

func actOn(t *testing.T, rs *runState, action string, agentId string) {
	t.Helper()
	rs.lock.Lock()
	defer rs.lock.Unlock()
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: action, AgentId: agentId}); err != nil {
		t.Fatal(err)
	}
}

func TestSomebodyNewInTheMiddleOfTheWork(t *testing.T) {
	rs := makeBuildingRun(t, wshrpc.OfficeNewAgents_Free)
	args := newAgentArgs("Caio", "make")
	args.TaskNumbers = []int{1, 2}
	if err := callTool(rs, "custom-a", Tool_CreateAgent, args); err == nil {
		t.Fatal("nothing is left for the other one")
	}
	args.TaskNumbers = []int{2}
	if err := callTool(rs, "custom-b", Tool_CreateAgent, args); err == nil {
		t.Fatal("only the main agent creates")
	}
	mustCall(t, rs, "custom-a", Tool_CreateAgent, args)
	caio := createdId(rs, "Caio")
	if !hasOpenCopy(rs.run, caio) || getTurn(rs.run, caio) == nil || !hasUnreadNotes(rs.run, "custom-b") || !getAgent(rs.run, caio).Temporary {
		t.Fatal("the new agent has no part")
	}
	actOn(t, rs, wshrpc.OfficeAction_Dismiss, caio)
	if getPart(rs.run, caio) != nil || getTurn(rs.run, caio) != nil || !getAgent(rs.run, caio).Dismissed || onTurn(rs.run) != "custom-b" {
		t.Fatalf("turn=%s", onTurn(rs.run))
	}
	if _, err := rs.dismissAgent(rs.run, "custom-b"); err == nil {
		t.Fatal("somebody of the office was sent away")
	}
}

func TestTasksGoBackWhenTheirOwnerLeavesLast(t *testing.T) {
	rs := makeBuildingRun(t, wshrpc.OfficeNewAgents_Free)
	args := newAgentArgs("Caio", "make")
	args.TaskNumbers = []int{2}
	mustCall(t, rs, "custom-a", Tool_CreateAgent, args)
	takeNotes(rs.run, "custom-b")
	playTurn(rs, "custom-b", nil)
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	actOn(t, rs, wshrpc.OfficeAction_Dismiss, createdId(rs, "Caio"))
	if onTurn(rs.run) != "custom-b" || !strings.Contains(makeBrief(rs.run, getAgent(rs.run, "custom-b")), "are yours again") {
		t.Fatalf("stage=%s turn=%s", rs.run.Stage, onTurn(rs.run))
	}
}

func TestTheUserIsAskedAboutNewAgents(t *testing.T) {
	rs := makeBuildingRun(t, wshrpc.OfficeNewAgents_Ask)
	mustCall(t, rs, "custom-a", Tool_CreateAgent, newAgentArgs("Duda", "check"))
	duda := createdId(rs, "Duda")
	if getAgent(rs.run, duda) != nil || getReviewer(rs.run) != nil {
		t.Fatal("nobody asked the user")
	}
	actOn(t, rs, wshrpc.OfficeAction_Allow, duda)
	if !isReviewer(rs.run, duda) {
		t.Fatal("the new one doesn't check the work")
	}
	mustCall(t, rs, "custom-a", Tool_CreateAgent, newAgentArgs("Eva", "check"))
	actOn(t, rs, wshrpc.OfficeAction_Deny, createdId(rs, "Eva"))
	if createdId(rs, "Eva") != "" || !hasUnreadNotes(rs.run, "custom-a") {
		t.Fatal("the main agent doesn't know the answer")
	}
	actOn(t, rs, wshrpc.OfficeAction_Keep, duda)
	if setup := findSetup(loadSetups(), "blog"); findAgent(setup.Team, duda) == nil || findAgent(setup.Team, duda).Presence != wshrpc.OfficePresence_Needed {
		t.Fatal("not kept")
	}
}

func TestNewAgentsHaveALimit(t *testing.T) {
	rs := makeOwnRun(t, wshrpc.OfficeNewAgents_Free, makeOwnAgent("a", "Ana"))
	rs.run.MaxActive = 2
	mustCall(t, rs, "custom-a", Tool_CreateAgent, newAgentArgs("Bia", "make"))
	mustCall(t, rs, "custom-a", Tool_CreateAgent, newAgentArgs("Caio", "check"))
	if err := callTool(rs, "custom-a", Tool_CreateAgent, newAgentArgs("Duda", "make")); err == nil {
		t.Fatal("a third one came to a computer for two")
	}
}

func TestSetups(t *testing.T) {
	makeTestRepo(t)
	ana := makeOwnAgent("a", "Ana")
	for _, bad := range []*wshrpc.OfficeSetup{
		{Id: "../x", Name: "X", CoreId: ana.Id, Team: []*wshrpc.OfficeAgent{ana}}, {Id: "x", CoreId: ana.Id, Team: []*wshrpc.OfficeAgent{ana}},
		{Id: "x", Name: "X", CoreId: "custom-z", Team: []*wshrpc.OfficeAgent{ana}}, {Id: "x", Name: "X", CoreId: ana.Id, Team: []*wshrpc.OfficeAgent{ana, makeOwnAgent("b", "Bia")}},
	} {
		if _, err := SaveSetup(bad); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	saved, err := SaveSetup(&wshrpc.OfficeSetup{Id: "x", Name: "X", CoreId: ana.Id, Team: append(defaultRoster(), ana)})
	if err != nil || len(saved.Team) != 1 || saved.Kind != wshrpc.OfficeKind_Own {
		t.Fatalf("%v %+v", err, saved)
	}
	if len(loadSetups()) != 2 || DeleteSetup(softwareId) == nil || DeleteSetup("x") != nil || len(loadSetups()) != 1 {
		t.Fatal("wrong offices")
	}
	// another main agent in the software office
	setup := defaultSetup()
	setup.CoreId, setup.Team = ana.Id, append(setup.Team, ana)
	if saved, err = SaveSetup(setup); err != nil || saved.CoreId != ana.Id || findAgent(saved.Team, "planner").Presence != wshrpc.OfficePresence_Never {
		t.Fatalf("%v", err)
	}
	setup.Team = setup.Team[:len(setup.Team)-1]
	if saved, err = SaveSetup(setup); err != nil || saved.CoreId != "planner" {
		t.Fatalf("the office has no main agent: %v", err)
	}
}

func TestTheOldTeamBecomesTheSoftwareOffice(t *testing.T) {
	makeTestRepo(t)
	os.MkdirAll(getOfficeDir(), 0700)
	old := `[{"id":"architect","role":"architect","name":"Otto","engine":"claude","out":true},{"id":"cto","role":"cto","name":"Vera","engine":"claude"},
		{"id":"designer","role":"designer","name":"Nina","engine":"claude","blocked":true}]`
	os.WriteFile(filepath.Join(getOfficeDir(), oldTeamFile), []byte(old), 0600)
	for prefs, want := range map[string]string{`{"ownteam":true}`: "never always always", `{}`: "needed needed never"} {
		os.WriteFile(filepath.Join(getOfficeDir(), prefsFileName), []byte(prefs), 0600)
		team := loadSetups()[0].Team
		got := findAgent(team, "architect").Presence + " " + findAgent(team, "cto").Presence + " " + findAgent(team, "designer").Presence
		if got != want {
			t.Errorf("%s: got %q", prefs, got)
		}
	}
}

func TestStartingWithoutTheUsersOkOnThePlan(t *testing.T) {
	autoPlanPause = 0
	rs := makeOwnRun(t, wshrpc.OfficeNewAgents_Free, makeOwnAgent("a", "Ana"))
	rs.run.AutoPlan = true
	args := toolArgs{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"c"}, TestCmd: "make check"}
	mustCall(t, rs, "custom-a", Tool_SubmitPlan, args)
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
	rs.enterPlanning(rs.run, "")
	args.TestCmd = ""
	_, eff, err := rs.handleTool(rs.run, "custom-a", Tool_SubmitPlan, args)
	if err != nil || eff == nil {
		t.Fatalf("the work doesn't start: %v", err)
	}
	eff(rs.epoch)
	expectStage(t, rs, wshrpc.OfficeStage_Building)
}
