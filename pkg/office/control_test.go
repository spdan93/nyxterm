// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func useRuns(t *testing.T, runs ...*runState) {
	t.Helper()
	old := mgr
	mgr = &manager{runs: make(map[string]*runState)}
	for _, rs := range runs {
		mgr.runs[rs.run.RunId] = rs
	}
	t.Cleanup(func() { mgr = old })
}

func mustAct(t *testing.T, rs *runState, action string, text string) effect {
	t.Helper()
	rs.lock.Lock()
	defer rs.lock.Unlock()
	eff, err := rs.userAction(rs.run, action, text, nil)
	if err != nil {
		t.Fatalf("%s: %v", action, err)
	}
	return eff
}

func TestStopAndResumeKeepThePlace(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	rs.run.Feedback = "fix the tests"
	rs.run.Attempt = 2
	epoch := rs.epoch
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")
	if rs.run.Stopped != wshrpc.OfficeStopped_User || rs.epoch == epoch || rs.isBusy() {
		t.Fatalf("stopped=%q epoch=%d busy=%v", rs.run.Stopped, rs.epoch, rs.isBusy())
	}
	// what the dying program still sends must not start the office again
	rs.handleHook(rs.run, wshrpc.OfficeRole_Builder, Hook_Working, "")
	rs.agentRecovered(rs.run, wshrpc.OfficeRole_Builder)
	if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_SubmitWork, toolArgs{Summary: "late"}); err == nil || rs.run.Interrupted == "" {
		t.Fatal("a stopped office went on")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
	if rs.run.Stage != wshrpc.OfficeStage_Building || rs.run.Feedback != "fix the tests" || rs.run.Attempt != 2 || rs.run.Stopped != "" {
		t.Fatalf("%+v", rs.run)
	}
	if !rs.agents[wshrpc.OfficeRole_Builder].launched {
		t.Fatal("the developer wasn't opened again")
	}
}

func TestStopKeepsAPendingQuestion(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, wshrpc.OfficeRole_Planner)
	if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_AskUser, toolArgs{Question: "Which one?"}); err != nil {
		t.Fatal(err)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Stop, "")
	rs.markRestarted()
	if rs.run.Question == nil || rs.run.Interrupted != "" {
		t.Fatalf("question=%v interrupted=%q", rs.run.Question, rs.run.Interrupted)
	}
	mustAct(t, rs, wshrpc.OfficeAction_Answer, "The first")
	if !rs.agents[wshrpc.OfficeRole_Planner].launched || !strings.Contains(rs.run.Feedback, "The first") {
		t.Fatal("the answer didn't reach the planner")
	}
	if rs.getStageCtx().Err() != nil {
		t.Fatal("the stage can't run commands any more")
	}
}

