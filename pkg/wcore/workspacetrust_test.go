// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestFilterProjectPaths(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "web"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(outside, "id_rsa"), []byte("x"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "docs")); err != nil {
		t.Fatal(err)
	}
	got := FilterProjectPaths("", root, []string{"web", "docs/id_rsa", "docs", "README.md", "web/new.txt"})
	want := []string{"web", "README.md", "web/new.txt"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	remote := FilterProjectPaths("user@host", "/repo", []string{"docs/id_rsa"})
	if !reflect.DeepEqual(remote, []string{"docs/id_rsa"}) {
		t.Fatalf("remote paths should pass through, got %v", remote)
	}
}
