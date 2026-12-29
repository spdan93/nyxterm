// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func mustGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := gitLine(context.Background(), dir, args...)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func writeBig(t *testing.T, dir string, name string, mark string) {
	t.Helper()
	writeTestFile(t, dir, name, mark+strings.Repeat("x", maxGitFileSize+1))
}

// startIn prepares a goal in a folder up to the point where the team can work.
func startIn(t *testing.T, dir string) *runState {
	t.Helper()
	ctx := context.Background()
	team, err := pickTeam(defaultRoster())
	if err != nil {
		t.Fatal(err)
	}
	folder, err := findProject(ctx, dir)
	if err != nil {
		t.Fatal(err)
	}
	rs := makeRunState(&wshrpc.OfficeRun{RunId: "entry", BlockId: "office", Dir: folder.root, Goal: "Do it", Stage: wshrpc.OfficeStage_Preparing, Attempt: 1,
		MaxAttempts: maxAttempts, Team: team, Worktree: worktreePath(folder.root), Branch: "office/do-it-entry"})
	if err := rs.startBase(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := rs.claimWorktree(ctx); err != nil {
		t.Fatal(err)
	}
	if rs.run.Generated, err = findPackageDirs(ctx, rs.run, nil); err != nil {
		t.Fatal(err)
	}
	return rs
}

// finish takes the work through the tests and commits it.
func finish(t *testing.T, rs *runState) {
	t.Helper()
	rs.run.Stage = wshrpc.OfficeStage_Testing
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Reviewing {
		t.Fatalf("stage=%s feedback=%s log=%s", rs.run.Stage, rs.run.Feedback, lastLog(rs.run).Text)
	}
	commit, err := commitWork(context.Background(), rs.run, "work", false)
	if err != nil {
		t.Fatal(err)
	}
	rs.run.Commit, rs.run.Stage = commit, wshrpc.OfficeStage_Done
}

func bringNow(t *testing.T, rs *runState) *wshrpc.OfficeBring {
	t.Helper()
	eff, err := rs.startBring(rs.run)
	if err != nil {
		t.Fatal(err)
	}
	eff(rs.epoch)
	return rs.run.Bring
}

func expectFile(t *testing.T, dir string, name string, text string) {
	t.Helper()
	if got := readFile(t, dir, name); got != text {
		t.Fatalf("%s: got %q, want %q", name, firstLine(got, 80), firstLine(text, 80))
	}
}

func makePlainFolder(t *testing.T) string {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	return t.TempDir()
}

func TestStartsInAFolderWithoutGit(t *testing.T) {
	for _, empty := range []bool{true, false} {
		dir := makePlainFolder(t)
		if !empty {
			writeTestFile(t, dir, "app.txt", "one\n")
			writeTestFile(t, dir, ".env", "KEY=secret-value\n")
			writeTestFile(t, dir, "node_modules/x/index.js", "x\n")
		}
		folder, err := findProject(context.Background(), dir)
		if err != nil {
			t.Fatal(err)
		}
		info := &wshrpc.OfficeProjectInfo{}
		if err := describeProject(context.Background(), folder, info); err != nil {
			t.Fatal(err)
		}
		if info.State != wshrpc.OfficeProject_NoGit || fileExists(filepath.Join(dir, ".git")) {
			t.Fatalf("state=%s", info.State)
		}
		if !empty && !(slices.Contains(info.LeftOut, ".env") && slices.Contains(info.LeftOut, "node_modules")) {
			t.Fatalf("left out: %v", info.LeftOut)
		}
		rs := startIn(t, dir)
		if rs.run.BaseHead != "" || rs.run.BaseCommit == "" {
			t.Fatalf("head=%s base=%s", rs.run.BaseHead, rs.run.BaseCommit)
		}
		if fileExists(filepath.Join(rs.run.Worktree, ".env")) || fileExists(filepath.Join(rs.run.Worktree, "node_modules")) {
			t.Fatal("a file that stays out is in the copy")
		}
		writeWork(t, rs, "src/new.txt", "new\n")
		finish(t, rs)
		if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
			t.Fatalf("%+v", bring)
		}
		expectFile(t, dir, "src/new.txt", "new\n")
		if !empty {
			expectFile(t, dir, ".env", "KEY=secret-value\n")
		}
		if getHead(context.Background(), dir) != "" {
			t.Fatal("the office made a commit on the user's branch")
		}
	}
}

