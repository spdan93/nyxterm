// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const testSecret = "server-secret-1234"

type testExit struct{ code int }

func (te *testExit) Error() string   { return "exit" }
func (te *testExit) ExitStatus() int { return te.code }

// useTestServer has a shell with a home folder of its own stand in for the server.
func useTestServer(t *testing.T) (serverHome string, isDown *bool) {
	t.Helper()
	serverHome, isDown = t.TempDir(), new(bool)
	if real, err := filepath.EvalSymlinks(serverHome); err == nil {
		serverHome = real
	}
	oldStart, oldConnected, oldBook := startRemote, isConnected, remotes
	t.Cleanup(func() { startRemote, isConnected, remotes = oldStart, oldConnected, oldBook })
	remotes = makeRemoteBook()
	isConnected = func(conn string) bool { return !*isDown }
	startRemote = func(ctx context.Context, conn string, cmdStr string, stdin io.Reader, stderr io.Writer) (*remoteResult, error) {
		if *isDown {
			return nil, errors.New("no route to host")
		}
		cmd := exec.CommandContext(ctx, "sh", "-c", cmdStr)
		cmd.Env = append(os.Environ(), "HOME="+serverHome, "SHELL=/bin/sh")
		cmd.Stderr = stderr
		input, _ := cmd.StdinPipe()
		stdout, _ := cmd.StdoutPipe()
		if err := cmd.Start(); err != nil {
			return nil, err
		}
		go func() {
			io.Copy(input, stdin)
			input.Close()
		}()
		return &remoteResult{stdout: stdout, wait: func() error {
			var exitErr *exec.ExitError
			if err := cmd.Wait(); errors.As(err, &exitErr) {
				return &testExit{code: exitErr.ExitCode()}
			} else {
				return err
			}
		}}, nil
	}
	return serverHome, isDown
}

func makeServerRepo(t *testing.T) (spec string, dir string, isDown *bool) {
	t.Helper()
	repo := makeTestRepo(t)
	serverHome, isDown := useTestServer(t)
	dir = filepath.Join(serverHome, "my shop")
	if err := os.Rename(repo, dir); err != nil {
		t.Fatal(err)
	}
	os.MkdirAll(repo, 0755)
	writeTestFile(t, dir, ".gitignore", "dist/\n")
	writeTestFile(t, dir, "a.txt", "a\n")
	writeTestFile(t, dir, "it's.txt", "quoted\n")
	writeTestFile(t, dir, "bin.dat", "\x00\x01\xff")
	mustGit(t, dir, "add", "-A")
	mustGit(t, dir, "commit", "-q", "-m", "files")
	writeTestFile(t, dir, ".env", "API_KEY="+testSecret+"\n")
	writeTestFile(t, dir, "conf/live.env", "OTHER_KEY="+testSecret+"-2\n")
	writeTestFile(t, dir, "node_modules/x/index.js", "x\n")
	writeTestFile(t, dir, "new.txt", "not in Git yet\n")
	return "ssh://dev@server" + dir, dir, isDown
}

func searchFor(t *testing.T, dir string, text string) string {
	t.Helper()
	found := ""
	filepath.WalkDir(dir, func(path string, entry os.DirEntry, err error) error {
		if err == nil && entry.Type().IsRegular() {
			if data, err := os.ReadFile(path); err == nil && strings.Contains(string(data), text) {
				found = path
			}
		}
		return nil
	})
	return found
}

func TestAGoalInAProjectOnAServer(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	head, status, index := getHead(context.Background(), dir), mustGit(t, dir, "status", "--porcelain"), mustGit(t, dir, "write-tree")
	info := GetProjectInfo(context.Background(), spec)
	if info.Error != "" || info.State != wshrpc.OfficeProject_Changed || info.Branch != "main" || info.Remote != spec {
		t.Fatalf("%+v", info)
	}
	rs := startIn(t, spec)
	run := rs.run
	expectFile(t, run.Worktree, "new.txt", "not in Git yet\n")
	expectFile(t, run.Worktree, "it's.txt", "quoted\n")
	if names := findEnvFiles(run.Dir); !slices.Equal(names, []string{".env", "conf/live.env"}) {
		t.Fatalf("env files: %v", names)
	}
	writeWork(t, rs, "a.txt", "team\n")
	writeWork(t, rs, "sub/b.txt", "team\n")
	writeWork(t, rs, "bin.dat", "\x00\x02\xfe")
	run.TestCmd = `. ./.env && echo "key: $API_KEY" && cat sub/b.txt && echo made >made.txt && mkdir -p node_modules dist && touch node_modules/kept dist/x`
	finish(t, rs)
	if out := run.Tests[len(run.Tests)-1].Output; !strings.Contains(out, "key: [hidden]") || !strings.Contains(out, "team") {
		t.Fatalf("output: %s", out)
	}
	expectFile(t, run.Worktree, "made.txt", "made\n")
	if deliveredFiles(t, rs) != "a.txt bin.dat sub/b.txt" {
		t.Fatalf("delivered %q", deliveredFiles(t, rs))
	}
	if now := mustGit(t, dir, "status", "--porcelain"); now != status {
		t.Fatalf("the folder on the server changed: %q", now)
	}
	if found := searchFor(t, os.Getenv("HOME"), testSecret); found != "" {
		t.Fatalf("a password is on this computer, in %s", found)
	}
	writeTestFile(t, dir, "new.txt", "later\n")
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "a.txt", "team\n")
	expectFile(t, dir, "sub/b.txt", "team\n")
	expectFile(t, dir, "bin.dat", "\x00\x02\xfe")
	expectFile(t, dir, "new.txt", "later\n")
	if getHead(context.Background(), dir) != head || mustGit(t, dir, "write-tree") != index {
		t.Fatal("the branch or the index on the server changed")
	}
	copies := func() []os.DirEntry {
		entries, _ := os.ReadDir(filepath.Join(filepath.Dir(dir), worktreeRootName, "copies"))
		return entries
	}
	if entries := copies(); len(entries) != 1 {
		t.Fatalf("copies on the server: %v", entries)
	}
	dropRemoteCopy(context.Background(), run)
	if len(copies()) != 0 || !fileExists(filepath.Join(dir, "a.txt")) {
		t.Fatal("the copy is still on the server")
	}
}