func TestStopEndsCommandsAndTheirChildren(t *testing.T) {
	t.Setenv("SHELL", "/bin/bash")
	dir := t.TempDir()
	ctx, cancelFn := context.WithCancel(context.Background())
	done := make(chan bool)
	go func() {
		runUserCommand(ctx, dir, "setsid sleep 4321 & echo $! > pid; sleep 4322", testTimeout)
		close(done)
	}()
	pidFile := filepath.Join(dir, "pid")
	for i := 0; i < 100; i++ {
		if data, _ := os.ReadFile(pidFile); len(data) > 1 {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	time.Sleep(200 * time.Millisecond)
	cancelFn()
	<-done
	time.Sleep(200 * time.Millisecond)
	if out, _ := exec.Command("pgrep", "-f", "sleep 432[12]").Output(); len(out) > 0 {
		t.Fatalf("still running: %s", out)
	}
}

func TestTwoGoalsShareTheFolder(t *testing.T) {
	ctx := context.Background()
	first := makeTestRun(t, wshrpc.OfficeStage_Building)
	secondRun := cloneRun(first.run)
	secondRun.RunId, secondRun.Branch, secondRun.OpenedTs = "second", "office/second", 5
	second := makeRunState(secondRun)
	useRuns(t, first, second)
	file := filepath.Join(first.run.Worktree, "a.txt")
	os.WriteFile(file, []byte("first"), 0600)
	setTurn(first, wshrpc.OfficeRole_Builder)
	if err := mgr.checkFree(second.run); err == nil {
		t.Fatal("two goals could work in the same folder")
	}
	mustAct(t, first, wshrpc.OfficeAction_Lobby, "")(first.epoch)
	if !first.run.Parked {
		t.Fatal("the goal wasn't put away")
	}
	second.run.Interrupted = "x"
	if err := mgr.checkFree(second.run); err != nil {
		t.Fatal(err)
	}
	if swapped, err := second.claimWorktree(ctx); err != nil || !swapped {
		t.Fatalf("swapped=%v err=%v", swapped, err)
	}
	if fileExists(file) || first.run.WipCommit == "" {
		t.Fatalf("the first goal's files weren't put away (wip=%q)", first.run.WipCommit)
	}
	os.WriteFile(filepath.Join(first.run.Worktree, "b.txt"), []byte("second"), 0600)
	if _, err := first.claimWorktree(ctx); err != nil {
		t.Fatal(err)
	}
	if !fileExists(file) || fileExists(filepath.Join(first.run.Worktree, "b.txt")) || first.run.WipCommit != "" {
		t.Fatal("the first goal's files didn't come back")
	}
	if head, _ := gitLine(ctx, first.run.Worktree, "rev-parse", "HEAD"); head != first.run.BaseCommit {
		t.Fatal("the temporary commit is still on the branch")
	}
	// ending the goal that lost the folder must not take the other one's files
	mustAct(t, second, wshrpc.OfficeAction_Cancel, "")(second.epoch)
	if out, _ := gitLine(ctx, first.run.Dir, "ls-tree", "--name-only", second.run.Commit); out != "b.txt" {
		t.Fatalf("saved %q", out)
	}
	if !fileExists(file) {
		t.Fatal("the first goal lost its files")
	}
}

func TestCostLimitStopsTheOffice(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	rs.run.CostLimit = 1
	builder := getAgentByRole(rs.run, wshrpc.OfficeRole_Builder)
	builder.Usage = &wshrpc.OfficeUsage{CostUsd: 0.99}
	rs.tickMeter(time.Now())
	if rs.run.Interrupted != "" {
		t.Fatal("stopped too early")
	}
	builder.Usage.CostUsd = 1
	builder.SessionUsage = &wshrpc.OfficeUsage{CostUsd: 1}
	rs.tickMeter(time.Now())
	if rs.snapshot().Stopped != wshrpc.OfficeStopped_Limit {
		t.Fatal("the limit didn't stop the office")
	}
	rs.closing.Wait()
	if _, err := rs.userAction(rs.run, wshrpc.OfficeAction_Resume, "", nil); err == nil {
		t.Fatal("resumed over the limit")
	}
	rs.run.CostLimit = 2
	mustAct(t, rs, wshrpc.OfficeAction_Resume, "")
}

func TestClaudeUsage(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, wshrpc.OfficeRole_Planner)
	planner := getAgentByRole(rs.run, wshrpc.OfficeRole_Planner)
	transcript := filepath.Join(t.TempDir(), "s1.jsonl")
	line := func(id string, out int) string {
		return fmt.Sprintf(`{"type":"assistant","message":{"id":"%s","usage":{"input_tokens":10,"cache_creation_input_tokens":5,"cache_read_input_tokens":100,"output_tokens":%d}}}`+"\n", id, out)
	}
	// one answer is written in several lines
	os.WriteFile(transcript, []byte(line("a", 1)+line("a", 7)+`{"type":"user"}`+"\n"+line("b", 3)[:20]), 0600)
	os.MkdirAll(filepath.Join(strings.TrimSuffix(transcript, ".jsonl"), "subagents"), 0700)
	os.WriteFile(filepath.Join(strings.TrimSuffix(transcript, ".jsonl"), "subagents", "agent-1.jsonl"), []byte(line("c", 2)), 0600)
	status := func(cost float64) {
		t.Helper()
		if err := rs.handleStatusLine(planner.Id, fmt.Sprintf(`{"sessionid":"s1","transcript":%q,"costusd":%g,"limits":[{"engine":"claude","window":"5h","usedpct":12}]}`, transcript, cost)); err != nil {
			t.Fatal(err)
		}
	}
	status(0.5)
	rs.readUsage(planner.Id)
	rs.readUsage(planner.Id)
	want := wshrpc.OfficeUsage{InputTokens: 30, CachedTokens: 200, OutputTokens: 9, CostUsd: 0.5}
	if *planner.Usage != want || len(rs.run.Limits) != 1 {
		t.Fatalf("%+v limits=%d", *planner.Usage, len(rs.run.Limits))
	}
	// reopened without the last answer
	status(0.4)
	if math.Abs(planner.Usage.CostUsd-0.4) > 1e-9 {
		t.Fatalf("%+v", *planner.Usage)
	}
	status(0.5)
	// reopened, counting from zero
	status(0)
	status(0.1)
	if math.Abs(planner.Usage.CostUsd-0.6) > 1e-9 || planner.Usage.InputTokens != 30 {
		t.Fatalf("%+v", *planner.Usage)
	}
	if args, _ := makeClaudeArgs(rs.run, planner, t.TempDir(), resumePrompt); !strings.Contains(strings.Join(args, " "), "--resume s1 -- "+resumePrompt) {
		t.Fatalf("%v", args)
	}
	planner.SessionId = "--dangerously-skip-permissions"
	if hasConversation(planner) {
		t.Fatal("an option was taken as a conversation id")
	}
	forgetSession(planner)
	sumAgentUsage(planner)
	if math.Abs(planner.Usage.CostUsd-0.6) > 1e-9 || hasConversation(planner) {
		t.Fatalf("%+v", *planner.Usage)
	}
}

func TestCodexUsage(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	reviewer := getAgentByRole(rs.run, wshrpc.OfficeRole_Reviewer)
	setTurn(rs, reviewer.Id)
	rs.agents[reviewer.Id].launchTs = time.Now().UnixMilli()
	home := t.TempDir()
	t.Setenv("CODEX_HOME", home)
	dir := filepath.Join(home, "sessions", time.Now().Format("2006/01/02"))
	os.MkdirAll(dir, 0700)
	count := func(total int, last int) string {
		usage := `{"input_tokens":%d,"cached_input_tokens":0,"output_tokens":0}`
		return fmt.Sprintf(`{"type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":`+usage+`,"last_token_usage":`+usage+
			`},"rate_limits":{"primary":{"used_percent":40,"window_minutes":300,"resets_at":5},"secondary":{"used_percent":3,"window_minutes":10080}}}}`+"\n", total, last)
	}
	write := func(name string, meta string, marker string, rest string) {
		os.WriteFile(filepath.Join(dir, "rollout-"+name+".jsonl"), []byte(`{"type":"session_meta","payload":`+meta+"}\n"+
			`{"type":"response_item","payload":{"text":"`+marker+`"}}`+"\n"+`{"type":"turn_context","payload":{"model":"gpt-6.1-sol"}}`+"\n"+rest), 0600)
	}
	write("1", `{"id":"other","session_id":"other"}`, "something else", count(9000000, 9000000))
	write("2", `{"id":"mine","session_id":"mine"}`, codexMarker(rs.run, reviewer), count(200000, 200000)+count(200000, 200000)+count(500000, 300000))
	write("3", `{"id":"child","session_id":"mine"}`, codexMarker(rs.run, reviewer), count(100000, 100000))
	rs.readUsage(reviewer.Id)
	// 200k and 100k at $2, 300k at the long context price of $4
	if reviewer.SessionId != "mine" || reviewer.Usage.InputTokens != 600000 || math.Abs(reviewer.Usage.CostUsd-1.8) > 1e-9 {
		t.Fatalf("session=%q %+v", reviewer.SessionId, reviewer.Usage)
	}
	if len(rs.run.Limits) != 2 || rs.run.Limits[0].Window != "5h" || rs.run.Limits[1].Window != "7d" {
		t.Fatalf("%+v", rs.run.Limits)
	}
	if args := strings.Join(makeCodexArgs(rs.run, reviewer, resumePrompt), " "); !strings.HasPrefix(args, "codex resume ") || !strings.HasSuffix(args, "-- mine "+resumePrompt) {
		t.Fatal(args)
	}
}
