// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// makeWorkingRun has a builder at work whose program reports its end like a real one.
func makeWorkingRun(t *testing.T) (*runState, *wshrpc.OfficeAgent) {
	t.Helper()
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	rs.run.Plan = &wshrpc.OfficePlan{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"c"}}
	lead := getTechLead(rs.run)
	setTurn(rs, lead.Id)
	rt := rs.agents[lead.Id]
	rt.launched, rt.seen, rt.reports, rt.hooked, rt.launchId, rt.canEdit = true, true, true, true, 1, true
	lead.Status = wshrpc.OfficeAgentStatus_Working
	return rs, lead
}

func block(rs *runState, agentId string, kind string, text string) {
	rs.handleEvent(rs.run, agentId, programEvent{ts: time.Now().UnixMilli() + 10, kind: kind, text: text, hook: "check.sh", tool: "Bash"})
}

func TestWorkIsTakenAfterTheChecksOfTheUser(t *testing.T) {
	rs, lead := makeWorkingRun(t)
	if err := callTool(rs, lead.Id, Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Stage != wshrpc.OfficeStage_Building || getTurn(rs.run, lead.Id).Handed == nil {
		t.Fatalf("stage=%s: the work was taken before the end of the turn", rs.run.Stage)
	}
	rs.handleHook(rs.run, lead.Id, Hook_Stop, "")
	if rs.agents[lead.Id].idle {
		t.Fatal("the turn ended before the user's hooks did")
	}
	block(rs, lead.Id, event_Held, "tests are missing")
	if rs.agents[lead.Id].endingTs != 0 || len(rs.run.Questions) != 0 {
		t.Fatal("one objection is for the agent to solve")
	}
	rs.handleHook(rs.run, lead.Id, Hook_Stop, "")
	rs.agents[lead.Id].endingTs = time.Now().UnixMilli()
	block(rs, lead.Id, event_Ended, "")
	if rs.run.Stage != wshrpc.OfficeStage_Testing || rs.run.WorkSummary != "done" {
		t.Fatalf("stage=%s", rs.run.Stage)
	}
}

func TestAQuestionAfterTheWorkWaitsForItsAnswer(t *testing.T) {
	rs, lead := makeWorkingRun(t)
	if err := callTool(rs, lead.Id, Tool_SubmitWork, toolArgs{Summary: "done"}); err != nil {
		t.Fatal(err)
	}
	endTurn := func() {
		rs.handleHook(rs.run, lead.Id, Hook_Stop, "")
		rs.agents[lead.Id].endingTs = time.Now().UnixMilli()
		block(rs, lead.Id, event_Ended, "")
	}
	rs.handleHook(rs.run, lead.Id, Hook_Stop, "")
	block(rs, lead.Id, event_Held, "this project has no gate")
	if err := callTool(rs, lead.Id, Tool_AskUser, toolArgs{Question: "Build the gate now or later?"}); err != nil {
		t.Fatal(err)
	}
	endTurn()
	if rs.run.Stage != wshrpc.OfficeStage_Building || getQuestion(rs.run, lead.Id) == nil {
		t.Fatalf("stage=%s questions=%d: the work went on without the answer", rs.run.Stage, len(rs.run.Questions))
	}
	mustActLocked(t, rs, wshrpc.OfficeAction_Answer, "later")
	rs.agents[lead.Id].idle, rs.agents[lead.Id].pending = false, false
	endTurn()
	if rs.run.Stage != wshrpc.OfficeStage_Testing || rs.run.WorkSummary != "done" {
		t.Fatalf("stage=%s summary=%q", rs.run.Stage, rs.run.WorkSummary)
	}
}

func TestARuleThatKeepsHoldingAnAgentReachesTheUser(t *testing.T) {
	rs, lead := makeWorkingRun(t)
	rs.run.Autonomous, rs.run.AutoPlan, rs.run.AutoChange = true, true, true
	callTool(rs, lead.Id, Tool_SubmitWork, toolArgs{Summary: "done"})
	for i := range askAfterBlocks {
		if len(rs.run.Questions) != 0 {
			t.Fatalf("the user was asked after %d", i)
		}
		block(rs, lead.Id, event_Held, "verify failed at 10:0"+string(rune('0'+i)))
	}
	if len(rs.run.Questions) != 1 || rs.run.Questions[0].Block != wshrpc.OfficeBlock_End || !rs.agents[lead.Id].idle {
		t.Fatalf("questions=%+v", rs.run.Questions)
	}
	question := rs.run.Questions[0]
	main := getMain(rs.run)
	if turn := getTurn(rs.run, main.Id); turn == nil || turn.Task != wshrpc.OfficeTask_Lead {
		t.Fatal("the main agent wasn't called to explain it")
	}
	if brief := makeBrief(rs.run, main); !strings.Contains(brief, question.Id) || !strings.Contains(brief, "check.sh") {
		t.Fatalf("brief: %s", brief)
	}
	if err := callTool(rs, lead.Id, Tool_TellUser, toolArgs{Question: question.Id, Text: "x"}); err == nil {
		t.Fatal("somebody else spoke for the main agent")
	}
	if err := callTool(rs, main.Id, Tool_TellUser, toolArgs{Question: question.Id, Text: "Your check wants more tests."}); err != nil || question.Told == "" {
		t.Fatalf("err=%v", err)
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Deny, QuestionId: question.Id}); err != nil {
		t.Fatal(err)
	}
	if rs.run.Stage != wshrpc.OfficeStage_Testing || len(rs.run.Questions) != 0 {
		t.Fatalf("stage=%s questions=%d", rs.run.Stage, len(rs.run.Questions))
	}
}