func TestChangesWithoutACommitStayAsTheyAre(t *testing.T) {
	dir := makeTestRepo(t)
	writeTestFile(t, dir, "a.txt", "a\n")
	writeTestFile(t, dir, "b.txt", "b\n")
	mustGit(t, dir, "add", "-A")
	mustGit(t, dir, "commit", "-q", "-m", "files")
	writeTestFile(t, dir, "a.txt", "a changed\n")
	mustGit(t, dir, "add", "a.txt")
	writeTestFile(t, dir, "new.txt", "mine\n")
	head, status, index := getHead(context.Background(), dir), mustGit(t, dir, "status", "--porcelain"), mustGit(t, dir, "write-tree")
	rs := startIn(t, dir)
	expectFile(t, rs.run.Worktree, "a.txt", "a changed\n")
	expectFile(t, rs.run.Worktree, "new.txt", "mine\n")
	if rs.run.BaseHead != head || rs.run.BaseCommit == head {
		t.Fatalf("head=%s base=%s", rs.run.BaseHead, rs.run.BaseCommit)
	}
	writeWork(t, rs, "b.txt", "b by the team\n")
	finish(t, rs)
	if deliveredFiles(t, rs) != "b.txt" {
		t.Fatalf("delivered %s", deliveredFiles(t, rs))
	}
	if now := mustGit(t, dir, "status", "--porcelain"); now != status || getHead(context.Background(), dir) != head {
		t.Fatalf("the user's folder changed: %q", now)
	}
	writeTestFile(t, dir, "new.txt", "mine, later\n")
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "b.txt", "b by the team\n")
	expectFile(t, dir, "new.txt", "mine, later\n")
	if mustGit(t, dir, "write-tree") != index || getHead(context.Background(), dir) != head {
		t.Fatal("the user's index or branch changed")
	}
	if text := mustGit(t, dir, "show", refBefore+"entry:b.txt"); text != "b" {
		t.Fatalf("no way back: %q", text)
	}
}

func TestBringingNeverWritesOverTheUser(t *testing.T) {
	for _, old := range []bool{false, true} {
		oldGitMerge = old
		defer func() { oldGitMerge = false }()
		dir := makeTestRepo(t)
		writeTestFile(t, dir, ".gitignore", "local.txt\n")
		writeTestFile(t, dir, "a.txt", "a\n")
		mustGit(t, dir, "add", "-A")
		mustGit(t, dir, "commit", "-q", "-m", "files")
		rs := startIn(t, dir)
		writeWork(t, rs, "a.txt", "team\n")
		writeWork(t, rs, "other.txt", "team\n")
		finish(t, rs)
		writeTestFile(t, dir, "a.txt", "user\n")
		bring := bringNow(t, rs)
		if bring.State != wshrpc.OfficeBring_Conflict || len(bring.Files) != 1 || bring.Files[0] != "a.txt" {
			t.Fatalf("%+v", bring)
		}
		expectFile(t, dir, "a.txt", "user\n")
		if fileExists(filepath.Join(dir, "other.txt")) {
			t.Fatal("half of the work was written")
		}
	}
}

func TestAnIgnoredFileOfTheUserIsNotReplaced(t *testing.T) {
	dir := makeTestRepo(t)
	writeTestFile(t, dir, ".gitignore", "local.txt\n")
	mustGit(t, dir, "add", "-A")
	mustGit(t, dir, "commit", "-q", "-m", "files")
	writeTestFile(t, dir, "local.txt", "user\n")
	rs := startIn(t, dir)
	writeWork(t, rs, ".gitignore", "\n")
	writeWork(t, rs, "local.txt", "team\n")
	finish(t, rs)
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Conflict || bring.Files[0] != "local.txt" {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "local.txt", "user\n")
}

