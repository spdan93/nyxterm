// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A goal can start in any folder: an empty one, one without Git, or one with changes that have no commit yet. The team
// starts from a picture of the files as they are, which is a commit that is on none of the user's branches. Taking it
// uses an index of its own, so the user's files, branches and staged changes stay as they are.

const (
	maxListed = 30
	refBefore = "refs/nyxterm/before/"
)

var errMerging = errors.New("This project is in the middle of a merge. Finish it first.")

func runGitWith(ctx context.Context, dir string, env []string, input string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", dir}, args...)...)
	cmd.Env = append(append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "LC_ALL=C"), append(gitPlace(dir), env...)...)
	var stdout, stderr bytes.Buffer
	if input != "" {
		cmd.Stdin = strings.NewReader(input)
	}
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	cmd.WaitDelay = killWaitDelay
	err := cmd.Run()
	if err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = strings.TrimSpace(stdout.String())
		}
		return stdout.String(), fmt.Errorf("git %s: %w: %s", args[0], err, tailText(msg, 2000))
	}
	return stdout.String(), nil
}

// gitIdentity stands in for a user who never told Git their name, because Git makes no commit without one.
func gitIdentity(ctx context.Context, dir string) []string {
	if _, err := runGitWith(ctx, dir, nil, "", "var", "GIT_COMMITTER_IDENT"); err == nil {
		return nil
	}
	return []string{"GIT_AUTHOR_NAME=NyxTerm Office", "GIT_AUTHOR_EMAIL=office@nyxterm.invalid",
		"GIT_COMMITTER_NAME=NyxTerm Office", "GIT_COMMITTER_EMAIL=office@nyxterm.invalid"}
}

type projectFolder struct {
	dir    string // what the user picked
	root   string
	isRepo bool
	repos  []string // when it isn't one itself
}

func (pf *projectFolder) findCommands() *projectCommands {
	if len(pf.repos) == 0 {
		return findCommands(pf.dir)
	}
	return findGroupCommands(pf.root, chooseRepos(pf.repos, loadProject(pf.root).SkipRepos))
}

// findProject says which folder is the project. A folder that the repository around it ignores is a project of its own,
// and so is one in a home folder that is kept in Git.
func findProject(ctx context.Context, path string) (*projectFolder, error) {
	path, err := openRemote(ctx, path, false)
	if err != nil {
		return nil, err
	}
	dir, err := wavebase.ExpandHomeDir(strings.TrimSpace(path))
	if err != nil || !filepath.IsAbs(dir) {
		return nil, errors.New("Enter the full path of a project folder.")
	}
	if finfo, err := os.Stat(dir); err != nil || !finfo.IsDir() {
		return nil, errors.New("This folder doesn't exist.")
	}
	if real, err := filepath.EvalSymlinks(dir); err == nil {
		dir = real
	}
	home := wavebase.GetHomeDir()
	if real, err := filepath.EvalSymlinks(home); err == nil {
		home = real
	}
	if dir == home || filepath.Dir(dir) == dir {
		return nil, errors.New("Choose a folder for the project, not the one with everything on this computer.")
	}
	if _, err := exec.LookPath("git"); err != nil {
		return nil, errors.New("Git isn't installed on this computer. The office needs it to work on a separate copy.")
	}
	if gitPlace(dir) != nil {
		return &projectFolder{dir: dir, root: dir, repos: listRepos(dir)}, nil
	}
	root, err := gitLine(ctx, dir, "rev-parse", "--show-toplevel")
	if err != nil {
		if strings.Contains(err.Error(), "not a git repository") {
			folder := &projectFolder{dir: dir, root: dir}
			if !isRemote(dir) {
				folder.repos = listRepos(dir)
			}
			return folder, nil
		}
		return nil, err
	}
	if real, err := filepath.EvalSymlinks(root); err == nil {
		root = real
	}
	if root == home {
		return &projectFolder{dir: dir, root: dir}, nil
	}
	if dir != root {
		if _, err := gitLine(ctx, dir, "check-ignore", "-q", "."); err == nil {
			return &projectFolder{dir: dir, root: dir}, nil
		}
	}
	return &projectFolder{dir: dir, root: root, isRepo: true}, nil
}