func TestTheAnswerToABlockAreTheWordsOfTheUser(t *testing.T) {
	rs, lead := makeWorkingRun(t)
	for range askAfterBlocks {
		block(rs, lead.Id, event_Denied, "Needs the word RELEASE from the user")
	}
	if len(rs.run.Questions) != 1 || rs.run.Questions[0].Block != wshrpc.OfficeBlock_Tool {
		t.Fatalf("questions=%+v", rs.run.Questions)
	}
	if notes := takeNotes(rs.run, lead.Id); !strings.Contains(notes, "stopped you twice") {
		t.Errorf("notes=%q", notes)
	}
	if err := callTool(rs, lead.Id, Tool_SubmitWork, toolArgs{Summary: "found another way"}); err != nil {
		t.Errorf("an agent that is held back can still finish: %v", err)
	}
	getTurn(rs.run, lead.Id).Handed = nil
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Answer, QuestionId: rs.run.Questions[0].Id, Text: "RELEASE this one"}); err != nil {
		t.Fatal(err)
	}
	if rs.agents[lead.Id].words != "RELEASE this one" || !rs.agents[lead.Id].pending {
		t.Fatalf("words=%q", rs.agents[lead.Id].words)
	}
}

func TestSameRuleForSeveralAgentsIsOneQuestion(t *testing.T) {
	rs := makeTeamRun(t, wshrpc.OfficeRole_Architect, wshrpc.OfficeRole_Designer)
	rs.run.MaxActive = 3
	startGoal(rs)
	for _, id := range []string{"architect", "designer"} {
		rs.agents[id].launched, rs.agents[id].launchId = true, 1
		block(rs, id, event_Prompt, "No prompts after 18h")
	}
	if len(rs.run.Questions) != 1 || len(rs.run.Questions[0].Also) != 1 {
		t.Fatalf("questions=%+v", rs.run.Questions)
	}
	mustAct2 := wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Retry, QuestionId: rs.run.Questions[0].Id}
	if _, err := rs.userAction(rs.run, mustAct2); err != nil || len(rs.run.Questions) != 0 {
		t.Fatalf("err=%v", err)
	}
	if !strings.Contains(workingIds(rs.run), "architect designer") {
		t.Errorf("working=%s", workingIds(rs.run))
	}
}

func TestAMainAgentThatIsHeldBackDoesNotHideTheQuestion(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	main := getMain(rs.run)
	setTurn(rs, main.Id)
	rs.agents[main.Id].launched = true
	block(rs, main.Id, event_Prompt, "not allowed here")
	if len(rs.run.Questions) != 1 || rs.run.TellCalls != 0 {
		t.Fatalf("questions=%d calls=%d", len(rs.run.Questions), rs.run.TellCalls)
	}
	if kind, _ := getNeed(rs.run); kind != notify_Block {
		t.Errorf("need=%s", kind)
	}
}

