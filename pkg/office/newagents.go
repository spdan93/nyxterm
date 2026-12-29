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

// The main agent can create others when the office has nobody for something. They have the same limits as everyone else,
// stay for one goal, and the user can send them away at any time or keep them in the office.

const (
	maxNewAgents      = 8
	maxInstructionLen = 1500
	maxWhyLen         = 300
	sizeStrong        = "strong"
)

// The characters of the screen for the user's own agents.
// the parts are in the order of the AvatarLook type of the frontend
var newAgentLooks = []string{
	"person-1-long-0-plain-thick-none-blazer-8-tablet-1",
	"person-5-dreads-1-beard-none-none-tshirt-6-none-2",
	"person-4-bun-0-plain-thin-none-labcoat-0-magnifier-1",
	"person-1-curls-4-freckles-none-headphones-hoodie-7-none-0",
	"person-7-bald-0-fullbeard-thin-none-blazer-2-none-4",
	"person-2-buns-10-plain-thick-none-overalls-10-none-6",
	"robot-0-short-4-plain-none-none-tshirt-0-none-0",
	"cat-0-short-3-plain-none-none-hoodie-8-coffee-1",
}

// chooseLook avoids the looks that somebody there already has.
func chooseLook(run *wshrpc.OfficeRun) string {
	for _, look := range newAgentLooks {
		if !slices.ContainsFunc(slices.Concat(run.Team, run.Bench), func(agent *wshrpc.OfficeAgent) bool { return agent.Look == look }) {
			return look
		}
	}
	return newAgentLooks[countNewAgents(run)%len(newAgentLooks)]
}

func countNewAgents(run *wshrpc.OfficeRun) int {
	count := 0
	for _, agent := range slices.Concat(run.Team, run.Bench) {
		if agent.Temporary && !agent.Dismissed {
			count++
		}
	}
	return count
}

func newAgentLimit(run *wshrpc.OfficeRun) int {
	return min(max(run.MaxActive, 2), maxNewAgents)
}

func isBeforeWork(run *wshrpc.OfficeRun) bool {
	return run.Stage == wshrpc.OfficeStage_Choosing || run.Stage == wshrpc.OfficeStage_Planning
}

func canCreateAgents(run *wshrpc.OfficeRun) bool {
	return getSetup(run).NewAgents != wshrpc.OfficeNewAgents_Never && !isFinishedStage(run.Stage) &&
		run.Stage != wshrpc.OfficeStage_Reporting && run.Stage != wshrpc.OfficeStage_Delivery && countNewAgents(run) < newAgentLimit(run)
}

func makeNewAgent(run *wshrpc.OfficeRun, args toolArgs) (*wshrpc.OfficeAgent, error) {
	main := getMain(run)
	agent := &wshrpc.OfficeAgent{Id: "custom-" + uuid.NewString()[:8], Role: wshrpc.OfficeRole_Custom, Name: firstLine(args.Name, 24), Title: firstLine(args.Title, 40),
		Engine: main.Engine, Persona: strings.TrimSpace(args.Instructions), Why: firstLine(args.Reason, maxWhyLen), Temporary: true,
		Look: chooseLook(run), Status: wshrpc.OfficeAgentStatus_Offline}
	switch {
	case agent.Name == "" || agent.Title == "" || agent.Persona == "":
		return nil, fmt.Errorf("name, title and instructions are required")
	case agent.Why == "":
		return nil, fmt.Errorf("reason is required, because the user reads it")
	case len(agent.Persona) > maxInstructionLen:
		return nil, fmt.Errorf("keep the instructions under %d characters", maxInstructionLen)
	}
	if slices.ContainsFunc(slices.Concat(run.Team, run.Bench), func(other *wshrpc.OfficeAgent) bool { return strings.EqualFold(other.Name, agent.Name) }) {
		return nil, fmt.Errorf("there is already somebody called %s", agent.Name)
	}
	switch args.Duty {
	case wshrpc.OfficeDuty_Make, wshrpc.OfficeDuty_Check:
		agent.Duties = []string{args.Duty}
	case "advise":
		for _, moment := range customMoments {
			if slices.Contains(args.Moments, moment) {
				agent.Moments = append(agent.Moments, moment)
			}
		}
		if len(agent.Moments) == 0 {
			return nil, fmt.Errorf("moments is required for somebody who advises")
		}
	default:
		return nil, fmt.Errorf("duty must be \"make\", \"check\" or \"advise\"")
	}
	for _, id := range args.Tools {
		if !slices.Contains(main.Tools, id) {
			return nil, fmt.Errorf("you can only give tools that you have yourself")
		}
		agent.Tools = append(agent.Tools, id)
	}
	choice := smallChoice
	if args.Size == sizeStrong {
		choice = topChoice
	}
	choice = equivalentModel(choice, agent.Engine)
	agent.Model, agent.Effort = choice.Model, choice.Effort
	if agent.Model == "" {
		// a program of many companies, where only the user's own choice is known
		agent.Model, agent.Effort = main.Model, main.Effort
	}
	return agent, nil
}

