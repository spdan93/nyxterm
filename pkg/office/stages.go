// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"log"
	"slices"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// stageMoves is the whole way of a goal: for each stage, the ones that can come after it. The functions that decide about
// the next one are spread over the files of each subject, so this is the place to look at when a stage is new or changes.
// Starting the same stage over, after a stop or for another round, is always possible, and so is giving up before the end.
var stageMoves = map[string][]string{
	"":                              {wshrpc.OfficeStage_Queued, wshrpc.OfficeStage_Preparing},
	wshrpc.OfficeStage_Queued:       {wshrpc.OfficeStage_Preparing},
	wshrpc.OfficeStage_Preparing:    append([]string{wshrpc.OfficeStage_Baseline}, startStages...),
	wshrpc.OfficeStage_Baseline:     startStages,
	wshrpc.OfficeStage_Choosing:     {wshrpc.OfficeStage_TeamApproval, wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Planning},
	wshrpc.OfficeStage_TeamApproval: {wshrpc.OfficeStage_Choosing, wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Planning},
	wshrpc.OfficeStage_Planning:     {wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_PlanApproval},
	// the main agent can make the team or the path another one before the user says yes
	wshrpc.OfficeStage_PlanApproval: append([]string{wshrpc.OfficeStage_Planning, wshrpc.OfficeStage_Choosing}, workStages...),
	wshrpc.OfficeStage_Hiring:       {wshrpc.OfficeStage_Building},
	// a goal without anybody who checks goes on to the user, and a change of the plan can need the user first. At the cost
	// limit the user can take what an earlier round finished
	wshrpc.OfficeStage_Building: {wshrpc.OfficeStage_Merging, wshrpc.OfficeStage_Testing, wshrpc.OfficeStage_Planning, wshrpc.OfficeStage_PlanApproval, wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Delivery},
	wshrpc.OfficeStage_Merging:  {wshrpc.OfficeStage_Testing, wshrpc.OfficeStage_Delivery},
	wshrpc.OfficeStage_Testing:  append([]string{wshrpc.OfficeStage_Building, wshrpc.OfficeStage_Reviewing}, checkStages...),
	// the documents are reviewed after the report, so the delivery can come right after it
	wshrpc.OfficeStage_Reviewing: append([]string{wshrpc.OfficeStage_Building, wshrpc.OfficeStage_Testing}, checkStages...),
	// what comes after the specialists depends on what they were asked
	wshrpc.OfficeStage_Advising:  append([]string{wshrpc.OfficeStage_Planning, wshrpc.OfficeStage_PlanApproval, wshrpc.OfficeStage_Hiring, wshrpc.OfficeStage_Building, wshrpc.OfficeStage_Testing}, checkStages...),
	wshrpc.OfficeStage_Blocked:   {wshrpc.OfficeStage_Building, wshrpc.OfficeStage_Reporting, wshrpc.OfficeStage_Delivery},
	wshrpc.OfficeStage_Reporting: {wshrpc.OfficeStage_Reviewing, wshrpc.OfficeStage_Delivery},
	wshrpc.OfficeStage_Delivery:  {wshrpc.OfficeStage_Done, wshrpc.OfficeStage_Building, wshrpc.OfficeStage_Testing, wshrpc.OfficeStage_Reporting},
	// the user can put it on newer work, or have the failed checks of a pull request fixed
	wshrpc.OfficeStage_Done: {wshrpc.OfficeStage_Testing, wshrpc.OfficeStage_Building},
}

var startStages = []string{wshrpc.OfficeStage_Choosing, wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Planning}
var workStages = []string{wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Hiring, wshrpc.OfficeStage_Building}
var checkStages = []string{wshrpc.OfficeStage_Advising, wshrpc.OfficeStage_Blocked, wshrpc.OfficeStage_Reporting, wshrpc.OfficeStage_Delivery}

func canMove(from string, to string) bool {
	return from == to || slices.Contains(stageMoves[from], to) || (to == wshrpc.OfficeStage_Cancelled && !isFinishedStage(from))
}

// checkMove only complains: stopping a goal in the middle would be worse for the user than an odd order. The tests fail.
var checkMove = func(run *wshrpc.OfficeRun, to string) {
	if !canMove(run.Stage, to) {
		log.Printf("[office] %s\n", describeMove(run.Stage, to))
	}
}

func describeMove(from string, to string) string {
	return fmt.Sprintf("a goal went from %q to %q, which isn't in stageMoves", from, to)
}
