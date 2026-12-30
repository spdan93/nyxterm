// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
	"log"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Whoever planned a goal closes it with a report for the user, who reads it before approving the delivery. What the
// office knows by itself, such as tests, files, time and cost, goes next to it on the screen and costs no tokens.

func (rs *runState) enterReporting(run *wshrpc.OfficeRun) effect {
	if overLimit(run) {
		return rs.skipReport(run)
	}
	rs.setStage(run, wshrpc.OfficeStage_Reporting)
	run.DocTries, run.DocsLooked, run.DocsObjection = 0, false, ""
	openDocs(run)
	planner := getPlanner(run)
	if !rs.agents[planner.Id].launched {
		// the task has what the report needs, and what the user asks later continues from it
		forgetSession(planner)
	}
	return rs.giveTurns(run, planner)
}

// skipReport hands over the work without a report, because the work is ready and shouldn't wait for it.
func (rs *runState) skipReport(run *wshrpc.OfficeRun) effect {
	text := "The report couldn't be written. The work itself is ready."
	if overLimit(run) {
		text = "This goal reached its cost limit, so nobody wrote the report. The work itself is ready."
	}
	addLog(run, fromOffice, "", text)
	rs.setStage(run, wshrpc.OfficeStage_Delivery)
	if !run.DocsOpen {
		return nil
	}
	return func(epoch int) {
		if err := rs.dropDocs(context.Background()); err != nil {
			log.Printf("[office] error putting the documents back: %v\n", err)
		}
	}
}

func (rs *runState) submitReport(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	report := &wshrpc.OfficeReport{Summary: args.Summary, Done: cleanList(args.Done), Try: cleanList(args.Try),
		Decisions: cleanList(args.Decisions), Open: cleanList(args.Open)}
	if len(report.Done) == 0 {
		return "", nil, fmt.Errorf("done needs at least one item")
	}
	proposals, err := cleanProposals(args.Proposals)
	if err != nil {
		return "", nil, err
	}
	addProposals(run, proposals)
	if run.DocsOpen {
		removeTurn(run, agentId)
		rs.epoch++
		return "Report received. The office looks at the documents, and then the user reads it." + endTurnNote,
			func(epoch int) { rs.finishReport(epoch, agentId, report) }, nil
	}
	run.Report = report
	addLog(run, agentId, logGood, report.Summary)
	rs.setStage(run, wshrpc.OfficeStage_Delivery)
	return "Report received. The user is reading it and may write to you." + endTurnNote, nil, nil
}

func listReviewNotes(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, review := range run.Reviews {
		rtn = append(rtn, review.Notes...)
	}
	return rtn
}

func makeReportSections(run *wshrpc.OfficeRun) []string {
	sections := makeChangeSections(run)
	if len(run.Reviews) > 0 {
		last := run.Reviews[len(run.Reviews)-1]
		items := []string{last.Summary}
		for _, check := range last.Checks {
			items = append(items, fmt.Sprintf("Criterion %d: %s. %s", check.Criterion, check.Result, check.Evidence))
		}
		sections = append(sections, "# What the reviewer found\n"+bulletList(items))
		if notes := listReviewNotes(run); len(notes) > 0 {
			sections = append(sections, "# Small problems that the reviewer left for the user. Each one goes in \"open\", unless it was solved\n"+bulletList(notes))
		}
	}
	if getReviewer(run) == nil {
		sections = append(sections, "# Nobody checked the criteria\nThe user does. Say so in \"open\", and put in \"try\" how to check each one.")
	}
	var opinions, against []string
	for _, opinion := range cycleOpinions(run) {
		if opinion.Overruled {
			against = append(against, formatOpinion(run, opinion))
		} else if slices.Contains([]string{wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery, wshrpc.OfficeMoment_Ruling}, opinion.Moment) &&
			opinion.Verdict == wshrpc.OfficeVerdict_Ok {
			opinions = append(opinions, firstLine(formatOpinion(run, opinion), 300))
		}
	}
	for _, review := range run.Reviews {
		if review.Overruled {
			against = append(against, formatReview(review))
		}
	}
	if len(opinions) > 0 {
		sections = append(sections, "# What the specialists said about the result\n"+bulletList(opinions))
	}
	if len(against) > 0 {
		sections = append(sections, "# Objections that were overruled. The user has to know them\n"+strings.Join(against, "\n\n"))
	}
	return sections
}

func formatReport(report *wshrpc.OfficeReport) string {
	text := report.Summary + "\n" + bulletList(report.Done)
	for _, section := range []struct {
		title string
		items []string
	}{{"How to try it", report.Try}, {"Decisions", report.Decisions}, {"Open", report.Open}} {
		if len(section.items) > 0 {
			text += "\n" + section.title + ":\n" + bulletList(section.items)
		}
	}
	return text
}

const reportTask = "Write the final report for the user with submit_report, in the language of the goal and in plain words. It is the only thing they read about this work, so it has to be complete, " +
	"and every sentence has to tell them something. The office shows tests, files, time and cost next to it, so leave those out. Say plainly what couldn't be checked. " +
	"What teammates told you is in short English: look at the change itself when it isn't enough, and never report something that you can't back."