func TestBothChangeTheSameOnTheServer(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	rs := startIn(t, spec)
	writeWork(t, rs, "a.txt", "team\n")
	writeWork(t, rs, "other.txt", "team\n")
	finish(t, rs)
	writeTestFile(t, dir, "a.txt", "user\n")
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Conflict || !slices.Equal(bring.Files, []string{"a.txt"}) {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "a.txt", "user\n")
	if fileExists(filepath.Join(dir, "other.txt")) {
		t.Fatal("half of the work was written")
	}
}

func TestAServerProjectWithoutGit(t *testing.T) {
	makePlainFolder(t)
	serverHome, _ := useTestServer(t)
	dir := filepath.Join(serverHome, "plain")
	writeTestFile(t, dir, "app.txt", "one\n")
	writeTestFile(t, dir, ".env", "KEY="+testSecret+"\n")
	rs := startIn(t, "ssh://server/~/plain")
	writeWork(t, rs, "app.txt", "two\n")
	rs.run.TestCmd = "grep two app.txt"
	finish(t, rs)
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	expectFile(t, dir, "app.txt", "two\n")
	if fileExists(filepath.Join(dir, ".git")) {
		t.Fatal("the office turned Git on in the folder of the server")
	}
}

func TestTheMirrorFollowsTheServer(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	ctx := context.Background()
	mirror, err := openRemote(ctx, spec, true)
	if err != nil {
		t.Fatal(err)
	}
	mustGit(t, dir, "checkout", "-q", "-b", "office/mine")
	mustGit(t, dir, "rm", "-q", "a.txt")
	mustGit(t, dir, "commit", "-q", "-m", "without a")
	os.Remove(filepath.Join(dir, "new.txt"))
	writeTestFile(t, dir, "it's.txt", "changed\n")
	if err := refreshMirror(ctx, mirror); err != nil {
		t.Fatal(err)
	}
	if fileExists(filepath.Join(mirror, "a.txt")) || fileExists(filepath.Join(mirror, "new.txt")) {
		t.Fatal("deleted files are still in the mirror")
	}
	expectFile(t, mirror, "it's.txt", "changed\n")
	if getHead(ctx, mirror) != getHead(ctx, dir) || mustGit(t, mirror, "symbolic-ref", "--short", "HEAD") != "server/office/mine" {
		t.Fatal("the mirror is on another commit")
	}
	if status := mustGit(t, mirror, "status", "--porcelain"); status != `M "it's.txt"` && status != "M it's.txt" {
		t.Fatalf("status: %q", status)
	}
}

func TestTheOfficeFolderReachesTheServer(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	ctx := context.Background()
	rules, local := "- Be kind", true
	if _, err := SaveMemory(ctx, wshrpc.CommandOfficeSaveMemoryData{Dir: spec, Rules: &rules, Local: &local}); err != nil {
		t.Fatal(err)
	}
	if readRules(dir) != rules {
		t.Fatalf("rules on the server: %q", readRules(dir))
	}
	if status := mustGit(t, dir, "status", "--porcelain"); strings.Contains(status, ".office") {
		t.Fatalf("status: %s", status)
	}
	writeTestFile(t, dir, "a.txt", "user\n")
	rules = "- Be very kind"
	memory, err := SaveMemory(ctx, wshrpc.CommandOfficeSaveMemoryData{Dir: spec, Rules: &rules})
	if err != nil || memory.Rules != rules || readRules(dir) != rules || !memory.Local {
		t.Fatalf("%v %+v", err, memory)
	}
	expectFile(t, dir, "a.txt", "user\n")
}

