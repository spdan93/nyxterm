// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"os/exec"
	"syscall"
	"time"

	"github.com/spdan93/nyxterm/pkg/util/shellutil"
)

// The app doesn't inherit the PATH set up in the user's rc files (nvm, homebrew, ...), so commands go through
// an interactive login shell, the same way they would run in a terminal.
func makeShellCmd(ctx context.Context, cmdStr string) *exec.Cmd {
	return exec.CommandContext(ctx, shellutil.DetectLocalShellPath(), "-lic", cmdStr)
}

func makeProgramCmd(ctx context.Context, args []string) (*exec.Cmd, error) {
	return makeShellCmd(ctx, "exec "+shJoin(args)), nil
}

func hasProgram(ctx context.Context, name string) bool {
	cmd := makeShellCmd(ctx, "command -v "+name)
	cmd.WaitDelay = time.Second
	setupProcessGroup(cmd)
	return cmd.Run() == nil
}

// getHookProgram returns wsh as a word of a shell command.
func getHookProgram() string {
	return shQuote(getWshPath())
}

// A new session keeps an interactive shell from stopping on job control, and lets a timeout take down everything
// the command started.
func setupProcessGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	cmd.Cancel = func() error {
		// what started its own session is no longer in the group
		defer killProcs(makeProcTable().tree(cmd.Process.Pid))
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
}
