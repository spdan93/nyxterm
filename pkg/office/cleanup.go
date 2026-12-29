// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Every goal leaves a branch, every project a copy, and large files their versions. Nothing of that goes away without the
// user, and what never reached them is marked, so that it isn't deleted by mistake.

const (
	storageTimeout = 90 * time.Second
	unusedVersions = "versions"
)

func getCopiesDir() string {
	return filepath.Join(wavebase.GetHomeDir(), worktreeRootName)
}

func measureDir(ctx context.Context, dir string) int64 {
	var size int64
	filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil || !entry.Type().IsRegular() {
			return nil
		}
		if finfo, err := entry.Info(); err == nil {
			size += finfo.Size()
		}
		return nil
	})
	return size
}

// hasUserWork says if the user already has everything that is on the branch of a finished goal.
func hasUserWork(ctx context.Context, run *wshrpc.OfficeRun, tip string) bool {
	if run.Bring != nil && run.Bring.Commit == tip {
		return true
	}
	if isGroup(run) {
		_, outside, err := findChangedRepos(ctx, &wshrpc.OfficeRun{Worktree: run.Dir, Repos: run.Repos, BaseCommit: run.BaseCommit}, tip)
		return err == nil && len(outside) == 0 && len(changedLarge(run)) == 0 && !slices.ContainsFunc(run.Repos, func(repo *wshrpc.OfficeRepo) bool {
			return repo.Commit != "" && !repo.Merged && !hasUserWork(ctx, viewRepo(run, repo), repo.Commit)
		})
	}
	if tip == run.BaseCommit && len(changedLarge(run)) == 0 {
		return true
	}
	if len(changedLarge(run)) > 0 {
		return false
	}
	if run.Pr != nil && run.Pr.State == wshrpc.OfficePr_Merged && run.Pr.Pushed == tip {
		return true
	}
	_, err := gitLine(ctx, run.Dir, "merge-base", "--is-ancestor", tip, "HEAD")
	return err == nil
}

func branchTip(ctx context.Context, run *wshrpc.OfficeRun) string {
	tip, _ := gitLine(ctx, run.Dir, "rev-parse", "--verify", "--quiet", "refs/heads/"+run.Branch)
	return tip
}

func (m *manager) snapshotAll() []*wshrpc.OfficeRun {
	var rtn []*wshrpc.OfficeRun
	for _, rs := range m.allRuns() {
		rtn = append(rtn, rs.snapshot())
	}
	return rtn
}

func listBranches(ctx context.Context, runs []*wshrpc.OfficeRun) []*wshrpc.OfficeStorageItem {
	var rtn []*wshrpc.OfficeStorageItem
	for _, run := range runs {
		if !isFinishedStage(run.Stage) || run.Branch == "" {
			continue
		}
		tip := branchTip(ctx, run)
		if tip == "" {
			continue
		}
		rtn = append(rtn, &wshrpc.OfficeStorageItem{Id: wshrpc.OfficeStorage_Branch + ":" + run.RunId, Kind: wshrpc.OfficeStorage_Branch, Name: firstLine(run.Goal, 200),
			Detail: run.Branch, Dir: run.Dir, Ts: run.UpdatedTs, HasWork: !hasUserWork(ctx, run, tip), InUse: isBusyOutside(run)})
	}
	return rtn
}

func copiesOf(run *wshrpc.OfficeRun) []string {
	rtn := []string{run.Worktree}
	for _, part := range run.Parts {
		rtn = append(rtn, partCopy(run, part).Worktree)
	}
	return rtn
}

// listMirrors returns the copies of projects on servers. The branches of their goals are only in there.
func listMirrors(ctx context.Context, runs []*wshrpc.OfficeRun) []*wshrpc.OfficeStorageItem {
	var rtn []*wshrpc.OfficeStorageItem
	for _, dir := range remotes.list() {
		item := &wshrpc.OfficeStorageItem{Id: wshrpc.OfficeStorage_Mirror + ":" + filepath.Base(dir), Kind: wshrpc.OfficeStorage_Mirror, Name: remoteSpec(dir), Dir: dir}
		for _, run := range runs {
			if run.Dir != dir {
				continue
			}
			item.Ts = max(item.Ts, run.UpdatedTs)
			item.InUse = item.InUse || !isFinishedStage(run.Stage) || isBusyOutside(run) || fileExists(run.Worktree)
			if tip := branchTip(ctx, run); tip != "" {
				item.HasWork = item.HasWork || !hasUserWork(ctx, run, tip)
			}
		}
		item.Size = measureDir(ctx, dir)
		rtn = append(rtn, item)
	}
	return rtn
}

func groupRootOf(ctx context.Context, gitDir string) string {
	if filepath.Dir(filepath.Clean(gitDir)) != filepath.Join(getCopiesDir(), groupsDir) {
		return ""
	}
	root, _ := gitLine(ctx, gitDir, "config", groupRootKey)
	return root
}

