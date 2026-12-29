// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"crypto/sha1"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Some projects are a folder with several repositories, such as one for the server and one for the screens. For the team
// it is one project: the office keeps a storage of its own that has the files of all of them, so that one plan, one copy,
// one round of tests and one review cover everything. The user's repositories only see the end: each one that changed gets
// a commit of its own, with its own hooks and its own history, on a branch with the same name everywhere.

const (
	groupsDir     = "folders"
	repoCopiesDir = "repos"
	groupRootKey  = "office.root"
	maxRepos      = 12
	maxRepoDepth  = 3
	maxRepoSearch = 4000
	maxReposShown = 60
)

var errNoRepos = errors.New("Choose at least one repository of this folder for the team.")
var errManyRepos = fmt.Errorf("This folder has more than %d repositories. Choose the ones for the team under Project.", maxRepos)

func isGroup(run *wshrpc.OfficeRun) bool {
	return len(run.Repos) > 0
}

func shortHash(text string) string {
	sum := sha1.Sum([]byte(text))
	return fmt.Sprintf("%x", sum[:4])
}

// groupGitDir is outside of the user's folder, which stays without a trace of the office.
func groupGitDir(root string) string {
	return filepath.Join(getCopiesDir(), groupsDir, fmt.Sprintf("%s-%s.git", filepath.Base(root), shortHash(root)))
}

type placeBook struct {
	lock  sync.Mutex
	items map[string][]string
}

func (pb *placeBook) get(dir string) []string {
	pb.lock.Lock()
	defer pb.lock.Unlock()
	return pb.items[dir]
}

func (pb *placeBook) set(dir string, gitDir string) {
	pb.lock.Lock()
	defer pb.lock.Unlock()
	pb.items[dir] = placeEnv(dir, gitDir)
}

// the folders of the repositories inside the team's copies. Git sees the copy as one project, and only the office itself
// looks at such a folder as the repository that it comes from.
var repoPlaces = &placeBook{items: make(map[string][]string)}

func placeEnv(dir string, gitDir string) []string {
	return []string{"GIT_DIR=" + gitDir, "GIT_WORK_TREE=" + dir}
}

// gitPlace tells Git where the storage of a folder is when it isn't in the folder itself.
func gitPlace(dir string) []string {
	if env := repoPlaces.get(dir); env != nil {
		return env
	}
	gitDir := groupGitDir(dir)
	if !fileExists(gitDir) || fileExists(filepath.Join(dir, ".git")) {
		return nil
	}
	return placeEnv(dir, gitDir)
}

// listRepos finds the repositories of a folder that isn't one itself.
func listRepos(root string) []string {
	var rtn []string
	seen := 0
	filepath.WalkDir(root, func(name string, entry fs.DirEntry, err error) error {
		if err != nil || !entry.IsDir() {
			return nil
		}
		if name == root {
			return nil
		}
		if seen++; seen > maxRepoSearch || len(rtn) >= maxReposShown {
			return filepath.SkipAll
		}
		// the last ones would do something in a command
		if strings.HasPrefix(entry.Name(), ".") || strings.ContainsAny(entry.Name(), "\"$`%\n\\") || slices.Contains(packageDirs, entry.Name()) || slices.Contains(buildDirs, entry.Name()) {
			return filepath.SkipDir
		}
		rel, err := filepath.Rel(root, name)
		if err != nil {
			return filepath.SkipDir
		}
		if fileExists(filepath.Join(name, ".git")) {
			rtn = append(rtn, filepath.ToSlash(rel))
			return filepath.SkipDir
		}
		if strings.Count(rel, string(filepath.Separator)) >= maxRepoDepth-1 {
			return filepath.SkipDir
		}
		return nil
	})
	return rtn
}

// chooseRepos leaves out the ones that the user doesn't want in the goals of this folder.
func chooseRepos(repos []string, skipped []string) []string {
	return slices.DeleteFunc(slices.Clone(repos), func(name string) bool { return slices.Contains(skipped, name) })
}

func makeRepos(root string, repos []string) ([]*wshrpc.OfficeRepo, error) {
	if len(repos) == 0 {
		return nil, nil
	}
	chosen := chooseRepos(repos, loadProject(root).SkipRepos)
	if len(chosen) == 0 {
		return nil, errNoRepos
	}
	if len(chosen) > maxRepos {
		return nil, errManyRepos
	}
	var rtn []*wshrpc.OfficeRepo
	for _, name := range chosen {
		rtn = append(rtn, &wshrpc.OfficeRepo{Path: name})
	}
	return rtn, nil
}

