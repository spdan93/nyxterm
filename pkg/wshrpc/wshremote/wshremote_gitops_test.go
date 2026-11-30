// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func gitT(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(), "GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@t", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@t")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
}

func TestGitOpsFlow(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	dir := t.TempDir()
	gitT(t, dir, "init", "-q", "-b", "main")
	gitT(t, dir, "config", "user.name", "t")
	gitT(t, dir, "config", "user.email", "t@t")
	writeTestFile(t, filepath.Join(dir, "a.txt"), "one\n")
	writeTestFile(t, filepath.Join(dir, "b.txt"), "two\n")
	impl := &ServerImpl{}
	ctx := context.Background()

	if err := impl.RemoteGitStageCommand(ctx, wshrpc.CommandRemoteGitStageData{Root: dir, Paths: []string{"a.txt"}}); err != nil {
		t.Fatal(err)
	}
	status, err := impl.RemoteGitStatusCommand(ctx, wshrpc.CommandRemoteGitStatusData{Path: dir})
	if err != nil {
		t.Fatal(err)
	}
	staged := map[string]string{}
	for _, f := range status.Files {
		staged[f.Path] = f.Index
	}
	if staged["a.txt"] != "A" || staged["b.txt"] != "." {
		t.Fatalf("unexpected staging: %+v", status.Files)
	}
	if err := impl.RemoteGitStageCommand(ctx, wshrpc.CommandRemoteGitStageData{Root: dir, Paths: []string{"../x"}}); err == nil {
		t.Fatal("expected invalid path error")
	}
	if _, err := impl.RemoteGitCommitCommand(ctx, wshrpc.CommandRemoteGitCommitData{Root: dir, Message: " "}); err == nil {
		t.Fatal("expected empty message error")
	}
	if _, err := impl.RemoteGitCommitCommand(ctx, wshrpc.CommandRemoteGitCommitData{Root: dir, Message: "first"}); err != nil {
		t.Fatal(err)
	}
	if _, err := impl.RemoteGitCheckoutCommand(ctx, wshrpc.CommandRemoteGitCheckoutData{Root: dir, Branch: "feature/x", Create: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := impl.RemoteGitCheckoutCommand(ctx, wshrpc.CommandRemoteGitCheckoutData{Root: dir, Branch: "bad name"}); err == nil {
		t.Fatal("expected invalid branch error")
	}
	branches, err := impl.RemoteGitBranchesCommand(ctx, wshrpc.CommandRemoteGitBranchesData{Root: dir})
	if err != nil {
		t.Fatal(err)
	}
	current := ""
	for _, b := range branches.Branches {
		if b.Current {
			current = b.Name
		}
	}
	if len(branches.Branches) != 2 || current != "feature/x" {
		t.Fatalf("unexpected branches: %+v", branches.Branches)
	}
	if _, err := impl.RemoteGitCheckoutCommand(ctx, wshrpc.CommandRemoteGitCheckoutData{Root: dir, Branch: "main"}); err != nil {
		t.Fatal(err)
	}
	if _, err := impl.RemoteGitSyncCommand(ctx, wshrpc.CommandRemoteGitSyncData{Root: dir, Op: "push"}); err == nil {
		t.Fatal("expected push without remote to fail")
	}
}
