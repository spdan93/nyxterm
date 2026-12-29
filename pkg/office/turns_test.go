// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func workingIds(run *wshrpc.OfficeRun) string {
	var rtn []string
	for _, turn := range run.Turns {
		if isWorkingTurn(run, turn) {
			rtn = append(rtn, turn.AgentId)
		}
	}
	return strings.Join(rtn, " ")
}

func TestSpecialistsWorkSideBySideUpToTheLimit(t *testing.T) {
	rs := makeTeamRun(t, allRoles()...)
	rs.run.MaxActive = 2
	startGoal(rs)
	if got := workingIds(rs.run); got != "architect designer" {
		t.Fatalf("working: %s", got)
	}
	if err := callTool(rs, "coo", Tool_SubmitOpinion, toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "x"}); err == nil {
		t.Fatal("an agent without a place handed in work")
	}
	if err := playTurn(rs, "designer", nil); err != nil {
		t.Fatal(err)
	}
	if got := workingIds(rs.run); got != "architect coo" {
		t.Fatalf("working: %s", got)
	}
	expectTurns(t, playGoal(t, rs, nil), "architect coo planner")
}

func TestOneProblemDoesNotStopTheOthers(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect, wshrpc.OfficeRole_Designer, wshrpc.OfficeRole_Coo)
	rs.run.Fallback = wshrpc.OfficeFallback_Ask
	rs.run.MaxActive = 2
	rs.run.TellCalls = maxTellCalls
	startGoal(rs)
	rs.handleHook(rs.run, "architect", Hook_Failed, "no more credits")
	if rs.run.Interrupted != "" || workingIds(rs.run) != "designer coo" {
		t.Fatalf("interrupted=%q working=%s", rs.run.Interrupted, workingIds(rs.run))
	}
	if err := callTool(rs, "designer", Tool_AskUser, toolArgs{Question: "Which color?"}); err != nil {
		t.Fatal(err)
	}
	if !isRunning(rs.run) {
		t.Fatal("the question of one agent stopped the others")
	}
	if err := playTurn(rs, "coo", nil); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(rs.run.Interrupted, "credits") {
		t.Fatalf("interrupted=%q", rs.run.Interrupted)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
	if workingIds(rs.run) != "architect" || getQuestion(rs.run, "designer") == nil {
		t.Fatalf("working=%s", workingIds(rs.run))
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Answer, AgentId: "designer", Text: "Blue"}); err != nil {
		t.Fatal(err)
	}
	expectTurns(t, playGoal(t, rs, nil), "architect designer planner")
}

func TestStopAndResumeWithSeveralAgents(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect, wshrpc.OfficeRole_Designer)
	rs.run.MaxActive = 2
	startGoal(rs)
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")
	if rs.isBusy() || len(rs.run.Turns) != 2 {
		t.Fatalf("busy=%v turns=%d", rs.isBusy(), len(rs.run.Turns))
	}
	rs.run = cloneRun(rs.run)
	rs = makeRunState(rs.run)
	rs.markRestarted()
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
	if workingIds(rs.run) != "architect designer" || !rs.agents["designer"].launched {
		t.Fatalf("working=%s", workingIds(rs.run))
	}
}

// makePartsRun leaves the office with a plan that others help with, right after its approval.
func makePartsRun(t *testing.T, parts []partArgs, roles ...string) *runState {
	t.Helper()
	rs := makeTeamRun(t, roles...)
	rs.run.MaxActive = 4
	startGoal(rs)
	plan := toolArgs{Summary: "plan", Tasks: []string{"api", "screen", "docs", "more"}, Criteria: []string{"c"}, Parts: parts, PartsReason: "Two fronts"}
	answers := map[string][]toolArgs{"planner": {plan}}
	if len(roles) > 0 && slices.Contains(roles, wshrpc.OfficeRole_Manager) {
		answers["planner"][0].Parts = nil
	}
	playGoal(t, rs, answers)
	expectStage(t, rs, wshrpc.OfficeStage_PlanApproval)
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	return rs
}

var secondDev = []partArgs{{Agent: "developer", Tasks: []int{2, 3}}}

func writeFile(t *testing.T, dir string, name string, text string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
}

