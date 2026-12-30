// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// One folder for all tests, because work in the background can still save something when its test has ended.
func TestMain(m *testing.M) {
	dataDir, err := os.MkdirTemp("", "office-test")
	if err != nil {
		panic(err)
	}
	wavebase.DataHome_VarCache = dataDir
	// Git cleans up in the background after a fetch, while the folder of a test is being removed
	os.Setenv("GIT_CONFIG_COUNT", "2")
	os.Setenv("GIT_CONFIG_KEY_0", "maintenance.auto")
	os.Setenv("GIT_CONFIG_VALUE_0", "false")
	os.Setenv("GIT_CONFIG_KEY_1", "gc.auto")
	os.Setenv("GIT_CONFIG_VALUE_1", "0")
	officeExists = func(blockId string) bool { return blockId != "closed" }
	code := runWithMoves(m)
	os.RemoveAll(dataDir)
	os.Exit(code)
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

func useRuns(t *testing.T, runs ...*runState) {
	t.Helper()
	old := mgr
	mgr = &manager{runs: make(map[string]*runState)}
	for _, rs := range runs {
		mgr.runs[rs.run.RunId] = rs
	}
	t.Cleanup(func() { mgr = old })
}

func makeTestRepo(t *testing.T) string {
	t.Helper()
	// the office keeps the real path, and the temporary folder of Windows and macOS can be another name for it
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	os.RemoveAll(getOfficeDir())
	for _, args := range [][]string{
		{"init", "-q", "-b", "main"}, {"config", "user.name", "Dev"}, {"config", "user.email", "dev@example.com"},
		// Git cleans up in the background after a merge, while the folder is being removed
		{"config", "maintenance.auto", "false"}, {"config", "gc.auto", "0"},
		{"commit", "-q", "--allow-empty", "-m", "start"},
	} {
		cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
	}
	return dir
}

func makeTestRun(t *testing.T, stage string) *runState {
	t.Helper()
	dir := makeTestRepo(t)
	team, err := pickTeam(defaultRoster())
	if err != nil {
		t.Fatal(err)
	}
	base, err := gitLine(context.Background(), dir, "rev-parse", "HEAD")
	if err != nil {
		t.Fatal(err)
	}
	run := &wshrpc.OfficeRun{RunId: "test", BlockId: "office", Dir: dir, Goal: "Do it", Stage: stage, Attempt: 1, MaxAttempts: maxAttempts,
		Team: team, Worktree: worktreePath(dir), Branch: "office/do-it-1", BaseCommit: base}
	if _, err := prepareWorktree(context.Background(), run); err != nil {
		t.Fatal(err)
	}
	return makeRunState(run)
}

func callTool(rs *runState, agentId string, tool string, args toolArgs) error {
	if tool == Tool_SubmitWork {
		if err := rs.readHandIn(agentId, &args); err != nil {
			return err
		}
	}
	_, _, err := rs.handleTool(rs.run, agentId, tool, args)
	return err
}

func mustAct(t *testing.T, rs *runState, action string, text string) effect {
	t.Helper()
	eff := mustActLocked(t, rs, action, text)
	if action == wshrpc.OfficeAction_Approve {
		// the planner is closed on the side
		rs.closing.Wait()
	}
	return eff
}

func mustActLocked(t *testing.T, rs *runState, action string, text string) effect {
	t.Helper()
	rs.lock.Lock()
	defer rs.lock.Unlock()
	eff, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: action, Text: text})
	if err != nil {
		t.Fatalf("%s: %v", action, err)
	}
	return eff
}

// onTurn returns the first agent that the stage waits for.
func onTurn(run *wshrpc.OfficeRun) string {
	for _, turn := range stageTurns(run) {
		if !turn.Waiting {
			return turn.AgentId
		}
	}
	return ""
}

func setTurn(rs *runState, agentId string) {
	rs.run.Turns = []*wshrpc.OfficeTurn{{AgentId: agentId}}
	rs.agents[agentId].launched = true
}