func TestPermissionOfAProgram(t *testing.T) {
	rs, lead := makeWorkingRun(t)
	ask := func(tool string) string {
		reply, _ := rs.askPermission(rs.run, lead.Id, jsonStr(permissionAsk{Tool: tool, Input: `{"title":"x"}`}))
		return reply
	}
	answer := func(id string, action string, remember bool) {
		t.Helper()
		if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: action, QuestionId: id, Remember: remember}); err != nil {
			t.Fatal(err)
		}
	}
	id := ask("mcp__issues__create")
	if rs.getPermission(rs.run, lead.Id, id) != Permission_Wait || len(rs.run.Questions) != 1 {
		t.Fatal("the user wasn't asked")
	}
	answer(id, wshrpc.OfficeAction_Deny, false)
	if got := rs.getPermission(rs.run, lead.Id, id); got != Permission_Deny || rs.getPermission(rs.run, lead.Id, id) != "" {
		t.Fatalf("got %q", got)
	}
	id = ask("mcp__issues__create")
	answer(id, wshrpc.OfficeAction_Allow, true)
	if rs.getPermission(rs.run, lead.Id, id) != Permission_AllowAll || ask("mcp__issues__create") != Permission_Allow {
		t.Error("the answer for the whole goal was forgotten")
	}
	id = ask("Bash")
	answer(id, wshrpc.OfficeAction_Allow, true)
	if ask("Bash") == Permission_Allow {
		t.Error("one command allowed every other one")
	}
	rs.toolUsed(rs.run, lead.Id, jsonStr(permissionAsk{Tool: "Bash", Input: `{"title":"x"}`}))
	if len(rs.run.Questions) != 0 {
		t.Error("the question stays after the answer in the terminal")
	}
}

func writeHook(t *testing.T, rs *runState, name string, script string) {
	t.Helper()
	dir := filepath.Join(rs.run.Dir, ".git", "hooks")
	os.MkdirAll(dir, 0755)
	if err := os.WriteFile(filepath.Join(dir, name), []byte("#!/bin/sh\n"+script+"\n"), 0755); err != nil {
		t.Fatal(err)
	}
}

func TestGitHooksCountBeforeAndInTheCommit(t *testing.T) {
	rs, lead := makeWorkingRun(t)
	ctx := context.Background()
	writeHook(t, rs, "pre-commit", "test -f ok.txt || { echo 'ok.txt is missing' >&2; exit 1; }")
	writeHook(t, rs, "commit-msg", "grep -q '^feat: ' \"$1\" || { echo 'use feat: something' >&2; exit 1; }")
	writeFile(t, rs.run.Worktree, "a.txt", "work")
	refusal := tryCommit(ctx, rs.run)
	if refusal == nil || refusal.hook != gitHook_PreCommit || !strings.Contains(refusal.text, "ok.txt is missing") {
		t.Fatalf("refusal=%+v", refusal)
	}
	rs.commitRefused(rs.run, refusal)
	if rs.run.Stage != wshrpc.OfficeStage_Building || rs.run.Attempt != 2 || !strings.Contains(rs.run.Feedback, "ok.txt is missing") {
		t.Fatalf("stage=%s feedback=%q", rs.run.Stage, rs.run.Feedback)
	}
	writeFile(t, rs.run.Worktree, "ok.txt", "")
	refusal = tryCommit(ctx, rs.run)
	if refusal == nil || refusal.hook != gitHook_CommitMsg {
		t.Fatalf("refusal=%+v", refusal)
	}
	rs.commitRefused(rs.run, refusal)
	if section := makeCommitSection(rs.run); len(section) != 1 || !strings.Contains(section[0], "use feat") {
		t.Fatalf("section=%v", section)
	}
	rs.commitRefused(rs.run, refusal)
	if len(rs.run.Questions) != 1 || rs.run.Questions[0].Block != wshrpc.OfficeBlock_Commit || getQuestion(rs.run, lead.Id) != nil {
		t.Fatalf("questions=%+v", rs.run.Questions)
	}
	id := rs.run.Questions[0].Id
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Deny, QuestionId: id}); err == nil {
		t.Fatal("the commit can't leave out the hooks")
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Answer, QuestionId: id, Text: "Use feat: work"}); err != nil || rs.run.Stage != wshrpc.OfficeStage_Building {
		t.Fatalf("err=%v stage=%s", err, rs.run.Stage)
	}
	rs.run.CommitText = "feat: work"
	if refusal := tryCommit(ctx, rs.run); refusal != nil {
		t.Fatalf("refusal=%+v", refusal)
	}
	other, err := commitTree(ctx, rs.run.Dir, "4b825dc642cb6eb9a060e54bf8d69288fbee4904", "other")
	if err != nil {
		t.Fatal(err)
	}
	rs.run.MergeParent = other
	if _, err := commitWork(ctx, rs.run, "no rule", false); err == nil {
		t.Fatal("a merge got around the hooks")
	}
	commit, err := commitWork(ctx, rs.run, getCommitText(rs.run), false)
	if err != nil {
		t.Fatal(err)
	}
	if parents, _ := gitLine(ctx, rs.run.Worktree, "log", "-1", "--format=%P", commit); len(strings.Fields(parents)) != 2 {
		t.Errorf("parents=%s", parents)
	}
	if status, _ := gitLine(ctx, rs.run.Worktree, "status", "--porcelain"); status != "" {
		t.Errorf("status=%s", status)
	}
}

