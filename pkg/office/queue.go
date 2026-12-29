// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wps"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wstore"
)

// Several goals can go on at the same time, also in one project, because each has a copy of its own. The user can also
// put goals in line. The next one starts when nobody works on its project: a goal that waits for the user doesn't keep
// the others waiting, but one that stopped does, because its reason can be true for the next one too.

const (
	queueInterval = 3 * time.Second
	maxCopies     = 12
	queueClosed   = "NyxTerm was closed while this goal waited for its turn."
	queueNoOffice = "The Office was closed while this goal waited for its turn."
	queueStopped  = "The goal before this one stopped, so this one waits for you."
)

var errNoCopy = fmt.Errorf("up to %d goals can be open in one project. End one of them first", maxCopies)

// officeExists is replaced in tests, which have no database.
var officeExists = func(blockId string) bool {
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	block, err := wstore.DBGet[*waveobj.Block](ctx, blockId)
	return err == nil && block != nil
}

func (rs *runState) getStage() string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return rs.run.Stage
}

// setWorking notes how many agents of a goal are at work, so that the goals together don't take more than the computer
// has. It has a lock of its own, because a goal is locked while it asks about the others.
func (m *manager) setWorking(runId string, count int) {
	m.workingLock.Lock()
	defer m.workingLock.Unlock()
	if m.working == nil {
		m.working = make(map[string]int)
	}
	m.working[runId] = count
}

func (m *manager) countOthers(runId string) int {
	m.workingLock.Lock()
	defer m.workingLock.Unlock()
	count := 0
	for id, working := range m.working {
		if id != runId {
			count += working
		}
	}
	return count
}

// hasFreePlace lets every goal have one agent at work, so that none of them stands still because of another.
func hasFreePlace(run *wshrpc.OfficeRun) bool {
	working := countWorking(run)
	if working >= max(run.MaxActive, 1) {
		return false
	}
	return working == 0 || working+mgr.countOthers(run.RunId) < max(run.MaxActive, autoActive())
}

// startFree gives a place that another goal left to an agent that waits for one.
func (rs *runState) startFree() {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		isWaiting := slices.ContainsFunc(run.Turns, func(turn *wshrpc.OfficeTurn) bool { return turn.Waiting })
		if !isWaiting || run.Interrupted != "" || !hasFreePlace(run) {
			return nil, errNothingNew
		}
		return rs.startWaiting(run), nil
	})
}

func copyPath(root string, place int) string {
	if place == 0 {
		return worktreePath(root)
	}
	return fmt.Sprintf("%s-g%d", worktreePath(root), place+1)
}

// pickCopy returns a copy of the project that no open goal uses. The first ones come first, because agents ask the user
// to trust each folder that they never worked in. It must be called with startLock held.
func (m *manager) pickCopy(run *wshrpc.OfficeRun) (string, error) {
	used := make(map[string]bool)
	for _, rs := range m.allRuns() {
		other := rs.snapshot()
		if other.RunId != run.RunId && other.Dir == run.Dir && (!isFinishedStage(other.Stage) || rs.isBusy()) {
			used[other.Worktree] = true
		}
	}
	for place := range maxCopies {
		if dir := copyPath(run.Dir, place); !used[dir] {
			return dir, nil
		}
	}
	return "", errNoCopy
}

// moveFinished gives a delivered goal another copy when its own went to somebody else in the meantime.
func (m *manager) moveFinished(rs *runState) error {
	run := rs.snapshot()
	if !isFinishedStage(run.Stage) {
		return nil
	}
	dir, err := m.pickCopy(run)
	if err != nil || dir == run.Worktree || !m.isTaken(run) {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Worktree = dir
		run.Parts = nil
		for _, agent := range run.Team {
			// a conversation belongs to the folder where it was
			forgetSession(agent)
		}
		return nil, nil
	})
}

func (m *manager) isTaken(run *wshrpc.OfficeRun) bool {
	return slices.ContainsFunc(m.allRuns(), func(rs *runState) bool {
		other := rs.snapshot()
		return other.RunId != run.RunId && other.Worktree == run.Worktree && (!isFinishedStage(other.Stage) || rs.isBusy())
	})
}

func (rs *runState) enterQueued(run *wshrpc.OfficeRun) {
	rs.setStage(run, wshrpc.OfficeStage_Queued)
	addLog(run, fromOffice, "", "In the queue of this project. It starts by itself when nobody else works on it.")
}

// startNow takes a goal out of the queue. It must be called with startLock held.
func (rs *runState) startNow() error {
	run := rs.snapshot()
	dir, err := mgr.pickCopy(run)
	if err != nil {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if run.Stage != wshrpc.OfficeStage_Queued {
			return nil, fmt.Errorf("this goal already started")
		}
		run.Worktree = dir
		run.AfterId = ""
		addLog(run, fromOffice, "", "It's the turn of this goal.")
		return rs.enterPreparing(run), nil
	})
}

// isInFolder says if the user has the result of a goal, or will never get one.
func isInFolder(ctx context.Context, run *wshrpc.OfficeRun) bool {
	if run.Stage == wshrpc.OfficeStage_Cancelled || run.Cleaned {
		return true
	}
	if run.Stage != wshrpc.OfficeStage_Done || isBusyOutside(run) {
		return false
	}
	return run.Merged || hasUserWork(ctx, run, branchTip(ctx, run))
}

