// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"encoding/json"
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
	for _, fallback := range []string{"", wshrpc.OfficeEngine_Codex} {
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
		if fallback == "" {
			if rs.run.Interrupted == "" || getAgent(rs.run, "builder").Engine != wshrpc.OfficeEngine_Claude {
				t.Fatal("it went on without permission")
			}
			rs.closing.Wait()
			if _, err := rs.resume(rs.run, wshrpc.OfficeEngine_Codex, nil); err != nil {
				t.Fatal(err)
			}
		}
		for _, agent := range rs.run.Team {
			if agent.Engine != wshrpc.OfficeEngine_Codex || agent.Model != "" {
				t.Fatalf("%s uses %s %s", agent.Id, agent.Engine, agent.Model)
			}
		}
		if rs.run.Interrupted != "" || workingIds(rs.run) != "builder" || rs.agents["planner"].launched || !rs.agents["builder"].launched {
			t.Fatalf("interrupted=%q working=%s", rs.run.Interrupted, workingIds(rs.run))
		}
		// the other program can run out as well
		rs.handleHook(rs.run, "builder", Hook_Failed, "You've hit your usage limit")
		if rs.run.Interrupted == "" {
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
			Edit     string            `json:"edit"`
			Question string            `json:"question"`
			Bash     map[string]string `json:"bash"`
		}
		if err := json.Unmarshal([]byte(text), &rules); err != nil {
			t.Fatal(err)
		}
		if (rules.Edit == "allow") != (id == "builder") || rules.Question != "deny" || rules.Bash["*"] != "ask" {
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
