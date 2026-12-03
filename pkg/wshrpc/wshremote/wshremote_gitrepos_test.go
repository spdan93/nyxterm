// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestFindGitRepos(t *testing.T) {
	root := t.TempDir()
	mk := func(rel string) {
		if err := os.MkdirAll(filepath.Join(root, filepath.FromSlash(rel)), 0755); err != nil {
			t.Fatal(err)
		}
	}
	mk("admin/.git")
	mk("admin/sub/.git")
	mk("backend/.git")
	mk("docs")
	mk("group/site/.git")
	mk("group/deep/deeper/.git")
	mk("node_modules/pkg/.git")
	mk(".hidden/repo/.git")
	mk("build/.git")
	mk("wt")
	if err := os.WriteFile(filepath.Join(root, "wt", ".git"), []byte("gitdir: /x"), 0644); err != nil {
		t.Fatal(err)
	}

	repos, truncated := FindGitRepos(context.Background(), root, 2)
	if truncated {
		t.Fatalf("unexpected truncation")
	}
	var rel []string
	for _, repo := range repos {
		r, _ := filepath.Rel(root, repo)
		rel = append(rel, filepath.ToSlash(r))
	}
	want := []string{"admin", "backend", "build", "group/site", "wt"}
	if !reflect.DeepEqual(rel, want) {
		t.Fatalf("got %v, want %v", rel, want)
	}

	repos, _ = FindGitRepos(context.Background(), root, 3)
	if len(repos) != 6 {
		t.Fatalf("depth 3: got %d repos (%v), want 6", len(repos), repos)
	}
}