func getHead(ctx context.Context, dir string) string {
	head, _ := gitLine(ctx, dir, "rev-parse", "--verify", "--quiet", "HEAD^{commit}")
	return head
}

// projectPicture is what the files of a folder are right now.
type projectPicture struct {
	tree    string
	large   []string // too big for Git
	nested  []string // repositories inside this one
	leftOut []string // packages and passwords that no .gitignore mentions
}

// newFilesOf lists what isn't in Git, apart from what the project ignores. env can point to another index.
func newFilesOf(ctx context.Context, root string, env []string) (*projectPicture, []string, error) {
	unmerged, err := runGitWith(ctx, root, env, "", "ls-files", "--unmerged")
	if err != nil {
		return nil, nil, err
	}
	if unmerged != "" {
		return nil, nil, errMerging
	}
	run := &wshrpc.OfficeRun{Dir: root, Worktree: root}
	patterns, err := findPackageDirs(ctx, run, env)
	if err != nil {
		return nil, nil, err
	}
	run.Generated = patterns
	out, err := runGitWith(ctx, root, env, "", "ls-files", "-z", "--others", "--exclude-standard", "--full-name", ":/")
	if err != nil {
		return nil, nil, err
	}
	picture := &projectPicture{}
	for _, name := range splitGitList(out) {
		if isGenerated(run, name) {
			picture.addLeftOut(patterns, name)
			continue
		}
		if strings.HasSuffix(name, "/") {
			picture.nested = append(picture.nested, strings.TrimSuffix(name, "/"))
			continue
		}
		if finfo, err := os.Lstat(filepath.Join(root, filepath.FromSlash(name))); err == nil && finfo.Mode().IsRegular() && finfo.Size() > maxGitFileSize {
			picture.large = append(picture.large, name)
		}
	}
	return picture, patterns, nil
}

func (pp *projectPicture) addLeftOut(patterns []string, name string) {
	words := strings.Split(strings.TrimSuffix(name, "/"), "/")
	for idx, word := range words {
		if slices.Contains(patterns, dirPattern(word)) {
			if item := strings.Join(words[:idx+1], "/"); !slices.Contains(pp.leftOut, item) {
				pp.leftOut = append(pp.leftOut, item)
			}
			return
		}
	}
}

func makeTempIndex() (string, func(), error) {
	dir, err := os.MkdirTemp("", "nyxterm-office-")
	if err != nil {
		return "", nil, err
	}
	return filepath.Join(dir, "index"), func() { os.RemoveAll(dir) }, nil
}

// takePicture stores the files in Git's own storage, without a trace in the user's branches or index.
func takePicture(ctx context.Context, root string) (*projectPicture, error) {
	index, removeIndex, err := makeTempIndex()
	if err != nil {
		return nil, err
	}
	defer removeIndex()
	// with a copy of the user's index, only files that changed are read
	if name, err := gitLine(ctx, root, "rev-parse", "--git-path", "index"); err == nil {
		if !filepath.IsAbs(name) {
			name = filepath.Join(root, name)
		}
		if err := copyFile(name, index, 0600); err != nil && !os.IsNotExist(err) {
			return nil, err
		}
	}
	env := []string{"GIT_INDEX_FILE=" + index}
	picture, patterns, err := newFilesOf(ctx, root, env)
	if err != nil {
		return nil, err
	}
	specs := makeExcludes(dropIgnored(ctx, root, env, patterns, picture.large, picture.nested, envPlaces.list(root)))
	if _, err := runGitWith(ctx, root, env, strings.Join(specs, "\x00"), "add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"); err != nil {
		return nil, err
	}
	tree, err := runGitWith(ctx, root, env, "", "write-tree")
	picture.tree = strings.TrimSpace(tree)
	return picture, err
}