func TestLargeFilesStayOutOfGit(t *testing.T) {
	dir := makeTestRepo(t)
	writeBig(t, dir, "in.mp4", "in")
	writeTestFile(t, dir, ".gitignore", "out/\n")
	rs := startIn(t, dir)
	if !fileExists(filepath.Join(rs.run.Worktree, "in.mp4")) {
		t.Fatal("the team doesn't have the video")
	}
	writeBig(t, rs.run.Worktree, "cut.mp4", "cut")
	rs.run.TestCmd = "git --version"
	writeWork(t, rs, "out/small.mp4", "small")
	keepIgnored(rs.run, listIgnored(context.Background(), rs.run.Worktree, []string{"out", "../x", ".env"}))
	finish(t, rs)
	if files := mustGit(t, dir, "ls-tree", "-r", "--name-only", rs.run.Commit); strings.Contains(files, "mp4") {
		t.Fatalf("in Git: %s", files)
	}
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "out/small.mp4", "small")
	if !strings.HasPrefix(readFile(t, dir, "cut.mp4"), "cutx") || !strings.HasPrefix(readFile(t, dir, "in.mp4"), "inx") {
		t.Fatal("the videos didn't arrive")
	}
	// the user edits their copy, and the next version must not replace it
	writeBig(t, dir, "cut.mp4", "user")
	writeBig(t, rs.run.Worktree, "cut.mp4", "again")
	finish(t, rs)
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Conflict || bring.Files[0] != "cut.mp4" {
		t.Fatalf("%+v", bring)
	}
}

func TestTheWorkGoesOnTopOfNewCommits(t *testing.T) {
	for _, conflict := range []bool{false, true} {
		dir := makeTestRepo(t)
		writeTestFile(t, dir, "a.txt", "a\n")
		mustGit(t, dir, "add", "-A")
		mustGit(t, dir, "commit", "-q", "-m", "files")
		rs := startIn(t, dir)
		writeWork(t, rs, "a.txt", "team\n")
		finish(t, rs)
		name := "user.txt"
		if conflict {
			name = "a.txt"
		}
		writeTestFile(t, dir, name, "user\n")
		mustGit(t, dir, "add", "-A")
		mustGit(t, dir, "commit", "-q", "-m", "meanwhile")
		if count, merged := countNewCommits(context.Background(), rs.run); count != 1 || merged {
			t.Fatalf("count=%d merged=%v", count, merged)
		}
		catchUpNow(t, rs)
		if rs.run.BaseHead != getHead(context.Background(), dir) || rs.run.Commit != "" {
			t.Fatalf("base=%s commit=%s", rs.run.BaseHead, rs.run.Commit)
		}
		if conflict {
			if rs.run.Stage != wshrpc.OfficeStage_Building || len(findMarks(rs.run, rs.run.Unsolved)) != 1 {
				t.Fatalf("stage=%s unsolved=%v", rs.run.Stage, rs.run.Unsolved)
			}
			waitForNoTerminal(t, rs)
			writeWork(t, rs, "a.txt", "both\n")
		} else {
			expectFile(t, rs.run.Worktree, "user.txt", "user\n")
		}
		finish(t, rs)
		if deliveredFiles(t, rs) != "a.txt" || mustGit(t, dir, "rev-list", "--count", "main.."+rs.run.Commit) != "1" {
			t.Fatalf("delivered %s", deliveredFiles(t, rs))
		}
		mustGit(t, dir, "merge", "-q", "--ff-only", rs.run.Branch)
		if _, merged := countNewCommits(context.Background(), rs.run); !merged {
			t.Fatal("the merge wasn't noticed")
		}
	}
}

