// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

const (
	GitNetworkTimeout = 2 * time.Minute
	GitMaxOutputBytes = 16 * 1024
)

var branchNameBadChars = []string{" ", "~", "^", ":", "?", "*", "[", "\\", "..", "@{"}

func gitRepoRoot(root string) (string, error) {
	dir := filepath.Clean(wavebase.ExpandHomeDirSafe(root))
	if dir == "" || !filepath.IsAbs(dir) {
		return "", fmt.Errorf("invalid repository root %q", root)
	}
	return dir, nil
}

func validRepoPath(p string) bool {
	rel := filepath.ToSlash(p)
	return rel != "" && !filepath.IsAbs(p) && rel != ".." && !strings.HasPrefix(rel, "../")
}

// runGitCombined is for write operations: they can take longer (network, hooks) and their stdout and
// stderr are both useful to show ("Everything up-to-date", hook output, rejected pushes).
func runGitCombined(ctx context.Context, timeout time.Duration, dir string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(os.Environ(), "LC_ALL=C", "GIT_TERMINAL_PROMPT=0")
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	err := cmd.Run()
	text := strings.TrimSpace(out.String())
	if len(text) > GitMaxOutputBytes {
		text = text[len(text)-GitMaxOutputBytes:]
	}
	if err != nil {
		if errors.Is(err, exec.ErrNotFound) {
			return "", fmt.Errorf("git is not installed on this host")
		}
		if ctx.Err() == context.DeadlineExceeded {
			return text, fmt.Errorf("git %s timed out", args[0])
		}
		if text == "" {
			return "", fmt.Errorf("git %s: %w", args[0], err)
		}
		return text, fmt.Errorf("git %s failed:\n%s", args[0], text)
	}
	return text, nil
}

func (impl *ServerImpl) RemoteGitStageCommand(ctx context.Context, data wshrpc.CommandRemoteGitStageData) error {
	root, err := gitRepoRoot(data.Root)
	if err != nil {
		return err
	}
	if !data.All && len(data.Paths) == 0 {
		return fmt.Errorf("no paths to stage")
	}
	for _, p := range data.Paths {
		if !validRepoPath(p) {
			return fmt.Errorf("invalid repository path %q", p)
		}
	}
	var args []string
	if data.Unstage {
		// "restore --staged" also works for files that are new in the index
		args = []string{"restore", "--staged", "--"}
	} else {
		args = []string{"add", "-A", "--"}
	}
	if data.All {
		args = append(args, ".")
	} else {
		args = append(args, data.Paths...)
	}
	_, err = runGitCombined(ctx, GitCommandTimeout, root, args...)
	return err
}

func (impl *ServerImpl) RemoteGitCommitCommand(ctx context.Context, data wshrpc.CommandRemoteGitCommitData) (*wshrpc.GitOpRtnData, error) {
	root, err := gitRepoRoot(data.Root)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(data.Message) == "" && !data.Amend {
		return nil, fmt.Errorf("commit message is empty")
	}
	args := []string{"commit"}
	if data.Amend {
		args = append(args, "--amend")
		if strings.TrimSpace(data.Message) == "" {
			args = append(args, "--no-edit")
		}
	}
	if strings.TrimSpace(data.Message) != "" {
		args = append(args, "-m", data.Message)
	}
	// hooks such as lint-staged can be slow
	out, err := runGitCombined(ctx, GitNetworkTimeout, root, args...)
	if err != nil {
		return nil, err
	}
	return &wshrpc.GitOpRtnData{Output: out}, nil
}