func (m *manager) isReady(ctx context.Context, run *wshrpc.OfficeRun) bool {
	if run.Interrupted != "" || !officeExists(run.BlockId) {
		return false
	}
	before := m.getRun(run.AfterId)
	return before == nil || isInFolder(ctx, before.snapshot())
}

func (m *manager) listQueued(dir string) []*runState {
	var rtn []*runState
	for _, rs := range m.allRuns() {
		if rs.getStage() == wshrpc.OfficeStage_Queued && (dir == "" || rs.snapshot().Dir == dir) {
			rtn = append(rtn, rs)
		}
	}
	slices.SortFunc(rtn, func(a, b *runState) int { return int(a.snapshot().CreatedTs - b.snapshot().CreatedTs) })
	return rtn
}

// setHold stops goals that wait for their turn, or lets them go on when there is no reason.
func setHold(queued []*runState, reason string) {
	for _, rs := range queued {
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			if run.Stage != wshrpc.OfficeStage_Queued || run.Interrupted == reason {
				return nil, errNothingNew
			}
			run.Interrupted = reason
			return nil, nil
		})
	}
}

// checkStopped returns if the work of a goal stopped since the last look. The app being closed doesn't count, because
// the queue already waits after that.
func (rs *runState) checkStopped() (hasStopped bool, goesOn bool) {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	was := rs.isStopped
	rs.isStopped = rs.run.Interrupted != ""
	return !was && rs.isStopped, was && !rs.isStopped
}

// checkQueue starts what can start, one goal for each project.
func (m *manager) checkQueue(ctx context.Context) {
	m.startLock.Lock()
	defer m.startLock.Unlock()
	queued := m.listQueued("")
	inUse := make(map[string]bool)
	for _, rs := range m.allRuns() {
		if rs.getStage() == wshrpc.OfficeStage_Queued {
			continue
		}
		hasStopped, goesOn := rs.checkStopped()
		if len(queued) == 0 {
			continue
		}
		run := rs.snapshot()
		if hasStopped {
			setHold(m.listQueued(run.Dir), queueStopped)
		} else if goesOn {
			m.releaseQueue(run.Dir, queueStopped)
		}
		inUse[run.Dir] = inUse[run.Dir] || isRunning(run)
	}
	for _, rs := range queued {
		run := rs.snapshot()
		if inUse[run.Dir] || !m.isReady(ctx, run) {
			continue
		}
		if err := rs.startNow(); err != nil {
			if !errors.Is(err, errNoCopy) {
				log.Printf("[office] error starting a goal of the queue: %v\n", err)
			}
			continue
		}
		inUse[run.Dir] = true
	}
}

// releaseQueue lets the goals of a project go on that wait for this reason, or for any one when it is empty.
func (m *manager) releaseQueue(dir string, reason string) {
	queued := slices.DeleteFunc(m.listQueued(dir), func(rs *runState) bool {
		run := rs.snapshot()
		return run.Interrupted == "" || (reason != "" && run.Interrupted != reason)
	})
	setHold(queued, "")
}

func watchQueue() {
	defer func() {
		panichandler.PanicHandler("office:watchQueue", recover())
	}()
	for {
		time.Sleep(queueInterval)
		mgr.checkQueue(context.Background())
	}
}

// findLast returns the newest goal of a project, which the next one can go on from.
func (m *manager) findLast(dir string) string {
	var last *wshrpc.OfficeRun
	for _, rs := range m.allRuns() {
		if run := rs.snapshot(); run.Dir == dir && run.Stage != wshrpc.OfficeStage_Cancelled && (last == nil || run.CreatedTs > last.CreatedTs) {
			last = run
		}
	}
	if last == nil {
		return ""
	}
	return last.RunId
}

func makeGoalInfo(run *wshrpc.OfficeRun) *wshrpc.OfficeGoal {
	need, _ := getNeed(run)
	rtn := &wshrpc.OfficeGoal{
		RunId: run.RunId, BlockId: run.BlockId, TabId: run.TabId, Goal: firstLine(run.Goal, 200), Dir: run.Dir, Remote: run.Remote, Stage: run.Stage,
		Need: need, Interrupted: firstLine(run.Interrupted, 300), Working: countWorking(run),
		After: run.AfterId, CostUsd: totalUsage(run).CostUsd, UpdatedTs: run.UpdatedTs,
	}
	if run.Report != nil {
		rtn.About = firstLine(run.Report.Summary, 200)
	} else if run.Plan != nil {
		rtn.About = firstLine(run.Plan.Summary, 200)
	}
	if run.Office != nil {
		rtn.OfficeName = run.Office.Name
	}
	return rtn
}

// tellGoals_nolock lets the lists know when something changed that they show.
func (rs *runState) tellGoals_nolock() {
	info := makeGoalInfo(rs.run)
	mgr.setWorking(info.RunId, info.Working)
	info.CostUsd, info.UpdatedTs = 0, 0
	if rs.shown != nil && *rs.shown == *info {
		return
	}
	rs.shown = info
	wps.Broker.Publish(wps.WaveEvent{Event: wps.Event_OfficeGoals})
}

func checkIssue(issue *wshrpc.OfficeIssue) (*wshrpc.OfficeIssue, error) {
	if issue == nil {
		return nil, nil
	}
	if issue.Number <= 0 || !strings.HasPrefix(issue.Url, "https://") {
		return nil, fmt.Errorf("this isn't an issue on GitHub")
	}
	return &wshrpc.OfficeIssue{Number: issue.Number, Title: firstLine(issue.Title, 200), Url: issue.Url}, nil
}