func TestSubmodulesAndNestedRepos(t *testing.T) {
	t.Setenv("GIT_ALLOW_PROTOCOL", "file")
	dir := makeTestRepo(t)
	lib := filepath.Join(t.TempDir(), "lib")
	os.MkdirAll(lib, 0700)
	mustGit(t, lib, "init", "-q")
	writeTestFile(t, lib, "lib.txt", "lib\n")
	mustGit(t, lib, "add", "-A")
	mustGit(t, lib, "-c", "user.name=Dev", "-c", "user.email=dev@example.com", "commit", "-q", "-m", "lib")
	mustGit(t, dir, "submodule", "add", "-q", lib, "lib")
	mustGit(t, dir, "commit", "-q", "-m", "lib")
	nested := filepath.Join(dir, "nested")
	os.MkdirAll(nested, 0700)
	mustGit(t, nested, "init", "-q")
	writeTestFile(t, nested, "n.txt", "n\n")
	mustGit(t, nested, "add", "-A")
	mustGit(t, nested, "-c", "user.name=Dev", "-c", "user.email=dev@example.com", "commit", "-q", "-m", "n")
	info := &wshrpc.OfficeProjectInfo{}
	if err := describeProject(context.Background(), &projectFolder{dir: dir, root: dir, isRepo: true}, info); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(info.Submodules, []string{"lib"}) || !slices.Equal(info.Nested, []string{"nested"}) {
		t.Fatalf("submodules=%v nested=%v", info.Submodules, info.Nested)
	}
	rs := startIn(t, dir)
	expectFile(t, rs.run.Worktree, "lib/lib.txt", "lib\n")
	rs.run.Submodules = []string{"lib"}
	writeWork(t, rs, "lib/lib.txt", "changed\n")
	writeWork(t, rs, "a.txt", "a\n")
	if touched := findTouchedSubmodules(context.Background(), rs.run); !slices.Equal(touched, []string{"lib"}) {
		t.Fatalf("touched=%v", touched)
	}
	finish(t, rs)
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "lib/lib.txt", "lib\n")
	expectFile(t, dir, "a.txt", "a\n")
}

