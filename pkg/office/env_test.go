// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const testPassword = "hunter2-hunter2"

func writeTestEnv(t *testing.T, dir string, name string, text string) {
	t.Helper()
	path := filepath.Join(dir, name)
	os.MkdirAll(filepath.Dir(path), 0700)
	if err := os.WriteFile(path, []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
	envFileCache.forget(dir)
}

func makeEnvRun(t *testing.T, stage string) *runState {
	t.Helper()
	rs := makeTestRun(t, stage)
	writeTestEnv(t, rs.run.Dir, ".env", "APP_NAME=shopping\nDB_PASSWORD="+testPassword+"\nDATABASE_URL=postgres://dev:s3cr3tdb@localhost/shop\n")
	return rs
}

func runTestGit(t *testing.T, dir string, env []string, args ...string) (string, error) {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(), env...)
	out, err := cmd.CombinedOutput()
	return string(out), err
}

func TestParseAndChangeEnv(t *testing.T) {
	text := "# database\nexport A=1 # one\nB=\"two\nlines\"\nC='x # y'\n\nD=old\n"
	got := map[string]string{}
	for _, item := range parseEnv(text) {
		got[item.name] = item.value
	}
	if got["A"] != "1" || got["B"] != "two\nlines" || got["C"] != "x # y" || got["D"] != "old" {
		t.Fatalf("%v", got)
	}
	changed := changeEnvText(text, []envVar{{"D", "it's \"new\""}, {"E", "a b"}}, []string{"B"})
	want := "# database\nexport A=1 # one\nC='x # y'\n\nD=\"it's \\\"new\\\"\"\nE='a b'\n"
	if changed != want {
		t.Fatalf("%q", changed)
	}
}

func TestCommandsUseTheEnvAndHideIt(t *testing.T) {
	rs := makeEnvRun(t, wshrpc.OfficeStage_Building)
	result := runInProject(context.Background(), rs.run, "cat .env; git status --porcelain; "+"true", testTimeout)
	if !result.Passed || strings.Contains(result.Output, testPassword) || strings.Contains(result.Output, "s3cr3tdb") || !strings.Contains(result.Output, "APP_NAME=shopping") {
		t.Fatalf("%v %q", result.Passed, result.Output)
	}
	if fileExists(filepath.Join(rs.run.Worktree, ".env")) || fileExists(filepath.Join(getOfficeDir(), envPlacesFileName)) {
		t.Fatal("the file stays in the copy")
	}
	// while a command runs, the team's work can be staged
	if err := envPlaces.put(rs.run.Dir, rs.run.Worktree); err != nil {
		t.Fatal(err)
	}
	writeWork(t, rs, "a.txt", "work\n")
	tree, err := snapshotTree(context.Background(), rs.run)
	if err != nil {
		t.Fatal(err)
	}
	if out, _ := runTestGit(t, rs.run.Worktree, nil, "ls-tree", "-r", "--name-only", tree); strings.Contains(out, ".env") || !strings.Contains(out, "a.txt") {
		t.Fatalf("staged %q", out)
	}
	// the app is killed now
	endEnvPlaces()
	if fileExists(filepath.Join(rs.run.Worktree, ".env")) {
		t.Fatal("a crash leaves the file in the copy")
	}
	envPlaces.drop(rs.run.Worktree)
	if !fileExists(filepath.Join(rs.run.Dir, ".env")) {
		t.Fatal("the user's own file is gone")
	}
}

