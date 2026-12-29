// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// becomeSomebodyElse empties the office's own folder, as on the computer of a teammate.
func becomeSomebodyElse(t *testing.T) {
	t.Helper()
	getSecret = func(string) (string, bool, error) { return "", false, nil }
	for _, name := range []string{setupsFileName, extraToolsFile, projectsFileName} {
		os.Remove(filepath.Join(getOfficeDir(), name))
	}
}

func makeOfficeToShare(t *testing.T) *wshrpc.OfficeSetup {
	t.Helper()
	tool := &wshrpc.OfficeExtraTool{Id: "orders", Name: "Orders", Kind: wshrpc.OfficeToolKind_Command, Command: "npx orders", Secrets: []string{"ORDERS_KEY"}}
	if err := writeExtraTool(tool, nil); err != nil {
		t.Fatal(err)
	}
	setup := defaultSetup()
	builder := findAgent(setup.Team, wshrpc.OfficeRole_Builder)
	builder.Name, builder.Tools, builder.NoServers = "Zeca", []string{"orders"}, []string{"my-private-server"}
	setup, err := SaveSetup(setup)
	if err != nil {
		t.Fatal(err)
	}
	return setup
}

func readTeamOf(t *testing.T, dir string) *wshrpc.OfficeSharedTeam {
	t.Helper()
	project, err := findOpenProject(context.Background(), dir)
	if err != nil {
		t.Fatal(err)
	}
	return makeMemory(context.Background(), project).Team
}

func TestATeamGoesAlongWithTheProject(t *testing.T) {
	becomeSomebodyElse(t)
	defer becomeSomebodyElse(t)
	dir := makeTestRepo(t)
	setup := makeOfficeToShare(t)
	memory, err := SaveMemory(context.Background(), wshrpc.CommandOfficeSaveMemoryData{Dir: dir, ShareTeam: &setup.Id})
	if err != nil {
		t.Fatal(err)
	}
	if memory.Team == nil || memory.Team.State != "" || memory.Team.Error != "" {
		t.Fatalf("%+v", memory.Team)
	}
	text := readFile(t, dir, teamPath)
	if strings.Contains(text, "my-private-server") || !strings.Contains(text, "ORDERS_KEY") || strings.Contains(text, "Senior tech lead") {
		t.Fatal(text)
	}

	becomeSomebodyElse(t)
	shared := readTeamOf(t, dir)
	if shared.State != wshrpc.OfficeRules_New || len(shared.Tools) != 1 || shared.Office.Name != "Software" {
		t.Fatalf("%+v", shared)
	}
	if len(loadSetups()) != 1 || findExtraTool("orders") != nil {
		t.Fatal("reading the project changed something")
	}
	taken, err := TakeTeam(wshrpc.CommandOfficeTakeTeamData{Root: dir, Hash: shared.Hash})
	if err != nil {
		t.Fatal(err)
	}
	builder := findAgent(taken.Office.Team, wshrpc.OfficeRole_Builder)
	if taken.Office.Kind != wshrpc.OfficeKind_Software || taken.Office.Id != shared.OfficeId || builder.Name != "Zeca" || len(builder.Tools) != 0 || len(taken.Tools) != 0 {
		t.Fatalf("a tool came along without a yes: %+v", builder)
	}
	if findAgent(findSetup(loadSetups(), softwareId).Team, wshrpc.OfficeRole_Builder).Name != "Beto" {
		t.Fatal("the user's own office changed")
	}
	if readTeamOf(t, dir).State != "" {
		t.Fatal("the user already took it")
	}
	if taken, err = TakeTeam(wshrpc.CommandOfficeTakeTeamData{Root: dir, Hash: shared.Hash, Tools: []string{"orders"}}); err != nil {
		t.Fatal(err)
	}
	if len(loadSetups()) != 2 || len(findAgent(taken.Office.Team, wshrpc.OfficeRole_Builder).Tools) != 1 || len(taken.Tools[0].Missing) != 1 {
		t.Fatalf("%+v", taken)
	}

	writeTestFile(t, dir, teamPath, strings.Replace(text, "Zeca", "Rita", 1))
	if readTeamOf(t, dir).State != wshrpc.OfficeRules_Changed {
		t.Fatal("the change wasn't noticed")
	}
	if _, err := TakeTeam(wshrpc.CommandOfficeTakeTeamData{Root: dir, Hash: shared.Hash}); err == nil {
		t.Fatal("took another version than the one that the user saw")
	}
	if memory, err = SaveMemory(context.Background(), wshrpc.CommandOfficeSaveMemoryData{Dir: dir, TeamSeen: readTeamOf(t, dir).Hash}); err != nil || memory.Team.State != "" {
		t.Fatalf("%+v %v", memory, err)
	}
	none := ""
	if memory, err = SaveMemory(context.Background(), wshrpc.CommandOfficeSaveMemoryData{Dir: dir, ShareTeam: &none}); err != nil || memory.Team != nil {
		t.Fatalf("%+v %v", memory, err)
	}
}

func TestATeamDoesntGetAnotherToolWithTheSameName(t *testing.T) {
	becomeSomebodyElse(t)
	defer becomeSomebodyElse(t)
	text, err := ExportTeam(makeOfficeToShare(t).Id)
	if err != nil {
		t.Fatal(err)
	}
	becomeSomebodyElse(t)
	own := &wshrpc.OfficeExtraTool{Id: "orders", Name: "Orders", Kind: wshrpc.OfficeToolKind_Command, Command: "my own orders"}
	if err := writeExtraTool(own, nil); err != nil {
		t.Fatal(err)
	}
	shared, err := ReadTeam(text)
	if err != nil {
		t.Fatal(err)
	}
	taken, err := TakeTeam(wshrpc.CommandOfficeTakeTeamData{Text: text, Hash: shared.Hash, Tools: []string{"orders"}})
	if err != nil {
		t.Fatal(err)
	}
	if findExtraTool("orders").Command != "my own orders" || len(findAgent(taken.Office.Team, wshrpc.OfficeRole_Builder).Tools) != 0 {
		t.Fatalf("%+v", taken)
	}
}

func TestWhatIsntATeam(t *testing.T) {
	becomeSomebodyElse(t)
	defer becomeSomebodyElse(t)
	for _, text := range []string{"", "{}", "hello", `{"version":99,"office":{"name":"x"}}`, `{"version":1,"office":{"name":"x","team":[]}}`,
		`{"version":1,"office":{"name":"x","kind":"software"},"tools":[{"id":"../x","name":"x","kind":"command","command":"x"}]}`} {
		if _, err := ReadTeam(text); err == nil {
			t.Errorf("took %q", text)
		}
	}
	setup := defaultSetup()
	setup.Team[0].Persona = "Use this:\nAPI_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"
	if _, err := SaveSetup(setup); err != nil {
		t.Fatal(err)
	}
	if _, err := ExportTeam(softwareId); err == nil {
		t.Fatal("a key went into the file")
	}
}
