// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Package officelaunch starts the program of an agent without a shell, for Windows. A shell there would change the
// quotes and line breaks that the arguments of an agent are full of.
package officelaunch

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const SpecFileName = "launch.json"

const codexNoDaemonFlag = "--no-daemon"

// Spec is what the office writes for "wsh office launch".
type Spec struct {
	Dir  string            `json:"dir"`
	Args []string          `json:"args"`
	Env  map[string]string `json:"env"`
}

// The last line of a .cmd file made by npm: a program that comes with the package, or a script for node.
var npmShimRe = regexp.MustCompile(`"%(?:~dp0|dp0%)\\([^"]+)"\s+%\*`)

func WriteSpec(agentDir string, spec Spec) error {
	data, err := json.Marshal(spec)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(agentDir, SpecFileName), data, 0600)
}

func ReadSpec(agentDir string) (*Spec, error) {
	data, err := os.ReadFile(filepath.Join(agentDir, SpecFileName))
	if err != nil {
		return nil, err
	}
	var spec Spec
	if err := json.Unmarshal(data, &spec); err != nil {
		return nil, fmt.Errorf("invalid %s: %w", SpecFileName, err)
	}
	if len(spec.Args) == 0 {
		return nil, fmt.Errorf("%s has no program", SpecFileName)
	}
	return &spec, nil
}

// readNpmShim returns the file that a .cmd made by npm runs, or an empty string.
func readNpmShim(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	match := npmShimRe.FindSubmatch(data)
	if match == nil {
		return ""
	}
	return filepath.Join(filepath.Dir(path), filepath.FromSlash(strings.ReplaceAll(string(match[1]), `\`, "/")))
}

func isBatchFile(path string) bool {
	ext := strings.ToLower(filepath.Ext(path))
	return ext == ".cmd" || ext == ".bat"
}

// ResolveProgram finds an installed program and returns how to start it. A batch file from npm is replaced by what
// it runs, because cmd.exe reads its arguments again and could take a part of a text as a command.
func ResolveProgram(name string) ([]string, error) {
	path, err := exec.LookPath(name)
	if err != nil {
		return nil, err
	}
	if !isBatchFile(path) {
		return []string{path}, nil
	}
	target := readNpmShim(path)
	if target == "" {
		return nil, fmt.Errorf("%s is a batch file that can't be started safely", path)
	}
	if strings.EqualFold(filepath.Ext(target), ".exe") {
		return []string{target}, nil
	}
	node := filepath.Join(filepath.Dir(path), "node.exe")
	if _, err := os.Stat(node); err != nil {
		if node, err = exec.LookPath("node"); err != nil {
			return nil, fmt.Errorf("%s needs node: %w", name, err)
		}
	}
	return []string{node, target}, nil
}

// MakeCmd prepares the program with the terminal of this process.
func (spec *Spec) MakeCmd() (*exec.Cmd, error) {
	program, err := ResolveProgram(spec.Args[0])
	if err != nil {
		return nil, err
	}
	args := slices.Clone(spec.Args[1:])
	if spec.Args[0] == "codex" && hasNoDaemonFlag(program) {
		args = append([]string{codexNoDaemonFlag}, args...)
	}
	program = append(program, args...)
	cmd := exec.Command(program[0], program[1:]...)
	cmd.Dir = spec.Dir
	cmd.Env = os.Environ()
	for name, value := range spec.Env {
		cmd.Env = append(cmd.Env, name+"="+value)
	}
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd, nil
}

// Newer versions share one background server, which would start our MCP server with another terminal's identity.
func hasNoDaemonFlag(program []string) bool {
	output, err := exec.Command(program[0], append(slices.Clone(program[1:]), "--help")...).Output()
	return err == nil && strings.Contains(string(output), codexNoDaemonFlag)
}
