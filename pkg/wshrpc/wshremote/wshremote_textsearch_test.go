// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func writeTestFile(t *testing.T, path string, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

func TestRemoteSearchText(t *testing.T) {
	dir := t.TempDir()
	writeTestFile(t, filepath.Join(dir, "src", "app.ts"), "const a = 1;\nfunction handleLogin() {}\n// TODO login\n")
	writeTestFile(t, filepath.Join(dir, "README.md"), "Login flow\n")
	writeTestFile(t, filepath.Join(dir, "node_modules", "x", "index.js"), "login\n")
	writeTestFile(t, filepath.Join(dir, "bin.dat"), "login\x00\x01")
	impl := &ServerImpl{}

	rtn, err := impl.RemoteSearchTextCommand(context.Background(), wshrpc.CommandRemoteSearchTextData{Path: dir, Query: "login"})
	if err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, m := range rtn.Matches {
		got = append(got, m.Path+":"+string(rune('0'+m.Line)))
	}
	if strings.Join(got, ",") != "README.md:1,src/app.ts:2,src/app.ts:3" {
		t.Fatalf("unexpected matches: %v", got)
	}
	first := rtn.Matches[1]
	if first.Col != 15 || first.Len != 5 || first.Text[first.Col:first.Col+first.Len] != "Login" {
		t.Fatalf("unexpected match position: %+v", first)
	}

	rtn, err = impl.RemoteSearchTextCommand(context.Background(), wshrpc.CommandRemoteSearchTextData{Path: dir, Query: "login", CaseSensitive: true})
	if err != nil {
		t.Fatal(err)
	}
	if len(rtn.Matches) != 1 || rtn.Matches[0].Path != "src/app.ts" || rtn.Matches[0].Line != 3 {
		t.Fatalf("case sensitive: unexpected %+v", rtn.Matches)
	}

	rtn, err = impl.RemoteSearchTextCommand(context.Background(), wshrpc.CommandRemoteSearchTextData{Path: dir, Query: `handle\w+\(`, Regex: true})
	if err != nil {
		t.Fatal(err)
	}
	if len(rtn.Matches) != 1 || rtn.Matches[0].Len != len("handleLogin(") {
		t.Fatalf("regex: unexpected %+v", rtn.Matches)
	}

	if _, err := impl.RemoteSearchTextCommand(context.Background(), wshrpc.CommandRemoteSearchTextData{Path: dir, Query: "(", Regex: true}); err == nil {
		t.Fatal("expected invalid regex error")
	}
}

func TestMakeSearchTextMatchTrimsLongLines(t *testing.T) {
	line := strings.Repeat("x", 500) + "needle" + strings.Repeat("y", 500)
	m := makeSearchTextMatch("a.js", 1, line, 500, 506)
	runes := []rune(m.Text)
	if string(runes[m.Col:m.Col+m.Len]) != "needle" {
		t.Fatalf("match not at col: %+v", m)
	}
	if len(runes) > SearchTextMaxLineRunes+1 {
		t.Fatalf("text not trimmed: %d", len(runes))
	}
}