// catchUpNow also waits for the tests that start after it.
func catchUpNow(t *testing.T, rs *runState) {
	t.Helper()
	eff, err := rs.startCatchUp(rs.run)
	if err != nil {
		t.Fatal(err)
	}
	eff(rs.epoch)
	for range 200 {
		if rs.snapshot().Stage != wshrpc.OfficeStage_Testing {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("still testing: %s", rs.snapshot().Interrupted)
}

// waitForNoTerminal lets the agents fail to start, because there is no app around the test.
func waitForNoTerminal(t *testing.T, rs *runState) {
	t.Helper()
	for range 200 {
		if rs.snapshot().Interrupted != "" {
			rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
				run.Interrupted = ""
				return nil, nil
			})
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("the agents didn't try to start")
}

// useFakeGh puts a gh in the PATH that writes down what it was asked and answers from files.
func useFakeGh(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	writeTestFile(t, dir, "gh", "#!/bin/sh\necho \"$@\" >> "+dir+"/calls\ncase \"$1 $2\" in\n\"pr create\") echo https://github.com/dev/app/pull/7;;\n\"pr view\") cat "+dir+"/view.json;;\n\"run view\") echo 'expected 1, got 2';;\nesac\n")
	os.Chmod(filepath.Join(dir, "gh"), 0755)
	t.Setenv("PATH", dir+":"+os.Getenv("PATH"))
	t.Setenv("SHELL", "/bin/sh")
	return dir
}

func openPrNow(t *testing.T, rs *runState) *wshrpc.OfficePr {
	t.Helper()
	eff, err := rs.startPr(rs.run, "")
	if err != nil {
		t.Fatal(err)
	}
	eff(rs.epoch)
	return rs.run.Pr
}

func addRemote(t *testing.T, dir string) string {
	t.Helper()
	remote := filepath.Join(t.TempDir(), "github.com", "dev", "app.git")
	if out, err := exec.Command("git", "init", "-q", "--bare", "-b", "main", remote).CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	ssh := filepath.Join(t.TempDir(), "ssh")
	os.WriteFile(ssh, []byte("#!/bin/sh\nfor last; do :; done\ncmd=${last%% *}\nexec git ${cmd#git-} "+remote+"\n"), 0755)
	// the computer's own settings can send this address somewhere else
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	t.Setenv("GIT_CONFIG_COUNT", "0")
	t.Setenv("GIT_SSH", ssh)
	t.Setenv("GIT_SSH_VARIANT", "simple")
	mustGit(t, dir, "remote", "add", "origin", "git@github.com:dev/app.git")
	mustGit(t, dir, "push", "-q", "origin", "main")
	return remote
}

func TestPullRequest(t *testing.T) {
	gh := useFakeGh(t)
	dir := makeTestRepo(t)
	remote := addRemote(t, dir)
	writeTestFile(t, dir, "mine.txt", "not committed\n")
	rs := startIn(t, dir)
	writeWork(t, rs, "a.txt", "team\n")
	finish(t, rs)
	rs.run.Report = &wshrpc.OfficeReport{Summary: "It works", Done: []string{"This"}}
	pr := openPrNow(t, rs)
	if pr.State != wshrpc.OfficePr_Open || pr.Url != "https://github.com/dev/app/pull/7" || pr.Base != "main" {
		t.Fatalf("%+v", pr)
	}
	files := mustGit(t, remote, "ls-tree", "-r", "--name-only", rs.run.Branch)
	if files != "a.txt" {
		t.Fatalf("the user's own changes are in the pull request: %s", files)
	}
	view := func(state string, conclusion string) {
		writeTestFile(t, gh, "view.json", `{"number":7,"state":"`+state+`","mergeable":"MERGEABLE","headRefOid":"`+rs.run.Pr.Pushed+
			`","statusCheckRollup":[{"name":"test","status":"COMPLETED","conclusion":"`+conclusion+`","detailsUrl":"https://github.com/dev/app/actions/runs/1/job/22"}]}`)
		rs.checkPr(context.Background(), "")
	}
	view("OPEN", "FAILURE")
	if rs.run.Pr.Checks != wshrpc.OfficeChecks_Failed || len(rs.run.Pr.Failed) != 1 {
		t.Fatalf("%+v", rs.run.Pr)
	}
	eff, err := rs.startFixingChecks(rs.run, "")
	if err != nil {
		t.Fatal(err)
	}
	eff(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Building || !strings.Contains(rs.run.Feedback, "expected 1, got 2") {
		t.Fatalf("stage=%s feedback=%s", rs.run.Stage, rs.run.Feedback)
	}
	waitForNoTerminal(t, rs)
	writeWork(t, rs, "a.txt", "team, fixed\n")
	finish(t, rs)
	rs.updatePr(context.Background(), "")
	if rs.run.Pr.State != wshrpc.OfficePr_Open || mustGit(t, remote, "rev-parse", rs.run.Branch) != rs.run.Commit {
		t.Fatalf("%+v", rs.run.Pr)
	}
	view("OPEN", "SUCCESS")
	if rs.run.Pr.Checks != wshrpc.OfficeChecks_Passed {
		t.Fatalf("%+v", rs.run.Pr)
	}
	view("MERGED", "SUCCESS")
	if rs.run.Pr.State != wshrpc.OfficePr_Merged || !rs.run.Merged {
		t.Fatalf("%+v", rs.run.Pr)
	}
}

func TestAPullRequestCatchesUpWithoutForce(t *testing.T) {
	gh := useFakeGh(t)
	writeTestFile(t, gh, "view.json", "{}")
	dir := makeTestRepo(t)
	remote := addRemote(t, dir)
	rs := startIn(t, dir)
	writeWork(t, rs, "a.txt", "team\n")
	finish(t, rs)
	first := rs.run.Commit
	openPrNow(t, rs)
	writeTestFile(t, dir, "user.txt", "user\n")
	mustGit(t, dir, "add", "-A")
	mustGit(t, dir, "commit", "-q", "-m", "meanwhile")
	mustGit(t, dir, "push", "-q", "origin", "main")
	catchUpNow(t, rs)
	expectFile(t, rs.run.Worktree, "user.txt", "user\n")
	finish(t, rs)
	if parents := strings.Fields(mustGit(t, dir, "log", "-1", "--format=%P", rs.run.Commit)); len(parents) != 2 || parents[0] != first {
		t.Fatalf("parents=%v first=%s", parents, first)
	}
	rs.updatePr(context.Background(), "")
	if mustGit(t, remote, "rev-parse", rs.run.Branch) != rs.run.Commit {
		t.Fatalf("%+v", rs.run.Pr)
	}
}

func TestPrLink(t *testing.T) {
	for address, want := range map[string]string{
		"git@github.com:dev/app.git":     "https://github.com/dev/app/compare/main...office%2Fx?expand=1",
		"https://github.com/dev/app":     "https://github.com/dev/app/compare/main...office%2Fx?expand=1",
		"ssh://git@github.com/dev/a.b":   "https://github.com/dev/a.b/compare/main...office%2Fx?expand=1",
		"https://u:p@github.com/d/a.git": "https://github.com/d/a/compare/main...office%2Fx?expand=1",
		"git@gitlab.com:dev/app.git":     "https://gitlab.com/dev/app/-/merge_requests/new",
	} {
		got := makePrLink(githubRemoteRe.FindStringSubmatch(address), "main", "office/x", "remote: To create a merge request visit:\nremote:   https://gitlab.com/dev/app/-/merge_requests/new\nremote:")
		if got != want {
			t.Fatalf("%s: %s", address, got)
		}
	}
}

func TestThePlanBringsTheCommands(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Planning)
	setTurn(rs, wshrpc.OfficeRole_Planner)
	plan := toolArgs{Summary: "x", Tasks: []string{"a"}, Criteria: []string{"b"}, TestCmd: "test -f installed", SetupCmd: "touch installed"}
	if err := callTool(rs, wshrpc.OfficeRole_Planner, Tool_SubmitPlan, plan); err != nil {
		t.Fatal(err)
	}
	if rs.run.TestCmd != "" {
		t.Fatal("the command counts before the user approved it")
	}
	mustAct(t, rs, wshrpc.OfficeAction_Approve, "")
	writeWork(t, rs, "a.txt", "team\n")
	finish(t, rs)
	if len(rs.run.Tests) != 1 || !rs.run.Tests[0].Passed {
		t.Fatalf("tests=%+v", rs.run.Tests)
	}
}

func TestCleaningAsksForWorkThatIsNowhereElse(t *testing.T) {
	dir := makeTestRepo(t)
	rs := startIn(t, dir)
	useRuns(t, rs)
	writeWork(t, rs, "a.txt", "team\n")
	finish(t, rs)
	rs.run.Turns = nil
	branch, copyId := "branch:entry", "copy:"+filepath.Base(rs.run.Worktree)
	storage, err := CleanStorage(context.Background(), wshrpc.CommandOfficeCleanData{Ids: []string{branch}})
	if err != nil || storage.Error == "" || branchTip(context.Background(), rs.run) == "" {
		t.Fatalf("work was deleted without asking: %v %+v", err, storage)
	}
	bringNow(t, rs)
	storage, err = CleanStorage(context.Background(), wshrpc.CommandOfficeCleanData{Ids: []string{branch, copyId}})
	if err != nil || storage.Error != "" || len(storage.Items) != 0 {
		t.Fatalf("%v %+v", err, storage)
	}
	if fileExists(rs.run.Worktree) || !rs.run.Cleaned {
		t.Fatal("the copy is still there")
	}
	expectFile(t, dir, "a.txt", "team\n")
}
