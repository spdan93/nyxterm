// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const oldAgents = `[
	{"id":"main","name":"Ada","role":"planner","engine":"claude","persona":"Plans.","presence":"always","skills":true},
	{"id":"developer","name":"Rui","role":"builder","engine":"codex","persona":"Builds.","presence":"always"},
	{"id":"reviewer","name":"Bia","role":"reviewer","engine":"claude","persona":"Reviews.","presence":"always","skills":true}]`

func expectOldTeam(t *testing.T, team []*wshrpc.OfficeAgent) {
	t.Helper()
	names := map[string]bool{}
	for _, agent := range team {
		names[agent.Name] = true
		if len(agent.Skills) > 0 || agent.NoSkills {
			t.Errorf("%s: skills=%v noskills=%v", agent.Name, agent.Skills, agent.NoSkills)
		}
	}
	if !names["Ada"] || !names["Rui"] || !names["Bia"] {
		t.Fatalf("somebody is missing: %v", names)
	}
}

func TestGoalsOfThePreviousVersionOpen(t *testing.T) {
	makeTestRepo(t)
	path := saveTestRun(t, "before", `{"version":2,"runid":"before","goal":"See the office","stage":"planapproval","createdts":9007199254740993,
		"team":`+oldAgents+`,"bench":[{"id":"x","name":"Leo","role":"architect","engine":"claude","skills":true}],
		"office":{"id":"software","name":"Software","team":`+oldAgents+`}}`)
	useRuns(t)
	mgr.loadRuns()
	for _, goal := range ListGoals() {
		if goal.Error != "" {
			t.Errorf("%s: %s", goal.RunId, goal.Error)
		}
	}
	rs := mgr.runs["before"]
	if rs == nil {
		t.Fatal("the goal is missing")
	}
	expectOldTeam(t, rs.run.Team)
	expectOldTeam(t, rs.run.Office.Team)
	if rs.run.Goal != "See the office" || rs.run.CreatedTs != 9007199254740993 || rs.run.Bench[0].Name != "Leo" {
		t.Fatalf("something was lost: %+v", rs.run)
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) { return nil, nil })
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var again wshrpc.OfficeRun
	if err := readSaved(data, &again); err != nil || len(again.Team) != 3 {
		t.Fatalf("team=%d err=%v", len(again.Team), err)
	}
}

func TestOfficesOfThePreviousVersionOpen(t *testing.T) {
	makeTestRepo(t)
	os.MkdirAll(getOfficeDir(), 0700)
	writeFile(t, getOfficeDir(), oldTeamFile, oldAgents)
	expectOldTeam(t, readOldTeam().Team)
	writeFile(t, getOfficeDir(), setupsFileName, `[{"id":"software","name":"Software","team":`+oldAgents+`}]`)
	t.Cleanup(func() { os.Remove(filepath.Join(getOfficeDir(), setupsFileName)) })
	expectOldTeam(t, readSetups_nolock()[0].Team)
}

func TestReadSavedStillTellsWhatIsDamaged(t *testing.T) {
	var run wshrpc.OfficeRun
	for _, text := range []string{`{"runid":"x`, `{"runid":7}`, `{"runid":7,"team":[{"skills":true}]}`} {
		if readSaved([]byte(text), &run) == nil {
			t.Errorf("no error for %s", text)
		}
	}
}
