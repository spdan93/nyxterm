// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The user can write to the team at any time, also after the delivery. The main agent answers. A message decides nothing
// by itself: approvals, corrections and new goals stay with the buttons of the office.

const (
	maxMessageLen  = 4000
	maxReplyLen    = 4000
	chatHistoryLen = 12
)

func canChat(run *wshrpc.OfficeRun) bool {
	return run.Stage != wshrpc.OfficeStage_Cancelled && getMain(run) != nil
}

func (rs *runState) chat(run *wshrpc.OfficeRun, text string) (effect, error) {
	if !canChat(run) {
		return nil, fmt.Errorf("this goal was ended, so the team is gone")
	}
	if len(text) > maxMessageLen {
		return nil, fmt.Errorf("the message is too long")
	}
	if leader := getMain(run); getQuestion(run, leader.Id) != nil && run.Interrupted == "" {
		return rs.userAction(run, wshrpc.CommandOfficeActionData{Action: wshrpc.OfficeAction_Answer, AgentId: leader.Id, Text: text})
	}
	addLog(run, fromUser, "", text)
	run.Messages = append(run.Messages, &wshrpc.OfficeMessage{Text: text})
	return rs.startWaiting(run), nil
}

// openChat calls the main agent when the user is waiting for an answer. If it is already working, it gets the message
// along with the work.
func (rs *runState) openChat(run *wshrpc.OfficeRun) {
	if len(run.Messages) == 0 || !canChat(run) || run.Stage == wshrpc.OfficeStage_Preparing {
		return
	}
	leader := getMain(run)
	if getTurn(run, leader.Id) != nil {
		return
	}
	// the conversation of the report is short and has what the user asks about now
	continues := run.Report != nil && (run.Stage == wshrpc.OfficeStage_Delivery || run.Stage == wshrpc.OfficeStage_Done)
	if !rs.agents[leader.Id].launched && !continues {
		forgetSession(leader)
	}
	run.Turns = append(run.Turns, &wshrpc.OfficeTurn{AgentId: leader.Id, Task: wshrpc.OfficeTask_Chat, Waiting: true})
}

func dropChat(run *wshrpc.OfficeRun) {
	run.Messages = nil
	run.Turns = slices.DeleteFunc(run.Turns, func(turn *wshrpc.OfficeTurn) bool { return turn.Task == wshrpc.OfficeTask_Chat })
}

func listMessages(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, message := range run.Messages {
		rtn = append(rtn, message.Text)
	}
	return rtn
}

// takeMessages returns what the user wrote and the agent didn't see yet, or everything without an answer.
func takeMessages(run *wshrpc.OfficeRun, agentId string, all bool) string {
	if !isMain(run, agentId) {
		return ""
	}
	var items []string
	for _, message := range run.Messages {
		if all || !message.Seen {
			items = append(items, message.Text)
		}
		message.Seen = true
	}
	if len(items) == 0 {
		return ""
	}
	return "The user wrote to the team in the chat. Answer with reply_user, and then go on:\n" + bulletList(items)
}

func (rs *runState) replyUser(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	text := strings.TrimSpace(args.Text)
	switch {
	case len(run.Messages) == 0:
		return "", nil, fmt.Errorf("the user isn't waiting for an answer")
	case text == "":
		return "", nil, fmt.Errorf("text is required")
	case len(text) > maxReplyLen:
		return "", nil, fmt.Errorf("the answer is too long. Keep it to what the user needs")
	}
	addLog(run, agentId, "", text)
	if args.NeedsWork {
		run.Log[len(run.Log)-1].Request = strings.Join(listMessages(run), "\n\n")
	}
	run.Messages = nil
	if getTurn(run, agentId).Task != wshrpc.OfficeTask_Chat {
		return "The user got your answer. Go on with your task.", nil, nil
	}
	return "The user got your answer." + endTurnNote, rs.endTurn(run, agentId), nil
}

