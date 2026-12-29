// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func writeWork(t *testing.T, rs *runState, name string, text string) {
	t.Helper()
	path := filepath.Join(rs.run.Worktree, name)
	os.MkdirAll(filepath.Dir(path), 0700)
	if err := os.WriteFile(path, []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
}

func readWork(rs *runState, name string) string {
	data, _ := os.ReadFile(filepath.Join(rs.run.Worktree, name))
	return string(data)
}

func deliveredFiles(t *testing.T, rs *runState) string {
	t.Helper()
	out, err := gitLine(context.Background(), rs.run.Worktree, "diff", "--name-only", rs.run.BaseCommit, rs.run.TestedTree)
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(out, "\n", " ")
}

func TestWhatTheTestsCreateIsLeftOut(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Testing)
	writeWork(t, rs, "a.txt", "work\n")
	writeWork(t, rs, "node_modules/x/index.js", "x\n")
	rs.run.Generated = []string{dirPattern("node_modules")}
	rs.run.TestCmd = "mkdir -p coverage; date +%s%N >> coverage/r.txt; echo broken > README.md"
	readme, _ := gitLine(context.Background(), rs.run.Dir, "show", "HEAD:README.md")
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Reviewing || deliveredFiles(t, rs) != "a.txt" {
		t.Fatalf("stage=%s files=%s", rs.run.Stage, deliveredFiles(t, rs))
	}
	if readme != "" && strings.TrimSpace(readWork(rs, "README.md")) != readme {
		t.Fatal("a file that the tests changed wasn't put back")
	}
	// the reviewer runs them again, which used to start the tests over without end
	runUserCommand(context.Background(), rs.run.Worktree, "date +%s%N >> coverage/r.txt; echo 1 > screenshot.png", testTimeout)
	rs.finishReview(rs.epoch, &wshrpc.OfficeReview{Approved: true})
	if rs.run.Stage == wshrpc.OfficeStage_Testing || rs.run.Retests != 0 || !isGenerated(rs.run, "screenshot.png") {
		t.Fatalf("stage=%s generated=%v", rs.run.Stage, rs.run.Generated)
	}
	keepFiles(rs.run, []string{"screenshot.png"})
	if isGenerated(rs.run, "screenshot.png") {
		t.Fatal("a file the developer wants stays out")
	}
}

func TestChangesAfterTheTestsEndAtSomePoint(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	rs.run.TestedTree = "old"
	for range maxRetests {
		rs.run.Stage = wshrpc.OfficeStage_Reviewing
		rs.applyReview(rs.run, &wshrpc.OfficeReview{Approved: true}, "new")
		if rs.run.Stage != wshrpc.OfficeStage_Testing {
			t.Fatalf("stage=%s", rs.run.Stage)
		}
	}
	rs.run.Stage = wshrpc.OfficeStage_Reviewing
	rs.applyReview(rs.run, &wshrpc.OfficeReview{Approved: true}, "new")
	if rs.run.Moment != wshrpc.OfficeMoment_Stuck {
		t.Fatalf("stage=%s moment=%s", rs.run.Stage, rs.run.Moment)
	}
}

func TestLeftoversDontBlockTheNextGoal(t *testing.T) {
	ctx := context.Background()
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	writeWork(t, rs, "a.txt", "work\n")
	writeWork(t, rs, "coverage/r.txt", "x\n")
	rs.run.Generated = []string{"coverage"}
	useRuns(t, rs)
	commit, err := commitWork(ctx, rs.run, "done", true)
	if err != nil {
		t.Fatal(err)
	}
	if files, _ := gitLine(ctx, rs.run.Worktree, "show", "--name-only", "--format=", commit); files != "a.txt" {
		t.Fatalf("committed %q", files)
	}
	next := cloneRun(rs.run)
	next.RunId, next.Branch, next.Generated = "next", "office/next", nil
	if _, err := prepareWorktree(ctx, next); err != nil {
		t.Fatal(err)
	}
	writeWork(t, rs, "b.txt", "unsaved\n")
	if _, err := prepareWorktree(ctx, rs.run); err == nil {
		t.Fatal("unsaved work was ignored")
	}
}