func readFile(t *testing.T, dir string, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestPartsFollowTheRules(t *testing.T) {
	rs := makeTeamRun(t)
	rs.run.MaxActive = 3
	startGoal(rs)
	plan := toolArgs{Summary: "plan", Tasks: []string{"api", "screen", "docs"}, Criteria: []string{"c"}, PartsReason: "Two fronts"}
	for _, bad := range [][]partArgs{
		{{Agent: "developer", Tasks: []int{0}}},
		{{Agent: "developer", Tasks: []int{4}}},
		{{Agent: "developer"}},
		{{Agent: "developer", Tasks: []int{1, 2, 3}}},
		{{Agent: "developer", Tasks: []int{1}}, {Agent: "thirddev", Tasks: []int{1}}},
		{{Agent: "developer", Tasks: []int{1}}, {Agent: "developer", Tasks: []int{2}}},
		{{Agent: "thirddev", Tasks: []int{1}}},
		{{Agent: "designer", Tasks: []int{1}}},
		{{Agent: "reviewer", Tasks: []int{1}}},
	} {
		plan.Parts = bad
		if err := callTool(rs, "planner", Tool_SubmitPlan, plan); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	rs.run.MaxActive = 1
	if err := callTool(rs, "planner", Tool_SubmitPlan, plan); err != nil || len(rs.run.Parts) != 0 {
		t.Fatalf("one agent at a time can't split the work: %v", err)
	}
}

func TestThePlanApprovalBringsTheOthers(t *testing.T) {
	rs := makePartsRun(t, []partArgs{{Agent: "developer", Tasks: []int{3}}, {Agent: "designer", Tasks: []int{2}}, {Agent: "thirddev", Tasks: []int{4}}}, "designer")
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	if workingIds(rs.run) != "builder developer designer thirddev" || len(rs.run.Bench) != 0 {
		t.Fatalf("working=%s bench=%d", workingIds(rs.run), len(rs.run.Bench))
	}
	for id, tasks := range map[string]string{"builder": "1.", "designer": "2.", "developer": "3.", "thirddev": "4."} {
		if brief := makeBrief(rs.run, getAgent(rs.run, id)); !strings.Contains(brief, "Do only these tasks: "+tasks) || !strings.Contains(brief, "call submit_work") {
			t.Fatalf("%s:\n%s", id, brief)
		}
	}
	dirs := make(map[string]bool)
	for _, agent := range rs.run.Team {
		if canEdit(rs.run, agent) {
			dirs[agentWorkDir(rs.run, agent)] = true
		}
	}
	if len(dirs) != 4 || canSplit(rs.run) {
		t.Fatalf("copies=%v", dirs)
	}
	if rules := makeSystemPrompt(rs.run, getAgent(rs.run, "designer")); !strings.Contains(rules, "Only change the frontend") || strings.Contains(rules, "You never edit files") {
		t.Fatal(rules)
	}
}

func TestTheUserDecidesAboutAThirdDeveloperLater(t *testing.T) {
	parts := toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "order", PartsReason: "Three fronts",
		Parts: []partArgs{{Agent: "developer", Tasks: []int{2}}, {Agent: "thirddev", Tasks: []int{3}}}}
	for _, test := range []struct {
		autonomous bool
		action     string
		working    string
	}{{false, wshrpc.OfficeAction_Reject, "builder developer"}, {false, wshrpc.OfficeAction_Approve, "builder thirddev developer"}, {true, "", "builder developer thirddev"}} {
		rs := makePartsRun(t, nil, wshrpc.OfficeRole_Manager)
		rs.run.AutoChange = test.autonomous
		if err := playTurn(rs, "manager", &parts); err != nil {
			t.Fatal(err)
		}
		if !test.autonomous {
			expectStage(t, rs, wshrpc.OfficeStage_Hiring)
			mustAct(t, rs, test.action, "")
		}
		expectStage(t, rs, wshrpc.OfficeStage_Building)
		got := strings.Fields(workingIds(rs.run))
		slices.Sort(got)
		want := strings.Fields(test.working)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Fatalf("%+v: working=%v", test, got)
		}
	}
}