func repoNames(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, repo := range run.Repos {
		rtn = append(rtn, repo.Path)
	}
	return rtn
}

func getRepo(run *wshrpc.OfficeRun, name string) *wshrpc.OfficeRepo {
	idx := slices.IndexFunc(run.Repos, func(repo *wshrpc.OfficeRepo) bool { return repo.Path == name })
	if idx < 0 {
		return nil
	}
	return run.Repos[idx]
}

func joinPath(dir string, name string) string {
	return filepath.Join(dir, filepath.FromSlash(name))
}

func prepareGroup(ctx context.Context, root string) error {
	gitDir := groupGitDir(root)
	if fileExists(gitDir) {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(gitDir), 0700); err != nil {
		return err
	}
	if _, err := runGit(ctx, filepath.Dir(gitDir), "init", "-q", "--bare", gitDir); err != nil {
		return err
	}
	configs := [][2]string{
		{groupRootKey, root},
		// pictures of the folder are on no branch, and Git would clear them away while a goal still needs them
		{"gc.auto", "0"},
		// the user's hooks belong to the commits in their own repositories
		{"core.hooksPath", filepath.ToSlash(filepath.Join(gitDir, "hooks"))},
		// the large files of the repositories stay where they are. The team sees what stands for them.
		{"filter.lfs.smudge", "cat"}, {"filter.lfs.clean", "cat"}, {"filter.lfs.process", ""}, {"filter.lfs.required", "false"},
	}
	for _, config := range configs {
		if _, err := runGit(ctx, root, "config", config[0], config[1]); err != nil {
			os.RemoveAll(gitDir)
			return err
		}
	}
	// the office carries the .office folder itself, because no repository has it
	if err := applyLocal(ctx, root, true); err != nil {
		os.RemoveAll(gitDir)
		return err
	}
	return nil
}

// importTree copies the files of a repository into the storage of its folder, without its history.
func importTree(ctx context.Context, root string, name string, tree string) error {
	dir := joinPath(root, name)
	commit, err := commitTree(ctx, dir, tree, "Files for the office")
	if err != nil {
		return err
	}
	_, err = runGit(ctx, dir, "-c", "push.negotiate=false", "-c", "push.gpgSign=false", "-c", "push.followTags=false", "push", "-q", "--no-verify",
		"--recurse-submodules=no", groupGitDir(root), "+"+commit+":refs/office/"+shortHash(name))
	return err
}

// composeTree puts the files of the repositories next to the ones that belong to none.
func composeTree(ctx context.Context, root string, rootTree string, trees map[string]string) (string, error) {
	index, removeIndex, err := makeTempIndex()
	if err != nil {
		return "", err
	}
	defer removeIndex()
	env := []string{"GIT_INDEX_FILE=" + index}
	if _, err := runGitWith(ctx, root, env, "", "read-tree", rootTree); err != nil {
		return "", err
	}
	for name, tree := range trees {
		if _, err := runGitWith(ctx, root, env, "", "rm", "-r", "-q", "-f", "--cached", "--ignore-unmatch", "--", ":(top,literal)"+name); err != nil {
			return "", err
		}
		if _, err := runGitWith(ctx, root, env, "", "read-tree", "--prefix="+name+"/", tree); err != nil {
			return "", err
		}
	}
	tree, err := runGitWith(ctx, root, env, "", "write-tree")
	return strings.TrimSpace(tree), err
}

func (pp *projectPicture) addRepo(name string, other *projectPicture) {
	for _, list := range []struct {
		to   *[]string
		from []string
	}{{&pp.large, other.large}, {&pp.nested, other.nested}, {&pp.leftOut, other.leftOut}} {
		for _, item := range list.from {
			*list.to = append(*list.to, path.Join(name, item))
		}
	}
}

