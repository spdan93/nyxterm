// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"os"
	"path/filepath"
	"testing"
)

func TestResolveRecentProjectDirLocal(t *testing.T) {
	tmp := t.TempDir()
	repo := filepath.Join(tmp, "myrepo")
	sub := filepath.Join(repo, "src", "app")
	plain := filepath.Join(tmp, "plain")
	for _, dir := range []string{filepath.Join(repo, ".git"), sub, plain} {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
	}
	if got := ResolveRecentProjectDir("", sub, false); got != repo {
		t.Errorf("subfolder of repo: got %q, want %q", got, repo)
	}
	if got := ResolveRecentProjectDir("local", plain, false); got != "" {
		t.Errorf("plain folder from terminal should be skipped, got %q", got)
	}
	if got := ResolveRecentProjectDir("local", plain, true); got != plain {
		t.Errorf("plain folder opened in explorer: got %q, want %q", got, plain)
	}
	if got := ResolveRecentProjectDir("local", "relative/dir", true); got != "" {
		t.Errorf("relative dir should be skipped, got %q", got)
	}
}

func TestResolveRecentProjectDirRemote(t *testing.T) {
	cases := map[string]string{
		"/home/daniel":         "",
		"/home/daniel/":        "",
		"/root":                "",
		"~":                    "",
		"/":                    "",
		"/home/daniel/api":     "/home/daniel/api",
		"/srv/app/":            "/srv/app",
		"~/projects/service-a": "~/projects/service-a",
	}
	for in, want := range cases {
		if got := ResolveRecentProjectDir("user@host", in, false); got != want {
			t.Errorf("remote %q: got %q, want %q", in, got, want)
		}
	}
}

func TestUpsertRecentProject(t *testing.T) {
	var list []RecentProject
	list = upsertRecentProject(list, "local", "/a", 1)
	list = upsertRecentProject(list, "local", "/b", 2)
	list = upsertRecentProject(list, "local", "/a", 3)
	if len(list) != 2 || list[0].Dir != "/a" || list[0].UseCount != 2 || list[1].Dir != "/b" {
		t.Fatalf("unexpected list: %+v", list)
	}
	for i := 0; i < MaxRecentProjects+5; i++ {
		list = upsertRecentProject(list, "local", filepath.Join("/x", string(rune('a'+i%26)), string(rune('a'+i/26))), int64(10+i))
	}
	if len(list) != MaxRecentProjects {
		t.Fatalf("expected cap %d, got %d", MaxRecentProjects, len(list))
	}
}
