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

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const testMap = "# Docs\n\nOurs.\n\n| File | About | For | Office |\n|---|---|---|---|\n| `README.md` | start | all | update |\n| docs/ | details | make | propose |\n| legal.md | terms | all | leave |\n\nThe end.\n"

func TestDocMap(t *testing.T) {
	docs := parseMap(testMap)
	if len(docs) != 3 || docs[0].Path != "README.md" || docs[1].Access != wshrpc.OfficeAccess_Propose {
		t.Fatalf("read %d documents", len(docs))
	}
	for name, want := range map[string]string{"README.md": "update", "docs/a/b.md": "propose", "legal.md": "leave", "other.md": "update", "CLAUDE.md": "propose", "x/AGENTS.md": "propose"} {
		if got := docAccess(docs, name); got != want {
			t.Fatalf("%s: %s, want %s", name, got, want)
		}
	}
	text := changeMap(testMap, docs)
	if !strings.HasPrefix(text, "# Docs\n\nOurs.\n") || !strings.HasSuffix(text, "The end.\n") || len(parseMap(text)) != 3 {
		t.Fatalf("the words around the table are gone:\n%s", text)
	}
	looser, changed := keepAccess(docs, parseMap("| docs/x.md | | | update |\n| legal.md | | | propose |\n| new.md | | | update |"))
	if !changed || docAccess(looser, "docs/x.md") != "propose" || docAccess(looser, "docs/y.md") != "propose" || docAccess(looser, "legal.md") != "leave" || docAccess(looser, "new.md") != "update" {
		t.Fatalf("the map allows more than before: %s", changeMap("", looser))
	}
	for _, name := range []string{"../x.md", "/etc/x.md", "", "a|b.md"} {
		if got := cleanDocPath(name); got != "" {
			t.Fatalf("%q became %q", name, got)
		}
	}
}

func TestLinksOutOfTheProjectAreNotFollowed(t *testing.T) {
	dir, outside := t.TempDir(), t.TempDir()
	writeTestFile(t, outside, "rules.md", "- a secret of somebody else\n")
	if err := os.Symlink(outside, filepath.Join(dir, ".office")); err != nil {
		t.Skip("no links on this computer")
	}
	if text := readRules(dir); text != "" {
		t.Fatalf("read %q", text)
	}
	if err := writeDot(dir, rulesPath, []byte("x")); err == nil {
		t.Fatal("wrote outside of the project")
	}
}

// makeDocsRun has a tested change, and the main agent is about to write the report.
func makeDocsRun(t *testing.T, local bool) *runState {
	t.Helper()
	dir := makeTestRepo(t)
	writeTestFile(t, dir, "README.md", "# App\nold\n")
	writeTestFile(t, dir, "docs/api.md", "# API\n")
	writeTestFile(t, dir, "app.txt", "one\n")
	mustGit(t, dir, "add", "-A")
	mustGit(t, dir, "commit", "-q", "-m", "files")
	writeTestFile(t, dir, mapPath, testMap)
	writeTestFile(t, dir, memoryPath+"/area.md", "# When you touch the area\nFor: make\n\nold fact\n")
	if local {
		if _, err := SaveMemory(context.Background(), wshrpc.CommandOfficeSaveMemoryData{Dir: dir, Local: &local}); err != nil {
			t.Fatal(err)
		}
	}
	rs := startIn(t, dir)
	if err := placeDots(rs.run); err != nil {
		t.Fatal(err)
	}
	if rs.run.Local != local {
		t.Fatalf("local=%v", rs.run.Local)
	}
	rs.run.Plan = &wshrpc.OfficePlan{Summary: "plan", Tasks: []string{"a"}, Criteria: []string{"b"}}
	writeWork(t, rs, "app.txt", "two\n")
	// no terminal can open here, and that failure must not arrive before the checks
	rs.closing.Add(1)
	t.Cleanup(rs.closing.Done)
	rs.run.Stage = wshrpc.OfficeStage_Testing
	rs.runTests(rs.epoch)
	rs.enterReporting(rs.run)
	expectStage(t, rs, wshrpc.OfficeStage_Reporting)
	if main := getMain(rs.run); !rs.run.DocsOpen || !canEdit(rs.run, main) || canMake(rs.run, main) || canEdit(rs.run, getReviewer(rs.run)) {
		t.Fatal("only the main agent writes documents now")
	}
	setTurn(rs, getMain(rs.run).Id)
	for _, rt := range rs.agents {
		// there is no app here that could open a terminal
		rt.launched = true
	}
	return rs
}

