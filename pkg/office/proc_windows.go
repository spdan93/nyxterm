// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build windows

package office

import (
	"context"
	"os/exec"
	"path/filepath"
	"syscall"

	"golang.org/x/sys/windows"

	"github.com/spdan93/nyxterm/pkg/office/officelaunch"
)

// cmd.exe takes everything between the outer quotes as it is, which only works with a command line made by hand.
func makeShellCmd(ctx context.Context, cmdStr string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "cmd.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /d /s /c "` + cmdStr + `"`}
	return cmd
}

func makeProgramCmd(ctx context.Context, args []string) (*exec.Cmd, error) {
	program, err := officelaunch.ResolveProgram(args[0])
	if err != nil {
		return nil, err
	}
	program = append(program, args[1:]...)
	return exec.CommandContext(ctx, program[0], program[1:]...), nil
}

func hasProgram(ctx context.Context, name string) bool {
	_, err := officelaunch.ResolveProgram(name)
	return err == nil
}

// getHookProgram returns wsh as a word that both Git Bash and PowerShell run: PowerShell only prints a quoted path,
// and Git Bash drops backslashes. The short form of the path has no spaces.
func getHookProgram() string {
	path := getWshPath()
	if long, err := windows.UTF16PtrFromString(path); err == nil {
		buf := make([]uint16, windows.MAX_LONG_PATH)
		if size, err := windows.GetShortPathName(long, &buf[0], uint32(len(buf))); err == nil && size > 0 && int(size) < len(buf) {
			path = windows.UTF16ToString(buf[:size])
		}
	}
	return filepath.ToSlash(path)
}

func setupProcessGroup(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.CreationFlags |= windows.CREATE_NO_WINDOW
	cmd.Cancel = func() error {
		killProcs(makeProcTable().tree(cmd.Process.Pid))
		return cmd.Process.Kill()
	}
}
