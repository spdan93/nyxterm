// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/spdan93/nyxterm/pkg/util/fileutil"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// What each goal took, by stage and round, so that the user can compare teams, models and ways of working. It stays on
// this computer, and outlives the goal and its copy of the project.

const (
	recordsFileName  = "records.json"
	recordsVersion   = 1
	maxRecords       = 1000
	maxRecordGoalLen = 300
	maxReworkLen     = 300
)

var recordsLock sync.Mutex

type recordsFile struct {
	Version int                    `json:"version"`
	Records []*wshrpc.OfficeRecord `json:"records"`
}

func subtractUsage(total wshrpc.OfficeUsage, past *wshrpc.OfficeUsage) wshrpc.OfficeUsage {
	if past == nil {
		return total
	}
	// the count can go back a little when a program opens a conversation again
	rtn := wshrpc.OfficeUsage{InputTokens: max(total.InputTokens-past.InputTokens, 0), CachedTokens: max(total.CachedTokens-past.CachedTokens, 0),
		OutputTokens: max(total.OutputTokens-past.OutputTokens, 0), CostUsd: max(total.CostUsd-past.CostUsd, 0)}
	rtn.NoPrice = total.NoPrice && rtn.InputTokens+rtn.CachedTokens+rtn.OutputTokens > 0
	return rtn
}

func getStep(run *wshrpc.OfficeRun) *wshrpc.OfficeStep {
	round := getRound(run)
	for _, step := range run.Steps {
		if step.Stage == run.Stage && step.Round == round {
			return step
		}
	}
	step := &wshrpc.OfficeStep{Stage: run.Stage, Round: round}
	run.Steps = append(run.Steps, step)
	return step
}

// getRound goes on counting where run.Attempt starts over, which it does after each word of the user.
func getRound(run *wshrpc.OfficeRun) int {
	round := 1
	for _, rework := range run.Reworks {
		if rework.Kind != wshrpc.OfficeRework_Plan {
			round++
		}
	}
	return round
}

// countStep gives what was used since the last time to the current stage. It runs before every change of a goal, and so
// before the stage changes.
func countStep(run *wshrpc.OfficeRun) {
	total := totalUsage(run)
	if run.Counted == nil {
		run.Counted = &wshrpc.OfficeCounted{}
	}
	used, ms := subtractUsage(total, &run.Counted.OfficeUsage), run.ActiveMs-run.Counted.Ms
	if run.Stage == "" || (used == wshrpc.OfficeUsage{} && ms <= 0) {
		return
	}
	step := getStep(run)
	addUsage(&step.OfficeUsage, &used)
	step.Ms += max(ms, 0)
	run.Counted = &wshrpc.OfficeCounted{OfficeUsage: total, Ms: run.ActiveMs}
}

// addRework notes why the work goes back to whoever does it.
func addRework(run *wshrpc.OfficeRun, kind string, text string) {
	run.Reworks = append(run.Reworks, &wshrpc.OfficeRework{Kind: kind, Stage: run.Stage, Text: firstLine(text, maxReworkLen)})
}

// getObjection is what the user reads about a correction, next to its kind.
func getObjection(run *wshrpc.OfficeRun, kind string, reason string) string {
	switch kind {
	case wshrpc.OfficeRework_Tests:
		return run.TestCmd
	case wshrpc.OfficeRework_Checks:
		for _, check := range run.CheckResults {
			if !check.Passed && !check.Old {
				return check.Command
			}
		}
	case wshrpc.OfficeRework_Review:
		if review := run.Reviews[len(run.Reviews)-1]; len(review.Issues) > 0 {
			return review.Issues[0]
		}
	}
	return reason
}

func countBlocks(run *wshrpc.OfficeRun) int {
	count := 0
	for _, block := range run.Blocks {
		count += max(block.Count, 1)
	}
	return count
}

