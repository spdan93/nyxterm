// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"crypto/sha1"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A program that repeats itself keeps its terminal moving, so silence doesn't find it. What does is work that brings
// nothing for a long time. The office doesn't stop it, because a hard task looks the same: it asks the user.

const (
	concernAfter       = 30 * time.Minute
	printCheckInterval = time.Minute
)

// getWorkPrint changes whenever a file of the work changes. Only looks at names, sizes and times, so it is cheap in a
// big project.
func getWorkPrint(ctx context.Context, dir string) string {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	names, err := listGitFiles(ctx, dir, "ls-files", "-z", "--modified", "--deleted", "--others", "--exclude-standard", "--directory", "--full-name", ":/")
	if err != nil {
		return ""
	}
	staged, _ := gitLine(ctx, dir, "diff", "--cached", "--no-ext-diff", "--raw", "HEAD")
	hash := sha1.New()
	fmt.Fprintln(hash, staged)
	for _, name := range names {
		fmt.Fprint(hash, name)
		if finfo, err := os.Stat(filepath.Join(dir, filepath.FromSlash(name))); err == nil {
			fmt.Fprint(hash, " ", finfo.Size(), " ", finfo.ModTime().UnixNano())
		}
		fmt.Fprintln(hash)
	}
	return fmt.Sprintf("%x", hash.Sum(nil))
}

// listPrintDirs returns the folder of each agent who should be changing files now.
func (rs *runState) listPrintDirs(now time.Time) map[string]string {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	if now.Sub(rs.printTs) < printCheckInterval {
		return nil
	}
	rs.printTs = now
	rtn := make(map[string]string)
	for _, turn := range stageTurns(rs.run) {
		if agent := getAgent(rs.run, turn.AgentId); isWorkingTurn(rs.run, turn) && canEdit(rs.run, agent) {
			dir := rs.run.Worktree
			if hasOpenCopy(rs.run, agent.Id) {
				dir = getPart(rs.run, agent.Id).Worktree
			}
			rtn[agent.Id] = dir
		}
	}
	return rtn
}

func (rs *runState) checkConcern(now time.Time) {
	prints := make(map[string]string)
	for agentId, dir := range rs.listPrintDirs(now) {
		prints[agentId] = getWorkPrint(context.Background(), dir)
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if !rs.findConcern(run, prints) {
			return nil, errNothingNew
		}
		return nil, nil
	})
}

// findConcern says if something changed that is worth saving.
func (rs *runState) findConcern(run *wshrpc.OfficeRun, prints map[string]string) bool {
	changed := false
	for agentId, print := range prints {
		turn, rt := getTurn(run, agentId), rs.agents[agentId]
		if turn == nil || print == "" || print == rt.workPrint {
			continue
		}
		rt.workPrint = print
		turn.SinceMs = run.ActiveMs
		changed = true
	}
	var concern *wshrpc.OfficeConcern
	for _, turn := range stageTurns(run) {
		agent := getAgent(run, turn.AgentId)
		limit := concernAfter.Milliseconds() * int64(1+turn.Waits)
		if concern != nil || !isRunning(run) || !isWorkingTurn(run, turn) || run.ActiveMs-turn.SinceMs < limit {
			continue
		}
		minutes := (run.ActiveMs - turn.SinceMs) / 60000
		if run.Concern != nil && run.Concern.AgentId == agent.Id {
			concern = run.Concern
			continue
		}
		text := fmt.Sprintf("%s has been on the same task for %d minutes.", agent.Name, minutes)
		if canEdit(run, agent) {
			text = fmt.Sprintf("%s has been working for %d minutes without changing any file.", agent.Name, minutes)
		}
		addLog(run, fromOffice, logBad, text)
		concern = &wshrpc.OfficeConcern{AgentId: agent.Id, Text: text}
	}
	if concern != run.Concern {
		run.Concern = concern
		changed = true
	}
	return changed
}

// waitLonger gives the agent more time before the next question, a little more each time.
func (rs *runState) waitLonger(run *wshrpc.OfficeRun) {
	agent := getAgent(run, run.Concern.AgentId)
	if turn := getTurn(run, agent.Id); turn != nil {
		turn.SinceMs = run.ActiveMs
		turn.Waits++
	}
	run.Concern = nil
	addLog(run, fromUser, "", fmt.Sprintf("Give %s more time.", strings.TrimSpace(agent.Name)))
}
