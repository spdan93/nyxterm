// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The delivery is on a branch of its own. The user can have it in their folder as plain changes, which they commit
// themselves, or go on with the team on top of what they did in the meantime.

const (
	maxBringTries     = 3
	baseCheckInterval = 30 * time.Second
)

var errFolderChanged = errors.New("files in the folder kept changing")

type treeChange struct {
	status string
	name   string
}

func listTreeChanges(ctx context.Context, dir string, from string, to string) ([]treeChange, error) {
	items, err := listGitFiles(ctx, dir, "diff", "--name-status", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", from, to)
	if err != nil {
		return nil, err
	}
	var rtn []treeChange
	for idx := 0; idx+1 < len(items); idx += 2 {
		rtn = append(rtn, treeChange{status: items[idx], name: items[idx+1]})
	}
	return rtn, nil
}

// findBlocked lists what the delivery would write over although Git doesn't know about it, such as an ignored file.
func findBlocked(root string, changes []treeChange) []string {
	var rtn []string
	for _, change := range changes {
		if change.status == "A" {
			if _, err := os.Lstat(filepath.Join(root, filepath.FromSlash(change.name))); err == nil {
				rtn = append(rtn, change.name)
			}
		}
	}
	return rtn
}

// writeTree changes the user's files from one tree to another. Git writes them, so that line endings and the like come
// out as the user has them set up. The user's index stays as it is.
func writeTree(ctx context.Context, root string, tree string, changes []treeChange) error {
	index, removeIndex, err := makeTempIndex()
	if err != nil {
		return err
	}
	defer removeIndex()
	env := []string{"GIT_INDEX_FILE=" + index}
	if _, err := runGitWith(ctx, root, env, "", "read-tree", tree); err != nil {
		return err
	}
	var write []string
	for _, change := range changes {
		if change.status != "D" {
			write = append(write, change.name)
			continue
		}
		path := filepath.Join(root, filepath.FromSlash(change.name))
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			return err
		}
		for dir := filepath.Dir(path); dir != root && os.Remove(dir) == nil; dir = filepath.Dir(dir) {
		}
	}
	if len(write) == 0 {
		return nil
	}
	_, err = runGitWith(ctx, root, env, strings.Join(write, "\x00")+"\x00", "checkout-index", "-f", "-z", "--stdin")
	return err
}

// expectedLarge is what the user's folder should have when they didn't touch the file themselves.
func expectedLarge(file *wshrpc.OfficeLargeFile) string {
	if file.Brought != "" {
		return file.Brought
	}
	return file.Base
}

func findLargeConflicts(root string, files []*wshrpc.OfficeLargeFile) ([]string, error) {
	var rtn []string
	for _, file := range files {
		current, _, err := hashFile(filepath.Join(root, filepath.FromSlash(file.Path)))
		if err != nil {
			return nil, err
		}
		if current != expectedLarge(file) && current != file.Hash {
			rtn = append(rtn, file.Path)
		}
	}
	return rtn, nil
}

// bringInto returns the files where the user and the team changed the same thing. Then nothing was written.
func bringInto(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	base := run.BaseCommit
	if run.Bring != nil && run.Bring.Commit != "" {
		base = run.Bring.Commit
	}
	large := changedLarge(run)
	for range maxBringTries {
		before, err := takeRunPicture(ctx, run)
		if err != nil {
			return nil, err
		}
		tree, conflicts, err := mergeTrees(ctx, run.Dir, base, before.tree, run.Commit)
		if err != nil {
			return nil, err
		}
		submodules := listSubmodules(ctx, run.Dir)
		changes, err := listTreeChanges(ctx, run.Dir, before.tree, tree)
		if err != nil {
			return nil, err
		}
		changes = slices.DeleteFunc(changes, func(change treeChange) bool { return slices.Contains(submodules, change.name) })
		largeConflicts, err := findLargeConflicts(run.Dir, large)
		if err != nil {
			return nil, err
		}
		conflicts = slices.Concat(conflicts, largeConflicts)
		if len(conflicts) == 0 {
			conflicts = findBlocked(run.Dir, changes)
		}
		if len(conflicts) > 0 {
			return conflicts, nil
		}
		// a way back, in case the user wants their files as they were
		saved, err := commitTree(ctx, run.Dir, before.tree, "The folder before the delivery of the office")
		if err != nil {
			return nil, err
		}
		if _, err := runGit(ctx, run.Dir, "update-ref", refBefore+run.RunId, saved); err != nil {
			return nil, err
		}
		// what the user saved while all this ran must not be lost
		if now, err := takeRunPicture(ctx, run); err != nil {
			return nil, err
		} else if now.tree != before.tree {
			continue
		}
		if err := writeTree(ctx, run.Dir, tree, changes); err != nil {
			return nil, err
		}
		for _, file := range large {
			if err := setLargeFile(run.Dir, file, file.Hash); err != nil {
				return nil, err
			}
		}
		return nil, nil
	}
	return nil, errFolderChanged
}