func TestOldFailuresAreForTheUser(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Preparing)
	rs.run.TestCmd = "echo old failure; exit 1"
	rs.prepare(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Baseline {
		t.Fatalf("stage=%s", rs.run.Stage)
	}
	if kind, _ := getNeed(rs.run); kind != notify_Tests {
		t.Fatalf("the user isn't told: %q", kind)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	if !comparesFailures(rs.run) || rs.run.Stage == wshrpc.OfficeStage_Baseline {
		t.Fatalf("stage=%s old=%s", rs.run.Stage, rs.run.OldFailures)
	}
	writeWork(t, rs, "a.txt", "work\n")
	rs.run.Stage = wshrpc.OfficeStage_Building
	rs.enterTesting(rs.run)
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Reviewing {
		t.Fatalf("stage=%s", rs.run.Stage)
	}
	brief := makeBrief(rs.run, getAgentByRole(rs.run, wshrpc.OfficeRole_Reviewer))
	if strings.Count(brief, "old failure") < 2 || !strings.Contains(brief, "Before the work") {
		t.Fatal("the reviewer can't compare")
	}
	rs.run.OldFailures = wshrpc.OfficeOldFailures_Fix
	rs.enterTesting(rs.run)
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Building {
		t.Fatalf("stage=%s", rs.run.Stage)
	}
}

func TestOldFailuresWithoutTheUsersOk(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Preparing)
	rs.run.TestCmd, rs.run.AutoPlan = "exit 1", true
	rs.prepare(rs.epoch)
	if rs.run.Stage == wshrpc.OfficeStage_Baseline || !comparesFailures(rs.run) {
		t.Fatalf("stage=%s old=%s", rs.run.Stage, rs.run.OldFailures)
	}
}

