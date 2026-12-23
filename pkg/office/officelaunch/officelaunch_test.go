// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package officelaunch

import (
	"os"
	"path/filepath"
	"testing"
)

const npmScriptShim = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\n" +
	"IF EXIST \"%dp0%\\node.exe\" (\r\n  SET \"_prog=%dp0%\\node.exe\"\r\n) ELSE (\r\n  SET \"_prog=node\"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\n" +
	"endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js\" %*\r\n"

const npmProgramShim = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n" +
	"\"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe\"   %*\r\n"

func TestNpmShims(t *testing.T) {
	dir := t.TempDir()
	for text, want := range map[string]string{
		npmScriptShim:             filepath.Join(dir, "node_modules", "@openai", "codex", "bin", "codex.js"),
		npmProgramShim:            filepath.Join(dir, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"),
		"@echo off\r\necho hi %*": "",
	} {
		path := filepath.Join(dir, "tool.cmd")
		if err := os.WriteFile(path, []byte(text), 0600); err != nil {
			t.Fatal(err)
		}
		if got := readNpmShim(path); got != want {
			t.Errorf("got %q, want %q", got, want)
		}
	}
}

func TestSpecIsKept(t *testing.T) {
	dir := t.TempDir()
	want := "say \"hi\" & del *\n100% 'sure' $HOME"
	if err := WriteSpec(dir, Spec{Dir: dir, Args: []string{"codex", want}, Env: map[string]string{"A": want}}); err != nil {
		t.Fatal(err)
	}
	spec, err := ReadSpec(dir)
	if err != nil {
		t.Fatal(err)
	}
	if spec.Dir != dir || spec.Args[1] != want || spec.Env["A"] != want {
		t.Fatalf("got %+v", spec)
	}
}