func TestOnlyTheAgentOnTurnCanReport(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	setTurn(rs, wshrpc.OfficeRole_Reviewer)
	approved := true
	args := toolArgs{Summary: "fine", Approved: &approved}
	if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_SubmitReview, args); err == nil {
		t.Fatal("the builder approved its own work")
	}
	if err := callTool(rs, wshrpc.OfficeRole_Reviewer, Tool_SubmitWork, args); err == nil {
		t.Fatal("submit_work was accepted during the review")
	}
	if err := callTool(rs, wshrpc.OfficeRole_Reviewer, Tool_SubmitReview, args); err != nil {
		t.Fatal(err)
	}
	if err := callTool(rs, wshrpc.OfficeRole_Reviewer, Tool_SubmitReview, args); err == nil {
		t.Fatal("a second review was accepted")
	}
}

func TestPlanNeedsTheUser(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, wshrpc.OfficeRole_Planner)
	if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_SubmitPlan, toolArgs{Summary: "plan"}); err == nil {
		t.Fatal("a plan without tasks was accepted")
	}
	plan := toolArgs{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b"}}
	if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_SubmitPlan, plan); err != nil {
		t.Fatal(err)
	}
	if rs.run.Stage != wshrpc.OfficeStage_PlanApproval || onTurn(rs.run) != "" {
		t.Fatalf("stage=%s turn=%s", rs.run.Stage, onTurn(rs.run))
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Reject, Text: " "}); err == nil {
		t.Fatal("an empty rejection was accepted")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	if rs.run.Stage != wshrpc.OfficeStage_Building || onTurn(rs.run) != wshrpc.OfficeRole_Builder {
		t.Fatalf("stage=%s turn=%s", rs.run.Stage, onTurn(rs.run))
	}
}

func TestCorrectionRoundsAreLimited(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Testing)
	for round := 2; round <= maxAttempts; round++ {
		rs.enterCorrection(rs.run, wshrpc.OfficeRework_Tests, "The tests still fail", "log")
		if round == maxAttempts {
			if rs.run.Moment != wshrpc.OfficeMoment_Direction || onTurn(rs.run) != wshrpc.OfficeRole_Planner {
				t.Fatalf("the leader wasn't called before the last round: %s", rs.run.Stage)
			}
			if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_SubmitOpinion, toolArgs{Verdict: wshrpc.OfficeVerdict_Ok, Summary: "Read the log"}); err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(rs.run.Feedback, "Read the log") {
				t.Fatalf("feedback=%q", rs.run.Feedback)
			}
		}
		if rs.run.Stage != wshrpc.OfficeStage_Building || rs.run.Attempt != round {
			t.Fatalf("round %d: stage=%s attempt=%d", round, rs.run.Stage, rs.run.Attempt)
		}
	}
	rs.enterCorrection(rs.run, wshrpc.OfficeRework_Tests, "The tests still fail", "log")
	if err := playTurn(rs, "planner", nil); err != nil {
		t.Fatal(err)
	}
	if rs.run.Stage != wshrpc.OfficeStage_Blocked {
		t.Fatalf("expected blocked, got %s", rs.run.Stage)
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Continue, Text: "use the other API"}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Attempt != 1 || !strings.Contains(rs.run.Feedback, "use the other API") {
		t.Fatalf("attempt=%d feedback=%q", rs.run.Attempt, rs.run.Feedback)
	}
}

func TestDeliveryRetestsWhenFilesChanged(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Delivery)
	ctx := context.Background()
	file := filepath.Join(rs.run.Worktree, "a.txt")
	os.WriteFile(file, []byte("one\n"), 0600)
	tree, err := snapshotTree(ctx, rs.run)
	if err != nil {
		t.Fatal(err)
	}
	rs.run.TestedTree = tree
	os.WriteFile(file, []byte("two\n"), 0600)
	if newTree, _ := snapshotTree(ctx, rs.run); newTree == tree {
		t.Fatal("the change was not noticed")
	}
	os.WriteFile(file, []byte("one\n"), 0600)
	rs.deliver(rs.epoch)
	run := rs.snapshot()
	if run.Stage != wshrpc.OfficeStage_Done || run.Commit == run.BaseCommit {
		t.Fatalf("stage=%s interrupted=%s", run.Stage, run.Interrupted)
	}
	if status, _ := gitLine(ctx, run.Dir, "status", "--porcelain"); status != "" {
		t.Fatalf("the user's own folder was touched: %s", status)
	}
	if head, _ := gitLine(ctx, run.Dir, "rev-parse", "main"); head != run.BaseCommit {
		t.Fatal("main moved")
	}
}