// takeGroupPicture is what the folder is right now, with every repository that the team works on. pictures can have the
// ones that were taken already.
func takeGroupPicture(ctx context.Context, run *wshrpc.OfficeRun, pictures map[string]*projectPicture) (*projectPicture, error) {
	rtn, err := takePicture(ctx, run.Dir)
	if err != nil {
		return nil, err
	}
	rtn.nested = slices.DeleteFunc(rtn.nested, func(name string) bool { return getRepo(run, name) != nil })
	trees := make(map[string]string)
	for _, repo := range run.Repos {
		picture := pictures[repo.Path]
		if picture == nil {
			if picture, err = takePicture(ctx, joinPath(run.Dir, repo.Path)); err != nil {
				return nil, fmt.Errorf("%s: %w", repo.Path, err)
			}
		}
		if err := importTree(ctx, run.Dir, repo.Path, picture.tree); err != nil {
			return nil, fmt.Errorf("%s: %w", repo.Path, err)
		}
		trees[repo.Path] = picture.tree
		rtn.addRepo(repo.Path, picture)
	}
	rtn.tree, err = composeTree(ctx, run.Dir, rtn.tree, trees)
	return rtn, err
}

// takeRunPicture is about the user's folder of a goal.
func takeRunPicture(ctx context.Context, run *wshrpc.OfficeRun) (*projectPicture, error) {
	if isGroup(run) {
		return takeGroupPicture(ctx, run, nil)
	}
	return takePicture(ctx, run.Dir)
}

// takeGroupBase returns the commit in the storage that stands for the whole folder, and where each repository is now. A
// repository with an open pull request goes on from what is on the server.
func takeGroupBase(ctx context.Context, run *wshrpc.OfficeRun) (string, *projectPicture, []*wshrpc.OfficeRepo, error) {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	var repos []*wshrpc.OfficeRepo
	pictures := make(map[string]*projectPicture)
	for _, repo := range run.Repos {
		next := *repo
		view := viewRepo(run, repo)
		var err error
		if hasOpenPr(repo.Pr) {
			if next.MergeParent, err = fetchBase(ctx, view); err != nil {
				return "", nil, nil, fmt.Errorf("%s: %w", repo.Path, err)
			}
			tree, err := gitLine(ctx, view.Dir, "rev-parse", next.MergeParent+"^{tree}")
			if err != nil {
				return "", nil, nil, err
			}
			next.BaseCommit = next.MergeParent
			pictures[repo.Path] = &projectPicture{tree: tree}
			repos = append(repos, &next)
			continue
		}
		var picture *projectPicture
		if next.BaseCommit, next.BaseHead, picture, err = takeBase(ctx, view.Dir); err != nil {
			return "", nil, nil, fmt.Errorf("%s: %w", repo.Path, err)
		}
		next.BaseBranch, _ = gitLine(ctx, view.Dir, "symbolic-ref", "--short", "-q", "HEAD")
		next.Commit, next.NewCommits, next.Merged = "", 0, false
		pictures[repo.Path] = picture
		repos = append(repos, &next)
	}
	picture, err := takeGroupPicture(ctx, run, pictures)
	if err != nil {
		return "", nil, nil, err
	}
	commit, err := commitTree(ctx, run.Dir, picture.tree, "The folder as it was when the office started")
	return commit, picture, repos, err
}

// inRepo returns the names of a list that are inside of a repository, as the repository itself calls them.
func inRepo(names []string, repo string) []string {
	var rtn []string
	for _, name := range names {
		if strings.HasPrefix(name, "**/") {
			rtn = append(rtn, name)
		} else if rest, ok := strings.CutPrefix(name, repo+"/"); ok {
			rtn = append(rtn, rest)
		}
	}
	return rtn
}

// viewRepo is the goal as one of the repositories sees it. It is only for reading.
func viewRepo(run *wshrpc.OfficeRun, repo *wshrpc.OfficeRepo) *wshrpc.OfficeRun {
	rtn := *run
	rtn.Repos, rtn.SubDir, rtn.Local = nil, "", false
	rtn.Dir, rtn.Worktree = joinPath(run.Dir, repo.Path), joinPath(run.Worktree, repo.Path)
	rtn.BaseCommit, rtn.BaseHead, rtn.BaseBranch = repo.BaseCommit, repo.BaseHead, repo.BaseBranch
	rtn.Commit, rtn.MergeParent, rtn.Pr = repo.Commit, repo.MergeParent, repo.Pr
	rtn.Generated, rtn.Submodules = inRepo(run.Generated, repo.Path), inRepo(run.Submodules, repo.Path)
	rtn.Large = nil
	for _, file := range run.Large {
		if name, ok := strings.CutPrefix(file.Path, repo.Path+"/"); ok {
			item := *file
			item.Path = name
			rtn.Large = append(rtn.Large, &item)
		}
	}
	return &rtn
}