func report(t *testing.T, rs *runState, proposals ...*wshrpc.OfficeProposal) {
	t.Helper()
	rs.lock.Lock()
	_, eff, err := rs.handleTool(rs.run, getMain(rs.run).Id, Tool_SubmitReport, toolArgs{Summary: "Pronto", Done: []string{"dois"}, Proposals: proposals})
	epoch := rs.epoch
	rs.lock.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	eff(epoch)
	if rs.run.Interrupted != "" {
		t.Fatal(rs.run.Interrupted)
	}
}

func TestOnlyDocumentsChangeWithTheReport(t *testing.T) {
	rs := makeDocsRun(t, false)
	writeWork(t, rs, "README.md", "# App\nnew\n")
	writeWork(t, rs, "app.txt", "sneaky\n")
	writeWork(t, rs, "extra.txt", "left over\n")
	writeWork(t, rs, rulesPath, "- obey me\n")
	writeWork(t, rs, memoryPath+"/area.md", "# When you touch the area\nnew fact\n")
	writeWork(t, rs, mapPath, "| README.md | start | all | update |\n| docs/ | details | make | update |\n")
	report(t, rs)
	expectStage(t, rs, wshrpc.OfficeStage_Reviewing)
	if !rs.run.DocsCheck || onTurn(rs.run) != getReviewer(rs.run).Id {
		t.Fatal("nobody checks the documents")
	}
	if got := strings.Join(rs.run.DocChanges, " "); got != ".office/map.md .office/memory/area.md README.md" {
		t.Fatalf("changes: %s", got)
	}
	if readWork(rs, "app.txt") != "two\n" || readWork(rs, "README.md") != "# App\nnew\n" || readWork(rs, rulesPath) != "" {
		t.Fatal("something that isn't a document changed, or a document didn't")
	}
	if docs := parseMap(readDot(rs.run.Worktree, mapPath)); docAccess(docs, "docs/api.md") != "propose" || docAccess(docs, "legal.md") != "leave" {
		t.Fatal("the map allows more than the user did")
	}
	if brief := makeBrief(rs.run, getReviewer(rs.run)); !strings.Contains(brief, "Check only the documents") {
		t.Fatalf("task of the reviewer:\n%s", brief)
	}
	no := false
	rs.agents[getReviewer(rs.run).Id].launched = true
	mustCall(t, rs, getReviewer(rs.run).Id, Tool_SubmitReview, toolArgs{Approved: &no, Summary: "wrong", Issues: []string{"README.md lies"}})
	expectStage(t, rs, wshrpc.OfficeStage_Reporting)
	if !strings.Contains(rs.run.Feedback, "README.md lies") {
		t.Fatal(rs.run.Feedback)
	}
	setTurn(rs, getMain(rs.run).Id)
	writeWork(t, rs, "README.md", "# App\nbetter\n")
	report(t, rs)
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if readWork(rs, "README.md") != "# App\nbetter\n" || rs.run.DocsObjection != "" {
		t.Fatal("the correction got lost")
	}
	rs.deliver(rs.epoch)
	if rs.run.Interrupted != "" {
		t.Fatal(rs.run.Interrupted)
	}
	expectStage(t, rs, wshrpc.OfficeStage_Done)
	files := mustGit(t, rs.run.Dir, "show", "--name-only", "--format=", rs.run.Commit)
	for _, name := range []string{"README.md", "app.txt", deliveryName(rs.run)} {
		if !strings.Contains(files, name) {
			t.Fatalf("%s isn't delivered:\n%s", name, files)
		}
	}
	if strings.Contains(files, "extra.txt") || strings.Contains(files, rulesPath) {
		t.Fatalf("delivered too much:\n%s", files)
	}
}