func TestWorktreeWithLeftoversIsNotDiscarded(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	file := filepath.Join(rs.run.Worktree, "left.txt")
	os.WriteFile(file, []byte("work"), 0600)
	next := cloneRun(rs.run)
	next.Branch = "office/next-2"
	if _, err := prepareWorktree(context.Background(), next); err == nil {
		t.Fatal("expected an error")
	}
	eff, err := rs.cancel(rs.run)
	if err != nil {
		t.Fatal(err)
	}
	eff(rs.epoch)
	if rs.run.Commit == rs.run.BaseCommit || rs.run.Commit == "" {
		t.Fatal("the unfinished work was not saved")
	}
	if _, err := prepareWorktree(context.Background(), next); err != nil {
		t.Fatal(err)
	}
}

func TestRestartWaitsForTheUser(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	rs.markRestarted()
	if rs.run.Interrupted == "" {
		t.Fatal("a running stage must be marked as interrupted")
	}
	if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_SubmitWork, toolArgs{Summary: "x"}); err == nil {
		t.Fatal("an interrupted run accepted work")
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Resume, Text: ""}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Interrupted != "" || onTurn(rs.run) != wshrpc.OfficeRole_Builder {
		t.Fatalf("interrupted=%q turn=%s", rs.run.Interrupted, onTurn(rs.run))
	}
}

func TestResolveModel(t *testing.T) {
	for _, tc := range [][3]string{
		{"claude", "Opus5.6", "claude-opus-5-6"},
		{"claude", " Claude Opus 5.6 ", "claude-opus-5-6"},
		{"claude", "claude-opus-5-6", "claude-opus-5-6"},
		{"claude", "opus-5-6[1m]", "claude-opus-5-6[1m]"},
		{"claude", "Sonnet 5", "claude-sonnet-5"},
		{"claude", "Opus", "opus"},
		{"claude", "claude-haiku-4-5-20251001", "claude-haiku-4-5-20251001"},
		{"claude", "My-Model", "My-Model"},
		{"codex", "GPT 5.5", "gpt-5.5"},
		{"codex", "gpt5.5 codex", "gpt-5.5-codex"},
		{"codex", "gpt 6.1 sol", "gpt-6.1-sol"},
		{"codex", "Other", "Other"},
	} {
		if got := resolveModel(tc[0], tc[1]); got != tc[2] {
			t.Errorf("%s %q: got %q, want %q", tc[0], tc[1], got, tc[2])
		}
	}
}

func TestAgentErrorPausesTheRun(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	rs.run.Fallback = wshrpc.OfficeFallback_Ask
	setTurn(rs, wshrpc.OfficeRole_Planner)
	rs.handleHook(rs.run, wshrpc.OfficeRole_Planner, Hook_Failed, "There's an issue with the selected model")
	if !strings.Contains(rs.run.Interrupted, "selected model") {
		t.Fatalf("interrupted=%q", rs.run.Interrupted)
	}
	rs.handleHook(rs.run, wshrpc.OfficeRole_Planner, Hook_Working, "")
	if rs.run.Interrupted != "" {
		t.Fatal("the run didn't continue after the user fixed it in the terminal")
	}
	rs.handleHook(rs.run, wshrpc.OfficeRole_Planner, Hook_Failed, "again")
	model := "sonnet"
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Resume, Model: &model}); err != nil {
		t.Fatal(err)
	}
	planner := getAgentByRole(rs.run, wshrpc.OfficeRole_Planner)
	if rs.run.Interrupted != "" || planner.Model != "sonnet" || planner.Status != wshrpc.OfficeAgentStatus_Starting {
		t.Fatalf("interrupted=%q planner=%+v", rs.run.Interrupted, planner)
	}
}

