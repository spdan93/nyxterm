// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build windows

package office

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/office/officelaunch"
)

func TestRunUserCommand(t *testing.T) {
	dir := t.TempDir()
	result := runUserCommand(context.Background(), dir, `echo "hi there" & exit 3`, testTimeout)
	if result.Passed || !strings.Contains(result.Output, `"hi there"`) {
		t.Fatalf("%+v", result)
	}
	if result := runUserCommand(context.Background(), dir, `echo ok && npm --version`, testTimeout); !result.Passed {
		t.Fatalf("a batch file such as npm must work: %+v", result)
	}
}

func TestStopEndsCommandsAndTheirChildren(t *testing.T) {
	dir := t.TempDir()
	start := time.Now()
	result := runUserCommand(context.Background(), dir, "ping -n 61 127.0.0.1 > out.txt", 2*time.Second)
	if result.Passed || time.Since(start) > 15*time.Second {
		t.Fatalf("the timeout didn't stop the command: %+v", result)
	}
	time.Sleep(500 * time.Millisecond)
	// a file that a process still writes to can't be deleted
	if err := os.Remove(filepath.Join(dir, "out.txt")); err != nil {
		t.Fatalf("still running: %v", err)
	}
}

func buildProgram(t *testing.T, dir string, name string, source string) string {
	t.Helper()
	src := filepath.Join(t.TempDir(), "main.go")
	if err := os.WriteFile(src, []byte(source), 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, name)
	if out, err := exec.Command("go", "build", "-o", path, src).CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	return path
}

const printArgs = `package main

import (
	"encoding/json"
	"os"
)

func main() { json.NewEncoder(os.Stdout).Encode(append(os.Args[1:], os.Getenv("OFFICE_TEST"))) }
`

func TestArgumentsArriveUnchanged(t *testing.T) {
	dir := t.TempDir()
	buildProgram(t, dir, "agent.exe", printArgs)
	t.Setenv("PATH", dir+";"+os.Getenv("PATH"))
	texts := []string{"a \"quoted\" word", "one\ntwo", "100% %PATH% $HOME & del *", `C:\with space\`, `{"a":"b\\"}`, ""}
	spec := &officelaunch.Spec{Dir: dir, Args: append([]string{"agent"}, texts...), Env: map[string]string{"OFFICE_TEST": "é \"x\""}}
	cmd, err := spec.MakeCmd()
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stdout = nil
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	want := strings.NewReplacer(`\u0026`, "&").Replace(jsonStr(append(texts, "é \"x\"")))
	if got := strings.NewReplacer(`\u0026`, "&").Replace(strings.TrimSpace(string(out))); got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}

func TestHookProgramRunsInBothShells(t *testing.T) {
	path := getWshPath()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	buildProgram(t, filepath.Dir(path), filepath.Base(path), printArgs)
	command := getHookProgram() + " office hook ready"
	gitBash := filepath.Join(os.Getenv("ProgramFiles"), "Git", "bin", "bash.exe")
	for _, shell := range [][]string{{gitBash, "-c"}, {"powershell", "-NoProfile", "-Command"}} {
		out, err := exec.Command(shell[0], append(shell[1:], command)...).CombinedOutput()
		if err != nil || !strings.Contains(string(out), `["office","hook","ready"`) {
			t.Errorf("%s: %v: %s", shell[0], err, out)
		}
	}
}
