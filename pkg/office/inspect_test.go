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

func writeTestFile(t *testing.T, dir string, name string, text string) {
	t.Helper()
	fileName := filepath.Join(dir, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(fileName), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(fileName, []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
}

func inspectWorktree(t *testing.T, run *wshrpc.OfficeRun) string {
	t.Helper()
	tree, err := snapshotTree(context.Background(), run)
	if err != nil {
		t.Fatal(err)
	}
	findings, _, err := inspectChange(context.Background(), run, tree)
	if err != nil {
		t.Fatal(err)
	}
	var items []string
	for _, finding := range findings {
		items = append(items, finding.Kind+"="+strings.Join(finding.Files, ","))
	}
	return strings.Join(items, " ")
}

func TestInspectChange(t *testing.T) {
	run := makeTestRun(t, wshrpc.OfficeStage_Building).run
	writeTestFile(t, run.Worktree, "tests/old.js", "it('adds', () => {})\n")
	writeTestFile(t, run.Worktree, "sum.test.js", "it('adds', () => {})\n")
	writeTestFile(t, run.Worktree, "keys.js", "// "+"ghp_"+strings.Repeat("a", 36)+"\n")
	base, err := commitWork(context.Background(), run, "base", true)
	if err != nil {
		t.Fatal(err)
	}
	run.BaseCommit = base

	writeTestFile(t, run.Worktree, "sum.js", "// iterate only over the rest, skip(1)\n++ b/other\n")
	if got := inspectWorktree(t, run); got != "" {
		t.Fatalf("an ordinary change was pointed out: %s", got)
	}
	os.Remove(filepath.Join(run.Worktree, "tests", "old.js"))
	os.Remove(filepath.Join(run.Worktree, "keys.js"))
	writeTestFile(t, run.Worktree, "sum.test.js", "it.skip('adds', () => {})\n")
	writeTestFile(t, run.Worktree, "ação/config.js", "const key = '"+"AKIA"+strings.Repeat("A", 16)+"'\n")
	writeTestFile(t, run.Worktree, ".env.example", "KEY=\n")
	writeTestFile(t, run.Worktree, ".github/workflows/ci.yml", "on: push\n")
	writeTestFile(t, run.Worktree, "app/package.json", "{}\n")
	writeTestFile(t, run.Worktree, "photo.bin", strings.Repeat("x", bigFileBytes))
	want := "secret=ação/config.js testdeleted=tests/old.js testskipped=sum.test.js automation=.github/workflows/ci.yml dependency=app/package.json bigfile=photo.bin"
	if got := inspectWorktree(t, run); got != want {
		t.Fatalf("findings:\n got %s\nwant %s", got, want)
	}
}
