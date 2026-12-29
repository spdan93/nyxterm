// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func TestPlanLimitTexts(t *testing.T) {
	for _, text := range []string{
		"You've hit your session limit · resets 3pm", "You've hit your weekly limit", "Claude usage limit reached",
		"You've hit your usage limit. Try again at 5:01 PM", "You exceeded your current quota", "insufficient_quota",
		"Credit balance is too low",
	} {
		if !isPlanLimit(text) {
			t.Errorf("missed %q", text)
		}
	}
	for _, text := range []string{"The terminal of Ana was closed.", "Prompt is too long", "model: x not found", "Beto stopped responding."} {
		if isPlanLimit(text) {
			t.Errorf("took %q for a limit", text)
		}
	}
}

func TestPlanLimitGoesOnWithTheOtherProgram(t *testing.T) {
	for _, fallback := range []string{wshrpc.OfficeFallback_Ask, wshrpc.OfficeFallback_Auto, wshrpc.OfficeEngine_Codex} {
		rs := makeTestRun(t, wshrpc.OfficeStage_Building)
		rs.run.Fallback = fallback
		for _, agent := range rs.run.Team {
			agent.Engine = wshrpc.OfficeEngine_Claude
			agent.Model = "opus"
		}
		setTurn(rs, "builder")
		rs.agents["builder"].launched = true
		rs.agents["planner"].launched = true
		rs.handleHook(rs.run, "builder", Hook_Failed, "You've hit your session limit · resets 3pm")
		if fallback == wshrpc.OfficeFallback_Ask {
			if rs.run.Interrupted == "" || getAgent(rs.run, "builder").Engine != wshrpc.OfficeEngine_Claude {
				t.Fatal("it went on without permission")
			}
			rs.closing.Wait()
			if _, err := rs.resume(rs.run, wshrpc.OfficeEngine_Codex, nil); err != nil {
				t.Fatal(err)
			}
		}
		for _, agent := range rs.run.Team {
			if agent.Engine != wshrpc.OfficeEngine_Codex || agent.Model != codexTopModel {
				t.Fatalf("%s uses %s %s", agent.Id, agent.Engine, agent.Model)
			}
		}
		if rs.run.Interrupted != "" || workingIds(rs.run) != "builder" || rs.agents["planner"].launched || !rs.agents["builder"].launched {
			t.Fatalf("interrupted=%q working=%s", rs.run.Interrupted, workingIds(rs.run))
		}
		// the other program can run out as well
		rs.handleHook(rs.run, "builder", Hook_Failed, "You've hit your usage limit")
		if rs.run.Interrupted == "" || getAgent(rs.run, "builder").Engine != wshrpc.OfficeEngine_Codex {
			t.Fatal("it should stop now")
		}
	}
}

func TestOpencodeConfig(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	rs.run.TestCmd = `go test "./..."`
	for _, id := range []string{"builder", "reviewer"} {
		agent := getAgent(rs.run, id)
		text := string(opencodePermissions(rs.run, agent))
		var rules struct {
			Read     map[string]string `json:"read"`
			Edit     any               `json:"edit"`
			Question string            `json:"question"`
			Bash     map[string]string `json:"bash"`
		}
		if err := json.Unmarshal([]byte(text), &rules); err != nil {
			t.Fatal(err)
		}
		if (rules.Edit != "deny") != (id == "builder") || rules.Read[".env"] != "deny" || rules.Read[".env.example"] != "" || rules.Question != "deny" || rules.Bash["*"] != "ask" {
			t.Fatal(text)
		}
		if (rules.Bash[rs.run.TestCmd] == "allow") != (id == "builder") {
			t.Fatal(text)
		}
		if strings.Index(text, `{"*":"ask"`) < 0 {
			t.Fatal("the general rule must come first")
		}
		rs.run.Autonomous = true
		text = string(opencodePermissions(rs.run, agent))
		if !strings.Contains(text, `"external_directory":"deny","bash":{"*":"allow","git push*":"deny"`) || !json.Valid([]byte(text)) {
			t.Fatal(text)
		}
		rs.run.Autonomous = false
	}
	models := parseOpencodeModels([]byte("google/gemini-3\n{\n  \"name\": \"Gemini 3\",\n  \"providerID\": \"google\",\n  \"capabilities\": {\"toolcall\": true},\n  \"variants\": {\"high\": {}, \"low\": {}}\n}\nx/image\n{\n  \"name\": \"Image\",\n  \"capabilities\": {\"toolcall\": false}\n}\n"))
	if len(models.Models) != 1 || models.Models[0].Id != "google/gemini-3" || strings.Join(models.Models[0].Efforts, " ") != "high low" {
		t.Fatalf("%+v", models.Models)
	}
}

func startAgent(rs *runState, id string) {
	setTurn(rs, id)
	rs.agents[id].launched = true
	rs.agents[id].blockId = "term"
	getAgent(rs.run, id).BlockId = "term"
}