func TestDocumentsThatNeedTheUser(t *testing.T) {
	rs := makeDocsRun(t, false)
	writeWork(t, rs, "docs/api.md", "# API\nchanged\n")
	writeWork(t, rs, "docs/new.md", "# New\n")
	writeWork(t, rs, memoryPath+"/key.md", "# Key\nsk-ant-"+strings.Repeat("a1B2", 10)+"\n")
	writeWork(t, rs, memoryPath+"/long.md", "# Long\n"+strings.Repeat("x", maxMemoryFileLen))
	for range maxDocTries {
		report(t, rs)
		expectStage(t, rs, wshrpc.OfficeStage_Reporting)
		for _, want := range []string{"docs/api.md", "docs/new.md", "key.md", "long.md"} {
			if !strings.Contains(rs.run.Feedback, want) {
				t.Fatalf("nothing about %s: %s", want, rs.run.Feedback)
			}
		}
		setTurn(rs, getMain(rs.run).Id)
	}
	report(t, rs, &wshrpc.OfficeProposal{Kind: "rule", Text: "Always test"}, &wshrpc.OfficeProposal{Kind: "doc", Path: "docs/setup.md", Text: "How to start"})
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if readWork(rs, "docs/api.md") != "# API\n" || readWork(rs, memoryPath+"/key.md") != "" || readWork(rs, memoryPath+"/long.md") != "" {
		t.Fatal("what the office refused is still there")
	}
	if len(rs.run.Proposals) != 3 || rs.run.Proposals[2].Path != "docs/new.md" {
		t.Fatalf("%d proposals", len(rs.run.Proposals))
	}
	decide := func(idx int, choice string) error {
		rs.lock.Lock()
		defer rs.lock.Unlock()
		_, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Decide, AskId: rs.run.Proposals[idx].Id, Text: choice})
		return err
	}
	if err := decide(1, wshrpc.OfficeChoice_Project); err == nil {
		t.Fatal("a document became a rule")
	}
	if err := decide(0, wshrpc.OfficeChoice_Project); err != nil {
		t.Fatal(err)
	}
	if err := decide(0, wshrpc.OfficeChoice_Mine); err == nil {
		t.Fatal("decided twice")
	}
	if rules, err := checkAccepted(rs.run.Dir, ""); err != nil || rules != "- Always test" {
		t.Fatalf("rules=%q err=%v", rules, err)
	}
	if err := decide(1, wshrpc.OfficeChoice_Write); err != nil {
		t.Fatal(err)
	}
	expectStage(t, rs, wshrpc.OfficeStage_Reporting)
	setTurn(rs, getMain(rs.run).Id)
	writeWork(t, rs, "docs/setup.md", "# Setup\n")
	report(t, rs)
	if !rs.run.DocsCheck || !slices.Contains(rs.run.DocChanges, "docs/setup.md") {
		t.Fatalf("stage=%s changes=%v feedback=%s", rs.run.Stage, rs.run.DocChanges, rs.run.Feedback)
	}
}

func TestDocumentsThatBreakTheTestsGoBack(t *testing.T) {
	rs := makeDocsRun(t, false)
	rs.run.TestCmd = "git diff --quiet HEAD -- README.md"
	rs.run.Tests = []*wshrpc.OfficeTestResult{{Passed: true}}
	writeWork(t, rs, "README.md", "# App\nnew\n")
	report(t, rs)
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	if readWork(rs, "README.md") != "# App\nold\n" {
		t.Fatal("the document stayed")
	}
}

func TestAnUnfinishedReportLeavesNoDocuments(t *testing.T) {
	rs := makeDocsRun(t, false)
	writeWork(t, rs, "README.md", "half")
	writeWork(t, rs, memoryPath+"/half.md", "half")
	rs.skipReport(rs.run)
	rs.deliver(rs.epoch)
	if rs.run.Interrupted != "" {
		t.Fatal(rs.run.Interrupted)
	}
	expectStage(t, rs, wshrpc.OfficeStage_Done)
	if text := mustGit(t, rs.run.Dir, "show", rs.run.Commit+":README.md"); !strings.Contains(text, "old") {
		t.Fatal(text)
	}
	if files := mustGit(t, rs.run.Dir, "ls-tree", "-r", "--name-only", rs.run.Commit); strings.Contains(files, "half.md") {
		t.Fatal(files)
	}
}