func TestReadClaudeBlocks(t *testing.T) {
	reader := &usageReader{}
	event := makeDenial(1, "PreToolUse:Bash hook error: [/kit/check.sh]: don't delete that")
	if event == nil || event.tool != "Bash" || event.hook != "/kit/check.sh" || event.text != "don't delete that" {
		t.Fatalf("%+v", event)
	}
	if makeDenial(1, "PreToolUse:Bash hook error: [wsh office guard]: The office does the commit, and only") != nil {
		t.Error("the office's own rules aren't the user's")
	}
	if len(reader.takeEvents()) != 0 {
		t.Error("nothing was read")
	}
}

func TestProjectServersNeedTheOkOfTheUser(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	writeFile(t, rs.run.Worktree, ".mcp.json", `{"mcpServers":{"a":{},"b":{},"c":{}}}`)
	os.MkdirAll(filepath.Join(rs.run.Dir, ".claude"), 0755)
	writeFile(t, filepath.Join(rs.run.Dir, ".claude"), "settings.local.json", `{"enabledMcpjsonServers":["a"]}`)
	if got := strings.Join(refusedServers(rs.run), " "); got != "b c" {
		t.Errorf("refused %q", got)
	}
	rs.run.Servers = []string{"b"}
	if got := strings.Join(refusedServers(rs.run), " "); got != "c" {
		t.Errorf("refused %q", got)
	}
	agent := &wshrpc.OfficeAgent{NoServers: cleanServerNames([]string{"my db", "office", "my db"})}
	if got := strings.Join(deniedServers(agent), " "); got != "mcp__my_db" {
		t.Errorf("denied %q", got)
	}
}

func TestALongCommandIsAllowedInTheTerminal(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	builder := getAgentByRole(rs.run, wshrpc.OfficeRole_Builder)
	ask := func(input string) *wshrpc.OfficeQuestion {
		id, _ := rs.askPermission(rs.run, builder.Id, jsonStr(permissionAsk{Tool: "Bash", Input: input}))
		return findQuestion(rs.run, id, "")
	}
	short := ask(strings.Repeat("x", 5000))
	if short.Cut || len(short.Input) != 5000 {
		t.Fatalf("cut=%v len=%d", short.Cut, len(short.Input))
	}
	if _, err := rs.answerPermission(rs.run, short, wshrpc.OfficeAction_Allow, false); err != nil {
		t.Fatal(err)
	}
	long := ask(strings.Repeat("x", maxPermissionInput+1))
	if _, err := rs.answerPermission(rs.run, long, wshrpc.OfficeAction_Allow, false); !long.Cut || err == nil {
		t.Fatalf("cut=%v err=%v", long.Cut, err)
	}
	if _, err := rs.answerPermission(rs.run, long, wshrpc.OfficeAction_Deny, false); err != nil {
		t.Fatal(err)
	}
}