// listFolders returns the storages of folders with several repositories. What a goal delivered is also in the user's own
// repositories, except for the files that are in none of them.
func listFolders(ctx context.Context, runs []*wshrpc.OfficeRun) []*wshrpc.OfficeStorageItem {
	entries, _ := os.ReadDir(filepath.Join(getCopiesDir(), groupsDir))
	var rtn []*wshrpc.OfficeStorageItem
	for _, entry := range entries {
		gitDir := filepath.Join(getCopiesDir(), groupsDir, entry.Name())
		root := groupRootOf(ctx, gitDir)
		if root == "" {
			continue
		}
		item := &wshrpc.OfficeStorageItem{Id: wshrpc.OfficeStorage_Folder + ":" + entry.Name(), Kind: wshrpc.OfficeStorage_Folder, Name: root, Dir: root}
		for _, run := range runs {
			if run.Dir != root {
				continue
			}
			item.Ts = max(item.Ts, run.UpdatedTs)
			item.InUse = item.InUse || !isFinishedStage(run.Stage) || isBusyOutside(run) || fileExists(run.Worktree)
			if tip := branchTip(ctx, run); tip != "" {
				item.HasWork = item.HasWork || !hasUserWork(ctx, run, tip)
			}
		}
		item.Size = measureDir(ctx, gitDir)
		rtn = append(rtn, item)
	}
	return rtn
}

func isUnsaved(ctx context.Context, dir string) bool {
	branch, err := gitLine(ctx, dir, "rev-parse", "--abbrev-ref", "HEAD")
	if err != nil {
		// not a copy that Git still knows, so nobody can say what is in there
		return true
	}
	unsaved, err := hasUnsavedWork(ctx, &wshrpc.OfficeRun{Dir: mainFolderOf(ctx, dir), Worktree: dir}, branch)
	return err != nil || unsaved
}

func mainFolderOf(ctx context.Context, dir string) string {
	gitDir, err := gitLine(ctx, dir, "rev-parse", "--path-format=absolute", "--git-common-dir")
	if err != nil {
		return ""
	}
	if root := groupRootOf(ctx, gitDir); root != "" {
		return root
	}
	return filepath.Dir(gitDir)
}

func listCopies(ctx context.Context, runs []*wshrpc.OfficeRun) []*wshrpc.OfficeStorageItem {
	entries, _ := os.ReadDir(getCopiesDir())
	var rtn []*wshrpc.OfficeStorageItem
	for _, entry := range entries {
		if !entry.IsDir() || entry.Name() == versionsDir || entry.Name() == mirrorsDir || entry.Name() == groupsDir || entry.Name() == repoCopiesDir {
			continue
		}
		dir := filepath.Join(getCopiesDir(), entry.Name())
		item := &wshrpc.OfficeStorageItem{Id: wshrpc.OfficeStorage_Copy + ":" + entry.Name(), Kind: wshrpc.OfficeStorage_Copy, Name: entry.Name(), Dir: mainFolderOf(ctx, dir)}
		for _, run := range runs {
			if !slices.Contains(copiesOf(run), dir) {
				continue
			}
			item.Ts = max(item.Ts, run.UpdatedTs)
			item.InUse = item.InUse || !isFinishedStage(run.Stage) || isBusyOutside(run) || len(run.Turns) > 0
		}
		if !item.InUse {
			item.HasWork = isUnsaved(ctx, dir)
		}
		item.Size = measureDir(ctx, dir)
		rtn = append(rtn, item)
	}
	return rtn
}

// listUnused returns the versions of large files that no goal needs any more.
func listUnused(runs []*wshrpc.OfficeRun) (paths []string, size int64) {
	used := make(map[string]bool)
	for _, run := range runs {
		for _, file := range run.Large {
			used[file.Base], used[file.Hash], used[file.Brought] = true, true, true
		}
	}
	filepath.WalkDir(getVersionsDir(), func(path string, entry fs.DirEntry, err error) error {
		if err != nil || !entry.Type().IsRegular() || used[entry.Name()] {
			return nil
		}
		// one that is just being written belongs to a goal that hasn't noted it yet
		if finfo, err := entry.Info(); err == nil && time.Since(finfo.ModTime()) > time.Hour {
			paths = append(paths, path)
			size += finfo.Size()
		}
		return nil
	})
	return paths, size
}