func hasOpenPr(pr *wshrpc.OfficePr) bool {
	return pr != nil && pr.Remote != "" && pr.State != wshrpc.OfficePr_Merged && pr.State != wshrpc.OfficePr_Closed
}

func repoCopyDir(run *wshrpc.OfficeRun, repo *wshrpc.OfficeRepo) string {
	return filepath.Join(getCopiesDir(), repoCopiesDir, fmt.Sprintf("%s-%s", shortHash(run.RunId), shortHash(repo.Path)))
}

// openRepo makes the folder of a repository in the team's copy a place where that repository can commit. The storage for it
// is one more worktree of the user's repository, without any files in it.
func openRepo(ctx context.Context, run *wshrpc.OfficeRun, repo *wshrpc.OfficeRepo) (*wshrpc.OfficeRun, error) {
	view, dir := viewRepo(run, repo), repoCopyDir(run, repo)
	if err := os.MkdirAll(view.Worktree, 0755); err != nil {
		return nil, err
	}
	if !fileExists(filepath.Join(dir, ".git")) {
		if err := os.MkdirAll(filepath.Dir(dir), 0700); err != nil {
			return nil, err
		}
		runGit(ctx, view.Dir, "worktree", "prune")
		// the branch moves with every delivery, which must not happen under the feet of the user
		if list, err := runGit(ctx, view.Dir, "worktree", "list", "--porcelain"); err != nil || slices.Contains(strings.Split(list, "\n"), "branch refs/heads/"+run.Branch) {
			return nil, errors.Join(err, fmt.Errorf("your folder is on the branch %s of the team. Switch to another one and try again", run.Branch))
		}
		if _, err := runGit(ctx, view.Dir, "worktree", "add", "-q", "--no-checkout", "--detach", dir, repo.BaseCommit); err != nil {
			return nil, err
		}
	}
	gitDir, err := gitLine(ctx, dir, "rev-parse", "--absolute-git-dir")
	if err != nil {
		return nil, err
	}
	repoPlaces.set(view.Worktree, gitDir)
	return view, nil
}

// takeRepoBranch is for commits and for hooks, which can look at the name of the branch.
func takeRepoBranch(ctx context.Context, view *wshrpc.OfficeRun) error {
	branch := "refs/heads/" + view.Branch
	if _, err := gitLine(ctx, view.Worktree, "rev-parse", "--verify", "--quiet", branch); err != nil || !hasOpenPr(view.Pr) {
		// without a pull request there is one commit, which every delivery makes again
		if _, err := runGit(ctx, view.Worktree, "update-ref", branch, view.BaseCommit); err != nil {
			return err
		}
	}
	if _, err := runGit(ctx, view.Worktree, "symbolic-ref", "HEAD", branch); err != nil {
		return err
	}
	index, err := gitLine(ctx, view.Worktree, "rev-parse", "--path-format=absolute", "--git-path", "index")
	if err != nil || fileExists(index) {
		return err
	}
	_, err = runGit(ctx, view.Worktree, "read-tree", "HEAD")
	return err
}

// leaveRepoBranch keeps the repositories that the goal doesn't touch without a branch of the office.
func leaveRepoBranch(ctx context.Context, view *wshrpc.OfficeRun) {
	branch := "refs/heads/" + view.Branch
	if head, _ := gitLine(ctx, view.Worktree, "symbolic-ref", "-q", "HEAD"); head != branch {
		return
	}
	if _, err := runGit(ctx, view.Worktree, "update-ref", "--no-deref", "HEAD", view.BaseCommit); err != nil {
		return
	}
	runGit(ctx, view.Worktree, "update-ref", "-d", branch)
}