func copyFile(from string, to string, perm os.FileMode) error {
	source, err := os.Open(from)
	if err != nil {
		return err
	}
	defer source.Close()
	target, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, perm)
	if err != nil {
		return err
	}
	_, err = io.Copy(target, source)
	return errors.Join(err, target.Close())
}

func commitTree(ctx context.Context, dir string, tree string, message string, parents ...string) (string, error) {
	args := []string{"commit-tree", tree, "-m", message}
	for _, parent := range parents {
		args = append(args, "-p", parent)
	}
	out, err := runGitWith(ctx, dir, gitIdentity(ctx, dir), "", args...)
	return strings.TrimSpace(out), err
}

// takeBase returns the commit that stands for the project as it is now. It is the last commit when nothing changed since.
func takeBase(ctx context.Context, root string) (commit string, head string, picture *projectPicture, err error) {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	picture, err = takePicture(ctx, root)
	if err != nil {
		return "", "", nil, err
	}
	head = getHead(ctx, root)
	var parents []string
	if head != "" {
		parents = append(parents, head)
		if tree, err := gitLine(ctx, root, "rev-parse", head+"^{tree}"); err != nil || tree == picture.tree {
			return head, head, picture, err
		}
	}
	commit, err = commitTree(ctx, root, picture.tree, "The project as it was when the office started", parents...)
	return commit, head, picture, err
}

// startBase finds out where the goal starts from. It is kept in the run, so that it only happens once.
func (rs *runState) startBase(ctx context.Context) error {
	run := rs.snapshot()
	if run.BaseCommit != "" {
		return nil
	}
	isNew := false
	if err := refreshMirror(ctx, run.Dir); err != nil {
		return err
	}
	if isGroup(run) {
		return rs.startGroupBase(ctx)
	}
	project, err := findProject(ctx, run.Dir)
	if err != nil {
		return err
	}
	if !project.isRepo {
		if _, err := runGit(ctx, run.Dir, "init", "-q"); err != nil {
			return err
		}
		isNew = true
	}
	if err := applyLocal(ctx, run.Dir, loadProject(run.Dir).Local); err != nil {
		return err
	}
	local, _ := readKept(ctx, run.Dir)
	commit, head, picture, err := takeBase(ctx, run.Dir)
	if err != nil {
		return err
	}
	large, err := storeBaseFiles(run.Dir, picture.large)
	if err != nil {
		return err
	}
	branch, _ := gitLine(ctx, run.Dir, "symbolic-ref", "--short", "-q", "HEAD")
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.BaseCommit, run.BaseHead, run.BaseBranch, run.Large = commit, head, branch, large
		run.Local = local
		if isNew {
			addLog(run, fromOffice, "", "I turned Git on in this folder, because the office needs it. Your files stay as they are.")
		}
		if head != "" && commit != head {
			addLog(run, fromOffice, "", "The team starts from your files as they are now, with the changes that have no commit yet.")
		}
		return nil, nil
	})
}

func (rs *runState) startGroupBase(ctx context.Context) error {
	run := rs.snapshot()
	if err := prepareGroup(ctx, run.Dir); err != nil {
		return err
	}
	commit, picture, repos, err := takeGroupBase(ctx, run)
	if err != nil {
		return err
	}
	large, err := storeBaseFiles(run.Dir, picture.large)
	if err != nil {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.BaseCommit, run.Repos, run.Large, run.Local = commit, repos, large, true
		addLog(run, fromOffice, "", fmt.Sprintf("The team works on several repositories in this goal: %s.", strings.Join(repoNames(run), ", ")))
		if slices.ContainsFunc(repos, func(repo *wshrpc.OfficeRepo) bool { return repo.BaseHead != "" && repo.BaseCommit != repo.BaseHead }) {
			addLog(run, fromOffice, "", "The team starts from your files as they are now, with the changes that have no commit yet.")
		}
		return nil, nil
	})
}