func TestSilentAgentPausesTheRun(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	rs.run.Fallback = wshrpc.OfficeFallback_Ask
	setTurn(rs, wshrpc.OfficeRole_Reviewer)
	rs.handleHook(rs.run, wshrpc.OfficeRole_Reviewer, Hook_Working, "")
	reviewer := getAgentByRole(rs.run, wshrpc.OfficeRole_Reviewer)
	reviewer.BlockId = "term"
	rs.agents[reviewer.Id].gotTask = true
	for i := 1; i <= maxNoTaskChecks*2; i++ {
		rs.checkStalled("term", outputState{ts: int64(i)})
	}
	if rs.run.Interrupted != "" {
		t.Fatal("an agent with output was taken as stuck")
	}
	for i := 0; i < maxQuietChecks; i++ {
		rs.checkStalled("term", outputState{ts: 1000})
	}
	rs.checkStalled("term", outputState{ts: 1000})
	if rs.run.Interrupted == "" {
		t.Fatal("a silent agent wasn't noticed")
	}
}

func TestParseModels(t *testing.T) {
	claude, err := parseClaudeModels([]byte(`{"type":"control_response","response":{"subtype":"success","response":{"claude_code_version":"2.1","models":[` +
		`{"value":"default","resolvedModel":"claude-opus-5-6","displayName":"Default","description":"x"},` +
		`{"value":"opus","resolvedModel":"claude-opus-5-6","displayName":"Opus","description":"Opus 5.6 · For complex work"}]}}}`))
	if err != nil || len(claude.Models) != 1 || claude.Models[0].Label != "Opus 5.6" || claude.DefaultModel != "claude-opus-5-6" {
		t.Fatalf("%v %+v", err, claude)
	}
	if other, err := parseClaudeModels([]byte("Last login: today")); other != nil || err != nil {
		t.Fatal("noise from the shell was taken as an answer")
	}
	if first, err := parseCodexModels([]byte(`{"id":1,"result":{"userAgent":"x"}}`)); first != nil || err != nil {
		t.Fatal("the answer to initialize was taken as the list")
	}
	codex, err := parseCodexModels([]byte(`{"id":2,"result":{"data":[{"model":"gpt-a","displayName":"GPT-A","isDefault":true},{"model":"gpt-b","displayName":"GPT-B","hidden":true}]}}`))
	if err != nil || len(codex.Models) != 1 || codex.DefaultModel != "gpt-a" {
		t.Fatalf("%v %+v", err, codex)
	}
}

func TestAutonomousArgs(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	for _, autonomous := range []bool{false, true} {
		rs.run.Autonomous = autonomous
		for _, agent := range rs.run.Team {
			claudeArgs, err := makeClaudeArgs(rs.run, agent, t.TempDir(), firstPrompt)
			if err != nil {
				t.Fatal(err)
			}
			claude := strings.Join(claudeArgs, " ")
			codex := strings.Join(makeCodexArgs(rs.run, agent, firstPrompt), " ")
			isBuilder := agent.Role == wshrpc.OfficeRole_Builder
			if strings.Contains(claude+codex, "--dangerously-") || !strings.Contains(claude, "Bash(git push:*)") {
				t.Errorf("autonomous=%v %s: %s %s", autonomous, agent.Role, claude, codex)
			}
			if !strings.Contains(codex, "features.computer_use=false") || !strings.Contains(codex, "unified-computer-use@openai-bundled.enabled=false") {
				t.Errorf("autonomous=%v %s can control the screen: %s", autonomous, agent.Role, codex)
			}
			if strings.Contains(claude, "--permission-mode auto") != autonomous {
				t.Errorf("autonomous=%v %s: %s", autonomous, agent.Role, claude)
			}
			if strings.Contains(codex, `extends=":workspace"`) != isBuilder || strings.Contains(codex, "network={enabled=true}") != (isBuilder && autonomous) {
				t.Errorf("autonomous=%v %s: %s", autonomous, agent.Role, codex)
			}
		}
	}
}