func TestPasswordsStayOutOfTheWork(t *testing.T) {
	rs := makeEnvRun(t, wshrpc.OfficeStage_Building)
	writeWork(t, rs, "config.js", "// shopping\nconnect('"+testPassword+"')\n")
	rs.enterTesting(rs.run)
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Building || !strings.Contains(rs.run.Feedback, "config.js") || strings.Contains(rs.run.Feedback, testPassword) {
		t.Fatalf("stage=%s feedback=%q", rs.run.Stage, rs.run.Feedback)
	}
	writeWork(t, rs, "config.js", "// shopping\nconnect(process.env.DB_PASSWORD)\n")
	rs.enterTesting(rs.run)
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Reviewing {
		t.Fatalf("the name of the app was taken for a password: %q", rs.run.Feedback)
	}
	brief := makeBrief(rs.run, getAgent(rs.run, wshrpc.OfficeRole_Reviewer))
	if !strings.Contains(brief, "DB_PASSWORD") || strings.Contains(brief, testPassword) {
		t.Fatal("the task needs the names and no value")
	}
}

func TestOnlyTheMainAgentAsksForEnvChanges(t *testing.T) {
	rs := makeEnvRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	args := toolArgs{File: ".env", Reason: "Pay", Set: []*wshrpc.OfficeEnvVar{{Name: "PAY_KEY"}, {Name: "PAY_URL", Value: "https://pay.example"}}, Remove: []string{"APP_NAME"}}
	if err := callTool(rs, wshrpc.OfficeRole_Builder, Tool_ChangeEnv, args); err == nil {
		t.Fatal("the developer can ask")
	}
	setTurn(rs, wshrpc.OfficeRole_Planner)
	for _, file := range []string{"../other/.env", "/etc/.env", "package.json", ".env.example", ""} {
		bad := args
		bad.File = file
		if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_ChangeEnv, bad); err == nil {
			t.Errorf("%q is accepted", file)
		}
	}
	if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_ChangeEnv, args); err != nil {
		t.Fatal(err)
	}
	ask := rs.run.EnvAsks[0]
	if kind, _ := getNeed(rs.run); kind != notify_Env {
		t.Fatalf("the user isn't told: %q", kind)
	}
	data := wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Allow, AskId: ask.Id}
	if _, err := rs.userAction(rs.run, data); err == nil {
		t.Fatal("a missing value is accepted")
	}
	data.Env = map[string]string{"PAY_KEY": "typed-by-the-user"}
	if _, err := rs.userAction(rs.run, data); err != nil {
		t.Fatal(err)
	}
	text, _ := os.ReadFile(filepath.Join(rs.run.Dir, ".env"))
	if !strings.Contains(string(text), "PAY_KEY=typed-by-the-user\nPAY_URL=https://pay.example\n") || strings.Contains(string(text), "APP_NAME") || !strings.Contains(string(text), testPassword) {
		t.Fatalf("%q", text)
	}
	saved, _ := json.Marshal(rs.run)
	if strings.Contains(string(saved), "typed-by-the-user") {
		t.Fatal("the goal keeps the value")
	}
	if notes := takeNotes(rs.run, wshrpc.OfficeRole_Planner); !strings.Contains(notes, "PAY_KEY") {
		t.Fatalf("the agent doesn't get to know: %q", notes)
	}
	if _, err := rs.userAction(rs.run, data); err == nil {
		t.Fatal("answered twice")
	}
}

func TestEnvFileBehindALink(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	other := t.TempDir()
	os.WriteFile(filepath.Join(other, ".env"), nil, 0600)
	os.Symlink(other, filepath.Join(rs.run.Dir, "linked"))
	os.Symlink(filepath.Join(other, ".env"), filepath.Join(rs.run.Dir, ".env"))
	for _, name := range []string{"linked/.env", ".env"} {
		if _, err := resolveEnvPath(rs.run.Dir, name); err == nil {
			t.Errorf("%s leads outside of the project", name)
		}
	}
}