func (rs *runState) createAgent(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	switch {
	case !isMain(run, agentId):
		return "", nil, fmt.Errorf("only %s can create agents. Send them a note with what is missing", getMain(run).Name)
	case getSetup(run).NewAgents == wshrpc.OfficeNewAgents_Never:
		return "", nil, fmt.Errorf("the user doesn't want new agents in this office. Work with the ones who are there")
	case overLimit(run):
		return "", nil, fmt.Errorf("this goal reached its cost limit")
	case !canCreateAgents(run):
		return "", nil, fmt.Errorf("nobody else can come now. Up to %d new agents fit in this goal, and none once the work is ready", newAgentLimit(run))
	}
	agent, err := makeNewAgent(run, args)
	if err != nil {
		return "", nil, err
	}
	var part *wshrpc.OfficePart
	if len(args.TaskNumbers) > 0 {
		if part, err = makeLatePart(run, agent, agentId, args.TaskNumbers); err != nil {
			return "", nil, err
		}
	}
	run.Bench = append(run.Bench, agent)
	addLog(run, fromOffice, "", fmt.Sprintf("%s created %s, %s: %s", getMain(run).Name, agent.Name, agent.Title, agent.Why))
	if isBeforeWork(run) {
		text := fmt.Sprintf("%s is ready, with the id %s. The user sees everyone new together with your plan.", agent.Name, agent.Id)
		if isTechLead(run, agent.Id) {
			text += fmt.Sprintf(" %s produces everything that you don't put in \"parts\" for somebody else.", agent.Name)
		} else if canTakePart(run, agent) {
			text += " Give them tasks in \"parts\" of submit_plan."
		}
		return text, nil, nil
	}
	if part != nil {
		run.Parts = append(run.Parts, part)
	}
	if getSetup(run).NewAgents == wshrpc.OfficeNewAgents_Ask {
		agent.Asked = true
		return "The user wants to be asked first, and is looking at it now. Go on without them.", nil, nil
	}
	return fmt.Sprintf("%s joined, with the id %s.", agent.Name, agent.Id), rs.admitAgent(run, agent.Id), nil
}

// makeLatePart gives tasks to somebody who comes in the middle of the first round, when nothing was joined yet.
func makeLatePart(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, askedBy string, numbers []int) (*wshrpc.OfficePart, error) {
	if isBeforeWork(run) {
		return nil, fmt.Errorf("leave tasknumbers out for now, and use \"parts\" of submit_plan")
	}
	if !hasDuty(agent, wshrpc.OfficeDuty_Make) {
		return nil, fmt.Errorf("only somebody with the duty \"make\" can take tasks")
	}
	if run.Plan == nil || run.Stage != wshrpc.OfficeStage_Building || run.Attempt > 1 || run.MaxActive < 2 || findPart(run, wshrpc.OfficePart_Merged) != nil {
		return nil, fmt.Errorf("tasks can only be split in the first round, while the work is being done. Leave tasknumbers out")
	}
	tasks, err := cleanTasks(numbers, len(run.Plan.Tasks))
	if err != nil {
		return nil, err
	}
	left := len(run.Plan.Tasks) - len(tasks)
	for _, part := range run.Parts {
		if part.State != wshrpc.OfficePart_Accepted {
			continue
		}
		left -= len(part.Tasks)
		for _, task := range tasks {
			if slices.Contains(part.Tasks, task) {
				return nil, fmt.Errorf("task %d belongs to %s", task, getAgent(run, part.AgentId).Name)
			}
		}
	}
	if left < 1 {
		return nil, fmt.Errorf("leave at least one task for %s", getTechLead(run).Name)
	}
	return &wshrpc.OfficePart{AgentId: agent.Id, AskedBy: askedBy, Reason: agent.Why, Tasks: tasks, State: wshrpc.OfficePart_Asked}, nil
}