// findChangedRepos also returns the files that are in none of the repositories.
func findChangedRepos(ctx context.Context, run *wshrpc.OfficeRun, tree string) (map[string]bool, []string, error) {
	names, err := listGitFiles(ctx, run.Worktree, "diff", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", run.BaseCommit, tree)
	if err != nil {
		return nil, nil, err
	}
	changed := make(map[string]bool)
	for _, file := range run.Large {
		if file.Base != file.Hash {
			names = append(names, file.Path)
		}
	}
	var outside []string
	for _, name := range names {
		idx := slices.IndexFunc(run.Repos, func(repo *wshrpc.OfficeRepo) bool { return name == repo.Path || strings.HasPrefix(name, repo.Path+"/") })
		if idx >= 0 {
			changed[run.Repos[idx].Path] = true
		} else if !isDotFile(name) {
			outside = append(outside, name)
		}
	}
	return changed, outside, nil
}

// eachChangedRepo runs fn for every repository with something to commit, as that repository.
func eachChangedRepo(ctx context.Context, run *wshrpc.OfficeRun, fn func(repo *wshrpc.OfficeRepo, view *wshrpc.OfficeRun) error) ([]string, error) {
	tree, err := snapshotTree(ctx, run)
	if err != nil {
		return nil, err
	}
	changed, outside, err := findChangedRepos(ctx, run, tree)
	if err != nil {
		return nil, err
	}
	for _, repo := range run.Repos {
		if !changed[repo.Path] && repo.MergeParent == "" {
			continue
		}
		view, err := openRepo(ctx, run, repo)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", repo.Path, err)
		}
		if err := takeRepoBranch(ctx, view); err != nil {
			return nil, fmt.Errorf("%s: %w", repo.Path, err)
		}
		if err := fn(repo, view); err != nil {
			return nil, err
		}
	}
	return outside, nil
}

var errRefused = errors.New("a hook refused the commit")

// commitRepos gives each repository a commit with its part of the work. run is a copy, and gets the commits.
func commitRepos(ctx context.Context, run *wshrpc.OfficeRun, skipHooks bool) (outside []string, refusal *commitRefusal, err error) {
	for _, repo := range run.Repos {
		if !hasOpenPr(repo.Pr) {
			repo.Commit = ""
		}
	}
	outside, err = eachChangedRepo(ctx, run, func(repo *wshrpc.OfficeRepo, view *wshrpc.OfficeRun) error {
		commit, err := commitWork(ctx, view, getCommitText(run), skipHooks)
		if refusal = findRefusal(ctx, view, err); refusal != nil {
			refusal.repo = repo.Path
			return errRefused
		}
		if err != nil {
			return fmt.Errorf("%s: %w", repo.Path, err)
		}
		repo.Commit, repo.MergeParent = commit, ""
		return nil
	})
	if errors.Is(err, errRefused) {
		return nil, refusal, nil
	}
	if err != nil {
		return nil, nil, err
	}
	for _, repo := range run.Repos {
		if repo.Commit != "" {
			continue
		}
		if view, err := openRepo(ctx, run, repo); err == nil {
			leaveRepoBranch(ctx, view)
		}
	}
	return outside, nil, nil
}

func tryRepoCommits(ctx context.Context, run *wshrpc.OfficeRun) *commitRefusal {
	var refusal *commitRefusal
	_, err := eachChangedRepo(ctx, run, func(repo *wshrpc.OfficeRepo, view *wshrpc.OfficeRun) error {
		if refusal = tryCommit(ctx, view); refusal != nil {
			refusal.repo = repo.Path
			return errRefused
		}
		return nil
	})
	if err != nil && refusal == nil {
		log.Printf("[office] error asking the hooks of the repositories: %v\n", err)
	}
	return refusal
}

// checkRepoTexts asks each repository about the message of the commit before there is any work.
func checkRepoTexts(ctx context.Context, run *wshrpc.OfficeRun) *commitRefusal {
	for _, repo := range run.Repos {
		view, err := openRepo(ctx, run, repo)
		if err != nil {
			log.Printf("[office] error asking the hooks of %s: %v\n", repo.Path, err)
			continue
		}
		if err := takeRepoBranch(ctx, view); err != nil {
			log.Printf("[office] error asking the hooks of %s: %v\n", repo.Path, err)
			continue
		}
		refusal := checkCommitText(ctx, view)
		leaveRepoBranch(ctx, view)
		if refusal != nil {
			refusal.repo = repo.Path
			return refusal
		}
	}
	return nil
}

