// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	GitCommandTimeout  = 15 * time.Second
	GitMaxStatusFiles  = 5000
	GitMaxShowBytes    = 5 * 1024 * 1024
	GitBinarySniffSize = 8000
)

var errNotGitRepo = errors.New("not a git repository")

func runGit(ctx context.Context, dir string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, GitCommandTimeout)
	defer cancel()
	// the explorer runs these on its own for any folder it shows, so a repository config (from a downloaded zip,
	// say) must not be able to run programs: core.fsmonitor is executed by "git status"
	fullArgs := append([]string{"-C", dir, "-c", "core.fsmonitor=false"}, args...)
	cmd := exec.CommandContext(ctx, "git", fullArgs...)
	// GIT_OPTIONAL_LOCKS=0 keeps "git status" from taking the index lock, so polling from the
	// explorer never collides with git commands that agents run in the terminals.
	cmd.Env = append(os.Environ(), "GIT_OPTIONAL_LOCKS=0", "LC_ALL=C", "GIT_TERMINAL_PROMPT=0")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		msg := strings.TrimSpace(stderr.String())
		if strings.Contains(msg, "not a git repository") {
			return nil, errNotGitRepo
		}
		if errors.Is(err, exec.ErrNotFound) {
			return nil, fmt.Errorf("git is not installed on this host")
		}
		if msg != "" {
			return out, fmt.Errorf("git %s: %s", args[0], msg)
		}
		return out, fmt.Errorf("git %s: %w", args[0], err)
	}
	return out, nil
}

func (impl *ServerImpl) RemoteGitStatusCommand(ctx context.Context, data wshrpc.CommandRemoteGitStatusData) (*wshrpc.GitStatusRtnData, error) {
	dir := filepath.Clean(wavebase.ExpandHomeDirSafe(data.Path))
	rootOut, err := runGit(ctx, dir, "rev-parse", "--show-toplevel")
	if errors.Is(err, errNotGitRepo) {
		return &wshrpc.GitStatusRtnData{IsRepo: false}, nil
	}
	if err != nil {
		return nil, err
	}
	root := strings.TrimSpace(string(rootOut))
	statusOut, err := runGit(ctx, root, "status", "--porcelain=v2", "-z", "--branch", "--untracked-files=normal")
	if err != nil {
		return nil, err
	}
	rtn := ParseGitStatusV2(statusOut)
	fillGitFileMTimes(root, rtn.Files)
	rtn.IsRepo = true
	rtn.Root = filepath.ToSlash(wavebase.ReplaceHomeDir(root))
	return rtn, nil
}

func fillGitFileMTimes(root string, files []wshrpc.GitFileStatus) {
	for i := range files {
		info, err := os.Lstat(filepath.Join(root, filepath.FromSlash(files[i].Path)))
		if err != nil {
			continue
		}
		files[i].MTime = info.ModTime().UnixMilli()
	}
}

// ParseGitStatusV2 parses the output of "git status --porcelain=v2 -z --branch".
func ParseGitStatusV2(out []byte) *wshrpc.GitStatusRtnData {
	rtn := &wshrpc.GitStatusRtnData{}
	fields := strings.Split(string(out), "\x00")
	for i := 0; i < len(fields); i++ {
		line := fields[i]
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "# ") {
			parseGitBranchHeader(rtn, line[2:])
			continue
		}
		if len(rtn.Files) >= GitMaxStatusFiles {
			rtn.Truncated = true
			continue
		}
		switch line[0] {
		case '1':
			parts := strings.SplitN(line, " ", 9)
			if len(parts) == 9 {
				rtn.Files = append(rtn.Files, makeGitFileStatus(parts[1], parts[8], ""))
			}
		case '2':
			parts := strings.SplitN(line, " ", 10)
			origPath := ""
			if i+1 < len(fields) {
				origPath = fields[i+1]
				i++
			}
			if len(parts) == 10 {
				rtn.Files = append(rtn.Files, makeGitFileStatus(parts[1], parts[9], origPath))
			}
		case 'u':
			parts := strings.SplitN(line, " ", 11)
			if len(parts) == 11 {
				fs := makeGitFileStatus(parts[1], parts[10], "")
				fs.Conflict = true
				rtn.Files = append(rtn.Files, fs)
			}
		case '?':
			if len(line) > 2 {
				rtn.Files = append(rtn.Files, wshrpc.GitFileStatus{Path: line[2:], Index: ".", Worktree: "?"})
			}
		}
	}
	return rtn
}

func makeGitFileStatus(xy string, path string, origPath string) wshrpc.GitFileStatus {
	fs := wshrpc.GitFileStatus{Path: path, OrigPath: origPath, Index: ".", Worktree: "."}
	if len(xy) >= 2 {
		fs.Index = xy[0:1]
		fs.Worktree = xy[1:2]
	}
	return fs
}

func parseGitBranchHeader(rtn *wshrpc.GitStatusRtnData, header string) {
	key, value, ok := strings.Cut(header, " ")
	if !ok {
		return
	}
	switch key {
	case "branch.head":
		if value == "(detached)" {
			rtn.Detached = true
			return
		}
		rtn.Branch = value
	case "branch.upstream":
		rtn.Upstream = value
	case "branch.ab":
		for _, part := range strings.Fields(value) {
			n, err := strconv.Atoi(part[1:])
			if err != nil {
				continue
			}
			if part[0] == '+' {
				rtn.Ahead = n
			} else if part[0] == '-' {
				rtn.Behind = n
			}
		}
	}
}

func (impl *ServerImpl) RemoteGitShowCommand(ctx context.Context, data wshrpc.CommandRemoteGitShowData) (*wshrpc.GitShowRtnData, error) {
	root := filepath.Clean(wavebase.ExpandHomeDirSafe(data.Root))
	relPath := filepath.ToSlash(data.Path)
	if relPath == "" || strings.HasPrefix(relPath, "../") || filepath.IsAbs(data.Path) {
		return nil, fmt.Errorf("invalid repository path %q", data.Path)
	}
	var spec string
	switch data.Rev {
	case wshrpc.GitRevHead, "":
		spec = "HEAD:" + relPath
	case wshrpc.GitRevIndex:
		spec = ":" + relPath
	default:
		if !gitCommitRevRe.MatchString(data.Rev) {
			return nil, fmt.Errorf("unsupported revision %q", data.Rev)
		}
		spec = data.Rev + ":" + relPath
	}
	sizeOut, err := runGit(ctx, root, "cat-file", "-s", spec)
	if err != nil {
		if errors.Is(err, errNotGitRepo) {
			return nil, err
		}
		// the file doesn't exist at that revision (new or untracked file)
		return &wshrpc.GitShowRtnData{NotFound: true}, nil
	}
	size, _ := strconv.Atoi(strings.TrimSpace(string(sizeOut)))
	if size > GitMaxShowBytes {
		return nil, fmt.Errorf("file is too large to diff (%d bytes)", size)
	}
	content, err := runGit(ctx, root, "cat-file", "blob", spec)
	if err != nil {
		return nil, err
	}
	sniff := content
	if len(sniff) > GitBinarySniffSize {
		sniff = sniff[:GitBinarySniffSize]
	}
	if bytes.IndexByte(sniff, 0) >= 0 {
		return &wshrpc.GitShowRtnData{Binary: true}, nil
	}
	return &wshrpc.GitShowRtnData{Data64: base64.StdEncoding.EncodeToString(content)}, nil
}
