// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The plan of an account is used by every goal and by what the user does outside of the office. The programs tell how
// much of it is gone while they work, so the last numbers are kept to warn before the next goal starts. They can only be
// too low, because what is used doesn't come back before the window renews.

const (
	planLimitsFile = "planlimits.json"
	// Claude Code rounds the time when a window renews, and not always the same way
	sameWindowSlack = 10 * time.Minute
	resumeSlack     = time.Minute
	// a goal doesn't start by itself days later, when nobody expects it
	maxResumeWait = 24 * time.Hour
	// how old the last conversation of Codex can be to say something about the plan
	codexLimitsAge = 7 * 24 * time.Hour
)

type planBook struct {
	lock   sync.Mutex
	loaded bool
	limits []*wshrpc.OfficePlanLimit
	// the conversation of Codex that was read last
	codexPath string
	codexSize int64
}

var plans planBook

func isCurrent(limit *wshrpc.OfficePlanLimit, now time.Time) bool {
	return limit.ResetsTs > now.UnixMilli()
}

func (book *planBook) load_nolock() {
	if book.loaded {
		return
	}
	book.loaded = true
	if data, err := os.ReadFile(filepath.Join(getOfficeDir(), planLimitsFile)); err == nil {
		json.Unmarshal(data, &book.limits)
	}
	book.limits = slices.DeleteFunc(book.limits, func(limit *wshrpc.OfficePlanLimit) bool { return limit == nil })
}

// remember takes the newest numbers of a program. A conversation that was opened long ago can still tell old ones.
func (book *planBook) remember(limits []*wshrpc.OfficePlanLimit, now time.Time) {
	book.lock.Lock()
	defer book.lock.Unlock()
	book.load_nolock()
	hasNew := false
	for _, limit := range limits {
		if !isCurrent(limit, now) {
			continue
		}
		idx := slices.IndexFunc(book.limits, func(old *wshrpc.OfficePlanLimit) bool {
			return old.Engine == limit.Engine && old.Window == limit.Window
		})
		copied := *limit
		if idx < 0 {
			book.limits = append(book.limits, &copied)
			hasNew = true
			continue
		}
		old := book.limits[idx]
		if isSameWindow(old.ResetsTs, limit.ResetsTs) && old.UsedPct >= limit.UsedPct || (old.ResetsTs > limit.ResetsTs && !isSameWindow(old.ResetsTs, limit.ResetsTs)) {
			continue
		}
		book.limits[idx] = &copied
		hasNew = true
	}
	if hasNew {
		saveOfficeFile(planLimitsFile, book.limits)
	}
}

func (book *planBook) list(now time.Time) []*wshrpc.OfficePlanLimit {
	book.lock.Lock()
	defer book.lock.Unlock()
	book.load_nolock()
	var rtn []*wshrpc.OfficePlanLimit
	for _, limit := range book.limits {
		if isCurrent(limit, now) {
			copied := *limit
			rtn = append(rtn, &copied)
		}
	}
	return rtn
}

func (book *planBook) isRead(path string, size int64) bool {
	book.lock.Lock()
	defer book.lock.Unlock()
	isSame := book.codexPath == path && book.codexSize == size
	book.codexPath, book.codexSize = path, size
	return isSame
}

// readCodexLimits also knows about what the user did in Codex outside of the office, because it writes the plan in every
// conversation.
func (book *planBook) readCodexLimits(now time.Time) {
	var path string
	var newest os.FileInfo
	for _, item := range listCodexFiles(now.Add(-codexLimitsAge).UnixMilli()) {
		if finfo, err := os.Stat(item); err == nil && (newest == nil || finfo.ModTime().After(newest.ModTime())) {
			path, newest = item, finfo
		}
	}
	if newest == nil || book.isRead(path, newest.Size()) {
		return
	}
	reader := &usageReader{engine: wshrpc.OfficeEngine_Codex, path: path, messages: make(map[string]claudeUsage)}
	if reader.read() == nil {
		book.remember(reader.limits, now)
	}
}

