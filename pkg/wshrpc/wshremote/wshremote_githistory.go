// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	GitDefaultLogCount = 50
	GitMaxLogCount     = 500
	GitUncommittedHash = "0000000000000000000000000000000000000000"
)

var gitCommitRevRe = regexp.MustCompile(`^[0-9a-f]{7,40}\^?$`)
var gitBlameHeaderRe = regexp.MustCompile(`^([0-9a-f]{40}) \d+ (\d+)`)

// gitFileLocation resolves an absolute file path to its repository root and repo-relative path.
func gitFileLocation(ctx context.Context, path string) (string, string, error) {
	abs := filepath.Clean(wavebase.ExpandHomeDirSafe(path))
	if !filepath.IsAbs(abs) {
		return "", "", fmt.Errorf("invalid file path %q", path)
	}
	rootOut, err := runGit(ctx, filepath.Dir(abs), "rev-parse", "--show-toplevel")
	if err != nil {
		return "", "", err
	}
	root := strings.TrimSpace(string(rootOut))
	// resolve symlinks on both sides (macOS /tmp -> /private/tmp) so Rel doesn't produce "../"
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		realRoot = root
	}
	realDir, err := filepath.EvalSymlinks(filepath.Dir(abs))
	if err != nil {
		realDir = filepath.Dir(abs)
	}
	rel, err := filepath.Rel(realRoot, filepath.Join(realDir, filepath.Base(abs)))
	if err != nil || !validRepoPath(rel) {
		return "", "", fmt.Errorf("file %q is outside the repository", path)
	}
	return root, filepath.ToSlash(rel), nil
}

func (impl *ServerImpl) RemoteGitFileLogCommand(ctx context.Context, data wshrpc.CommandRemoteGitFileLogData) (*wshrpc.GitFileLogRtnData, error) {
	root, rel, err := gitFileLocation(ctx, data.Path)
	if errors.Is(err, errNotGitRepo) {
		return &wshrpc.GitFileLogRtnData{IsRepo: false, Commits: []wshrpc.GitCommitInfo{}}, nil
	}
	if err != nil {
		return nil, err
	}
	count := data.MaxCount
	if count <= 0 {
		count = GitDefaultLogCount
	}
	if count > GitMaxLogCount {
		count = GitMaxLogCount
	}
	out, err := runGit(ctx, root, "-c", "core.quotePath=false", "log", "--follow", "-n", strconv.Itoa(count),
		"--format=%x1e%H%x1f%an%x1f%at%x1f%s", "--name-only", "--", rel)
	if err != nil {
		// a file that was never committed has no history; that's not an error for the UI
		if strings.Contains(err.Error(), "does not have any commits") {
			return &wshrpc.GitFileLogRtnData{IsRepo: true, Root: filepath.ToSlash(wavebase.ReplaceHomeDir(root)), RelPath: rel, Commits: []wshrpc.GitCommitInfo{}}, nil
		}
		return nil, err
	}
	return &wshrpc.GitFileLogRtnData{
		IsRepo:  true,
		Root:    filepath.ToSlash(wavebase.ReplaceHomeDir(root)),
		RelPath: rel,
		Commits: ParseGitFileLog(string(out), rel),
	}, nil
}

// ParseGitFileLog parses "git log --format=%x1e%H%x1f%an%x1f%at%x1f%s --name-only" output.
func ParseGitFileLog(out string, defaultPath string) []wshrpc.GitCommitInfo {
	rtn := []wshrpc.GitCommitInfo{}
	for _, record := range strings.Split(out, "\x1e") {
		record = strings.TrimSpace(record)
		if record == "" {
			continue
		}
		lines := strings.Split(record, "\n")
		fields := strings.SplitN(lines[0], "\x1f", 4)
		if len(fields) < 4 {
			continue
		}
		ts, _ := strconv.ParseInt(fields[2], 10, 64)
		commit := wshrpc.GitCommitInfo{Hash: fields[0], Author: fields[1], Ts: ts, Subject: fields[3], Path: defaultPath}
		for i := len(lines) - 1; i > 0; i-- {
			if name := strings.TrimSpace(lines[i]); name != "" {
				commit.Path = name
				break
			}
		}
		rtn = append(rtn, commit)
	}
	return rtn
}

func (impl *ServerImpl) RemoteGitBlameCommand(ctx context.Context, data wshrpc.CommandRemoteGitBlameData) (*wshrpc.GitBlameRtnData, error) {
	root, rel, err := gitFileLocation(ctx, data.Path)
	if errors.Is(err, errNotGitRepo) {
		return &wshrpc.GitBlameRtnData{IsRepo: false, Commits: []wshrpc.GitCommitInfo{}, LineCommits: []int{}}, nil
	}
	if err != nil {
		return nil, err
	}
	out, err := runGit(ctx, root, "blame", "--porcelain", "--no-textconv", "--", rel)
	if err != nil {
		// untracked files can't be blamed; report every line as not committed yet
		if strings.Contains(err.Error(), "no such path") {
			return &wshrpc.GitBlameRtnData{IsRepo: true, Root: filepath.ToSlash(wavebase.ReplaceHomeDir(root)), Commits: []wshrpc.GitCommitInfo{}, LineCommits: []int{}}, nil
		}
		return nil, err
	}
	rtn := ParseGitBlamePorcelain(string(out))
	rtn.IsRepo = true
	rtn.Root = filepath.ToSlash(wavebase.ReplaceHomeDir(root))
	return rtn, nil
}

// ParseGitBlamePorcelain parses "git blame --porcelain"; commit details only appear on the first
// line that a commit touches, later lines repeat just the hash.
func ParseGitBlamePorcelain(out string) *wshrpc.GitBlameRtnData {
	rtn := &wshrpc.GitBlameRtnData{Commits: []wshrpc.GitCommitInfo{}, LineCommits: []int{}}
	commitIdx := map[string]int{}
	curIdx := -1
	curLine := 0
	for _, line := range strings.Split(out, "\n") {
		if strings.HasPrefix(line, "\t") {
			for len(rtn.LineCommits) < curLine {
				rtn.LineCommits = append(rtn.LineCommits, -1)
			}
			if curLine > 0 {
				rtn.LineCommits[curLine-1] = curIdx
			}
			continue
		}
		if m := gitBlameHeaderRe.FindStringSubmatch(line); m != nil {
			curLine, _ = strconv.Atoi(m[2])
			hash := m[1]
			if hash == GitUncommittedHash {
				curIdx = -1
				continue
			}
			idx, ok := commitIdx[hash]
			if !ok {
				idx = len(rtn.Commits)
				commitIdx[hash] = idx
				rtn.Commits = append(rtn.Commits, wshrpc.GitCommitInfo{Hash: hash})
			}
			curIdx = idx
			continue
		}
		if curIdx < 0 {
			continue
		}
		key, value, _ := strings.Cut(line, " ")
		commit := &rtn.Commits[curIdx]
		switch key {
		case "author":
			commit.Author = value
		case "author-time":
			commit.Ts, _ = strconv.ParseInt(value, 10, 64)
		case "summary":
			commit.Subject = value
		case "filename":
			commit.Path = value
		}
	}
	return rtn
}