func GetStorage(ctx context.Context) *wshrpc.OfficeStorage {
	ctx, cancelFn := context.WithTimeout(ctx, storageTimeout)
	defer cancelFn()
	runs := mgr.snapshotAll()
	rtn := &wshrpc.OfficeStorage{Items: append(listBranches(ctx, runs), listCopies(ctx, runs)...)}
	rtn.Items = append(rtn.Items, listMirrors(ctx, runs)...)
	rtn.Items = append(rtn.Items, listFolders(ctx, runs)...)
	if len(mgr.listBroken()) == 0 {
		if paths, size := listUnused(runs); len(paths) > 0 {
			rtn.Items = append(rtn.Items, &wshrpc.OfficeStorageItem{Id: unusedVersions, Kind: wshrpc.OfficeStorage_Versions, Size: size})
		}
	}
	return rtn
}

// CleanStorage deletes what the user chose. HasWork has to be confirmed for each item, because things can have changed
// since the list was made.
func CleanStorage(ctx context.Context, data wshrpc.CommandOfficeCleanData) (*wshrpc.OfficeStorage, error) {
	mgr.startLock.Lock()
	defer mgr.startLock.Unlock()
	items := GetStorage(ctx).Items
	// copies first, because Git keeps a branch that a copy is on
	order := []string{wshrpc.OfficeStorage_Copy, wshrpc.OfficeStorage_Branch}
	slices.SortStableFunc(items, func(a, b *wshrpc.OfficeStorageItem) int {
		return placeIn(order, a.Kind) - placeIn(order, b.Kind)
	})
	var errs []error
	for _, item := range items {
		if !slices.Contains(data.Ids, item.Id) {
			continue
		}
		if item.InUse {
			errs = append(errs, fmt.Errorf("%s is in use", item.Name))
			continue
		}
		if item.HasWork && !slices.Contains(data.WithWork, item.Id) {
			errs = append(errs, fmt.Errorf("%s has work that you don't have yet", item.Name))
			continue
		}
		if err := cleanItem(ctx, item); err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", item.Name, err))
		}
	}
	rtn := GetStorage(ctx)
	if err := errors.Join(errs...); err != nil {
		rtn.Error = err.Error()
	}
	return rtn, nil
}

func placeIn(order []string, item string) int {
	if idx := slices.Index(order, item); idx >= 0 {
		return idx
	}
	return len(order)
}

func cleanItem(ctx context.Context, item *wshrpc.OfficeStorageItem) error {
	switch item.Kind {
	case wshrpc.OfficeStorage_Copy:
		dir := filepath.Join(getCopiesDir(), filepath.Base(item.Name))
		for _, run := range mgr.snapshotAll() {
			if run.Worktree == dir {
				dropRepoCopies(ctx, run)
			}
		}
		dropRemoteCopy(ctx, &wshrpc.OfficeRun{Dir: item.Dir, Worktree: dir})
		if item.Dir != "" {
			runGit(ctx, item.Dir, "worktree", "unlock", dir)
			if _, err := runGit(ctx, item.Dir, "worktree", "remove", "--force", dir); err == nil {
				return nil
			}
		}
		// Git refuses when there are submodules
		if err := os.RemoveAll(dir); err != nil {
			return err
		}
		if item.Dir != "" {
			runGit(ctx, item.Dir, "worktree", "prune")
		}
		return nil
	case wshrpc.OfficeStorage_Mirror:
		dir := item.Dir
		if !isRemote(dir) || filepath.Dir(dir) != filepath.Join(getCopiesDir(), mirrorsDir) {
			return errors.New("this isn't a copy of the office")
		}
		if err := os.RemoveAll(dir); err != nil {
			return err
		}
		remotes.forget(dir)
		return nil
	case wshrpc.OfficeStorage_Folder:
		gitDir := groupGitDir(item.Dir)
		if groupRootOf(ctx, gitDir) != item.Dir {
			return errors.New("this isn't a copy of the office")
		}
		return os.RemoveAll(gitDir)
	case wshrpc.OfficeStorage_Branch:
		return dropDelivery(ctx, mgr.getRun(strings.TrimPrefix(item.Id, wshrpc.OfficeStorage_Branch+":")))
	case wshrpc.OfficeStorage_Versions:
		var errs []error
		paths, _ := listUnused(mgr.snapshotAll())
		for _, path := range paths {
			errs = append(errs, os.Remove(path))
		}
		return errors.Join(errs...)
	}
	return nil
}

func dropDelivery(ctx context.Context, rs *runState) error {
	run := rs.snapshot()
	if branch, err := getWorktreeBranch(ctx, run); err == nil && branch == run.Branch {
		if _, err := runGit(ctx, run.Worktree, "checkout", "-q", "--detach"); err != nil {
			return err
		}
	}
	if _, err := runGit(ctx, run.Dir, "branch", "-q", "-D", run.Branch); err != nil {
		return err
	}
	runGit(ctx, run.Dir, "update-ref", "-d", refBefore+run.RunId)
	dropRepoBranches(ctx, run)
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Cleaned = true
		run.Commit = ""
		run.Large = nil
		return nil, nil
	})
}