// describeProject fills in what the user should know before the start.
func describeProject(ctx context.Context, project *projectFolder, info *wshrpc.OfficeProjectInfo) error {
	var env []string
	if !project.isRepo {
		dir, err := os.MkdirTemp("", "nyxterm-office-")
		if err != nil {
			return err
		}
		defer os.RemoveAll(dir)
		if _, err := runGit(ctx, dir, "init", "-q", "--bare"); err != nil {
			return err
		}
		env = []string{"GIT_DIR=" + dir, "GIT_WORK_TREE=" + project.root, "GIT_INDEX_FILE=" + filepath.Join(dir, "index")}
	}
	picture, _, err := newFilesOf(ctx, project.root, env)
	if err != nil {
		return err
	}
	if len(project.repos) > 0 {
		info.Skills, info.LeftOut, info.Large = countSkills(project.root), capList(picture.leftOut), capList(picture.large)
		return describeGroup(ctx, project, info)
	}
	info.Skills = countSkills(project.root)
	info.Nested = capList(picture.nested)
	info.LeftOut = capList(picture.leftOut)
	info.Large = capList(append(picture.large, remotes.getLarge(project.root)...))
	if !project.isRepo {
		info.State = wshrpc.OfficeProject_NoGit
		return nil
	}
	guides, err := listGuides(ctx, project.root, "", nil)
	if err != nil {
		return err
	}
	info.Guides = slices.Sorted(maps.Keys(guides))
	info.State = wshrpc.OfficeProject_Clean
	if getHead(ctx, project.root) == "" {
		info.State = wshrpc.OfficeProject_NoCommit
	} else if status, err := gitLine(ctx, project.root, "status", "--porcelain"); err != nil {
		return err
	} else if status != "" {
		info.State = wshrpc.OfficeProject_Changed
	}
	info.Submodules = capList(listSubmodules(ctx, project.root))
	ignored, err := listGitFiles(ctx, project.root, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory", "--full-name", ":/")
	if err != nil {
		return err
	}
	known := &wshrpc.OfficeRun{Generated: allPatterns()}
	for _, name := range ignored {
		isGuide := slices.ContainsFunc(info.Guides, func(guide string) bool { return name == guide || strings.HasPrefix(guide+"/", name) })
		if !isGuide && !isGenerated(known, name) && !isBuildOutput(name) && !isDotFile(strings.TrimSuffix(name, "/")) {
			info.Ignored = append(info.Ignored, name)
		}
	}
	info.Ignored = capList(info.Ignored)
	return nil
}

func allPatterns() []string {
	var rtn []string
	for _, name := range slices.Concat(packageDirs, officeguard.EnvNames) {
		rtn = append(rtn, dirPattern(name))
	}
	return rtn
}

func capList(names []string) []string {
	if len(names) > maxListed {
		return append(slices.Clone(names[:maxListed]), "…")
	}
	return names
}

// What nobody misses in the team's copy, because building the project makes it again.
var buildDirs = []string{"dist", "build", "out", "target", "coverage", "bin", "obj", "tmp", "logs", "log", ".next", ".nuxt", ".turbo", ".cache",
	".idea", ".vscode", ".DS_Store", "Thumbs.db", ".mypy_cache", ".ruff_cache", ".eslintcache", ".parcel-cache", ".svelte-kit", ".vercel", "vendor", "Pods", "DerivedData"}

func isBuildOutput(name string) bool {
	base := filepath.Base(strings.TrimSuffix(name, "/"))
	return slices.Contains(buildDirs, base) || strings.HasSuffix(base, ".log") || strings.HasSuffix(base, ".pyc") || strings.HasSuffix(base, ".tsbuildinfo")
}

func listSubmodules(ctx context.Context, dir string) []string {
	out, err := runGit(ctx, dir, "ls-files", "-z", "--stage", "--full-name", ":/")
	if err != nil {
		return nil
	}
	var rtn []string
	for _, line := range splitGitList(out) {
		if meta, name, ok := strings.Cut(line, "\t"); ok && strings.HasPrefix(meta, "160000 ") {
			rtn = append(rtn, name)
		}
	}
	return rtn
}

// fillSubmodules brings the files of the submodules into the copy. They come from the user's own folder, so this needs
// neither the network nor a password.
func fillSubmodules(ctx context.Context, run *wshrpc.OfficeRun) []string {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	var missing []string
	for _, name := range listSubmodules(ctx, run.Worktree) {
		source, target := filepath.Join(run.Dir, filepath.FromSlash(name)), filepath.Join(run.Worktree, filepath.FromSlash(name))
		if fileExists(filepath.Join(target, ".git")) {
			continue
		}
		commit, err := gitLine(ctx, run.Worktree, "rev-parse", ":"+name)
		if err == nil && fileExists(filepath.Join(source, ".git")) {
			_, err = runGit(ctx, run.Worktree, "clone", "-q", "--no-checkout", "--local", source, target)
			if err == nil {
				_, err = runGit(ctx, target, "checkout", "-q", "--detach", commit)
			}
		} else if err == nil {
			err = os.ErrNotExist
		}
		if err != nil {
			missing = append(missing, name)
		}
	}
	return missing
}

// mergeTrees puts the changes of two sides together, without touching any file of the user. The files where both changed
// the same lines come back with conflict marks in them.
func mergeTrees(ctx context.Context, dir string, base string, ours string, theirs string) (tree string, conflicts []string, err error) {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	var commits []string
	for idx, rev := range []string{base, ours, theirs} {
		id, err := gitLine(ctx, dir, "rev-parse", "--verify", rev+"^{tree}")
		if err != nil {
			return "", nil, err
		}
		// commits of their own, so that Git finds the right start whatever the real ones descend from
		commit, err := commitTree(ctx, dir, id, []string{"start", "yours", "team"}[idx], commits[:min(idx, 1)]...)
		if err != nil {
			return "", nil, err
		}
		commits = append(commits, commit)
	}
	if oldGitMerge {
		return mergeInCopy(ctx, dir, commits)
	}
	out, err := runGitWith(ctx, dir, nil, "", "merge-tree", "--write-tree", "--name-only", "-z", "--no-messages", commits[1], commits[2])
	items := splitGitList(out)
	var exitErr *exec.ExitError
	if err != nil && (!errors.As(err, &exitErr) || exitErr.ExitCode() != 1 || len(items) < 2) {
		// Git before 2.38
		return mergeInCopy(ctx, dir, commits)
	}
	return items[0], items[1:], nil
}

var oldGitMerge = false

func mergeInCopy(ctx context.Context, dir string, commits []string) (string, []string, error) {
	copyDir := filepath.Join(wavebase.GetHomeDir(), worktreeRootName, "merge-"+uuid.NewString()[:8])
	if _, err := runGit(ctx, dir, "worktree", "add", "--detach", copyDir, commits[1]); err != nil {
		return "", nil, err
	}
	defer func() {
		runGit(context.Background(), dir, "worktree", "remove", "--force", copyDir)
	}()
	_, mergeErr := runGitWith(ctx, copyDir, gitIdentity(ctx, dir), "", "merge", "--no-commit", "--no-ff", commits[2])
	conflicts, err := listGitFiles(ctx, copyDir, "diff", "--name-only", "--diff-filter=U", "-z")
	if err != nil {
		return "", nil, err
	}
	if mergeErr != nil && len(conflicts) == 0 {
		return "", nil, mergeErr
	}
	if _, err := runGit(ctx, copyDir, "add", "-A"); err != nil {
		return "", nil, err
	}
	tree, err := gitLine(ctx, copyDir, "write-tree")
	return tree, conflicts, err
}

func findTouchedSubmodules(ctx context.Context, run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, name := range run.Submodules {
		dir := filepath.Join(run.Worktree, filepath.FromSlash(name))
		if !fileExists(filepath.Join(dir, ".git")) {
			continue
		}
		status, err := gitLine(ctx, dir, "status", "--porcelain")
		wanted, wantedErr := gitLine(ctx, run.Worktree, "rev-parse", ":"+name)
		if err == nil && wantedErr == nil && (status != "" || getHead(ctx, dir) != wanted) {
			rtn = append(rtn, name)
		}
	}
	return rtn
}