func TestRunCommandNeedsTheUser(t *testing.T) {
	rs := makeEnvRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	run := func(command string) (string, error) {
		return rs.callCommandTool(wshrpc.OfficeRole_Builder, Tool_RunCommand, toolArgs{Command: command, Reason: "See it"})
	}
	if _, err := run("git push"); err == nil {
		t.Fatal("it can push")
	}
	reply, err := run("echo $((6*7)); cat .env")
	if err != nil || strings.Contains(reply, "42") || len(rs.run.Questions) != 1 {
		t.Fatalf("%q %v", reply, err)
	}
	if _, err := run("echo other"); err == nil {
		t.Fatal("it goes on without the answer")
	}
	if _, err := rs.userAction(rs.run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Allow, AgentId: wshrpc.OfficeRole_Builder}); err != nil {
		t.Fatal(err)
	}
	reply, err = run("echo $((6*7)); cat .env")
	if err != nil || !strings.Contains(reply, "42") || strings.Contains(reply, testPassword) {
		t.Fatalf("%q %v", reply, err)
	}
	rs.run.Autonomous = true
	if _, err := run("echo hi"); err == nil {
		t.Fatal("autonomous mode runs anything")
	}
	if len(rs.run.Questions) != 0 {
		t.Fatal("autonomous mode asks")
	}
}

func TestRunningCommandEndsWithTheTurn(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	command := rs.startCommand(wshrpc.OfficeRole_Builder, "echo ready; sleep 60")
	for range 50 {
		if strings.Contains(command.report(), "ready") {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if text := command.report(); !strings.Contains(text, "still running") || !strings.Contains(text, "ready") {
		t.Fatal(text)
	}
	rs.endTurn(rs.run, wshrpc.OfficeRole_Builder)
	select {
	case <-command.done:
	case <-time.After(10 * time.Second):
		t.Fatal("still running")
	}
}

func TestProjectScripts(t *testing.T) {
	for command, want := range map[string]bool{
		"npm run dev": true, "pnpm run test:unit --watch=false": true, "make test": true, "go test ./...": true, "python manage.py migrate": true,
		"npm run dev; cat .env": false, "npm run $(cat .env)": false, "npm exec evil": false, "npx evil": false, "make test > x": false, "cat .env": false, "node -e 1": false,
	} {
		if got := projectScriptRe.MatchString(command); got != want {
			t.Errorf("%q: %v", command, got)
		}
	}
}

func TestAgentsCantPush(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	remote := t.TempDir()
	runTestGit(t, remote, nil, "init", "-q", "--bare")
	runTestGit(t, rs.run.Dir, nil, "remote", "add", "origin", remote)
	os.WriteFile(filepath.Join(os.Getenv("HOME"), ".gitconfig"), []byte("[alias]\n\tst = status\n"), 0600)
	config, err := writeGitConfig()
	if err != nil {
		t.Fatal(err)
	}
	env := []string{"GIT_CONFIG_GLOBAL=" + config}
	for _, args := range [][]string{{"push", "origin", "HEAD"}, {"push", remote, "HEAD"}, {"push", "file://" + remote, "HEAD"}} {
		if out, err := runTestGit(t, rs.run.Worktree, env, args...); err == nil {
			t.Errorf("%v: %s", args, out)
		}
	}
	if out, err := runTestGit(t, rs.run.Worktree, env, "st"); err != nil {
		t.Errorf("the user's settings are gone: %s", out)
	}
	if out, err := runTestGit(t, rs.run.Worktree, env, "fetch", "origin"); err != nil {
		t.Errorf("fetching fails: %s", out)
	}
	if out, err := runTestGit(t, rs.run.Worktree, nil, "push", "origin", "HEAD"); err != nil {
		t.Errorf("the user can't push: %s", out)
	}
}

func TestClaudeLimits(t *testing.T) {
	rs := makeEnvRun(t, wshrpc.OfficeStage_Building)
	writeTestEnv(t, rs.run.Dir, "api/.env.berlin", "X=1\n")
	rules := claudeDenyRules(rs.run)
	for _, want := range []string{"Read(//**/.env)", "Edit(//**/.env)", "Read(//**/.env.berlin)", "Read(~/.ssh/**)"} {
		if !slices.Contains(rules, want) {
			t.Errorf("%s is missing", want)
		}
	}
	if slices.Contains(rules, "Read(//**/.env.example)") {
		t.Error("the example is blocked")
	}
}