// admitAgent brings in somebody who was created after the plan was approved.
func (rs *runState) admitAgent(run *wshrpc.OfficeRun, agentId string) effect {
	findMember(run, agentId).Asked = false
	rs.joinTeam(run, agentId)
	idx := slices.IndexFunc(run.Parts, func(part *wshrpc.OfficePart) bool {
		return part.AgentId == agentId && part.State == wshrpc.OfficePart_Asked
	})
	if idx < 0 {
		return nil
	}
	part := run.Parts[idx]
	lead := getTechLead(run)
	turn := getTurn(run, lead.Id)
	if run.Stage != wshrpc.OfficeStage_Building || turn == nil || turn.Task != wshrpc.OfficeTask_Stage {
		// the work went on while the user was thinking
		part.State = wshrpc.OfficePart_Declined
		return nil
	}
	rs.acceptPart(run, part)
	addOfficeNote(run, lead.Id, fmt.Sprintf("%s (id %s) now does these tasks of the plan on another copy of the project: %s. Leave them, and the files that they touch.",
		getAgent(run, agentId).Name, agentId, strings.Trim(fmt.Sprint(part.Tasks), "[]")))
	return rs.giveTurns(run, getAgent(run, agentId))
}

func addOfficeNote(run *wshrpc.OfficeRun, agentId string, text string) {
	run.Notes = append(run.Notes, &wshrpc.OfficeNote{Ts: time.Now().UnixMilli(), From: fromOffice, To: agentId, Text: text, Attempt: run.Attempt})
}

// bringNewAgents takes in whoever the user approved with the plan. Without a list, that is everyone.
func (rs *runState) bringNewAgents(run *wshrpc.OfficeRun, chosen []string) {
	isFirstTeam := !isSoftware(run) && len(run.Team) == 1
	for _, agent := range slices.Clone(run.Bench) {
		if !agent.Temporary {
			continue
		}
		if chosen != nil && !slices.Contains(chosen, agent.Id) {
			rs.removeFromBench(run, agent)
			continue
		}
		rs.joinTeam(run, agent.Id)
		if isFirstTeam {
			// an office that only had its main agent keeps the team that it put together
			if err := keepAgent(run, agent, wshrpc.OfficePresence_Always); err != nil {
				addLog(run, fromOffice, logBad, fmt.Sprintf("%s couldn't be kept in the office: %v", agent.Name, err))
			}
		}
	}
}

func (rs *runState) removeFromBench(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) {
	run.Bench = slices.DeleteFunc(run.Bench, func(item *wshrpc.OfficeAgent) bool { return item.Id == agent.Id })
	run.Parts = slices.DeleteFunc(run.Parts, func(part *wshrpc.OfficePart) bool { return part.AgentId == agent.Id })
	addLog(run, fromUser, "", fmt.Sprintf("Go on without %s.", agent.Name))
}

// keepAgent puts somebody that the main agent created into the saved office.
func keepAgent(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, presence string) error {
	err := updateSetup(getSetup(run).Id, func(setup *wshrpc.OfficeSetup) error {
		if findAgent(setup.Team, agent.Id) != nil {
			return nil
		}
		kept := *agent
		kept.Presence, kept.Temporary = presence, false
		setup.Team = append(setup.Team, &kept)
		return nil
	})
	if err == nil {
		agent.Temporary = false
	}
	return err
}