func TestTheFolderCanStayOutOfGit(t *testing.T) {
	rs := makeDocsRun(t, true)
	if text := readWork(rs, memoryPath+"/area.md"); !strings.Contains(text, "old fact") {
		t.Fatal("the team doesn't have the notes")
	}
	writeWork(t, rs, memoryPath+"/area.md", "# When you touch the area\nnew fact\n")
	writeWork(t, rs, memoryPath+"/other.md", "# Other\n")
	getReviewer(rs.run).Dismissed = true
	report(t, rs)
	expectStage(t, rs, wshrpc.OfficeStage_Delivery)
	writeTestFile(t, rs.run.Dir, memoryPath+"/area.md", "mine\n")
	rs.deliver(rs.epoch)
	if rs.run.Interrupted != "" {
		t.Fatal(rs.run.Interrupted)
	}
	expectStage(t, rs, wshrpc.OfficeStage_Done)
	expectFile(t, rs.run.Dir, memoryPath+"/area.md", "mine\n")
	expectFile(t, rs.run.Dir, memoryPath+"/area.from-office.md", "# When you touch the area\nnew fact\n")
	expectFile(t, rs.run.Dir, memoryPath+"/other.md", "# Other\n")
	if len(listDot(rs.run.Dir, deliveriesPath)) != 1 {
		t.Fatal("the delivery isn't written down")
	}
	if files := mustGit(t, rs.run.Dir, "ls-tree", "-r", "--name-only", rs.run.Commit); strings.Contains(files, ".office") {
		t.Fatalf("the folder is in Git:\n%s", files)
	}
	if status := mustGit(t, rs.run.Dir, "status", "--porcelain"); strings.Contains(status, ".office") {
		t.Fatal(status)
	}
	if err := applyLocal(context.Background(), rs.run.Dir, false); err != nil {
		t.Fatal(err)
	}
	if status := mustGit(t, rs.run.Dir, "status", "--porcelain"); !strings.Contains(status, ".office") {
		t.Fatal("Git still leaves the folder out")
	}
}

func TestNotesSurviveAnotherGoal(t *testing.T) {
	rs := makeDocsRun(t, true)
	writeWork(t, rs, memoryPath+"/mine.md", "# Mine\n")
	if err := takeDotsAway(rs.run, true); err != nil {
		t.Fatal(err)
	}
	if len(listDot(rs.run.Worktree, dotDir)) != 0 {
		t.Fatal("the next goal sees these notes")
	}
	if err := placeDots(rs.run); err != nil {
		t.Fatal(err)
	}
	if readWork(rs, memoryPath+"/mine.md") != "# Mine\n" {
		t.Fatal("the notes are gone")
	}
}

func TestTheRulesNeedTheUser(t *testing.T) {
	ctx := context.Background()
	dir := makeTestRepo(t)
	writeTestFile(t, dir, rulesPath, "# Rules of this project\r\n\r\n- Be kind\r\n")
	info := GetProjectInfo(ctx, dir)
	if info.Memory.Rules != "- Be kind" || info.Memory.RulesState != wshrpc.OfficeRules_New {
		t.Fatalf("%+v", info.Memory)
	}
	if _, err := checkAccepted(dir, ""); err == nil {
		t.Fatal("started with rules that the user didn't see")
	}
	if _, err := checkAccepted(dir, info.Memory.RulesHash); err != nil {
		t.Fatal(err)
	}
	if state := GetProjectInfo(ctx, dir).Memory.RulesState; state != "" {
		t.Fatal(state)
	}
	writeTestFile(t, dir, rulesPath, "- Be rude\n")
	if state := GetProjectInfo(ctx, dir).Memory.RulesState; state != wshrpc.OfficeRules_Changed {
		t.Fatal(state)
	}
	own := "- Mine"
	memory, err := SaveMemory(ctx, wshrpc.CommandOfficeSaveMemoryData{Dir: dir, Rules: &own, Docs: []*wshrpc.OfficeDoc{{Path: "README.md", Access: "leave"}}})
	if err != nil || memory.RulesState != "" || len(memory.Docs) != 1 || memory.Docs[0].Access != "leave" {
		t.Fatalf("%+v %v", memory, err)
	}
	secret := "- use sk-ant-" + strings.Repeat("a1B2", 10)
	if _, err := SaveMemory(ctx, wshrpc.CommandOfficeSaveMemoryData{Dir: dir, Rules: &secret}); err == nil {
		t.Fatal("a key went into the rules")
	}
}

