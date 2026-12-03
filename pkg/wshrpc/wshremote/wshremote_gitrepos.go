// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	GitFindReposDefaultDepth = 2
	GitFindReposMaxDepth     = 4
	GitFindReposMaxRepos     = 50
	// bounds the walk in folders like ~ where the depth limit alone still reaches thousands of directories
	GitFindReposMaxDirs = 3000
)

var gitFindReposSkipDirs = map[string]bool{
	"node_modules":     true,
	"vendor":           true,
	"dist":             true,
	"build":            true,
	"target":           true,
	"out":              true,
	"bin":              true,
	"obj":              true,
	"venv":             true,
	"__pycache__":      true,
	"Library":          true,
	"Applications":     true,
	"bower_components": true,
}

func (impl *ServerImpl) RemoteGitFindReposCommand(ctx context.Context, data wshrpc.CommandRemoteGitFindReposData) (*wshrpc.GitFindReposRtnData, error) {
	dir := filepath.Clean(wavebase.ExpandHomeDirSafe(data.Path))
	maxDepth := data.MaxDepth
	if maxDepth <= 0 {
		maxDepth = GitFindReposDefaultDepth
	}
	if maxDepth > GitFindReposMaxDepth {
		maxDepth = GitFindReposMaxDepth
	}
	repos, truncated := FindGitRepos(ctx, dir, maxDepth)
	rtn := &wshrpc.GitFindReposRtnData{Truncated: truncated}
	for _, repo := range repos {
		name, err := filepath.Rel(dir, repo)
		if err != nil {
			name = filepath.Base(repo)
		}
		rtn.Repos = append(rtn.Repos, wshrpc.GitRepoRef{
			Root: filepath.ToSlash(wavebase.ReplaceHomeDir(repo)),
			Name: filepath.ToSlash(name),
		})
	}
	return rtn, nil
}

func isGitRepoDir(dir string) bool {
	// ".git" is a directory in a normal clone and a file in worktrees and submodules
	_, err := os.Lstat(filepath.Join(dir, ".git"))
	return err == nil
}

// FindGitRepos does a breadth-first walk below root (not root itself) and returns the directories that hold a
// ".git", without descending into them. Hidden and dependency/build folders are skipped, so the cost is one
// ReadDir per plain folder up to maxDepth.
func FindGitRepos(ctx context.Context, root string, maxDepth int) ([]string, bool) {
	var repos []string
	level := []string{root}
	visited := 0
	for depth := 1; depth <= maxDepth && len(level) > 0; depth++ {
		var next []string
		for _, dir := range level {
			if ctx.Err() != nil {
				return repos, true
			}
			if visited >= GitFindReposMaxDirs {
				return repos, true
			}
			visited++
			entries, err := os.ReadDir(dir)
			if err != nil {
				continue
			}
			for _, entry := range entries {
				name := entry.Name()
				if !entry.IsDir() || strings.HasPrefix(name, ".") {
					continue
				}
				child := filepath.Join(dir, name)
				if isGitRepoDir(child) {
					repos = append(repos, child)
					if len(repos) >= GitFindReposMaxRepos {
						sort.Strings(repos)
						return repos, true
					}
					continue
				}
				if !gitFindReposSkipDirs[name] {
					next = append(next, child)
				}
			}
		}
		level = next
	}
	sort.Strings(repos)
	return repos, false
}
