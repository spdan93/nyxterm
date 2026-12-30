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
	"regexp"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Many people keep the instructions, the skills and the rules of their agents out of Git. The team works on a copy of what
// Git knows, so these are brought next to it. Git goes on ignoring them there, so they are never part of the delivery.

const (
	maxGuideFiles = 1000
	maxGuideBytes = 20 * 1024 * 1024
)

var skillDirs = []string{".claude/skills", ".agents/skills"}

// The hooks and settings of the user protect their project, so the agents work under them as in the user's own terminal.
// Claude Code reads .claude/settings.local.json from the user's folder itself. A copy of it would run each hook twice.
var guidePaths = append([]string{"CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", ".claude/CLAUDE.md", ".claude/rules", ".claude/settings.json", ".claude/hooks",
	".claude/commands", ".claude/agents", ".claude/output-styles", ".mcp.json", ".codex", ".opencode", "opencode.json", "opencode.jsonc"}, skillDirs...)

const claudeDir = ".claude"

// isOwnGuide is about a file right inside .claude, such as a script that a hook of the user's account looks for in every
// project. Folders there can be anything, even whole copies of the project, so only the known ones come along.
func isOwnGuide(name string, dir string) bool {
	base := path.Base(name)
	return path.Dir(name) == dir && !strings.HasPrefix(base, ".") && base != "settings.local.json" && path.Ext(base) != ".lock"
}

// a file in the command of a hook, with what stands for the project's folder
var hookFileRe = regexp.MustCompile(`(?:\$\{?CLAUDE_PROJECT_DIR\}?"?/|\./|(?:^|[\s"'=]))((?:[\w.@-]+/)*[\w.@-]+\.\w+)`)

// listHookFiles returns the scripts that the user's hooks name, which can be anywhere in the project. A script often uses
// others next to it, so its folder comes along.
func listHookFiles(root string) []string {
	var commands []string
	for _, file := range append(claudeSettingFiles(root), filepath.Join(root, ".codex", "hooks.json"), filepath.Join(codexHome(), "hooks.json")) {
		var settings claudeSettings
		readJson(file, &settings)
		for _, groups := range settings.Hooks {
			for _, group := range groups {
				for _, hook := range group.Hooks {
					commands = append(commands, strings.ReplaceAll(hook.Command, filepath.ToSlash(root)+"/", "./"))
				}
			}
		}
	}
	var rtn []string
	for _, command := range commands {
		for _, match := range hookFileRe.FindAllStringSubmatch(command, -1) {
			name := path.Clean(match[1])
			if strings.HasPrefix(name, "..") || !fileExists(filepath.Join(root, filepath.FromSlash(name))) || strings.Contains(name, "node_modules/") {
				continue
			}
			if dir := path.Dir(name); dir != "." {
				name = dir
			}
			if !slices.Contains(rtn, name) {
				rtn = append(rtn, name)
			}
		}
	}
	return rtn
}

// listGuides returns the ignored ones, by the path in guidePaths that they belong to.
func listGuides(ctx context.Context, root string, subDir string, hookFiles []string) (map[string][]string, error) {
	specs := append(slices.Clone(guidePaths), hookFiles...)
	if subDir != "" && subDir != "." {
		for _, name := range guidePaths {
			specs = append(specs, path.Join(subDir, name))
		}
	}
	ownDirs := []string{claudeDir}
	if subDir != "" && subDir != "." {
		ownDirs = append(ownDirs, path.Join(subDir, claudeDir))
	}
	args := []string{"--literal-pathspecs", "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--full-name", "--"}
	names, err := listGitFiles(ctx, root, append(append(args, specs...), ownDirs...)...)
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
		if slices.ContainsFunc(ownDirs, func(dir string) bool { return isOwnGuide(name, dir) }) && !slices.Contains(specs, name) {
			rtn[name] = append(rtn[name], name)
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
	hookFiles := listHookFiles(run.Dir)
	old, err := listGuides(ctx, run.Worktree, run.SubDir, hookFiles)
	if err != nil {
		return err
	}
	for spec, names := range old {
		for _, name := range names {
			if path.Base(path.Dir(spec)) == claudeDir && !slices.Contains(guidePaths, spec) && !fileExists(filepath.Join(run.Dir, filepath.FromSlash(name))) {
				// the agent may have written it because a hook asked for it
				continue
			}
			if !hasLinkedParent(run.Worktree, name) {
				os.Remove(filepath.Join(run.Worktree, filepath.FromSlash(name)))
			}
		}
	}
	guides, err := listGuides(ctx, run.Dir, run.SubDir, hookFiles)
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