// ListPlanLimits is for the user, before a goal starts.
func ListPlanLimits() []*wshrpc.OfficePlanLimit {
	now := time.Now()
	plans.readCodexLimits(now)
	return plans.list(now)
}

func isSameWindow(a int64, b int64) bool {
	return max(a-b, b-a) < sameWindowSlack.Milliseconds()
}

func isAllowedWindow(run *wshrpc.OfficeRun, limit *wshrpc.OfficePlanLimit) bool {
	return slices.ContainsFunc(run.PlanAllowed, func(allowed *wshrpc.OfficePlanLimit) bool {
		return allowed.Engine == limit.Engine && allowed.Window == limit.Window && isSameWindow(allowed.ResetsTs, limit.ResetsTs)
	})
}

// findReachedLimit only looks at the programs that are at work, because a pause for another one would save nothing.
func findReachedLimit(run *wshrpc.OfficeRun, limits []*wshrpc.OfficePlanLimit) *wshrpc.OfficePlanLimit {
	if run.PlanLimit <= 0 {
		return nil
	}
	var rtn *wshrpc.OfficePlanLimit
	for _, limit := range limits {
		isUsed := slices.ContainsFunc(run.Turns, func(turn *wshrpc.OfficeTurn) bool {
			agent := getAgent(run, turn.AgentId)
			return agent != nil && agent.Engine == limit.Engine && turn.Problem == ""
		})
		if !isUsed || limit.UsedPct < run.PlanLimit || isAllowedWindow(run, limit) {
			continue
		}
		// the one that renews last decides when the work can go on
		if rtn == nil || limit.ResetsTs > rtn.ResetsTs {
			rtn = limit
		}
	}
	return rtn
}

func formatPct(pct float64) string {
	return fmt.Sprintf("%.0f%%", pct)
}

func (rs *runState) pauseForPlan(run *wshrpc.OfficeRun, limit *wshrpc.OfficePlanLimit, now time.Time) effect {
	reason := fmt.Sprintf("%s used %s of its plan (%s), and you asked me to pause at %s. Everything is closed and the work so far is kept.",
		engineNames[limit.Engine], formatPct(limit.UsedPct), limit.Window, formatPct(run.PlanLimit))
	addLog(run, fromOffice, logBad, reason)
	eff := rs.stopAll(run, wshrpc.OfficeStopped_Plan, reason)
	reached := *limit
	run.PlanReached, run.ResumeTs = &reached, 0
	if resumeTs := limit.ResetsTs + resumeSlack.Milliseconds(); run.PlanResume && resumeTs-now.UnixMilli() <= maxResumeWait.Milliseconds() {
		run.ResumeTs = resumeTs
	}
	return eff
}

// allowPlan is for the user who wants to go on in spite of the limit. It holds until the window renews.
func allowPlan(run *wshrpc.OfficeRun, now time.Time) {
	if limit := run.PlanReached; limit != nil && isCurrent(limit, now) {
		run.PlanAllowed = append(run.PlanAllowed, limit)
	}
	run.PlanReached, run.ResumeTs = nil, 0
}

func (rs *runState) getResumeTs() int64 {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return rs.run.ResumeTs
}

// resumeLater goes on with a goal once the plan has room again.
func (rs *runState) resumeLater(now time.Time) {
	if ts := rs.getResumeTs(); ts == 0 || now.UnixMilli() < ts || !officeExists(rs.snapshot().BlockId) {
		return
	}
	mgr.startLock.Lock()
	defer mgr.startLock.Unlock()
	if err := mgr.checkFree(rs.snapshot()); err != nil {
		return
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if run.ResumeTs == 0 || run.Interrupted == "" {
			return nil, errNothingNew
		}
		addLog(run, fromOffice, "", "The plan renewed, so the work goes on.")
		run.ResumeTs = 0
		eff, err := rs.resume(run, "", nil)
		if eff != nil {
			eff = rs.withWorktree(eff)
		}
		return eff, err
	})
}

func checkPlanLimit(limit float64) error {
	if limit < 0 || limit > 100 {
		return fmt.Errorf("the plan limit has to be between 1 and 100")
	}
	return nil
}