func (impl *ServerImpl) RemoteGitSyncCommand(ctx context.Context, data wshrpc.CommandRemoteGitSyncData) (*wshrpc.GitOpRtnData, error) {
	root, err := gitRepoRoot(data.Root)
	if err != nil {
		return nil, err
	}
	var args []string
	switch data.Op {
	case wshrpc.GitSyncPush:
		branchOut, err := runGit(ctx, root, "rev-parse", "--abbrev-ref", "HEAD")
		if err != nil {
			return nil, err
		}
		branch := strings.TrimSpace(string(branchOut))
		if branch == "HEAD" {
			return nil, fmt.Errorf("cannot push a detached HEAD")
		}
		args = []string{"push"}
		// first push of a new branch: set its upstream on origin, like most git UIs do
		if _, err := runGit(ctx, root, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"); err != nil {
			args = append(args, "-u", "origin", branch)
		}
	case wshrpc.GitSyncPull:
		args = []string{"pull", "--ff-only"}
	case wshrpc.GitSyncFetch:
		args = []string{"fetch", "--prune"}
	default:
		return nil, fmt.Errorf("unsupported git sync op %q", data.Op)
	}
	out, err := runGitCombined(ctx, GitNetworkTimeout, root, args...)
	if err != nil {
		return nil, err
	}
	return &wshrpc.GitOpRtnData{Output: out}, nil
}

func (impl *ServerImpl) RemoteGitBranchesCommand(ctx context.Context, data wshrpc.CommandRemoteGitBranchesData) (*wshrpc.GitBranchesRtnData, error) {
	root, err := gitRepoRoot(data.Root)
	if err != nil {
		return nil, err
	}
	out, err := runGit(ctx, root, "for-each-ref", "--sort=-committerdate",
		"--format=%(HEAD)%00%(refname)%00%(refname:short)%00%(upstream:short)%00%(committerdate:unix)%00%(contents:subject)",
		"refs/heads", "refs/remotes")
	if err != nil {
		return nil, err
	}
	return &wshrpc.GitBranchesRtnData{Branches: ParseGitBranches(string(out))}, nil
}

func ParseGitBranches(out string) []wshrpc.GitBranchInfo {
	branches := []wshrpc.GitBranchInfo{}
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Split(line, "\x00")
		if len(fields) < 6 {
			continue
		}
		refName := fields[1]
		if strings.HasSuffix(refName, "/HEAD") {
			continue
		}
		ts, _ := strconv.ParseInt(fields[4], 10, 64)
		branches = append(branches, wshrpc.GitBranchInfo{
			Name:     fields[2],
			Remote:   strings.HasPrefix(refName, "refs/remotes/"),
			Current:  fields[0] == "*",
			Upstream: fields[3],
			CommitTs: ts,
			Subject:  fields[5],
		})
	}
	return branches
}

func validBranchName(name string) bool {
	if name == "" || strings.HasPrefix(name, "-") || strings.HasPrefix(name, "/") || strings.HasSuffix(name, "/") ||
		strings.HasSuffix(name, ".lock") || strings.HasSuffix(name, ".") {
		return false
	}
	for _, bad := range branchNameBadChars {
		if strings.Contains(name, bad) {
			return false
		}
	}
	return true
}

func (impl *ServerImpl) RemoteGitCheckoutCommand(ctx context.Context, data wshrpc.CommandRemoteGitCheckoutData) (*wshrpc.GitOpRtnData, error) {
	root, err := gitRepoRoot(data.Root)
	if err != nil {
		return nil, err
	}
	if !validBranchName(data.Branch) {
		return nil, fmt.Errorf("invalid branch name %q", data.Branch)
	}
	var args []string
	if data.Create {
		args = []string{"switch", "-c", data.Branch}
	} else {
		// for "origin/feature" git switch --guess creates a local tracking branch "feature"
		branch := data.Branch
		if remoteBranch, ok := strings.CutPrefix(branch, "origin/"); ok {
			branch = remoteBranch
		}
		args = []string{"switch", branch}
	}
	out, err := runGitCombined(ctx, GitCommandTimeout, root, args...)
	if err != nil {
		return nil, err
	}
	return &wshrpc.GitOpRtnData{Output: out}, nil
}