func isBusyOutside(run *wshrpc.OfficeRun) bool {
	return (run.Bring != nil && run.Bring.State == wshrpc.OfficeBring_Busy) ||
		slices.ContainsFunc(listPrs(run), func(pr *wshrpc.OfficePr) bool { return pr.State == wshrpc.OfficePr_Busy })
}

func (rs *runState) startBring(run *wshrpc.OfficeRun) (effect, error) {
	if run.Stage != wshrpc.OfficeStage_Done || run.Commit == "" {
		return nil, fmt.Errorf("approve the delivery first")
	}
	if isBusyOutside(run) {
		return nil, fmt.Errorf("the office is still busy with the delivery")
	}
	last := ""
	if run.Bring != nil {
		last = run.Bring.Commit
	}
	run.Bring = &wshrpc.OfficeBring{State: wshrpc.OfficeBring_Busy, Commit: last}
	return rs.bring, nil
}

func (rs *runState) bring(epoch int) {
	run := rs.snapshot()
	ctx, cancelFn := context.WithTimeout(context.Background(), commitTimeout)
	defer cancelFn()
	var conflicts []string
	var err error
	if isRemote(run.Dir) {
		conflicts, err = bringToServer(ctx, run)
	} else {
		conflicts, err = bringInto(ctx, run)
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if run.Bring == nil {
			return nil, nil
		}
		switch {
		case err != nil:
			run.Bring.State, run.Bring.Error = wshrpc.OfficeBring_Failed, err.Error()
			addLog(run, fromOffice, logBad, fmt.Sprintf("Couldn't bring the work into your folder: %v", err))
		case len(conflicts) > 0:
			run.Bring.State, run.Bring.Files = wshrpc.OfficeBring_Conflict, conflicts
			addLog(run, fromOffice, logBad, fmt.Sprintf("You and the team changed the same lines, so I left your folder as it was: %s.", shortList(conflicts)))
		default:
			run.Bring.State, run.Bring.Commit = wshrpc.OfficeBring_Done, run.Commit
			for _, file := range run.Large {
				file.Brought = file.Hash
			}
			addLog(run, fromOffice, logGood, "The work is in your folder, as changes without a commit.")
		}
		return nil, nil
	})
}

// startCatchUp puts the work on top of what the user did since the start, and tests it again.
func (rs *runState) startCatchUp(run *wshrpc.OfficeRun) (effect, error) {
	if run.Stage != wshrpc.OfficeStage_Done && run.Stage != wshrpc.OfficeStage_Delivery {
		return nil, fmt.Errorf("this isn't possible right now")
	}
	if isBusyOutside(run) {
		return nil, fmt.Errorf("the office is still busy with the delivery")
	}
	addLog(run, fromUser, "", "Put the work on top of my latest changes and test it again.")
	rs.setStage(run, wshrpc.OfficeStage_Testing)
	return rs.catchUp, nil
}

func (rs *runState) catchUp(epoch int) {
	run := rs.snapshot()
	ctx := rs.getStageCtx()
	files, err := rs.moveToNewBase(ctx, run)
	if err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't put the work on top of your changes: %v", err))
		return
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Attempt = 1
		if len(files) == 0 {
			addLog(run, fromOffice, "", "The work is on top of your latest changes.")
			return rs.enterTesting(run), nil
		}
		run.Unsolved = files
		addRework(run, wshrpc.OfficeRework_Conflict, shortList(files))
		addLog(run, fromOffice, "", fmt.Sprintf("You and the team changed the same lines, so %s puts them together: %s.", getTechLead(run).Name, shortList(files)))
		return rs.enterBuilding(run, fmt.Sprintf("The user changed the project in the meantime. The office put your work on top of it, and these files have conflict marks (<<<<<<<, =======, >>>>>>>):\n%s\n"+
			"Keep the intention of both sides, remove every mark and check that everything works.", bulletList(files))), nil
	})
}