func (rs *runState) dismissAgent(run *wshrpc.OfficeRun, agentId string) (effect, error) {
	agent := findMember(run, agentId)
	if agent == nil || agent.Dismissed || (!agent.Temporary && agent.Why == "") {
		return nil, fmt.Errorf("only an agent that was created during the goal can be sent away")
	}
	if getAgent(run, agentId) == nil {
		rs.removeFromBench(run, agent)
		return nil, nil
	}
	wasLead, turn := isTechLead(run, agentId), getTurn(run, agentId)
	hadStage := turn != nil && turn.Task == wshrpc.OfficeTask_Stage
	part := getPart(run, agentId)
	addLog(run, fromUser, "", fmt.Sprintf("Go on without %s.", agent.Name))
	agent.Dismissed = true
	if run.LeadId == agentId {
		run.LeadId = ""
	}
	run.Questions = slices.DeleteFunc(run.Questions, func(question *wshrpc.OfficeQuestion) bool { return question.AgentId == agentId })
	removeTurn(run, agentId)
	stop := rs.stopAgent(run, agentId)
	if part != nil && part.State == wshrpc.OfficePart_Accepted {
		return joinEffects(rs.saveAndDropPart(run, part, stop), rs.takeBackTasks(run, part)), nil
	}
	if !hadStage {
		return stop, nil
	}
	if wasLead && (run.Stage == wshrpc.OfficeStage_Building || run.Stage == wshrpc.OfficeStage_Merging) {
		run.Feedback = strings.TrimSpace(run.Feedback + "\n\n" + agent.Name + " left in the middle of the work. Look at what is already in the folder and go on from there.")
		return joinEffects(stop, rs.giveTurns(run, getTechLead(run))), nil
	}
	if len(stageTurns(run)) > 0 {
		return joinEffects(stop, rs.settle(run)), nil
	}
	switch run.Stage {
	case wshrpc.OfficeStage_Reviewing:
		return joinEffects(stop, rs.enterReviewing(run)), nil
	case wshrpc.OfficeStage_Advising:
		return joinEffects(stop, rs.leaveMoment(run, run.Moment)), nil
	}
	return joinEffects(stop, rs.settle(run)), nil
}

// saveAndDropPart keeps what somebody did on their own copy in a branch, where whoever takes the tasks can read it.
func (rs *runState) saveAndDropPart(run *wshrpc.OfficeRun, part *wshrpc.OfficePart, stop effect) effect {
	copyRun := partCopy(cloneRun(run), part)
	part.State = wshrpc.OfficePart_Declined
	return func(epoch int) {
		stop(epoch)
		if commit, err := commitUnfinished(rs.getStageCtx(), copyRun); err != nil || commit == copyRun.BaseCommit {
			return
		}
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			if lead := getTechLead(run); lead != nil {
				addOfficeNote(run, lead.Id, fmt.Sprintf("What was already done is on branch %s. Read it with git show, and use what is good.", copyRun.Branch))
			}
			return nil, nil
		})
	}
}

func (rs *runState) takeBackTasks(run *wshrpc.OfficeRun, part *wshrpc.OfficePart) effect {
	lead := getTechLead(run)
	text := fmt.Sprintf("These tasks of the plan are yours again, because whoever had them left: %s.", strings.Trim(fmt.Sprint(part.Tasks), "[]"))
	if getTurn(run, lead.Id) != nil {
		addOfficeNote(run, lead.Id, text)
		return rs.settle(run)
	}
	run.Feedback = strings.TrimSpace(run.Feedback + "\n\n" + text)
	return rs.giveTurns(run, lead)
}

// answerNewAgent is for users who want to be asked before somebody comes in the middle of a goal.
func (rs *runState) answerNewAgent(run *wshrpc.OfficeRun, agentId string, allowed bool) (effect, error) {
	agent := findMember(run, agentId)
	if agent == nil || !agent.Asked {
		return nil, fmt.Errorf("this question was already answered")
	}
	if allowed {
		addLog(run, fromUser, logGood, fmt.Sprintf("%s can come.", agent.Name))
		return rs.admitAgent(run, agentId), nil
	}
	rs.removeFromBench(run, agent)
	addOfficeNote(run, getMain(run).Id, fmt.Sprintf("The user doesn't want %s. Go on with the ones who are there.", agent.Name))
	return nil, nil
}
