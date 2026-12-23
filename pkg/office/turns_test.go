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
	rs.run.MaxActive = 3
	startGoal(rs)
	if got := workingIds(rs.run); got != "architect designer cpo" {
		t.Fatalf("working: %s", got)
	}
	if err := callTool(rs, "coo", Tool_SubmitOpinion, toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "x"}); err == nil {
		t.Fatal("an agent without a place handed in work")
	}
	if err := playTurn(rs, "designer", nil); err != nil {
		t.Fatal(err)
	}
	if got := workingIds(rs.run); got != "architect cpo coo" {
		t.Fatalf("working: %s", got)
	}
	expectTurns(t, playGoal(t, rs, nil), "architect cpo coo planner")
}

func TestOneProblemDoesNotStopTheOthers(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect, wshrpc.OfficeRole_Designer, wshrpc.OfficeRole_Cpo)
	rs.run.MaxActive = 2
	startGoal(rs)
	rs.handleHook(rs.run, "architect", Hook_Failed, "no more credits")
	if rs.run.Interrupted != "" || workingIds(rs.run) != "designer cpo" {
		t.Fatalf("interrupted=%q working=%s", rs.run.Interrupted, workingIds(rs.run))
	}
	if err := callTool(rs, "designer", Tool_AskUser, toolArgs{Question: "Which color?"}); err != nil {
		t.Fatal(err)
	}
	if !isRunning(rs.run) {
		t.Fatal("the question of one agent stopped the others")
	}
	if err := playTurn(rs, "cpo", nil); err != nil {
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

// makeHireRun leaves the office at the question about the second developer.
func makeHireRun(t *testing.T, autonomous bool) *runState {
	t.Helper()
	rs := makeTeamRun(t)
	rs.run.MaxActive = 3
	rs.run.Autonomous = autonomous
	startGoal(rs)
	plan := toolArgs{Summary: "plan", Tasks: []string{"api", "screen", "docs"}, Criteria: []string{"c"}, HireTasks: []int{2, 3}, HireReason: "Two fronts"}
	for _, bad := range [][]int{{0}, {4}, {1, 2, 3}} {
		args := plan
		args.HireTasks = bad
		if err := callTool(rs, "planner", Tool_SubmitPlan, args); err == nil {
			t.Fatalf("accepted %v", bad)
		}
	}
	if err := callTool(rs, "planner", Tool_SubmitPlan, plan); err != nil {
		t.Fatal(err)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	return rs
}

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

func TestTheUserDecidesAboutTheSecondDeveloper(t *testing.T) {
	rs := makeHireRun(t, false)
	expectStage(t, rs, wshrpc.OfficeStage_Hiring)
	mustAct(t, rs, wshrpc.OfficeAction_Reject, "")
	if getAgent(rs.run, hiredAgentId) != nil || onTurn(rs.run) != "builder" {
		t.Fatal("the second developer came anyway")
	}
	rs = makeHireRun(t, true)
	expectStage(t, rs, wshrpc.OfficeStage_Building)
	if workingIds(rs.run) != "builder builder2" {
		t.Fatalf("working=%s", workingIds(rs.run))
	}
	first, second := makeBrief(rs.run, getAgent(rs.run, "builder")), makeBrief(rs.run, getAgent(rs.run, "builder2"))
	if !strings.Contains(first, "Do only these tasks: 1.") || !strings.Contains(second, "Do only these tasks: 2, 3.") {
		t.Fatalf("%s\n---\n%s", first, second)
	}
	if canHire(rs.run) {
		t.Fatal("a third developer could come")
	}
	rs.run.MaxActive = 1
	if args := (toolArgs{HireTasks: []int{1}, HireReason: "x"}); askForHire(rs.run, "planner", args) != nil {
		t.Fatal("asking without a free place should be ignored")
	}
}

func TestBothCopiesAreJoined(t *testing.T) {
	ctx := context.Background()
	for _, conflict := range []bool{false, true} {
		rs := makeHireRun(t, true)
		run := rs.run
		if err := prepareSecondCopy(ctx, run); err != nil {
			t.Fatal(err)
		}
		writeFile(t, run.Worktree, "api.txt", "first\n")
		writeFile(t, run.Hire.Worktree, "screen.txt", "second\n")
		if conflict {
			writeFile(t, run.Hire.Worktree, "api.txt", "other\n")
		}
		for _, id := range []string{"builder2", "builder"} {
			if err := callTool(rs, id, Tool_SubmitWork, toolArgs{Summary: id + " done"}); err != nil {
				t.Fatal(err)
			}
		}
		expectStage(t, rs, wshrpc.OfficeStage_Merging)
		rs.joinCopies(rs.epoch)
		if readFile(t, run.Worktree, "screen.txt") != "second\n" || !strings.Contains(rs.run.WorkSummary, "Teo: builder2 done") {
			t.Fatalf("summary=%q", rs.run.WorkSummary)
		}
		if head, _ := gitLine(ctx, run.Worktree, "rev-parse", "HEAD"); head != run.BaseCommit {
			t.Fatal("the temporary commits are still there")
		}
		if conflict {
			expectStage(t, rs, wshrpc.OfficeStage_Merging)
			if onTurn(rs.run) != "builder" || strings.Join(rs.run.Hire.Conflicts, " ") != "api.txt" {
				t.Fatalf("turn=%s conflicts=%v", onTurn(rs.run), rs.run.Hire.Conflicts)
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
		dropSecondBranch(ctx, snap)
		if out, _ := gitLine(ctx, run.Dir, "branch", "--list", run.Hire.Branch); out != "" {
			t.Fatal("the second branch is still there")
		}
	}
}

func TestStoppingWhileJoiningLosesNothing(t *testing.T) {
	ctx := context.Background()
	rs := makeHireRun(t, true)
	run := rs.run
	if err := prepareSecondCopy(ctx, run); err != nil {
		t.Fatal(err)
	}
	writeFile(t, run.Worktree, "api.txt", "first\n")
	writeFile(t, run.Hire.Worktree, "api.txt", "other\n")
	callTool(rs, "builder2", Tool_SubmitWork, toolArgs{Summary: "b"})
	callTool(rs, "builder", Tool_SubmitWork, toolArgs{Summary: "a"})
	// cut short in the middle of the merge
	commitWork(ctx, secondCopy(run), "x", true)
	commitWork(ctx, run, "x", true)
	runGit(ctx, run.Worktree, "merge", "--no-commit", "--no-ff", run.Hire.Branch)
	epoch := rs.epoch
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")(rs.epoch)
	rs.joinCopies(epoch)
	if rs.run.Interrupted == "" || rs.run.Hire.State != wshrpc.OfficeHire_Merged || len(rs.run.Hire.Conflicts) != 1 {
		t.Fatalf("interrupted=%q hire=%+v", rs.run.Interrupted, rs.run.Hire)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")(rs.epoch)
	if snap := rs.snapshot(); onTurn(snap) != "builder" || strings.Count(readFile(t, run.Worktree, "api.txt"), "<<<<<<<") != 1 {
		t.Fatalf("turn=%s\n%s", onTurn(snap), readFile(t, run.Worktree, "api.txt"))
	}
}

func TestCancelKeepsBothParts(t *testing.T) {
	ctx := context.Background()
	rs := makeHireRun(t, true)
	run := rs.run
	if err := prepareSecondCopy(ctx, run); err != nil {
		t.Fatal(err)
	}
	writeFile(t, run.Hire.Worktree, "screen.txt", "second\n")
	mustAct(t, rs, wshrpc.OfficeAction_Cancel, "")(rs.epoch)
	if out, _ := gitLine(ctx, run.Dir, "ls-tree", "--name-only", run.Hire.Branch); out != "screen.txt" {
		t.Fatalf("saved %q", out)
	}
	// the next goal takes the same folder
	next := cloneRun(run)
	next.Hire.Branch = "office/next-2"
	if err := prepareSecondCopy(ctx, next); err != nil || fileExists(filepath.Join(run.Hire.Worktree, "screen.txt")) {
		t.Fatalf("err=%v", err)
	}
}

func TestNotesReachTheAgentsAndTheLeader(t *testing.T) {
	rs := makeHireRun(t, true)
	note := toolArgs{To: "builder2", Text: "api.go: Load takes a context now"}
	if err := callTool(rs, "builder", Tool_SendNote, note); err != nil {
		t.Fatal(err)
	}
	if err := callTool(rs, "builder2", Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Hire.Summary != "" {
		t.Fatal("the work was taken before the developer read the note")
	}
	if err := callTool(rs, "builder2", Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil || rs.run.Hire.Summary == "" {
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
	rs := makeHireRun(t, true)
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