func TestFindCodexError(t *testing.T) {
	want := "The 'gpt x' model is not supported when using Codex with a ChatGPT account."
	for name, output := range map[string]string{
		"0.155": "\x1b[K\x1b[38;5;1;49m■ {\"type\":\"error\",\"error\":{\"message\":\"The\x1b[39m\x1b[0m\r\n\x1b[K\x1b[38;5;1;49m'gpt x' model is not supported when using Codex with a ChatGPT" +
			"\x1b[39m\r\n\x1b[38;5;1;49maccount.\",\"code\":\"model_not_found\"}}\x1b[39m\x1b[r\x1b[22;3H\x1b[22;2H\x1b[K\x1b[24;1H› Ask Codex",
		"0.179": "\x1b[17;1H\x1b[38;5;1;49m■ The 'gpt x' model is not supported when using Codex with a\x1b[18;1HChatGPT account.\x1b[34;1H\x1b[39;49m \x1b[37;3H",
	} {
		if got := findCodexError(output); got != want {
			t.Errorf("%s: %q", name, got)
		}
	}
	if got := findCodexError("\x1b[39m■ a list item"); got != "" {
		t.Errorf("normal text was taken as an error: %q", got)
	}
}

func TestReviewNeedsEvidenceForEachCriterion(t *testing.T) {
	yes, no := true, false
	check := func(number int, result string) *wshrpc.OfficeCheck {
		return &wshrpc.OfficeCheck{Criterion: number, Result: result, Evidence: "ran it"}
	}
	met, notMet, unsure := wshrpc.OfficeCheck_Met, wshrpc.OfficeCheck_NotMet, wshrpc.OfficeCheck_Unsure
	cases := []struct {
		name     string
		approved *bool
		checks   []*wshrpc.OfficeCheck
		ok       bool
	}{
		{"no checks", &yes, nil, false},
		{"one is missing", &yes, []*wshrpc.OfficeCheck{check(1, met)}, false},
		{"twice the same", &yes, []*wshrpc.OfficeCheck{check(1, met), check(1, met)}, false},
		{"unknown criterion", &yes, []*wshrpc.OfficeCheck{check(1, met), check(3, met)}, false},
		{"unknown result", &yes, []*wshrpc.OfficeCheck{check(1, met), check(2, "maybe")}, false},
		{"without evidence", &yes, []*wshrpc.OfficeCheck{check(1, met), {Criterion: 2, Result: met, Evidence: " "}}, false},
		{"approved with one not met", &yes, []*wshrpc.OfficeCheck{check(1, met), check(2, notMet)}, false},
		{"approved with one unsure", &yes, []*wshrpc.OfficeCheck{check(2, unsure), check(1, met)}, true},
		{"rejected", &no, []*wshrpc.OfficeCheck{check(1, met), check(2, notMet)}, true},
	}
	for _, tc := range cases {
		rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
		rs.run.Plan = &wshrpc.OfficePlan{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b", "c"}}
		setTurn(rs, wshrpc.OfficeRole_Reviewer)
		args := toolArgs{Summary: "done", Approved: tc.approved, Checks: tc.checks}
		if !*tc.approved {
			args.Issues = []string{"fix c"}
		}
		if err := callTool(rs, wshrpc.OfficeRole_Reviewer, Tool_SubmitReview, args); (err == nil) != tc.ok {
			t.Errorf("%s: got %v", tc.name, err)
		}
	}
	checks, err := cleanChecks(&wshrpc.OfficeRun{Plan: &wshrpc.OfficePlan{Criteria: []string{"b", "c"}}}, []*wshrpc.OfficeCheck{check(2, unsure), check(1, met)}, true)
	if err != nil || checks[0].Criterion != 1 || checks[1].Result != unsure {
		t.Fatalf("the checks aren't in the order of the plan: %v %v", checks, err)
	}
}

func playTurn(rs *runState, id string, args *toolArgs) error {
	yes := true
	switch rs.run.Stage {
	case wshrpc.OfficeStage_Planning:
		if args == nil {
			args = &toolArgs{Summary: "plan", Tasks: []string{"a", "b"}, Criteria: []string{"c"}}
		}
		return callTool(rs, id, Tool_SubmitPlan, *args)
	case wshrpc.OfficeStage_Choosing:
		if args == nil {
			args = &toolArgs{Reason: "small"}
		}
		return callTool(rs, id, Tool_SuggestTeam, *args)
	case wshrpc.OfficeStage_Reporting:
		// there are no real files behind these goals
		rs.run.DocsOpen = false
		return callTool(rs, id, Tool_SubmitReport, toolArgs{Summary: "Pronto", Done: []string{"a tela nova"}})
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
