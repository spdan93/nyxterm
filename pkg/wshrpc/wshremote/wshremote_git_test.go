// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"encoding/base64"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func TestParseGitStatusV2(t *testing.T) {
	out := "# branch.oid abc\x00# branch.head main\x00# branch.upstream origin/main\x00# branch.ab +2 -1\x00" +
		"1 .M N... 100644 100644 100644 h1 h2 src/a file.ts\x00" +
		"1 A. N... 000000 100644 100644 h0 h2 new.ts\x00" +
		"2 R. N... 100644 100644 100644 h1 h2 R100 renamed.ts\x00old.ts\x00" +
		"u UU N... 100644 100644 100644 100644 h1 h2 h3 conflict.ts\x00" +
		"? ação/\x00"
	rtn := ParseGitStatusV2([]byte(out))
	if rtn.Branch != "main" || rtn.Upstream != "origin/main" || rtn.Ahead != 2 || rtn.Behind != 1 {
		t.Fatalf("bad branch info: %+v", rtn)
	}
	if len(rtn.Files) != 5 {
		t.Fatalf("expected 5 files, got %d: %+v", len(rtn.Files), rtn.Files)
	}
	want := []wshrpc.GitFileStatus{
		{Path: "src/a file.ts", Index: ".", Worktree: "M"},
		{Path: "new.ts", Index: "A", Worktree: "."},
		{Path: "renamed.ts", OrigPath: "old.ts", Index: "R", Worktree: "."},
		{Path: "conflict.ts", Index: "U", Worktree: "U", Conflict: true},
		{Path: "ação/", Index: ".", Worktree: "?"},
	}
	for i, w := range want {
		if rtn.Files[i] != w {
			t.Errorf("file %d: got %+v want %+v", i, rtn.Files[i], w)
		}
	}
}

func TestParseGitStatusV2Detached(t *testing.T) {
	rtn := ParseGitStatusV2([]byte("# branch.oid abc\x00# branch.head (detached)\x00"))
	if !rtn.Detached || rtn.Branch != "" {
		t.Fatalf("expected detached: %+v", rtn)
	}
}

func TestRemoteGitCommandsOnRealRepo(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	dir := t.TempDir()
	run := func(args ...string) {
		cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
		cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t")
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v %s", args, err, out)
		}
	}
	run("init", "-q", "-b", "main")
	os.WriteFile(filepath.Join(dir, "a.txt"), []byte("one\n"), 0644)
	os.WriteFile(filepath.Join(dir, ".gitignore"), []byte("ignored.log\n"), 0644)
	run("add", ".")
	run("commit", "-q", "-m", "init")
	os.WriteFile(filepath.Join(dir, "a.txt"), []byte("two\n"), 0644)
	os.WriteFile(filepath.Join(dir, "b.txt"), []byte("new\n"), 0644)
	os.WriteFile(filepath.Join(dir, "ignored.log"), []byte("x\n"), 0644)
	os.MkdirAll(filepath.Join(dir, "sub"), 0755)

	impl := &ServerImpl{}
	ctx := context.Background()
	status, err := impl.RemoteGitStatusCommand(ctx, wshrpc.CommandRemoteGitStatusData{Path: filepath.Join(dir, "sub")})
	if err != nil {
		t.Fatal(err)
	}
	if !status.IsRepo || status.Branch != "main" {
		t.Fatalf("bad status: %+v", status)
	}
	got := map[string]string{}
	for _, f := range status.Files {
		got[f.Path] = f.Index + f.Worktree
	}
	if got["a.txt"] != ".M" || got["b.txt"] != ".?" || len(got) != 2 {
		t.Fatalf("unexpected files (ignored files must not appear): %+v", got)
	}

	show, err := impl.RemoteGitShowCommand(ctx, wshrpc.CommandRemoteGitShowData{Root: status.Root, Path: "a.txt", Rev: wshrpc.GitRevHead})
	if err != nil {
		t.Fatal(err)
	}
	content, _ := base64.StdEncoding.DecodeString(show.Data64)
	if string(content) != "one\n" {
		t.Fatalf("HEAD content: %q", content)
	}
	show, err = impl.RemoteGitShowCommand(ctx, wshrpc.CommandRemoteGitShowData{Root: status.Root, Path: "b.txt", Rev: wshrpc.GitRevHead})
	if err != nil || !show.NotFound {
		t.Fatalf("expected notfound for untracked file: %+v %v", show, err)
	}
	if _, err := impl.RemoteGitShowCommand(ctx, wshrpc.CommandRemoteGitShowData{Root: status.Root, Path: "../etc/passwd"}); err == nil {
		t.Fatal("expected path escaping the repo to be rejected")
	}

	notRepo, err := impl.RemoteGitStatusCommand(ctx, wshrpc.CommandRemoteGitStatusData{Path: t.TempDir()})
	if err != nil || notRepo.IsRepo {
		t.Fatalf("expected non-repo: %+v %v", notRepo, err)
	}
}
