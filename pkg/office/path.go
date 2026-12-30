// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A small goal doesn't pay for a whole team. On the short path whoever leads the work also plans it and reports it, in the
// same conversation, and somebody else reviews. The main agent stays for the user: it chooses the path when the user
// doesn't, answers in the chat, brings what is held back and steps in when the work gets stuck.

func isShort(run *wshrpc.OfficeRun) bool {
	return run.Path == wshrpc.OfficePath_Short
}

// canShorten needs somebody besides the main agent who does the work, or both paths are the same.
func canShorten(run *wshrpc.OfficeRun) bool {
	lead, main := getTechLead(run), getMain(run)
	return lead != nil && main != nil && lead.Id != main.Id && !lead.Temporary
}

// canOfferShort leaves the choice out when the user has a specialist take part in every goal.
func canOfferShort(run *wshrpc.OfficeRun) bool {
	return run.Path == wshrpc.OfficePath_Auto && canShorten(run) && !slices.ContainsFunc(run.Team, func(agent *wshrpc.OfficeAgent) bool {
		return !agent.Dismissed && !isMain(run, agent.Id) && len(agentMoments(agent)) > 0
	})
}

// getPlanner is who writes the plan and the report.
func getPlanner(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	if isShort(run) {
		return getTechLead(run)
	}
	return getMain(run)
}

func isPlanner(run *wshrpc.OfficeRun, agentId string) bool {
	agent := getPlanner(run)
	return agent != nil && agent.Id == agentId
}

// speaksToUser says if the user is the reader of what an agent hands in now.
func speaksToUser(run *wshrpc.OfficeRun, agentId string) bool {
	return isMain(run, agentId) || (isPlanner(run, agentId) && (run.Stage == wshrpc.OfficeStage_Planning || run.Stage == wshrpc.OfficeStage_Reporting))
}

func checkPath(path string) error {
	if !slices.Contains([]string{wshrpc.OfficePath_Auto, wshrpc.OfficePath_Short, wshrpc.OfficePath_Full}, path) {
		return fmt.Errorf("unknown path %q", path)
	}
	return nil
}

// takePath reads what the main agent chose. Without an answer that fits, the goal gets the whole team.
func takePath(run *wshrpc.OfficeRun, args toolArgs) error {
	if run.Path != wshrpc.OfficePath_Auto {
		return nil
	}
	path := strings.TrimSpace(args.Path)
	if path != wshrpc.OfficePath_Short || !canOfferShort(run) {
		run.Path = wshrpc.OfficePath_Full
		return nil
	}
	if len(args.Agents) > 0 {
		return fmt.Errorf("nobody else joins on the short path. Leave agents empty, or choose the full path")
	}
	run.Path = wshrpc.OfficePath_Short
	return nil
}

// switchPath is the user's click next to the plan. The plan stays: the team takes it over, or whoever does the work
// starts with it at once.
func (rs *runState) switchPath(run *wshrpc.OfficeRun) (effect, error) {
	if isShort(run) {
		planner := getPlanner(run)
		run.Path = wshrpc.OfficePath_Full
		run.Suggestion = nil
		addLog(run, fromUser, "", "Use the whole team for this goal.")
		run.Feedback = fmt.Sprintf("The user wants the whole team on this goal. %s wrote the plan so far. Keep what holds, and correct the rest.", planner.Name)
		return rs.enterStart(run), nil
	}
	if !canShorten(run) || slices.ContainsFunc(run.Bench, func(agent *wshrpc.OfficeAgent) bool { return agent.Temporary }) {
		return nil, fmt.Errorf("this team has no short path for this goal")
	}
	run.Path = wshrpc.OfficePath_Short
	run.Parts, run.Plan.Coordinator = nil, ""
	addLog(run, fromUser, "", "Take the short path.")
	addLog(run, fromUser, logGood, planApprovedText)
	run.Feedback = ""
	return rs.leavePlan(run, nil), nil
}

const choosePathTask = `
Also choose the path of this goal, in "path":
- "short": %s plans it, does it and reports it alone, %s. You only come back when something gets stuck. For a goal that is clear as it is written, touches a few files of one area and has no choice that is expensive to undo. Nobody else joins then.
- "full": you plan it with the team. For everything else, and when in doubt.
The reason also says why this path, in words that the user understands.`

func makePathTask(run *wshrpc.OfficeRun) string {
	if !canOfferShort(run) {
		return ""
	}
	check := "and the user checks it"
	if reviewer := getReviewer(run); reviewer != nil {
		check = reviewer.Name + " reviews it"
	}
	return fmt.Sprintf(choosePathTask, getTechLead(run).Name, check)
}

const shortPlanRules = `# How to plan
This goal takes the short path: you plan it, do it and report it, without the rest of the team.
- Read only what this goal touches. Don't edit anything before the user approves the plan.
- One to three tasks, naming the files. Each acceptance criterion checks one thing and says how: a command and what it answers, or a screen and what it shows. Cover the case that goes wrong and what must stay as it was, when the goal has them.
- Everything in the plan is for the user, in the language of the goal and in plain words. Put what you assume, what you leave out and any risk in the summary.
- When the goal is about security, also look for known problems in the dependencies, with the audit of the project's package manager. If it can't run here, the report says so.
- When the goal turns out bigger than it looked, say so in the first sentence of the summary, so that the user can call the whole team.`