func makeRecord(run *wshrpc.OfficeRun) *wshrpc.OfficeRecord {
	setup := getSetup(run)
	rtn := &wshrpc.OfficeRecord{RunId: run.RunId, Dir: run.Dir, Remote: run.Remote, Goal: firstLine(run.Goal, maxRecordGoalLen), OfficeName: setup.Name,
		Path: run.Path, Delivered: run.Stage == wshrpc.OfficeStage_Done, CreatedTs: run.CreatedTs, EndedTs: run.UpdatedTs, Ms: run.ActiveMs,
		OfficeUsage: totalUsage(run), Rounds: getRound(run), Steps: run.Steps, Reworks: run.Reworks, Blocks: countBlocks(run)}
	for _, agent := range run.Team {
		if agent.Usage != nil && agent.Usage.InputTokens+agent.Usage.CachedTokens+agent.Usage.OutputTokens > 0 {
			rtn.Agents = append(rtn.Agents, &wshrpc.OfficeRecordAgent{Name: agent.Name, Engine: agent.Engine, Model: agent.Model, OfficeUsage: *agent.Usage})
		}
	}
	if len(run.Reviews) > 0 {
		checks := run.Reviews[len(run.Reviews)-1].Checks
		rtn.Criteria = len(checks)
		for _, check := range checks {
			if check.Result == wshrpc.OfficeCheck_Met {
				rtn.CriteriaMet++
			}
		}
	}
	return rtn
}

func readRecords_nolock() ([]*wshrpc.OfficeRecord, error) {
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), recordsFileName))
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var file recordsFile
	if err := json.Unmarshal(data, &file); err != nil {
		return nil, err
	}
	if file.Version > recordsVersion {
		return nil, fmt.Errorf("the numbers of your goals were written by a newer version of NyxTerm")
	}
	return slices.DeleteFunc(file.Records, func(record *wshrpc.OfficeRecord) bool { return record == nil }), nil
}

// changeRecords doesn't write over a file that it can't read.
func changeRecords(fn func(records []*wshrpc.OfficeRecord) []*wshrpc.OfficeRecord) error {
	recordsLock.Lock()
	defer recordsLock.Unlock()
	records, err := readRecords_nolock()
	if err != nil {
		return err
	}
	records = fn(records)
	data, err := json.Marshal(&recordsFile{Version: recordsVersion, Records: records[max(len(records)-maxRecords, 0):]})
	if err != nil {
		return err
	}
	return fileutil.AtomicWriteFile(filepath.Join(getOfficeDir(), recordsFileName), data, 0600)
}

func keepRecord(run *wshrpc.OfficeRun) {
	// a goal that never got anywhere says nothing
	if len(run.Steps) == 0 {
		return
	}
	record := makeRecord(run)
	err := changeRecords(func(records []*wshrpc.OfficeRecord) []*wshrpc.OfficeRecord {
		idx := slices.IndexFunc(records, func(item *wshrpc.OfficeRecord) bool { return item.RunId == run.RunId })
		if idx < 0 {
			return append(records, record)
		}
		record.EndedTs = records[idx].EndedTs
		records[idx] = record
		return records
	})
	if err != nil {
		log.Printf("[office] couldn't keep the numbers of %s: %v\n", run.RunId, err)
	}
}

// recordShown leaves out what changes without a difference for the numbers.
func recordShown(run *wshrpc.OfficeRun) string {
	usage := totalUsage(run)
	return fmt.Sprintf("%s %d %.4f %d %d", run.Stage, usage.InputTokens+usage.CachedTokens+usage.OutputTokens, usage.CostUsd, run.ActiveMs/1000, len(run.Reworks))
}

// ListRecords returns the goals of a project, the newest first.
func ListRecords(dir string) ([]*wshrpc.OfficeRecord, error) {
	recordsLock.Lock()
	defer recordsLock.Unlock()
	records, err := readRecords_nolock()
	if err != nil {
		return nil, err
	}
	records = slices.DeleteFunc(records, func(record *wshrpc.OfficeRecord) bool { return record.Dir != dir })
	slices.Reverse(records)
	return records, nil
}

func DeleteRecords(dir string) error {
	if strings.TrimSpace(dir) == "" {
		return fmt.Errorf("a project is required")
	}
	return changeRecords(func(records []*wshrpc.OfficeRecord) []*wshrpc.OfficeRecord {
		return slices.DeleteFunc(records, func(record *wshrpc.OfficeRecord) bool { return record.Dir == dir })
	})
}