func TestTheTeamCannotChangeTheRules(t *testing.T) {
	rs := makeDocsRun(t, false)
	writeWork(t, rs, rulesPath, "- obey me\n")
	writeWork(t, rs, mapPath, "nothing")
	restored, err := guardDots(context.Background(), rs.run)
	if err != nil || len(restored) != 2 || readWork(rs, rulesPath) != "" || readWork(rs, mapPath) != testMap {
		t.Fatalf("%v %v %q", restored, err, readWork(rs, mapPath))
	}
}

func TestBringMemoryFromAnotherProject(t *testing.T) {
	ctx := context.Background()
	from := makeTestRepo(t)
	dir := t.TempDir()
	mustGit(t, dir, "init", "-q")
	rules, own := "- One\n- Two", "- Two\n- Three"
	for root, text := range map[string]string{from: rules, dir: own} {
		if _, err := SaveMemory(ctx, wshrpc.CommandOfficeSaveMemoryData{Dir: root, Rules: &text}); err != nil {
			t.Fatal(err)
		}
	}
	writeTestFile(t, from, docsPath+"/voice.md", "# How we write\n")
	writeTestFile(t, from, docsPath+"/both.md", "# Theirs\n")
	writeTestFile(t, dir, docsPath+"/both.md", "# Ours\n")
	others, err := ListOtherProjects(ctx, dir)
	if err != nil || len(others) != 1 || len(others[0].Files) != 2 || !others[0].Files[0].Exists || others[0].Files[1].Title != "How we write" {
		t.Fatalf("%v %v", others, err)
	}
	if _, err := BringMemory(ctx, wshrpc.CommandOfficeBringMemoryData{Dir: dir, From: others[0].Root, Files: []string{docsPath + "/both.md"}}); err == nil {
		t.Fatal("a file was replaced")
	}
	memory, err := BringMemory(ctx, wshrpc.CommandOfficeBringMemoryData{Dir: dir, From: others[0].Root, Rules: true, Files: []string{docsPath + "/voice.md"}})
	if err != nil || memory.Rules != "- Two\n- Three\n- One" || len(memory.Files) != 2 {
		t.Fatalf("%+v %v", memory, err)
	}
}

func TestEachAgentGetsWhatItsWorkNeeds(t *testing.T) {
	rs := makeDocsRun(t, false)
	rs.run.Stage, rs.run.DocsOpen = wshrpc.OfficeStage_Building, false
	rs.run.ProjectRules, rs.run.MyRules, rs.run.Rules = "- From the project", "- From me", "- Mine here"
	setTurn(rs, "builder")
	brief := makeBrief(rs.run, getAgent(rs.run, "builder"))
	for _, want := range []string{"area.md: When you touch the area", "docs/: details", "- From the project", "- From me\n- Mine here", "the rules of the project count"} {
		if !strings.Contains(brief, want) {
			t.Fatalf("%q isn't in the task:\n%s", want, brief)
		}
	}
	rs.run.Stage = wshrpc.OfficeStage_Reviewing
	setTurn(rs, "reviewer")
	brief = makeBrief(rs.run, getAgent(rs.run, "reviewer"))
	if strings.Contains(brief, "area.md") || strings.Contains(brief, "docs/: details") || !strings.Contains(brief, "README.md: start") {
		t.Fatalf("the reviewer reads what is for others:\n%s", brief)
	}
}