// placeRepoGuides brings the instructions and skills that each repository keeps out of Git.
func placeRepoGuides(ctx context.Context, run *wshrpc.OfficeRun) error {
	var errs []error
	for _, repo := range run.Repos {
		view, err := openRepo(ctx, run, repo)
		if err == nil {
			err = placeGuides(ctx, view)
		}
		errs = append(errs, err)
	}
	return errors.Join(errs...)
}

func countRepoCommits(ctx context.Context, run *wshrpc.OfficeRun) (repos []*wshrpc.OfficeRepo, count int, merged bool) {
	merged = true
	delivered := false
	for _, repo := range run.Repos {
		next := *repo
		var isMerged bool
		next.NewCommits, isMerged = countNewCommits(ctx, viewRepo(run, repo))
		next.Merged = next.Merged || isMerged
		repos = append(repos, &next)
		if repo.Commit != "" {
			delivered = true
			merged = merged && next.Merged
		}
		if !next.Merged {
			count += next.NewCommits
		}
	}
	return repos, count, merged && delivered
}

// leaveRepoChanges does for one repository what leaveOwnChanges does for a project of its own, and brings the storage of the
// whole folder in line with it.
func (rs *runState) leaveRepoChanges(ctx context.Context, name string) error {
	run := rs.snapshot()
	repo := getRepo(run, name)
	if repo.BaseCommit == repo.BaseHead || hasOpenPr(repo.Pr) {
		return nil
	}
	dir := joinPath(run.Dir, name)
	tree, err := takeOwnOut(ctx, viewRepo(run, repo))
	if err != nil {
		return err
	}
	commit, err := commitTree(ctx, dir, tree, getCommitText(run), repo.BaseHead)
	if err != nil {
		return err
	}
	headTree, err := gitLine(ctx, dir, "rev-parse", repo.BaseHead+"^{tree}")
	if err != nil {
		return err
	}
	if err := importTree(ctx, run.Dir, name, headTree); err != nil {
		return err
	}
	baseTree, err := composeTree(ctx, run.Dir, run.BaseCommit, map[string]string{name: headTree})
	if err != nil {
		return err
	}
	base, err := commitTree(ctx, run.Dir, baseTree, "The folder as it was when the office started")
	if err != nil {
		return err
	}
	view, err := openRepo(ctx, run, repo)
	if err != nil {
		return err
	}
	if err := takeRepoBranch(ctx, view); err != nil {
		return err
	}
	if _, err := runGit(ctx, view.Worktree, "reset", "-q", "--soft", commit); err != nil {
		return err
	}
	if _, err := runGit(ctx, view.Worktree, "read-tree", "--reset", "-u", tree); err != nil {
		return err
	}
	if _, err := runGit(ctx, run.Worktree, "reset", "-q", "--soft", base); err != nil {
		return err
	}
	run.BaseCommit = base
	whole, err := commitWork(ctx, run, getCommitText(run), true)
	if err != nil {
		return err
	}
	wholeTree, err := gitLine(ctx, run.Worktree, "rev-parse", whole+"^{tree}")
	if err != nil {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.BaseCommit, run.Commit, run.TestedTree = base, whole, wholeTree
		repo := getRepo(run, name)
		repo.BaseCommit, repo.Commit = repo.BaseHead, commit
		return nil, nil
	})
}

// dropRepoCopies lets go of the branches, so that the user can switch to them in their own folders.
func dropRepoCopies(ctx context.Context, run *wshrpc.OfficeRun) {
	for _, repo := range run.Repos {
		dir, copyDir := joinPath(run.Dir, repo.Path), repoCopyDir(run, repo)
		if !fileExists(copyDir) {
			continue
		}
		if _, err := runGit(ctx, dir, "worktree", "remove", "--force", copyDir); err != nil {
			os.RemoveAll(copyDir)
			runGit(ctx, dir, "worktree", "prune")
		}
	}
}

// dropRepoBranches is for a goal that the user clears away.
func dropRepoBranches(ctx context.Context, run *wshrpc.OfficeRun) {
	dropRepoCopies(ctx, run)
	for _, repo := range run.Repos {
		dir := joinPath(run.Dir, repo.Path)
		if _, err := gitLine(ctx, dir, "rev-parse", "--verify", "--quiet", "refs/heads/"+run.Branch); err != nil {
			continue
		}
		if _, err := runGit(ctx, dir, "branch", "-q", "-D", run.Branch); err != nil {
			log.Printf("[office] error deleting a branch of %s: %v\n", repo.Path, err)
		}
	}
}

