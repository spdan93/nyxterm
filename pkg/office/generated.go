// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"crypto/sha256"
	"fmt"
	"path"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The setup and test commands leave files behind, such as coverage reports and installed packages, that many projects
// don't ignore. They aren't the team's work, so they stay on the disk and out of the delivery. Taking them for work
// would also start the tests over after every review, because running the tests changes them again.

const (
	maxGeneratedShown = 5
	maxRetests        = 2
)

// Folders that are never written by hand, left out unless the project already keeps them in Git.
var packageDirs = []string{"node_modules", "__pycache__", ".pytest_cache", ".venv", ".nyc_output", ".gradle", ".playwright-mcp", ".pnpm-store"}

func dirPattern(name string) string {
	return "**/" + name
}

func isGenerated(run *wshrpc.OfficeRun, name string) bool {
	name = strings.TrimSuffix(name, "/")
	return slices.ContainsFunc(run.Generated, func(item string) bool {
		if dir, isPattern := strings.CutPrefix(item, "**/"); isPattern {
			return slices.Contains(strings.Split(name, "/"), dir)
		}
		return name == item || strings.HasPrefix(name, item+"/")
	})
}

// makeExcludes is the list for "git add" with everything except these. A name that starts with **/ is a pattern.
func makeExcludes(names []string) []string {
	specs := []string{":(top)"}
	for _, item := range names {
		if strings.HasPrefix(item, "**/") {
			specs = append(specs, ":(top,exclude,glob)"+item+"/**", ":(top,exclude,glob)"+item)
			continue
		}
		specs = append(specs, ":(top,exclude,literal)"+item)
	}
	return specs
}

// stageWork stages everything except what the commands created. The list goes through stdin because it can be longer
// than a command line may be.
func stageWork(ctx context.Context, run *wshrpc.OfficeRun) error {
	large, err := findLarge(ctx, run)
	if err != nil {
		return err
	}
	specs := makeExcludes(dropIgnored(ctx, run.Worktree, nil, run.Generated, envPlaces.list(run.Worktree), large, run.Submodules))
	_, err = runGitWith(ctx, run.Worktree, nil, strings.Join(specs, "\x00"), "add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul")
	return err
}

// dropIgnored leaves out what .gitignore names anyway. "git add" fails when such a path is mentioned, even to exclude it.
func dropIgnored(ctx context.Context, dir string, env []string, lists ...[]string) []string {
	names := slices.Concat(lists...)
	literal := slices.DeleteFunc(slices.Clone(names), func(name string) bool { return strings.HasPrefix(name, "**/") })
	if len(literal) == 0 {
		return names
	}
	// it ends with an error when nothing is ignored
	out, _ := runGitWith(ctx, dir, env, strings.Join(literal, "\x00")+"\x00", "check-ignore", "-z", "--stdin")
	ignored := splitGitList(out)
	return slices.DeleteFunc(names, func(name string) bool { return slices.Contains(ignored, name) })
}

func listGitFiles(ctx context.Context, dir string, args ...string) ([]string, error) {
	out, err := runGit(ctx, dir, args...)
	if err != nil || out == "" {
		return nil, err
	}
	return splitGitList(out), nil
}

