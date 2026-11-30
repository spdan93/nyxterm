// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"strings"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

const (
	ListFilesDefaultLimit = 20000
	ListFilesMaxLimit     = 100000
)

// directories skipped when the project is not a git repo (inside a repo .gitignore decides)
var listFilesSkipDirs = map[string]bool{
	".git":         true,
	"node_modules": true,
	".venv":        true,
	"venv":         true,
	"__pycache__":  true,
	".next":        true,
	"dist":         true,
	"build":        true,
	"target":       true,
	".cache":       true,
}

func (impl *ServerImpl) RemoteListFilesCommand(ctx context.Context, data wshrpc.CommandRemoteListFilesData) (*wshrpc.ListFilesRtnData, error) {
	limit := data.Limit
	if limit <= 0 {
		limit = ListFilesDefaultLimit
	}
	limit = min(limit, ListFilesMaxLimit)
	return listProjectFiles(ctx, filepath.Clean(wavebase.ExpandHomeDirSafe(data.Path)), limit)
}

// listProjectFiles lists files under the git root (honoring .gitignore) or, outside a repo, walks dir
// skipping the usual dependency/build folders. Returned paths are relative to rtn.Root, which is
// home-shortened; use the returned absRoot to open them.
func listProjectFilesAbs(ctx context.Context, dir string, limit int) (string, *wshrpc.ListFilesRtnData, error) {
	rootOut, err := runGit(ctx, dir, "rev-parse", "--show-toplevel")
	if err == nil {
		root := strings.TrimSpace(string(rootOut))
		out, err := runGit(ctx, root, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
		if err == nil {
			return root, makeListFilesRtn(root, true, strings.Split(string(out), "\x00"), limit), nil
		}
	} else if !errors.Is(err, errNotGitRepo) && !strings.Contains(err.Error(), "not installed") {
		return "", nil, err
	}
	files, truncated := walkProjectFiles(ctx, dir, limit)
	rtn := makeListFilesRtn(dir, false, files, limit)
	rtn.Truncated = rtn.Truncated || truncated
	return dir, rtn, nil
}

func listProjectFiles(ctx context.Context, dir string, limit int) (*wshrpc.ListFilesRtnData, error) {
	_, rtn, err := listProjectFilesAbs(ctx, dir, limit)
	return rtn, err
}

func makeListFilesRtn(root string, isRepo bool, files []string, limit int) *wshrpc.ListFilesRtnData {
	rtn := &wshrpc.ListFilesRtnData{
		Root:   filepath.ToSlash(wavebase.ReplaceHomeDir(root)),
		IsRepo: isRepo,
		Files:  make([]string, 0, min(len(files), limit)),
	}
	for _, f := range files {
		if f == "" {
			continue
		}
		if len(rtn.Files) >= limit {
			rtn.Truncated = true
			break
		}
		rtn.Files = append(rtn.Files, filepath.ToSlash(f))
	}
	return rtn
}

func walkProjectFiles(ctx context.Context, dir string, limit int) ([]string, bool) {
	var files []string
	truncated := false
	errStop := errors.New("stop")
	filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if ctx.Err() != nil {
			return errStop
		}
		if err != nil {
			if d != nil && d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			if path != dir && listFilesSkipDirs[d.Name()] {
				return fs.SkipDir
			}
			return nil
		}
		if len(files) >= limit {
			truncated = true
			return errStop
		}
		rel, relErr := filepath.Rel(dir, path)
		if relErr == nil {
			files = append(files, rel)
		}
		return nil
	})
	return files, truncated
}