func expectAgent(t *testing.T, rs *runState, id string, engine string, model string, effort string) {
	t.Helper()
	agent := getAgent(rs.run, id)
	if agent.Engine != engine || agent.Model != model || agent.Effort != effort {
		t.Fatalf("%s uses %s %s %s, want %s %s %s", id, agent.Engine, agent.Model, agent.Effort, engine, model, effort)
	}
}

func TestReviewerGoesOnInClaudeWhenCodexFails(t *testing.T) {
	for _, reason := range []string{"stream disconnected before completion", "Your payment failed", "You've hit your usage limit", "unexpected status 401 Unauthorized", "model gpt-6.2-sol not found"} {
		rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
		expectAgent(t, rs, "reviewer", "codex", codexTopModel, "high")
		startAgent(rs, "reviewer")
		rs.handleHook(rs.run, "reviewer", Hook_Failed, reason)
		expectAgent(t, rs, "reviewer", "claude", claudeTopModel, "high")
		expectAgent(t, rs, "builder", "claude", claudeTopModel, "medium")
		if rs.run.Interrupted != "" || workingIds(rs.run) != "reviewer" || getAgent(rs.run, "reviewer").SwitchedFrom != "codex" {
			t.Fatalf("%s: interrupted=%q working=%s", reason, rs.run.Interrupted, workingIds(rs.run))
		}
		if last := rs.run.Log[len(rs.run.Log)-1].Text; !strings.Contains(last, "less independent") {
			t.Fatal(last)
		}
		rs.handleHook(rs.run, "reviewer", Hook_Failed, "connection error")
		if rs.run.Interrupted == "" {
			t.Fatal("with both programs failing, the user has to decide")
		}
	}
}

func TestOnlyAccountProblemsMoveEveryone(t *testing.T) {
	for reason, moved := range map[string]bool{"overloaded_error": false, "Not logged in · Please run /login": true} {
		rs := makeTestRun(t, wshrpc.OfficeStage_Building)
		startAgent(rs, "builder")
		rs.handleHook(rs.run, "builder", Hook_Failed, reason)
		if getAgent(rs.run, "builder").Engine != "codex" || (getAgent(rs.run, "planner").Engine == "codex") != moved {
			t.Fatalf("%s: %+v", reason, getAgent(rs.run, "planner"))
		}
	}
}

func TestRefusalsAndInterruptionsStayWithTheUser(t *testing.T) {
	for _, reason := range []string{"Conversation interrupted - tell the model what to do differently", "This request was flagged by our usage policies"} {
		rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
		startAgent(rs, "reviewer")
		rs.handleHook(rs.run, "reviewer", Hook_Failed, reason)
		if rs.run.Interrupted == "" || getAgent(rs.run, "reviewer").Engine != "codex" {
			t.Fatal(reason)
		}
	}
}

func TestProgramThatCannotStart(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Reviewing)
	startAgent(rs, "reviewer")
	rs.agents["reviewer"].resumed = true
	// a launch can't work without a database, and its failure must not arrive before the checks
	rs.closing.Add(1)
	rs.agentGone("reviewer", "term", false)
	expectAgent(t, rs, "reviewer", "codex", codexTopModel, "high")
	if !rs.agents["reviewer"].launched || rs.agents["reviewer"].resumed {
		t.Fatal("it should try once more with a new conversation")
	}
	rs.agents["reviewer"].blockId = "term"
	rs.agentGone("reviewer", "term", false)
	expectAgent(t, rs, "reviewer", "claude", claudeTopModel, "high")
	if !rs.agents["reviewer"].launched || rs.run.Interrupted != "" || getAgent(rs.run, "reviewer").Status != wshrpc.OfficeAgentStatus_Starting {
		t.Fatalf("interrupted=%q %+v", rs.run.Interrupted, getAgent(rs.run, "reviewer"))
	}
	rs.closing.Done()
	rs.closing.Wait()

	// a terminal that the user closed, or a program that already worked, isn't one that couldn't start
	for _, seen := range []bool{true, false} {
		rs = makeTestRun(t, wshrpc.OfficeStage_Reviewing)
		startAgent(rs, "reviewer")
		rs.agents["reviewer"].seen = seen
		rs.agentGone("reviewer", "term", !seen)
		if rs.run.Interrupted == "" || getAgent(rs.run, "reviewer").Engine != "codex" {
			t.Fatal("it went on without the user")
		}
	}
}

func TestLoginScreens(t *testing.T) {
	for text, want := range map[string]bool{
		"> 1. \x1b[1mSign\x1b[1Cin\x1b[1Cwith\x1b[1CChatGPT\x1b[0m": true, "Select login method:": true,
		"Do you trust the files in this folder?": false, "Signing the release": false,
	} {
		if showsLogin(text) != want {
			t.Errorf("%q", text)
		}
	}
}

