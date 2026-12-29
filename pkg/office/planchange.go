// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The user approves what is going to be done, and not only how it ended. So once there is an approved plan, the team
// asks before it does something else, unless the user let it decide by itself for this goal.

const (
	maxPlanChangeLen = 600

	planApprovedText = "Plan approved."
	planSkippedText  = "The work starts without your ok on the plan, as you chose for this goal."
)

func cutText(text string, maxLen int) string {
	return firstLine(strings.Join(strings.Fields(text), " "), maxLen)
}

func canChangePlan(run *wshrpc.OfficeRun) bool {
	switch run.Stage {
	case wshrpc.OfficeStage_Building, wshrpc.OfficeStage_Merging:
		return run.Plan != nil
	case wshrpc.OfficeStage_Advising:
		return run.Plan != nil && run.Moment != wshrpc.OfficeMoment_BeforePlan && run.Moment != wshrpc.OfficeMoment_Decision
	}
	return false
}

func addPlanChange(run *wshrpc.OfficeRun, question *wshrpc.OfficeQuestion, byUser bool) {
	run.PlanChanges = append(run.PlanChanges, &wshrpc.OfficePlanChange{AgentId: question.AgentId, Change: question.Change,
		Reason: question.Text, ByUser: byUser, Ts: time.Now().UnixMilli()})
}

func (rs *runState) changePlan(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	if !canChangePlan(run) {
		return "", nil, fmt.Errorf("the plan can only change while the work is being done")
	}
	question := &wshrpc.OfficeQuestion{Id: uuid.NewString(), AgentId: agentId, Change: cutText(args.Change, maxPlanChangeLen), Text: cutText(args.Reason, maxPlanChangeLen)}
	if question.Change == "" || question.Text == "" {
		return "", nil, fmt.Errorf("change and reason are required")
	}
	agent := getAgent(run, agentId)
	if run.AutoChange {
		addPlanChange(run, question, false)
		addLog(run, fromOffice, "", fmt.Sprintf("%s changed the plan: %s", agent.Name, question.Change))
		return "Recorded. The user let the team decide, and sees it at the end. Go on.", nil, nil
	}
	run.Questions = append(run.Questions, question)
	agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
	addLog(run, fromOffice, "", fmt.Sprintf("%s asks to change the plan: %s", agent.Name, question.Change))
	return "The user decides about this first. End your turn now; the answer arrives here as a new message.", rs.settle(run), nil
}

// answerRequest is the user's click on what an agent asked to do.
func (rs *runState) answerRequest(run *wshrpc.OfficeRun, agentId string, accepted bool, text string) (effect, error) {
	question := getQuestion(run, agentId)
	switch {
	case question != nil && question.Command != "":
		return rs.answerCommand(run, question, accepted), nil
	case question != nil && question.Change != "":
		return rs.answerPlanChange(run, question, accepted, text), nil
	}
	return nil, fmt.Errorf("this question was already answered")
}

func (rs *runState) answerPlanChange(run *wshrpc.OfficeRun, question *wshrpc.OfficeQuestion, accepted bool, text string) effect {
	run.Questions = slices.DeleteFunc(run.Questions, func(item *wshrpc.OfficeQuestion) bool { return item == question })
	answer := fmt.Sprintf("The user doesn't want this change of the plan: %s\nKeep to the approved plan. What can't be done that way stays out, and you say so when you report.", question.Change)
	if accepted {
		addPlanChange(run, question, true)
		addLog(run, fromUser, logGood, fmt.Sprintf("Plan change approved: %s", question.Change))
		answer = fmt.Sprintf("The user approved this change of the plan: %s\nGo on with it.", question.Change)
	} else {
		addLog(run, fromUser, logBad, fmt.Sprintf("Plan change refused: %s", question.Change))
	}
	if text != "" {
		addLog(run, fromUser, "", text)
		answer += "\nThe user said: " + text
	}
	run.Feedback = strings.TrimSpace(run.Feedback + "\n\n" + answer)
	return rs.wakeAgent(run, question.AgentId)
}

func formatPlanChanges(run *wshrpc.OfficeRun) string {
	if len(run.PlanChanges) == 0 {
		return ""
	}
	var items []string
	for _, change := range run.PlanChanges {
		items = append(items, fmt.Sprintf("%s (%s)", change.Change, change.Reason))
	}
	return "\n\nAccepted changes, which come before the plan:\n" + bulletList(items) + "\n"
}

// makeWishesSection has what the user wrote after the plan was approved. Without it, whoever checks the work takes what
// the user asked for later for something that the team made up.
func makeWishesSection(run *wshrpc.OfficeRun) []string {
	var items []string
	before := ""
	for _, entry := range run.Log {
		switch {
		case entry.Text == planApprovedText || entry.Text == planSkippedText:
			items, before = nil, ""
		case entry.From == fromUser && entry.Kind == "":
			text := cutText(entry.Text, maxPlanChangeLen)
			if before != "" {
				text = fmt.Sprintf("%s (after the team wrote: %s)", text, before)
			}
			items, before = append(items, text), ""
		case entry.From != fromUser && entry.From != fromOffice && !entry.Internal:
			before = cutText(entry.Text, 300)
		}
	}
	if len(items) == 0 {
		return nil
	}
	return []string{"# What the user wrote since the plan was approved\nWhat they asked for here counts as much as the plan.\n" + bulletList(items)}
}
