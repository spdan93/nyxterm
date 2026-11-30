// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"encoding/base64"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func TestGitFileHistoryAndBlame(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	dir := t.TempDir()
	gitT(t, dir, "init", "-q", "-b", "main")
	gitT(t, dir, "config", "user.name", "Ana")
	gitT(t, dir, "config", "user.email", "a@a")
	writeTestFile(t, filepath.Join(dir, "old.txt"), "one\ntwo\n")
	gitT(t, dir, "add", "-A")
	gitT(t, dir, "commit", "-q", "-m", "first")
	gitT(t, dir, "mv", "old.txt", "new.txt")
	gitT(t, dir, "commit", "-q", "-m", "rename")
	writeTestFile(t, filepath.Join(dir, "new.txt"), "one\nTWO\nthree\n")
	gitT(t, dir, "commit", "-q", "-am", "edit")
	writeTestFile(t, filepath.Join(dir, "new.txt"), "one\nTWO\nthree\nfour\n")

	impl := &ServerImpl{}
	ctx := context.Background()
	log, err := impl.RemoteGitFileLogCommand(ctx, wshrpc.CommandRemoteGitFileLogData{Path: filepath.Join(dir, "new.txt")})
	if err != nil {
		t.Fatal(err)
	}
	if !log.IsRepo || log.RelPath != "new.txt" || len(log.Commits) != 3 {
		t.Fatalf("unexpected log: %+v", log)
	}
	if log.Commits[0].Subject != "edit" || log.Commits[2].Subject != "first" || log.Commits[2].Path != "old.txt" {
		t.Fatalf("unexpected commits: %+v", log.Commits)
	}
	if log.Commits[0].Author != "t" || log.Commits[0].Ts == 0 {
		t.Fatalf("missing author/time: %+v", log.Commits[0])
	}

	show, err := impl.RemoteGitShowCommand(ctx, wshrpc.CommandRemoteGitShowData{Root: dir, Path: "old.txt", Rev: log.Commits[2].Hash[:10]})
	if err != nil {
		t.Fatal(err)
	}
	if text, _ := base64.StdEncoding.DecodeString(show.Data64); string(text) != "one\ntwo\n" {
		t.Fatalf("unexpected show: %q", text)
	}
	if _, err := impl.RemoteGitShowCommand(ctx, wshrpc.CommandRemoteGitShowData{Root: dir, Path: "x", Rev: "HEAD~1; rm"}); err == nil {
		t.Fatal("expected bad rev to be rejected")
	}

	blame, err := impl.RemoteGitBlameCommand(ctx, wshrpc.CommandRemoteGitBlameData{Path: filepath.Join(dir, "new.txt")})
	if err != nil {
		t.Fatal(err)
	}
	if len(blame.LineCommits) != 4 {
		t.Fatalf("expected 4 blamed lines, got %+v", blame)
	}
	if blame.LineCommits[3] != -1 {
		t.Fatalf("uncommitted line should be -1: %v", blame.LineCommits)
	}
	if c := blame.Commits[blame.LineCommits[0]]; c.Subject != "first" || c.Author != "t" {
		t.Fatalf("line 1 should come from first: %+v", c)
	}
	if c := blame.Commits[blame.LineCommits[1]]; c.Subject != "edit" {
		t.Fatalf("line 2 should come from edit: %+v", c)
	}

	untracked := filepath.Join(dir, "scratch.txt")
	writeTestFile(t, untracked, "x\n")
	if _, err := impl.RemoteGitBlameCommand(ctx, wshrpc.CommandRemoteGitBlameData{Path: untracked}); err != nil {
		t.Fatalf("untracked blame should not error: %v", err)
	}
	if log, err := impl.RemoteGitFileLogCommand(ctx, wshrpc.CommandRemoteGitFileLogData{Path: untracked}); err != nil || len(log.Commits) != 0 {
		t.Fatalf("untracked log: %+v %v", log, err)
	}
}