// findPackageDirs returns the patterns of the folders, and of the files with passwords, that this project doesn't keep in Git.
func findPackageDirs(ctx context.Context, run *wshrpc.OfficeRun, env []string) ([]string, error) {
	names := slices.Concat(packageDirs, officeguard.EnvNames)
	for _, file := range findEnvFiles(run.Dir) {
		if name := path.Base(file); !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	args := []string{"ls-files", "-z", "--full-name", "--"}
	for _, name := range names {
		args = append(args, ":(top,glob)"+dirPattern(name)+"/**", ":(top,glob)"+dirPattern(name))
	}
	out, err := runGitWith(ctx, run.Worktree, env, "", args...)
	if err != nil {
		return nil, err
	}
	files := splitGitList(out)
	inGit := make(map[string]bool)
	for _, file := range files {
		for _, word := range strings.Split(file, "/") {
			inGit[word] = true
		}
	}
	var rtn []string
	for _, name := range names {
		if !inGit[name] {
			rtn = append(rtn, dirPattern(name))
		}
	}
	return rtn, nil
}

func listNewFiles(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	names, err := listGitFiles(ctx, run.Worktree, "ls-files", "-z", "--others", "--exclude-standard", "--directory", "--no-empty-directory", "--full-name", ":/")
	if err != nil {
		return nil, err
	}
	var rtn []string
	for _, name := range names {
		if name = strings.TrimSuffix(name, "/"); !isGenerated(run, name) && getLarge(run.Large, name) == nil {
			rtn = append(rtn, name)
		}
	}
	return rtn, nil
}

// leaveOut is called when everything the team did is staged, so whatever differs from that came from a command. New
// files are left out from then on. With restore, files of the project that the command changed go back to how the team
// left them.
func leaveOut(ctx context.Context, run *wshrpc.OfficeRun, restore bool) (added []string, changed []string, err error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	if added, err = listNewFiles(ctx, run); err != nil {
		return nil, nil, err
	}
	if changed, err = listGitFiles(ctx, run.Worktree, "diff", "--name-only", "--no-ext-diff", "--ignore-submodules", "-z"); err != nil {
		return nil, nil, err
	}
	if restore && len(changed) > 0 {
		if _, err := runGitWith(ctx, run.Worktree, nil, strings.Join(changed, "\x00"), "checkout-index", "-f", "-z", "--stdin"); err != nil {
			return nil, nil, err
		}
	}
	return added, changed, nil
}

func shortList(names []string) string {
	if len(names) <= maxGeneratedShown {
		return strings.Join(names, ", ")
	}
	return fmt.Sprintf("%s (+%d)", strings.Join(names[:maxGeneratedShown], ", "), len(names)-maxGeneratedShown)
}

func addGenerated(run *wshrpc.OfficeRun, added []string) {
	if len(added) == 0 {
		return
	}
	run.Generated = append(run.Generated, added...)
	addLog(run, fromOffice, "", fmt.Sprintf("Left out of the delivery, because a command created it: %s.", shortList(added)))
}

func logRestored(run *wshrpc.OfficeRun, changed []string) {
	if len(changed) > 0 {
		addLog(run, fromOffice, "", fmt.Sprintf("A command changed files of the project, so I put them back as they were: %s.", shortList(changed)))
	}
}

// keepFiles brings back files that a command created and that belong to the work after all.
func keepFiles(run *wshrpc.OfficeRun, names []string) {
	for _, name := range cleanList(names) {
		name = strings.TrimSuffix(strings.TrimPrefix(strings.ReplaceAll(name, `\`, "/"), "./"), "/")
		run.Generated = slices.DeleteFunc(run.Generated, func(item string) bool {
			return !strings.HasPrefix(item, "**/") && (item == name || strings.HasPrefix(name, item+"/") || strings.HasPrefix(item, name+"/"))
		})
	}
}

func makeGeneratedSection(run *wshrpc.OfficeRun) []string {
	names := slices.DeleteFunc(slices.Clone(run.Generated), func(item string) bool { return strings.HasPrefix(item, "**/") })
	if len(names) == 0 {
		return nil
	}
	return []string{fmt.Sprintf("# Not part of the delivery\nThe setup or test command created these, so the office leaves them out: %s.\nIf your work really includes one of them, name it in \"keep\" of submit_work.", shortList(names))}
}

// workId stands for everything that is delivered, also what isn't in Git.
func workId(tree string, large []*wshrpc.OfficeLargeFile) string {
	var parts []string
	for _, file := range large {
		if file.Hash != file.Base {
			parts = append(parts, file.Path+"\x00"+file.Hash)
		}
	}
	if len(parts) == 0 {
		return tree
	}
	slices.Sort(parts)
	return fmt.Sprintf("%s+%x", tree, sha256.Sum256([]byte(strings.Join(parts, "\x00"))))
}

// settleTree returns the id of the work to deliver after an agent who only looks at the work was busy. New files came from what
// it ran and are left out.
func (rs *runState) settleTree(ctx context.Context) (string, error) {
	run := rs.snapshot()
	staged, err := gitLine(ctx, run.Worktree, "write-tree")
	if err != nil {
		return "", err
	}
	if staged == run.TestedTree {
		added, _, err := leaveOut(ctx, run, false)
		if err != nil {
			return "", err
		}
		if len(added) > 0 {
			err = rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
				addGenerated(run, added)
				return nil, nil
			})
			if err != nil {
				return "", err
			}
		}
	}
	run = rs.snapshot()
	tree, err := snapshotTree(ctx, run)
	if err != nil {
		return "", err
	}
	large, err := readLarge(ctx, run)
	return workId(tree, large), err
}

// retest starts the tests over because files changed after them. It only does so a few times in a row: something that
// keeps changing files would otherwise never end.
func (rs *runState) retest(run *wshrpc.OfficeRun, reason string) effect {
	if run.Retests >= maxRetests {
		return rs.enterStuck(run, fmt.Sprintf("Files still change after the tests, after %d new runs.", run.Retests),
			"Something changes files of the project every time after the tests passed. Find out what it is: a program left running, or a command that writes to files kept in Git.")
	}
	run.Retests++
	addLog(run, fromOffice, logBad, reason)
	return rs.enterTesting(run)
}
