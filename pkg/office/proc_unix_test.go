// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRunUserCommand(t *testing.T) {
	t.Setenv("SHELL", "/bin/bash")
	dir := t.TempDir()
	if result := runUserCommand(context.Background(), dir, "echo hi; exit 3", testTimeout); result.Passed || !strings.Contains(result.Output, "hi") {
		t.Fatalf("%+v", result)
	}
	if result := runUserCommand(context.Background(), dir, "sleep 30", 1e9); result.Passed || result.DurationMs > 10000 {
		t.Fatalf("the timeout didn't stop the command: %+v", result)
	}
}

func TestStopEndsCommandsAndTheirChildren(t *testing.T) {
	t.Setenv("SHELL", "/bin/bash")
	dir := t.TempDir()
	ctx, cancelFn := context.WithCancel(context.Background())
	done := make(chan bool)
	go func() {
		runUserCommand(ctx, dir, "setsid sleep 4321 & echo $! > pid; sleep 4322", testTimeout)
		close(done)
	}()
	pidFile := filepath.Join(dir, "pid")
	for i := 0; i < 100; i++ {
		if data, _ := os.ReadFile(pidFile); len(data) > 1 {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	time.Sleep(200 * time.Millisecond)
	cancelFn()
	<-done
	time.Sleep(200 * time.Millisecond)
	if out, _ := exec.Command("pgrep", "-f", "sleep 432[12]").Output(); len(out) > 0 {
		t.Fatalf("still running: %s", out)
	}
}