func listDelivered(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, repo := range run.Repos {
		if repo.Commit != "" {
			rtn = append(rtn, repo.Path)
		}
	}
	return rtn
}

// describeGroup fills in what the user should know about each repository.
func describeGroup(ctx context.Context, project *projectFolder, info *wshrpc.OfficeProjectInfo) error {
	skipped := loadProject(project.root).SkipRepos
	info.State = wshrpc.OfficeProject_Group
	info.Nested = nil
	for _, name := range project.repos {
		item := &wshrpc.OfficeRepoInfo{Path: name, Skipped: slices.Contains(skipped, name)}
		info.Repos = append(info.Repos, item)
		dir := joinPath(project.root, name)
		item.Branch, _ = gitLine(ctx, dir, "symbolic-ref", "--short", "-q", "HEAD")
		if item.Skipped || len(info.Repos) > maxRepos {
			continue
		}
		var own wshrpc.OfficeProjectInfo
		if err := describeProject(ctx, &projectFolder{dir: dir, root: dir, isRepo: true}, &own); err != nil {
			item.Error = err.Error()
			continue
		}
		item.State = own.State
		info.Skills += own.Skills
		for _, list := range []struct {
			to   *[]string
			from []string
		}{{&info.Nested, own.Nested}, {&info.LeftOut, own.LeftOut}, {&info.Large, own.Large}, {&info.Guides, own.Guides}, {&info.Submodules, own.Submodules}, {&info.Ignored, own.Ignored}} {
			for _, item := range list.from {
				if item != "…" {
					item = name + "/" + item
				}
				*list.to = append(*list.to, item)
			}
			*list.to = capList(*list.to)
		}
	}
	return nil
}

// findGroupCommands joins what each repository has. A command of the folder itself comes before, because it is usually
// there to run all of them.
func findGroupCommands(root string, repos []string) *projectCommands {
	rtn := findCommands(root)
	var tests, setups []string
	for _, name := range repos {
		found := findCommands(joinPath(root, name))
		if found.test != "" {
			tests = append(tests, stepInto(name, found.test))
		}
		if found.setup != "" {
			setups = append(setups, stepInto(name, found.setup))
		}
		for _, check := range found.checks {
			rtn.addCheck(check.Kind, "cd "+quoteDir(name)+" && "+check.Command, check.On)
		}
	}
	if rtn.test == "" {
		rtn.test = strings.Join(tests, " && ")
	}
	if rtn.setup == "" {
		rtn.setup = strings.Join(setups, " && ")
	}
	return rtn
}

// stepInto goes there and back, in words that sh and the shell of Windows both know.
func stepInto(dir string, command string) string {
	back := strings.TrimSuffix(strings.Repeat("../", strings.Count(dir, "/")+1), "/")
	return fmt.Sprintf("cd %s && %s && cd %s", quoteDir(dir), command, back)
}

func quoteDir(dir string) string {
	if strings.ContainsAny(dir, " '&();!*?[]<>|#~") {
		return `"` + dir + `"`
	}
	return dir
}

func makeRepoSection(run *wshrpc.OfficeRun) []string {
	if !isGroup(run) {
		return nil
	}
	var items []string
	for _, repo := range run.Repos {
		branch := repo.BaseBranch
		if branch == "" {
			branch = "no branch"
		}
		items = append(items, fmt.Sprintf("%s (%s)", repo.Path, branch))
	}
	text := fmt.Sprintf("# Repositories\nThis folder has several repositories, and the goal can touch more than one:\n%s\n"+
		"Your copy joins them, so Git here shows all changes together and has no history. For the history of one, read it in the user's folder: git -C %s log. "+
		"Each one that changes gets a commit and a branch of its own, and can go out before or after the others: say in the plan what goes between them, such as a route and its fields, and keep each one working by itself when that is possible. "+
		"A file outside of them is in no repository, so it only reaches the user's own folder.", bulletList(items), shQuote(joinPath(run.Dir, run.Repos[0].Path)))
	if guides := listRepoGuides(run); len(guides) > 0 {
		text += "\nThese are instructions and skills of a single repository. Read the ones of a repository before you plan or work in it, and follow them there:\n" + bulletList(guides)
	}
	return []string{text}
}