func TestAnAgentWhoGivesUpNeedsTheUser(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	setTurn(rs, wshrpc.OfficeRole_Reviewer)
	rt := rs.agents[wshrpc.OfficeRole_Reviewer]
	rt.launched, rt.gotTask, rt.nudges = true, true, maxNudges
	rs.agentStopped(rs.run, getAgent(rs.run, wshrpc.OfficeRole_Reviewer), rt)
	if kind, _ := getNeed(rs.run); kind != notify_Stopped || rs.run.Interrupted == "" {
		t.Fatalf("need=%q interrupted=%q", kind, rs.run.Interrupted)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
	if rs.run.Interrupted != "" || rt.nudges != 0 {
		t.Fatal("it can't be resumed")
	}
}

func TestCodexFailureIsReadFromItsFile(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	setTurn(rs, wshrpc.OfficeRole_Reviewer)
	agent := getAgent(rs.run, wshrpc.OfficeRole_Reviewer)
	path := filepath.Join(t.TempDir(), "rollout.jsonl")
	agent.Engine, agent.BlockId, agent.Transcript = wshrpc.OfficeEngine_Codex, "term", path
	rt := rs.agents[agent.Id]
	turnTs := time.Date(2026, 12, 28, 20, 30, 0, 0, time.UTC)
	rt.launched, rt.seen, rt.turnTs = true, true, turnTs.UnixMilli()
	agent.Status = wshrpc.OfficeAgentStatus_Working
	line := func(at time.Time, payload string) string {
		return fmt.Sprintf(`{"timestamp":%s,"type":"event_msg","payload":%s}`+"\n", jsonStr(at.Format(time.RFC3339Nano)), payload)
	}
	failed := `{"type":"task_complete","error":{"message":"unexpected status 402 Payment Required: Your payment failed."}}`
	read := func(text string) string {
		os.WriteFile(path, []byte(text), 0600)
		rs.readers[path] = &usageReader{engine: agent.Engine, path: path}
		if err := rs.readers[path].read(); err != nil {
			t.Fatal(err)
		}
		return rs.getWrittenFailure("term")
	}
	if got := read(line(turnTs.Add(-time.Minute), failed)); got != "" {
		t.Fatalf("the failure of an earlier turn counts: %q", got)
	}
	if got := read(line(turnTs.Add(time.Second), failed) + line(turnTs.Add(2*time.Second), `{"type":"task_started"}`)); got != "" {
		t.Fatalf("a new turn started: %q", got)
	}
	if got := read(line(turnTs.Add(time.Second), failed)); !strings.Contains(got, "payment failed") {
		t.Fatalf("%q", got)
	}
	rs.checkStalled("term", outputState{ts: 1})
	if agent.Engine != wshrpc.OfficeEngine_Claude && rs.run.Interrupted == "" {
		t.Fatal("nothing happened")
	}
}

func TestSlowWorkIsShownToTheUser(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	writeWork(t, rs, "a.txt", "1\n")
	now := time.Now()
	step := func(minutes int64) {
		rs.run.ActiveMs += minutes * 60000
		now = now.Add(time.Duration(minutes) * time.Minute)
		rs.checkConcern(now)
	}
	step(1)
	step(20)
	writeWork(t, rs, "a.txt", "changed\n")
	step(20)
	if rs.run.Concern != nil {
		t.Fatal("work that moves on was taken as stuck")
	}
	step(31)
	if kind, _ := getNeed(rs.run); rs.run.Concern == nil || kind != notify_Slow || rs.run.Interrupted != "" {
		t.Fatalf("concern=%v need=%q", rs.run.Concern, kind)
	}
	first := rs.run.Concern
	step(5)
	if rs.run.Concern != first {
		t.Fatal("the user is asked again before answering")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Wait, "")
	step(31)
	if rs.run.Concern != nil {
		t.Fatal("asked again too soon")
	}
	step(31)
	if rs.run.Concern == nil {
		t.Fatal("never asked again")
	}
}

func saveTestRun(t *testing.T, id string, text string) string {
	t.Helper()
	dir := getRunDir(id)
	os.MkdirAll(dir, 0700)
	t.Cleanup(func() { os.RemoveAll(dir) })
	path := filepath.Join(dir, runFileName)
	if err := os.WriteFile(path, []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestUnreadableGoalsAreShown(t *testing.T) {
	makeTestRepo(t)
	saveTestRun(t, "broken", `{"runid":"broken","goal":"x`)
	saveTestRun(t, "future", fmt.Sprintf(`{"version":%d,"runid":"future","goal":"From the future","stage":"done"}`, runVersion+1))
	old := saveTestRun(t, "old", `{"runid":"old","goal":"Old one","stage":"building","parked":true,"team":[]}`)
	useRuns(t)
	mgr.loadRuns()
	errorsById := make(map[string]string)
	for _, goal := range ListGoals() {
		errorsById[goal.RunId] = goal.Error
	}
	_, hasOld := errorsById["old"]
	if !hasOld || errorsById["broken"] == "" || errorsById["future"] == "" || errorsById["old"] != "" {
		t.Fatalf("%v", errorsById)
	}
	rs := mgr.getRun("old")
	if rs.run.Version != runVersion || rs.run.OldFailures != wshrpc.OfficeOldFailures_Fix {
		t.Fatalf("version=%d old=%q", rs.run.Version, rs.run.OldFailures)
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) { return nil, nil })
	kept, err := os.ReadFile(filepath.Join(filepath.Dir(old), "run.before-v2.json"))
	if err != nil || strings.Contains(string(kept), "version") {
		t.Fatalf("the old file wasn't kept: %v", err)
	}
}

func TestProcessesLeftFromACrashAreEnded(t *testing.T) {
	cmd := exec.Command("sleep", "60")
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	other := exec.Command("sleep", "60")
	if err := other.Start(); err != nil {
		t.Fatal(err)
	}
	defer other.Process.Kill()
	table := makeProcTable()
	procs := table.tree(cmd.Process.Pid)
	// another program that got the pid of one of ours
	procs[int32(other.Process.Pid)] = 1
	(&procBookType{byOwner: make(map[string]map[int32]int64)}).setOwned("term", procs)
	endLeftovers()
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		cmd.Process.Kill()
		t.Fatal("still running")
	}
	if len(makeProcTable().tree(other.Process.Pid)) == 0 {
		t.Fatal("ended a program that isn't ours")
	}
	if fileExists(filepath.Join(getOfficeDir(), procsFileName)) {
		t.Fatal("the list wasn't cleared")
	}
}

func TestDiagnosticsHaveNothingPrivate(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	secret := "sk-ant-" + strings.Repeat("a1", 20)
	rs.run.Goal = "The secret plan"
	addLog(rs.run, fromUser, "", "The secret plan")
	addLog(rs.run, wshrpc.OfficeRole_Builder, "", "I changed secret.go")
	rs.run.Interrupted = "Beto had to stop: bad key " + secret
	data, _ := json.Marshal(makeDiagnostics(rs.run, nil))
	for _, private := range []string{"secret plan", "secret.go", secret} {
		if strings.Contains(string(data), private) {
			t.Fatalf("%q is in the file", private)
		}
	}
	if !strings.Contains(string(data), "[hidden]") {
		t.Fatal(string(data))
	}
}

func TestIsNewer(t *testing.T) {
	for _, item := range []struct {
		version, than string
		want          bool
	}{{"2.1.10", "2.1.9", true}, {"2.1.9", "2.1.10", false}, {"2.1.9", "2.1.9", false}, {"", "2.1.9", false}, {"0.181.0", "0.180.0", true}, {"1.0.0", "", false}} {
		if got := isNewer(item.version, item.than); got != item.want {
			t.Errorf("isNewer(%q, %q) = %v", item.version, item.than, got)
		}
	}
}

// Saving happens on every step of every agent, so it has to stay far below what anybody notices.
func BenchmarkSaveLongGoal(b *testing.B) {
	run := &wshrpc.OfficeRun{RunId: "bench", BlockId: "bench", Goal: "x"}
	for i := range maxLogEntries {
		run.Log = append(run.Log, &wshrpc.OfficeLogEntry{Ts: int64(i), From: fromOffice, Text: strings.Repeat("words ", 40)})
	}
	for range 10 {
		run.Tests = append(run.Tests, &wshrpc.OfficeTestResult{Output: strings.Repeat("x", maxOutputTail)})
		run.Reviews = append(run.Reviews, &wshrpc.OfficeReview{Summary: strings.Repeat("words ", 300)})
	}
	rs := makeRunState(run)
	b.Cleanup(func() { os.RemoveAll(getRunDir("bench")) })
	for b.Loop() {
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) { return nil, nil })
	}
}