func TestTheMirrorWaitsForNobody(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	ctx := context.Background()
	mirror, err := openRemote(ctx, spec, true)
	if err != nil {
		t.Fatal(err)
	}
	// both change something between two looks at the server
	writeTestFile(t, mirror, "it's.txt", "office\n")
	writeTestFile(t, dir, "a.txt", "user\n")
	if conflicts, err := pushMirror(ctx, mirror); err != nil || len(conflicts) > 0 {
		t.Fatal(conflicts, err)
	}
	expectFile(t, dir, "it's.txt", "office\n")
	expectFile(t, dir, "a.txt", "user\n")
	writeTestFile(t, mirror, "a.txt", "office\n")
	writeTestFile(t, dir, "a.txt", "user again\n")
	if conflicts, err := pushMirror(ctx, mirror); err != nil || !slices.Equal(conflicts, []string{"a.txt"}) {
		t.Fatal(conflicts, err)
	}
	expectFile(t, dir, "a.txt", "user again\n")
}

func TestLargeFilesGoToTheServer(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	writeBig(t, dir, "in.mp4", "in")
	rs := startIn(t, spec)
	if large := remotes.getLarge(rs.run.Dir); !slices.Equal(large, []string{"in.mp4"}) || fileExists(filepath.Join(rs.run.Worktree, "in.mp4")) {
		t.Fatalf("large: %v", large)
	}
	rs.run.TestCmd = "test -f in.mp4"
	writeBig(t, rs.run.Worktree, "out.mp4", "team")
	finish(t, rs)
	if bring := bringNow(t, rs); bring.State != wshrpc.OfficeBring_Done {
		t.Fatalf("%+v", bring)
	}
	if !strings.HasPrefix(readFile(t, dir, "out.mp4"), "team") {
		t.Fatal("the large file isn't on the server")
	}
}

func TestACommandOnTheServerStops(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	rs := startIn(t, spec)
	ctx, cancelFn := context.WithCancel(context.Background())
	mark := filepath.Join(filepath.Dir(dir), "alive")
	time.AfterFunc(2*time.Second, cancelFn)
	startTs := time.Now()
	result := runInProject(ctx, rs.run, "echo first; while true; do date >'"+mark+"'; sleep 0.2; done", time.Minute)
	if result.Passed || result.Unreachable || !strings.Contains(result.Output, "first") || time.Since(startTs) > 15*time.Second {
		t.Fatalf("%+v after %s", result, time.Since(startTs))
	}
	os.Remove(mark)
	time.Sleep(time.Second)
	if fileExists(mark) {
		t.Fatal("the command still runs on the server")
	}
	if result = runInProject(context.Background(), rs.run, "echo no; exit 41", time.Minute); result.Passed || result.Unreachable || !strings.Contains(result.Output, "exit status 41") {
		t.Fatalf("%+v", result)
	}
}

func TestTheTeamIsNotBlamedForTheServer(t *testing.T) {
	spec, _, isDown := makeServerRepo(t)
	rs := startIn(t, spec)
	writeWork(t, rs, "a.txt", "team\n")
	rs.run.Stage, rs.run.TestCmd = wshrpc.OfficeStage_Testing, "true"
	*isDown = true
	rs.runTests(rs.epoch)
	if rs.run.Interrupted == "" || rs.run.Stage != wshrpc.OfficeStage_Testing || rs.run.Attempt != 1 {
		t.Fatalf("stage=%s interrupted=%q", rs.run.Stage, rs.run.Interrupted)
	}
}

func TestPasswordsAreWrittenOnTheServer(t *testing.T) {
	spec, dir, _ := makeServerRepo(t)
	mirror, err := openRemote(context.Background(), spec, true)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{".env", ".env.local"} {
		if err := writeEnvFile(mirror, name, []envVar{{name: "NEW_KEY", value: "typed value"}}, nil); err != nil {
			t.Fatal(err)
		}
	}
	expectFile(t, dir, ".env", "API_KEY="+testSecret+"\nNEW_KEY='typed value'\n")
	expectFile(t, dir, ".env.local", "NEW_KEY='typed value'\n")
	if fileExists(filepath.Join(mirror, ".env")) || !slices.Contains(envSecrets(mirror), "typed value") {
		t.Fatal("the mirror is wrong")
	}
}

func TestServerAddresses(t *testing.T) {
	for spec, want := range map[string]remoteProject{
		"ssh://dev@host:2222/srv/app/": {Conn: "dev@host:2222", Dir: "/srv/app"},
		"ssh://host/~/app":             {Conn: "host", Dir: "~/app"},
	} {
		if got, err := parseRemote(spec); err != nil || *got != want {
			t.Fatalf("%s: %+v %v", spec, got, err)
		}
	}
	for _, spec := range []string{"ssh://host", "ssh://host/", "ssh:///app"} {
		if _, err := parseRemote(spec); err == nil {
			t.Fatalf("%s was accepted", spec)
		}
	}
	makePlainFolder(t)
	useTestServer(t)
	for spec, want := range map[string]string{"ssh://host/none": "doesn't exist", "ssh://host/~": "Choose a folder"} {
		if info := GetProjectInfo(context.Background(), spec); !strings.Contains(info.Error, want) {
			t.Fatalf("%s: %q", spec, info.Error)
		}
	}
}