// moveToNewBase changes the copy and the run together. Running it again after it was cut short is safe, because the work
// is stored before anything else.
func (rs *runState) moveToNewBase(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	oldBase := run.BaseCommit
	if run.Bring != nil && run.Bring.Commit != "" {
		oldBase = run.Bring.Commit
	}
	var newBase, head, mergeParent string
	var picture *projectPicture
	var err error
	var repos []*wshrpc.OfficeRepo
	if isGroup(run) {
		if newBase, picture, repos, err = takeGroupBase(ctx, run); err != nil {
			return nil, err
		}
	} else if run.Pr != nil && run.Pr.Remote != "" {
		// the pull request already has the work, so its history can only go on
		if newBase, err = fetchBase(ctx, run); err != nil {
			return nil, err
		}
		head, mergeParent, oldBase = run.BaseHead, newBase, run.BaseCommit
	} else if err = refreshMirror(ctx, run.Dir); err != nil {
		return nil, err
	} else if newBase, head, picture, err = takeBase(ctx, run.Dir); err != nil {
		return nil, err
	}
	work := run.Commit
	if work == "" {
		if work, err = snapshotTree(ctx, run); err != nil {
			return nil, err
		}
	}
	tree, conflicts, err := mergeTrees(ctx, run.Dir, oldBase, newBase, work)
	if err != nil {
		return nil, err
	}
	large := run.Large
	if picture != nil {
		if large, err = rebaseLarge(run, picture); err != nil {
			return nil, err
		}
	}
	if mergeParent == "" {
		if _, err := runGit(ctx, run.Worktree, "reset", "-q", "--soft", newBase); err != nil {
			return nil, err
		}
	}
	if _, err := runGit(ctx, run.Worktree, "read-tree", "--reset", "-u", tree); err != nil {
		return nil, err
	}
	err = rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.BaseCommit, run.BaseHead, run.Large = newBase, head, large
		run.PassedTree = ""
		run.MergeParent = mergeParent
		if repos != nil {
			run.Repos = repos
		}
		run.Commit, run.TestedTree, run.WipCommit, run.NewCommits = "", "", "", 0
		run.Bring = nil
		run.AsItIs = false
		return nil, nil
	})
	if err != nil {
		return nil, err
	}
	run = rs.snapshot()
	if err := placeLarge(run); err != nil {
		return nil, err
	}
	if run.SetupCmd != "" {
		if result := runInProject(ctx, run, run.SetupCmd, setupTimeout); !result.Passed {
			return nil, fmt.Errorf("the setup command (%s) failed:\n%s", run.SetupCmd, tailText(result.Output, 2000))
		}
	}
	return conflicts, nil
}

// rebaseLarge starts from the large files that the user has now. Where both changed one, the team's version wins in the
// copy, and bringing it to the user's folder asks again.
func rebaseLarge(run *wshrpc.OfficeRun, picture *projectPicture) ([]*wshrpc.OfficeLargeFile, error) {
	rtn, err := storeBaseFiles(run.Dir, picture.large)
	if err != nil {
		return nil, err
	}
	for _, file := range changedLarge(run) {
		now := getLarge(rtn, file.Path)
		if now == nil {
			now = &wshrpc.OfficeLargeFile{Path: file.Path}
			rtn = append(rtn, now)
		}
		now.Hash, now.Size = file.Hash, file.Size
	}
	return rtn, nil
}

func countNewCommits(ctx context.Context, run *wshrpc.OfficeRun) (count int, hasWork bool) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	head := getHead(ctx, run.Dir)
	if head == "" || head == run.BaseHead || isGroup(run) {
		return 0, false
	}
	if run.Commit != "" {
		if _, err := gitLine(ctx, run.Dir, "merge-base", "--is-ancestor", run.Commit, head); err == nil {
			return 0, true
		}
	}
	spec := head
	if run.BaseHead != "" {
		spec = run.BaseHead + ".." + head
	}
	line, _ := gitLine(ctx, run.Dir, "rev-list", "--count", spec)
	count, _ = strconv.Atoi(line)
	return count, false
}

func waitsWithWork(run *wshrpc.OfficeRun) bool {
	return !run.Parked && (run.Stage == wshrpc.OfficeStage_Delivery || (run.Stage == wshrpc.OfficeStage_Done && !run.Merged))
}

// watchBase notices when the user's branch moved on while a delivery waits.
func watchBase() {
	defer func() {
		panichandler.PanicHandler("office:watchBase", recover())
	}()
	for {
		time.Sleep(baseCheckInterval)
		for _, rs := range mgr.allRuns() {
			rs.checkBase()
		}
	}
}

func (rs *runState) checkBase() {
	run := rs.snapshot()
	if !waitsWithWork(run) || isBusyOutside(run) {
		return
	}
	refreshOpenMirror(run.Dir)
	count, merged := countNewCommits(context.Background(), run)
	repos := run.Repos
	if isGroup(run) {
		repos, count, merged = countRepoCommits(context.Background(), run)
	}
	if run.Bring != nil && run.Bring.State == wshrpc.OfficeBring_Done {
		count = 0
	}
	isSame := slices.EqualFunc(repos, run.Repos, func(a, b *wshrpc.OfficeRepo) bool { return a.NewCommits == b.NewCommits && a.Merged == b.Merged })
	if count == run.NewCommits && merged == run.Merged && isSame {
		return
	}
	rs.update(-1, func(current *wshrpc.OfficeRun) (effect, error) {
		if current.BaseHead == run.BaseHead && current.Commit == run.Commit && current.Stage == run.Stage {
			current.NewCommits, current.Merged = count, merged
			for _, repo := range repos {
				if now := getRepo(current, repo.Path); now != nil && now.Commit == repo.Commit {
					now.NewCommits, now.Merged = repo.NewCommits, repo.Merged
				}
			}
		}
		return nil, nil
	})
}
