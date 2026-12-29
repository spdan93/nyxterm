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

func TestProjectRulesReachTheTeam(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, wshrpc.OfficeRole_Planner)
	rules := " - Texts in Portuguese "
	project, err := rememberStart(&projectFolder{dir: rs.run.Dir, root: rs.run.Dir}, wshrpc.CommandOfficeStartData{TestCmd: "make check", Rules: &rules})
	if err != nil {
		t.Fatal(err)
	}
	rs.run.Rules = project.Rules
	if err := addProjectRule(rs.run, "never touch\nthe schema"); err != nil {
		t.Fatal(err)
	}
	const want = "- Texts in Portuguese\n- never touch the schema"
	if brief := makeBrief(rs.run, getAgentByRole(rs.run, wshrpc.OfficeRole_Planner)); !strings.Contains(brief, want) {
		t.Fatalf("the rules aren't in the task:\n%s", brief)
	}
	info := GetProjectInfo(context.Background(), rs.run.Dir)
	if info.Rules != want || info.TestCmd != "make check" {
		t.Fatalf("not remembered: %q %q", info.Rules, info.TestCmd)
	}
	if _, err := rememberStart(&projectFolder{dir: rs.run.Dir, root: rs.run.Dir}, wshrpc.CommandOfficeStartData{}); err != nil {
		t.Fatal(err)
	}
	if info := GetProjectInfo(context.Background(), rs.run.Dir); info.Rules != want || info.TestCmd != "" {
		t.Fatalf("a start without changes lost the rules or kept the command: %q %q", info.Rules, info.TestCmd)
	}
	if err := addProjectRule(rs.run, strings.Repeat("x", maxRulesLen)); err == nil {
		t.Fatal("rules without an end were accepted")
	}
}

func TestBrokenProjectsFileIsKept(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	fileName := filepath.Join(getOfficeDir(), projectsFileName)
	writeTestFile(t, getOfficeDir(), projectsFileName, "{broken")
	if err := addProjectRule(rs.run, "a rule"); err == nil {
		t.Fatal("a file that can't be read was replaced")
	}
	if data, _ := os.ReadFile(fileName); string(data) != "{broken" {
		t.Fatalf("the file changed: %s", data)
	}
}