var stageTexts = map[string]string{
	wshrpc.OfficeStage_Planning:     "The plan is being written.",
	wshrpc.OfficeStage_Advising:     "The specialists are giving their opinion.",
	wshrpc.OfficeStage_PlanApproval: "The plan is ready and waits for the user's approval.",
	wshrpc.OfficeStage_Choosing:     "The team for this goal is being chosen.",
	wshrpc.OfficeStage_TeamApproval: "The user has to decide about the team that you suggested.",
	wshrpc.OfficeStage_Hiring:       "The user has to decide if one more person comes.",
	wshrpc.OfficeStage_Building:     "The work is being done.",
	wshrpc.OfficeStage_Merging:      "The parts of the work are being joined.",
	wshrpc.OfficeStage_Testing:      "The office is running the tests.",
	wshrpc.OfficeStage_Reviewing:    "The work is being reviewed.",
	wshrpc.OfficeStage_Reporting:    "The work is ready, and you are writing the report.",
	wshrpc.OfficeStage_Delivery:     "The work is ready and waits for the user's approval.",
	wshrpc.OfficeStage_Blocked:      "The work is stuck and the user has to decide.",
}

func makeStatusText(run *wshrpc.OfficeRun) string {
	text := stageTexts[run.Stage]
	if run.Stage == wshrpc.OfficeStage_Done {
		text = fmt.Sprintf("The work was approved and is a commit on branch %s, which you have in this folder. Nothing was merged or pushed: the user's own folder is %s, on branch %s.",
			run.Branch, run.Dir, run.BaseBranch)
		if delivered := listDelivered(run); len(delivered) > 0 {
			text = fmt.Sprintf("The work was approved. Each repository that changed has its part as a commit on branch %s: %s. Nothing was merged or pushed: the user's own folder is %s.",
				run.Branch, strings.Join(delivered, ", "), run.Dir)
		}
	}
	if run.Interrupted != "" {
		text += " Everything is stopped: " + run.Interrupted
	}
	if run.TestCmd != "" {
		text += fmt.Sprintf(" The test command is `%s`.", run.TestCmd)
	}
	return text
}

func makeChatHistory(run *wshrpc.OfficeRun) string {
	var items []string
	// without the messages that are waiting, which come on their own
	log := run.Log[:max(len(run.Log)-len(run.Messages), 0)]
	for _, entry := range log[max(len(log)-chatHistoryLen, 0):] {
		name := entry.From
		if agent := getAgent(run, entry.From); agent != nil {
			name = agent.Name
		}
		items = append(items, fmt.Sprintf("%s: %s", name, firstLine(entry.Text, 300)))
	}
	return "# What was said lately\n" + bulletList(items)
}

func makeChatBrief(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	sections := []string{"# Goal from the user\n" + run.Goal, "# Where the work is\n" + makeStatusText(run)}
	if run.Plan != nil {
		sections = append(sections, fmt.Sprintf("# Plan\n%s\n%s", run.Plan.Summary, numberedList(run.Plan.Tasks)))
	}
	if working := makeWorkingList(run, agent.Id); working != "" {
		sections = append(sections, working)
	}
	if run.Report != nil {
		sections = append(sections, "# Your report to the user\n"+formatReport(run.Report))
	}
	if run.WorkSummary != "" {
		sections = append(sections, "# What was reported about the work\n"+run.WorkSummary)
	}
	if run.DiffStat != "" {
		sections = append(sections, "# Files changed\n"+run.DiffStat)
	}
	if waiting := makeWaitingSection(run, agent.Id); len(waiting) > 0 {
		sections = append(sections, waiting...)
	}
	sections = append(sections, makeChatHistory(run), "# What the user wrote now\n"+bulletList(listMessages(run)))
	do := "You answer for the whole office. Answer the user with reply_user: in the user's language, straight to the point, in plain words. Look into the project when the answer isn't above, and never guess. Don't edit files.\n"
	if slices.ContainsFunc(run.Turns, func(turn *wshrpc.OfficeTurn) bool { return turn.Task == wshrpc.OfficeTask_Stage }) {
		do += "If someone who is working has to know it, tell them with send_note before you answer. "
	}
	do += "If the user asks for something to be changed or built and nobody can take it now, set needswork to true and say so. The office then offers the user a button for it. " +
		"You can't approve, start, stop or resume anything."
	for _, message := range run.Messages {
		message.Seen = true
	}
	return strings.Join(append(sections, "# What to do now\n"+do), "\n\n")
}
