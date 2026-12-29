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

func makeRepoIn(t *testing.T, root string, name string) string {
	t.Helper()
	dir := joinPath(root, name)
	writeTestFile(t, dir, "a.txt", name+"\n")
	mustGit(t, dir, "init", "-q", "-b", "main")
	mustGit(t, dir, "config", "user.name", "Ana of "+name)
	mustGit(t, dir, "config", "user.email", "ana@example.com")
	mustGit(t, dir, "add", "-A")
	mustGit(t, dir, "commit", "-q", "-m", "first")
	return dir
}

func makeTestGroup(t *testing.T) (root string, api string, web string) {
	t.Helper()
	root, err := filepath.EvalSymlinks(makePlainFolder(t))
	if err != nil {
		t.Fatal(err)
	}
	writeTestFile(t, root, "notes.md", "notes\n")
	return root, makeRepoIn(t, root, "api"), makeRepoIn(t, root, "apps/web")
}

func startGroup(t *testing.T, root string) *runState {
	t.Helper()
	ctx := context.Background()
	folder, err := findProject(ctx, root)
	if err != nil {
		t.Fatal(err)
	}
	repos, err := makeRepos(folder.root, folder.repos)
	if err != nil {
		t.Fatal(err)
	}
	team, err := pickTeam(defaultRoster())
	if err != nil {
		t.Fatal(err)
	}
	rs := makeRunState(&wshrpc.OfficeRun{RunId: "entry", BlockId: "office", Dir: folder.root, Goal: "Do it", Stage: wshrpc.OfficeStage_Preparing, Attempt: 1,
		MaxAttempts: maxAttempts, Team: team, Worktree: worktreePath(folder.root), Branch: "office/do-it-entry", Repos: repos})
	if err := rs.startBase(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := rs.claimWorktree(ctx); err != nil {
		t.Fatal(err)
	}
	return rs
}

func deliverGroup(t *testing.T, rs *runState) {
	t.Helper()
	rs.run.Stage = wshrpc.OfficeStage_Testing
	rs.runTests(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Reviewing {
		t.Fatalf("stage=%s feedback=%s log=%s", rs.run.Stage, rs.run.Feedback, lastLog(rs.run).Text)
	}
	waitForNoTerminal(t, rs)
	rs.run.Stage = wshrpc.OfficeStage_Delivery
	rs.deliver(rs.epoch)
	if rs.run.Stage != wshrpc.OfficeStage_Done {
		t.Fatalf("stage=%s log=%s", rs.run.Stage, lastLog(rs.run).Text)
	}
}

func TestFindsRepositoriesOfAFolder(t *testing.T) {
	root, _, _ := makeTestGroup(t)
	makeRepoIn(t, root, "node_modules/x")
	makeRepoIn(t, root, "a/b/c/d")
	makeRepoIn(t, root, "api/inner")
	folder, err := findProject(context.Background(), root)
	if err != nil {
		t.Fatal(err)
	}
	if folder.isRepo || !slices.Equal(folder.repos, []string{"api", "apps/web"}) {
		t.Fatalf("%+v", folder)
	}
	info := &wshrpc.OfficeProjectInfo{}
	if err := describeProject(context.Background(), folder, info); err != nil {
		t.Fatal(err)
	}
	if info.State != wshrpc.OfficeProject_Group || len(info.Repos) != 2 || info.Repos[0].Branch != "main" || !slices.Equal(info.Nested, []string{"api/inner"}) {
		t.Fatalf("%+v %+v", info, info.Repos[0])
	}
	skipped := []string{"api"}
	if _, err := SaveMemory(context.Background(), wshrpc.CommandOfficeSaveMemoryData{Dir: root, SkipRepos: &skipped}); err != nil {
		t.Fatal(err)
	}
	if repos, err := makeRepos(root, folder.repos); err != nil || len(repos) != 1 || repos[0].Path != "apps/web" {
		t.Fatalf("%+v %v", repos, err)
	}
	if _, err := makeRepos(root, []string{"api"}); err == nil {
		t.Fatal("started without any repository")
	}
}

func TestDeliversToEachRepository(t *testing.T) {
	root, api, web := makeTestGroup(t)
	other := makeRepoIn(t, root, "docs")
	writeTestFile(t, web, "mine.txt", "not committed\n")
	writeTestFile(t, web, ".env", "KEY=1\n")
	rs := startGroup(t, root)
	expectFile(t, rs.run.Worktree, "apps/web/mine.txt", "not committed\n")
	expectFile(t, rs.run.Worktree, "notes.md", "notes\n")
	if fileExists(filepath.Join(rs.run.Worktree, "apps/web/.env")) || fileExists(filepath.Join(root, ".git")) {
		t.Fatal("a secret is in the copy, or the folder became a repository")
	}
	writeWork(t, rs, "api/route.txt", "route\n")
	writeWork(t, rs, "apps/web/a.txt", "screen\n")
	writeWork(t, rs, "notes.md", "new notes\n")
	deliverGroup(t, rs)
	if !slices.Equal(listDelivered(rs.run), []string{"api", "apps/web"}) {
		t.Fatalf("%+v", rs.run.Repos)
	}
	if got := mustGit(t, api, "log", "--format=%an %s", "main.."+rs.run.Branch); got != "Ana of api Do it" {
		t.Fatal(got)
	}
	if got := mustGit(t, web, "show", "--format=", "--name-only", rs.run.Branch); got != "a.txt" {
		t.Fatal(got)
	}
	if _, err := gitLine(context.Background(), other, "rev-parse", "--verify", rs.run.Branch); err == nil {
		t.Fatal("a repository without changes got a branch")
	}
	for _, dir := range []string{api, web, other} {
		if got := mustGit(t, dir, "symbolic-ref", "--short", "HEAD"); got != "main" {
			t.Fatal(got)
		}
	}
	if got := mustGit(t, api, "status", "--porcelain"); got != "" {
		t.Fatal(got)
	}
	if hasUserWork(context.Background(), rs.run, rs.run.Commit) {
		t.Fatal("the user doesn't have the work yet")
	}

	writeTestFile(t, web, "later.txt", "later\n")
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, api, "route.txt", "route\n")
	expectFile(t, web, "a.txt", "screen\n")
	expectFile(t, web, "later.txt", "later\n")
	expectFile(t, web, ".env", "KEY=1\n")
	expectFile(t, root, "notes.md", "new notes\n")
}

func TestAnotherRoundReplacesTheCommits(t *testing.T) {
	root, api, web := makeTestGroup(t)
	rs := startGroup(t, root)
	writeWork(t, rs, "api/a.txt", "one\n")
	writeWork(t, rs, "apps/web/a.txt", "one\n")
	deliverGroup(t, rs)
	writeWork(t, rs, "api/a.txt", "two\n")
	mustGit(t, rs.run.Worktree, "checkout", rs.run.BaseCommit, "--", "apps/web/a.txt")
	deliverGroup(t, rs)
	if got := mustGit(t, api, "show", rs.run.Branch+":a.txt"); got != "two" {
		t.Fatal(got)
	}
	if got := mustGit(t, api, "rev-list", "--count", "main.."+rs.run.Branch); got != "1" {
		t.Fatal(got)
	}
	if !slices.Equal(listDelivered(rs.run), []string{"api"}) {
		t.Fatalf("%+v", rs.run.Repos)
	}
	if _, err := gitLine(context.Background(), web, "rev-parse", "--verify", rs.run.Branch); err == nil {
		t.Fatal("the change that was taken back is still on the branch")
	}
}

func TestAHookOfOneRepositoryRefuses(t *testing.T) {
	root, api, _ := makeTestGroup(t)
	hook := filepath.Join(api, ".git", "hooks", "pre-commit")
	os.MkdirAll(filepath.Dir(hook), 0755)
	os.WriteFile(hook, []byte("#!/bin/sh\ngrep -q bad a.txt && { echo 'no bad words'; exit 1; }\necho checked > stamp.txt; git add stamp.txt\n"), 0755)
	rs := startGroup(t, root)
	writeWork(t, rs, "api/a.txt", "bad\n")
	refusal := tryCommit(context.Background(), rs.run)
	if refusal == nil || refusal.repo != "api" || !strings.Contains(refusal.text, "no bad words") {
		t.Fatalf("%+v", refusal)
	}
	if _, refusal, err := commitRepos(context.Background(), rs.snapshot(), false); err != nil || refusal == nil {
		t.Fatalf("%+v %v", refusal, err)
	}
	writeWork(t, rs, "api/a.txt", "good\n")
	deliverGroup(t, rs)
	if got := mustGit(t, api, "show", rs.run.Branch+":stamp.txt"); got != "checked" {
		t.Fatal(got)
	}
	if got := mustGit(t, rs.run.Worktree, "show", rs.run.Commit+":api/stamp.txt"); got != "checked" {
		t.Fatal("what the hook changed isn't in the whole")
	}
}

func TestWorkMovesOnWithTheRepositories(t *testing.T) {
	root, api, _ := makeTestGroup(t)
	rs := startGroup(t, root)
	writeWork(t, rs, "api/b.txt", "team\n")
	deliverGroup(t, rs)
	writeTestFile(t, api, "a.txt", "user\n")
	mustGit(t, api, "commit", "-q", "-am", "second")
	repos, count, merged := countRepoCommits(context.Background(), rs.run)
	if count != 1 || merged || repos[0].NewCommits != 1 {
		t.Fatalf("%d %v", count, merged)
	}
	if conflicts, err := rs.moveToNewBase(context.Background(), rs.snapshot()); err != nil || len(conflicts) > 0 {
		t.Fatalf("%v %v", conflicts, err)
	}
	deliverGroup(t, rs)
	if got := mustGit(t, api, "log", "--format=%s", rs.run.Branch); got != "Do it\nsecond\nfirst" {
		t.Fatal(got)
	}
	mustGit(t, api, "merge", "-q", rs.run.Branch)
	if _, _, merged := countRepoCommits(context.Background(), rs.run); !merged {
		t.Fatal("the merge wasn't noticed")
	}
	if !hasUserWork(context.Background(), rs.run, rs.run.Commit) {
		t.Fatal("the user has the work now")
	}
}

// waitForPush is for the delivery, which sends the new version to the open pull request by itself.
func waitForPush(t *testing.T, rs *runState) {
	t.Helper()
	for range 500 {
		if pr := getPr(rs.snapshot(), "api"); pr.State != wshrpc.OfficePr_Busy {
			if pr.State != wshrpc.OfficePr_Open {
				t.Fatal(pr.Error)
			}
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("the new version didn't go out")
}

func TestPullRequestOfOneRepository(t *testing.T) {
	gh := useFakeGh(t)
	root, api, web := makeTestGroup(t)
	remote := addRemote(t, api)
	writeTestFile(t, api, "mine.txt", "not committed\n")
	rs := startGroup(t, root)
	writeWork(t, rs, "api/a.txt", "team\n")
	writeWork(t, rs, "apps/web/a.txt", "team\n")
	deliverGroup(t, rs)
	if _, err := rs.startPr(rs.run, ""); err == nil {
		t.Fatal("a pull request of no repository")
	}
	eff, err := rs.startPr(rs.run, "api")
	if err != nil {
		t.Fatal(err)
	}
	eff(rs.epoch)
	repo := getRepo(rs.run, "api")
	if repo.Pr.State != wshrpc.OfficePr_Open || rs.run.Pr != nil || getRepo(rs.run, "apps/web").Pr != nil {
		t.Fatalf("%+v", repo.Pr)
	}
	if files := mustGit(t, remote, "ls-tree", "-r", "--name-only", rs.run.Branch); files != "a.txt" {
		t.Fatalf("the user's own changes are in the pull request: %s", files)
	}
	if fileExists(filepath.Join(rs.run.Worktree, "api/mine.txt")) {
		t.Fatal("the copy still has the user's own changes")
	}

	// the next round adds a commit to the pull request and replaces the one of the other repository
	writeWork(t, rs, "api/a.txt", "team, again\n")
	writeWork(t, rs, "apps/web/a.txt", "team, again\n")
	deliverGroup(t, rs)
	waitForPush(t, rs)
	repo = getRepo(rs.run, "api")
	if mustGit(t, remote, "rev-parse", rs.run.Branch) != repo.Commit || mustGit(t, api, "rev-list", "--count", "main.."+rs.run.Branch) != "2" {
		t.Fatalf("%+v", repo)
	}
	if got := mustGit(t, web, "rev-list", "--count", "main.."+rs.run.Branch); got != "1" {
		t.Fatal(got)
	}

	// somebody else's work arrives on the server
	clone := filepath.Join(t.TempDir(), "clone")
	if out, err := exec.Command("git", "clone", "-q", remote, clone).CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	writeTestFile(t, clone, "theirs.txt", "theirs\n")
	mustGit(t, clone, "add", "-A")
	mustGit(t, clone, "-c", "user.name=B", "-c", "user.email=b@example.com", "commit", "-q", "-m", "theirs")
	mustGit(t, clone, "push", "-q", "origin", "main")
	if conflicts, err := rs.moveToNewBase(context.Background(), rs.snapshot()); err != nil || len(conflicts) > 0 {
		t.Fatalf("%v %v", conflicts, err)
	}
	expectFile(t, rs.run.Worktree, "api/theirs.txt", "theirs\n")
	deliverGroup(t, rs)
	waitForPush(t, rs)
	if got := mustGit(t, remote, "show", rs.run.Branch+":theirs.txt"); got != "theirs" {
		t.Fatal(got)
	}
	if got := mustGit(t, api, "rev-list", "--count", "--merges", "main.."+rs.run.Branch); got != "1" {
		t.Fatal(got)
	}
	writeTestFile(t, gh, "view.json", `{"number":7,"state":"MERGED","mergeable":"MERGEABLE","headRefOid":"`+getRepo(rs.run, "api").Pr.Pushed+`"}`)
	rs.checkPr(context.Background(), "api")
	if !getRepo(rs.run, "api").Merged || rs.run.Merged {
		t.Fatalf("only one of the two is merged: %+v %+v", rs.run.Repos[0].Pr, lastLog(rs.run))
	}
}

func TestCleansWhatAFolderLeft(t *testing.T) {
	root, api, web := makeTestGroup(t)
	rs := startGroup(t, root)
	writeWork(t, rs, "api/a.txt", "team\n")
	deliverGroup(t, rs)
	if mainFolderOf(context.Background(), rs.run.Worktree) != root {
		t.Fatal(mainFolderOf(context.Background(), rs.run.Worktree))
	}
	dropRepoBranches(context.Background(), rs.run)
	for _, dir := range []string{api, web} {
		if got := mustGit(t, dir, "for-each-ref", "--format=%(refname)"); got != "refs/heads/main" {
			t.Fatal(got)
		}
		if got := mustGit(t, dir, "worktree", "list", "--porcelain"); strings.Count(got, "worktree ") != 1 {
			t.Fatal(got)
		}
	}
}

func TestCommandsOfAFolder(t *testing.T) {
	root, api, web := makeTestGroup(t)
	writeTestFile(t, api, "go.mod", "module x\n")
	writeTestFile(t, web, "package.json", `{"scripts":{"test":"vitest run","lint":"eslint ."}}`)
	found := findGroupCommands(root, []string{"api", "apps/web"})
	if !strings.Contains(found.test, "cd api && go test") || !strings.Contains(found.test, "cd apps/web && npm test && cd ../..") {
		t.Fatal(found.test)
	}
	if !slices.ContainsFunc(found.checks, func(check *wshrpc.OfficeFoundCheck) bool {
		return strings.HasPrefix(check.Command, "cd apps/web && npm run lint")
	}) {
		t.Fatalf("%+v", found.checks)
	}
}

func TestRulesOfARepositoryCountForTheTeam(t *testing.T) {
	root, api, _ := makeTestGroup(t)
	writeTestFile(t, api, "AGENTS.md", "Be kind.\n")
	writeTestFile(t, api, ".claude/settings.json", `{"permissions":{"deny":["Read(./secrets/**)","Bash(rm:*)","Read(*.pem)"]},"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"\"$CLAUDE_PROJECT_DIR\"/guard.sh","timeout":7}]}]}}`)
	rs := startGroup(t, root)
	agent := getTechLead(rs.run)
	agentDir := t.TempDir()
	if _, err := makeClaudeArgs(rs.run, agent, agentDir, "go"); err != nil {
		t.Fatal(err)
	}
	var settings repoSettings
	if !readJson(filepath.Join(agentDir, "settings.json"), &settings) {
		t.Fatal("no settings")
	}
	for _, rule := range []string{"Read(./api/secrets/**)", "Bash(rm:*)", "Read(*.pem)"} {
		if !slices.Contains(settings.Permissions.Deny, rule) {
			t.Fatalf("%s is missing: %v", rule, settings.Permissions.Deny)
		}
	}
	groups := settings.Hooks["PreToolUse"]
	hook := groups[len(groups)-1]["hooks"].([]any)[0].(map[string]any)
	command := hook["command"].(string)
	if len(groups) != 3 || hook["timeout"] != 7.0 || !strings.Contains(command, "export CLAUDE_PROJECT_DIR=") {
		t.Fatalf("%+v", groups)
	}
	writeTestFile(t, joinPath(rs.run.Worktree, "api"), "guard.sh", "#!/bin/sh\npwd\nexit 2\n")
	os.Chmod(filepath.Join(rs.run.Worktree, "api", "guard.sh"), 0755)
	out, err := exec.Command("sh", "-c", command).Output()
	if err == nil || err.(*exec.ExitError).ExitCode() != 2 || !strings.HasSuffix(strings.TrimSpace(string(out)), "/api") {
		t.Fatalf("%s %v", out, err)
	}
	if text := makeRepoSection(rs.run)[0]; !strings.Contains(text, "- api/AGENTS.md") {
		t.Fatal(text)
	}
	if !slices.Contains(guardedByUser(rs.run, agent), filepath.Join(rs.run.Worktree, "api", ".claude", "settings.json")) {
		t.Fatal("an agent can change the hooks")
	}
}
