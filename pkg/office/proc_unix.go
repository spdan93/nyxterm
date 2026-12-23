// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"os/exec"
	"syscall"
)

// A new session keeps an interactive shell from stopping on job control, and lets a timeout take down everything
// the command started.
func setupProcessGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	cmd.Cancel = func() error {
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
}