func TestOtherEngine(t *testing.T) {
	both := map[string]bool{"claude": true, "codex": true}
	for _, tc := range []struct {
		engines             map[string]bool
		preferred, from, to string
	}{
		{both, "", "codex", "claude"}, {both, "", "claude", "codex"}, {both, "codex", "codex", "claude"}, {nil, "", "codex", "claude"},
		{map[string]bool{"codex": true, "opencode": true}, "", "codex", ""}, {map[string]bool{"codex": true, "opencode": true}, "opencode", "codex", "opencode"},
	} {
		if got := otherEngine(tc.engines, tc.preferred, tc.from); got != tc.to {
			t.Errorf("%+v: got %q", tc, got)
		}
	}
}

func TestSuggestedModels(t *testing.T) {
	costly := regexp.MustCompile(`fable|mythos|astra|max|ultra|xhigh`)
	for _, agent := range defaultRoster() {
		if (agent.Engine == "codex") != (agent.Role == wshrpc.OfficeRole_Reviewer) {
			t.Errorf("%s uses %s", agent.Name, agent.Engine)
		}
		for engine, choice := range suggestModels(agent.Role) {
			if engine != "opencode" && (choice.Model == "" || choice.Effort == "") || costly.MatchString(choice.Model+choice.Effort) {
				t.Errorf("%s in %s: %+v", agent.Name, engine, choice)
			}
		}
	}
	for _, model := range []string{"fable", "gpt-6.3-astra", ""} {
		for _, engine := range []string{"claude", "codex"} {
			if got := equivalentModel(wshrpc.OfficeModelChoice{Model: model, Effort: "max"}, engine); costly.MatchString(got.Model+got.Effort) || got.Model == "" {
				t.Errorf("%s in %s: %+v", model, engine, got)
			}
		}
	}
	// what the user chose stays, and the rest is filled in
	roster, err := cleanRoster([]*wshrpc.OfficeAgent{{Role: "builder", Engine: "claude", Model: "Fable 5.2"}, {Role: "designer", Engine: "codex"}, {Role: "coo", Engine: "claude", Effort: "low"}})
	if err != nil {
		t.Fatal(err)
	}
	for _, agent := range roster {
		got := agent.Engine + " " + agent.Model + " " + agent.Effort
		want := map[string]string{"builder": "claude claude-fable-5-2 medium", "designer": "codex gpt-6.2-sol medium", "coo": "claude sonnet low"}[agent.Role]
		if want != "" && got != want {
			t.Errorf("%s: got %q, want %q", agent.Role, got, want)
		}
	}
}

func TestPickEffort(t *testing.T) {
	for _, tc := range []struct{ has, wanted, want string }{
		{"low medium high", "high", "high"}, {"low medium high", "max", "high"}, {"high max", "low", "high"}, {"", "high", ""}, {"low high", "medium", "low"},
	} {
		if got := pickEffort(&wshrpc.OfficeModel{Efforts: strings.Fields(tc.has)}, tc.wanted); got != tc.want {
			t.Errorf("%+v: got %q", tc, got)
		}
	}
}

func TestLaunchNamesModelAndEffort(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	for id, want := range map[string][]string{
		"builder":  {"'--model' 'opus'", "'--effort' 'medium'", "CLAUDE_CODE_SUBAGENT_MODEL='sonnet'", "CLAUDE_CODE_SUBAGENT_MODEL_FORCE='1'"},
		"reviewer": {"'--model' 'gpt-6.2-sol'", `'model_reasoning_effort="high"'`, `'agents.default_subagent_model="gpt-6.1-terra"'`},
	} {
		agent := getAgent(rs.run, id)
		if err := writeLaunchFile(rs.run, agent, "go"); err != nil {
			t.Fatal(err)
		}
		script, err := os.ReadFile(filepath.Join(getAgentDir(rs.run, agent), launchScriptName))
		if err != nil {
			t.Fatal(err)
		}
		for _, text := range want {
			if !strings.Contains(string(script), text) {
				t.Errorf("%s: %s is missing", id, text)
			}
		}
	}
}

func TestTheTeamFileKeepsOnlyTheModelsThatTheUserPicked(t *testing.T) {
	makeTestRepo(t)
	os.MkdirAll(getOfficeDir(), 0700)
	roster := defaultRoster()
	picked := roster[1]
	picked.Model, picked.Effort = "sonnet", "low"
	if _, err := SaveSetup(&wshrpc.OfficeSetup{Id: softwareId, Name: "Software", CoreId: "planner", Team: roster}); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), setupsFileName))
	if err != nil {
		t.Fatal(err)
	}
	var saved []*wshrpc.OfficeSetup
	if err := json.Unmarshal(data, &saved); err != nil {
		t.Fatal(err)
	}
	for i, agent := range saved[0].Team {
		if agent.Id != picked.Id && agent.Model+agent.Effort != "" {
			t.Fatalf("saved a suggestion: %+v", agent)
		}
		loaded := loadSetups()[0].Team[i]
		if loaded.Model != roster[i].Model || loaded.Effort != roster[i].Effort {
			t.Fatalf("got %+v, want %+v", loaded, roster[i])
		}
	}
}
