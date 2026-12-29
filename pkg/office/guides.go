// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"errors"
	"log"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Many people keep the instructions and the skills of their agents out of Git. The team works on a copy of what Git
// knows, so these are brought next to it. Git goes on ignoring them there, so they are never part of the delivery.

const (
	maxGuideFiles = 1000
	maxGuideBytes = 20 * 1024 * 1024
)

var skillDirs = []string{".claude/skills", ".agents/skills"}

// Settings and hooks aren't here on purpose: they run commands and change what an agent may do.
var guidePaths = append([]string{"CLAUDE.md", "AGENTS.md", ".claude/CLAUDE.md", ".claude/rules"}, skillDirs...)

// listGuides returns the ignored ones, by the path in guidePaths that they belong to.
func listGuides(ctx context.Context, root string, subDir string) (map[string][]string, error) {
	specs := slices.Clone(guidePaths)
	if subDir != "" && subDir != "." {
		for _, name := range guidePaths {
			specs = append(specs, path.Join(subDir, name))
		}
	}
	args := []string{"--literal-pathspecs", "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--full-name", "--"}
	names, err := listGitFiles(ctx, root, append(args, specs...)...)
	if err != nil {
		return nil, err
	}
	rtn := make(map[string][]string)
	for _, name := range names {
		if officeguard.IsEnvFile(path.Base(name)) {
			continue
		}
		for _, spec := range specs {
			if name == spec || strings.HasPrefix(name, spec+"/") {
				rtn[spec] = append(rtn[spec], name)
			}
		}
	}
	return rtn, nil
}

func hasLinkedParent(root string, name string) bool {
	for dir := path.Dir(name); dir != "."; dir = path.Dir(dir) {
		if info, err := os.Lstat(filepath.Join(root, filepath.FromSlash(dir))); err == nil && info.Mode()&os.ModeSymlink != 0 {
			return true
		}
	}
	return false
}

// placeGuides makes the ones in the copy the same as in the user's folder.
func placeGuides(ctx context.Context, run *wshrpc.OfficeRun) error {
	old, err := listGuides(ctx, run.Worktree, run.SubDir)
	if err != nil {
		return err
	}
	for _, names := range old {
		for _, name := range names {
			if !hasLinkedParent(run.Worktree, name) {
				os.Remove(filepath.Join(run.Worktree, filepath.FromSlash(name)))
			}
		}
	}
	guides, err := listGuides(ctx, run.Dir, run.SubDir)
	if err != nil {
		return err
	}
	var names []string
	for _, group := range guides {
		names = append(names, group...)
	}
	slices.Sort(names)
	// what the copy doesn't ignore would end up in the delivery
	visible := dropIgnored(ctx, run.Worktree, nil, names)
	var errs []error
	var count, size int64
	for _, name := range names {
		from, to := filepath.Join(run.Dir, filepath.FromSlash(name)), filepath.Join(run.Worktree, filepath.FromSlash(name))
		info, err := os.Lstat(from)
		if err != nil || !info.Mode().IsRegular() || slices.Contains(visible, name) || fileExists(to) || hasLinkedParent(run.Worktree, name) {
			continue
		}
		if count, size = count+1, size+info.Size(); count > maxGuideFiles || size > maxGuideBytes {
			log.Printf("[office] the instructions and skills of %s are too many to bring them all\n", run.Dir)
			break
		}
		if err := os.MkdirAll(filepath.Dir(to), 0755); err != nil {
			errs = append(errs, err)
			continue
		}
		errs = append(errs, copyFile(from, to, info.Mode().Perm()))
	}
	return errors.Join(errs...)
}

// countSkills is about the ones that belong to the project, whether Git knows them or not.
func countSkills(root string) int {
	names := make(map[string]bool)
	for _, dir := range skillDirs {
		files, _ := filepath.Glob(filepath.Join(root, filepath.FromSlash(dir), "*", "SKILL.md"))
		for _, file := range files {
			names[filepath.Base(filepath.Dir(file))] = true
		}
	}
	return len(names)
}