func TestTheDesignerStaysInTheFrontend(t *testing.T) {
	rs := makePartsRun(t, []partArgs{{Agent: "designer", Tasks: []int{2}}}, "designer")
	part := getPart(rs.run, "designer")
	if err := prepareCopy(context.Background(), rs.run, part); err != nil {
		t.Fatal(err)
	}
	os.MkdirAll(filepath.Join(part.Worktree, "views"), 0700)
	writeFile(t, part.Worktree, "views/list.py", "x")
	writeFile(t, part.Worktree, "form.tsx", "x")
	writeFile(t, part.Worktree, "server.go", "x")
	err := callTool(rs, "designer", Tool_SubmitWork, toolArgs{Summary: "done"})
	if err == nil || !strings.Contains(err.Error(), "changes in server.go,") {
		t.Fatalf("err=%v", err)
	}
	os.Remove(filepath.Join(part.Worktree, "server.go"))
	if err := callTool(rs, "designer", Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil {
		t.Fatal(err)
	}
	part.State = wshrpc.OfficePart_Merged
	if ids := specialistsFor(rs.run, wshrpc.OfficeMoment_Review); len(ids) != 0 {
		t.Fatalf("the designer would review their own work: %v", ids)
	}
}

func TestThePartsAreJoinedOneByOne(t *testing.T) {
	ctx := context.Background()
	rs := makePartsRun(t, []partArgs{{Agent: "developer", Tasks: []int{2}}, {Agent: "thirddev", Tasks: []int{3}}})
	run := rs.run
	writeFile(t, run.Worktree, "a.txt", "lead\n")
	for _, part := range run.Parts {
		if err := prepareCopy(ctx, run, part); err != nil {
			t.Fatal(err)
		}
		writeFile(t, part.Worktree, part.AgentId+".txt", "x\n")
	}
	writeFile(t, run.Parts[0].Worktree, "a.txt", "other\n")
	for _, id := range []string{"developer", "thirddev", "builder"} {
		if err := callTool(rs, id, Tool_SubmitWork, toolArgs{Summary: id + " done"}); err != nil {
			t.Fatal(err)
		}
	}
	rs.joinCopies(rs.epoch)
	rs.closing.Wait()
	if run.Parts[0].State != wshrpc.OfficePart_Merged || run.Parts[1].State != wshrpc.OfficePart_Accepted || onTurn(run) != "builder" {
		t.Fatalf("the second part didn't wait for the conflict: %+v", run.Parts[1])
	}
	writeFile(t, run.Worktree, "a.txt", "lead and other\n")
	if err := callTool(rs, "builder", Tool_SubmitWork, toolArgs{Summary: "joined"}); err != nil {
		t.Fatal(err)
	}
	expectStage(t, rs, wshrpc.OfficeStage_Merging)
	rs.joinCopies(rs.epoch)
	rs.closing.Wait()
	readFile(t, run.Worktree, "developer.txt")
	readFile(t, run.Worktree, "thirddev.txt")
	if text := readFile(t, run.Worktree, "a.txt"); text != "lead and other\n" || rs.snapshot().Stage == wshrpc.OfficeStage_Merging {
		t.Fatalf("stage=%s\n%s", run.Stage, text)
	}
	// the next step already goes on in the background, and would write into a folder that is being removed
	for range 100 {
		if rs.snapshot().Stage != wshrpc.OfficeStage_Testing {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	rs.closing.Wait()
}

func TestOldGoalsStillOpen(t *testing.T) {
	dir := makeTestRepo(t)
	old := `{"runid":"old","blockid":"b","dir":` + jsonStr(dir) + `,"goal":"g","stage":"building","attempt":1,"maxattempts":3,
		"worktree":"/tmp/w","branch":"office/g","team":[{"id":"planner","role":"planner","name":"Ana","engine":"claude","title":"Product Owner - Planner"},
		{"id":"builder","role":"builder","name":"Beto","engine":"claude"},{"id":"reviewer","role":"reviewer","name":"Duda","engine":"codex"},
		{"id":"cpo","role":"cpo","name":"Caio","title":"CPO","engine":"claude"},{"id":"builder2","role":"builder","name":"Teo","engine":"claude"}],
		"plan":{"summary":"s","tasks":["a","b"],"criteria":["c"]},
		"hire":{"askedby":"planner","reason":"r","tasks":[2],"state":"accepted","agentid":"builder2","worktree":"/tmp/w-2","branch":"office/g-2"}}`
	os.MkdirAll(getRunDir("old"), 0700)
	os.WriteFile(filepath.Join(getRunDir("old"), runFileName), []byte(old), 0600)
	m := &manager{runs: make(map[string]*runState)}
	m.loadRuns()
	run := m.getRun("old").snapshot()
	second := getAgent(run, "builder2")
	if run.Hire != nil || !canEdit(run, second) || isTechLead(run, "builder2") || agentWorkDir(run, second) != "/tmp/w-2" || getAgent(run, "planner").Name != "Ana" {
		t.Fatalf("%+v", run.Parts)
	}
	for _, agent := range run.Team {
		if makeSystemPrompt(run, agent) == "" || makeBrief(run, agent) == "" {
			t.Fatal(agent.Id)
		}
	}
	makeSkipList(run)
}

func TestBothCopiesAreJoined(t *testing.T) {
	ctx := context.Background()
	for _, conflict := range []bool{false, true} {
		rs := makePartsRun(t, secondDev)
		run := rs.run
		if err := prepareCopy(ctx, run, run.Parts[0]); err != nil {
			t.Fatal(err)
		}
		writeFile(t, run.Worktree, "api.txt", "first\n")
		writeFile(t, run.Parts[0].Worktree, "screen.txt", "second\n")
		if conflict {
			writeFile(t, run.Parts[0].Worktree, "api.txt", "other\n")
		}
		for _, id := range []string{"developer", "builder"} {
			if err := callTool(rs, id, Tool_SubmitWork, toolArgs{Summary: id + " done"}); err != nil {
				t.Fatal(err)
			}
		}
		expectStage(t, rs, wshrpc.OfficeStage_Merging)
		rs.joinCopies(rs.epoch)
		if readFile(t, run.Worktree, "screen.txt") != "second\n" || !strings.Contains(rs.run.WorkSummary, "Caio: developer done") {
			t.Fatalf("summary=%q", rs.run.WorkSummary)
		}
		if head, _ := gitLine(ctx, run.Worktree, "rev-parse", "HEAD"); head != run.BaseCommit {
			t.Fatal("the temporary commits are still there")
		}
		if conflict {
			expectStage(t, rs, wshrpc.OfficeStage_Merging)
			if onTurn(rs.run) != "builder" || strings.Join(rs.run.Parts[0].Conflicts, " ") != "api.txt" {
				t.Fatalf("turn=%s conflicts=%v", onTurn(rs.run), rs.run.Parts[0].Conflicts)
			}
			mustAct(t, rs, wshrpc.OfficeAction_Stop, "")(rs.epoch)
			mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
			if err := callTool(rs, "builder", Tool_SubmitWork, toolArgs{Summary: "joined"}); err == nil {
				t.Fatal("conflict marks were accepted")
			}
			writeFile(t, run.Worktree, "api.txt", "first and other\n")
			if err := callTool(rs, "builder", Tool_SubmitWork, toolArgs{Summary: "joined"}); err != nil {
				t.Fatal(err)
			}
		}
		rs.closing.Wait()
		snap := rs.snapshot()
		if snap.Stage != wshrpc.OfficeStage_Testing && snap.Stage != wshrpc.OfficeStage_Reviewing {
			t.Fatalf("stage=%s", snap.Stage)
		}
		dropCopyBranches(ctx, snap)
		if out, _ := gitLine(ctx, run.Dir, "branch", "--list", run.Parts[0].Branch); out != "" {
			t.Fatal("the second branch is still there")
		}
	}
}

func TestStoppingWhileJoiningLosesNothing(t *testing.T) {
	ctx := context.Background()
	rs := makePartsRun(t, secondDev)
	run := rs.run
	if err := prepareCopy(ctx, run, run.Parts[0]); err != nil {
		t.Fatal(err)
	}
	writeFile(t, run.Worktree, "api.txt", "first\n")
	writeFile(t, run.Parts[0].Worktree, "api.txt", "other\n")
	callTool(rs, "developer", Tool_SubmitWork, toolArgs{Summary: "b"})
	callTool(rs, "builder", Tool_SubmitWork, toolArgs{Summary: "a"})
	// cut short in the middle of the merge
	commitWork(ctx, partCopy(run, run.Parts[0]), "x", true)
	commitWork(ctx, run, "x", true)
	runGit(ctx, run.Worktree, "merge", "--no-commit", "--no-ff", run.Parts[0].Branch)
	epoch := rs.epoch
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")(rs.epoch)
	rs.joinCopies(epoch)
	if rs.run.Interrupted == "" || rs.run.Parts[0].State != wshrpc.OfficePart_Accepted {
		t.Fatalf("interrupted=%q part=%+v", rs.run.Interrupted, rs.run.Parts[0])
	}
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")(rs.epoch)
	if snap := rs.snapshot(); onTurn(snap) != "builder" || strings.Count(readFile(t, run.Worktree, "api.txt"), "<<<<<<<") != 1 {
		t.Fatalf("turn=%s\n%s", onTurn(snap), readFile(t, run.Worktree, "api.txt"))
	}
}

func TestCancelKeepsBothParts(t *testing.T) {
	ctx := context.Background()
	rs := makePartsRun(t, secondDev)
	run := rs.run
	if err := prepareCopy(ctx, run, run.Parts[0]); err != nil {
		t.Fatal(err)
	}
	writeFile(t, run.Parts[0].Worktree, "screen.txt", "second\n")
	mustAct(t, rs, wshrpc.OfficeAction_Cancel, "")(rs.epoch)
	if out, _ := gitLine(ctx, run.Dir, "ls-tree", "--name-only", run.Parts[0].Branch); out != "screen.txt" {
		t.Fatalf("saved %q", out)
	}
	// the next goal takes the same folder
	next := cloneRun(run)
	next.Parts[0].Branch = "office/next-2"
	if err := prepareCopy(ctx, next, next.Parts[0]); err != nil || fileExists(filepath.Join(run.Parts[0].Worktree, "screen.txt")) {
		t.Fatalf("err=%v", err)
	}
}

func TestNotesReachTheAgentsAndTheLeader(t *testing.T) {
	rs := makePartsRun(t, secondDev)
	note := toolArgs{To: "developer", Text: "api.go: Load takes a context now"}
	if err := callTool(rs, "builder", Tool_SendNote, note); err != nil {
		t.Fatal(err)
	}
	if err := callTool(rs, "developer", Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Parts[0].Summary != "" {
		t.Fatal("the work was taken before the developer read the note")
	}
	if err := callTool(rs, "developer", Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil || rs.run.Parts[0].Summary == "" {
		t.Fatalf("err=%v", err)
	}
	if err := callTool(rs, "builder", Tool_SendNote, toolArgs{To: "planner", Text: "Is the old format needed?"}); err != nil {
		t.Fatal(err)
	}
	if getTurn(rs.run, "planner") == nil || rs.run.LeadCalls != 1 {
		t.Fatal("the leader wasn't called")
	}
	if brief := makeBrief(rs.run, getAgent(rs.run, "planner")); !strings.Contains(brief, "old format") {
		t.Fatal(brief)
	}
	if err := callTool(rs, "planner", Tool_SendNote, toolArgs{To: "builder", Text: "No, drop it"}); err != nil {
		t.Fatal(err)
	}
	rs.agents["planner"].launched = true
	rs.handleHook(rs.run, "planner", Hook_Stop, "")
	if getTurn(rs.run, "planner") != nil || rs.agents["planner"].launched || rs.run.Stage != wshrpc.OfficeStage_Building {
		t.Fatal("the leader didn't go back to rest")
	}
	if !strings.Contains(takeNotes(rs.run, "builder"), "drop it") || takeNotes(rs.run, "builder") != "" {
		t.Fatal("the answer didn't arrive once")
	}
	for i := 0; i < maxNotesPerRound; i++ {
		callTool(rs, "builder", Tool_SendNote, note)
	}
	if err := callTool(rs, "builder", Tool_SendNote, note); err == nil {
		t.Fatal("notes aren't limited")
	}
}

func TestTheLeaderLooksAtLongWorkOnce(t *testing.T) {
	rs := makePartsRun(t, secondDev)
	rs.checkProgress()
	if rs.snapshot().LeadCalls != 0 {
		t.Fatal("called too early")
	}
	rs.run.ActiveMs += leadCheckAfter.Milliseconds()
	rs.checkProgress()
	rs.checkProgress()
	if run := rs.snapshot(); run.LeadCalls != 1 || getTurn(run, "planner") == nil {
		t.Fatalf("calls=%d", run.LeadCalls)
	}
}

func TestSubagentsAreLimited(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, "builder")
	for i := 0; i < maxHelpers; i++ {
		if reason := rs.askForHelper(rs.run, "builder"); reason != "" {
			t.Fatal(reason)
		}
		rs.countHelper(rs.run, "builder", string(rune('a'+i)), true)
	}
	if rs.askForHelper(rs.run, "builder") == "" || getAgent(rs.run, "builder").Helpers != maxHelpers {
		t.Fatal("too many subagents")
	}
	rs.countHelper(rs.run, "builder", "a", false)
	if rs.askForHelper(rs.run, "builder") != "" {
		t.Fatal("a free place wasn't noticed")
	}
	rs.agents["builder"].helperStarts = []time.Time{time.Now().Add(-time.Hour)}
	if rs.askForHelper(rs.run, "builder") != "" || !slices.Contains([]int{2, 3, 4, 5, 6, 7, 8}, autoActive()) {
		t.Fatal("a subagent that never started still counts")
	}
}
