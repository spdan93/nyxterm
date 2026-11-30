// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"testing"
)

func TestWalkProjectFilesSkipsHeavyDirs(t *testing.T) {
	dir := t.TempDir()
	for _, p := range []string{"src/a.ts", "README.md", "node_modules/x/index.js", ".git/HEAD"} {
		full := filepath.Join(dir, p)
		if err := os.MkdirAll(filepath.Dir(full), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte("x"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	files, truncated := walkProjectFiles(context.Background(), dir, 100)
	sort.Strings(files)
	want := []string{"README.md", filepath.Join("src", "a.ts")}
	if truncated || len(files) != len(want) || files[0] != want[0] || files[1] != want[1] {
		t.Fatalf("got %v (truncated=%v), want %v", files, truncated, want)
	}
	files, truncated = walkProjectFiles(context.Background(), dir, 1)
	if !truncated || len(files) != 1 {
		t.Fatalf("limit not applied: %v truncated=%v", files, truncated)
	}
}
