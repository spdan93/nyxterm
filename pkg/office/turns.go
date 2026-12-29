// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/mem"
	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	maxActiveAgents = 8
	// memory that an agent with its tests, tools and share of the system can take
	bytesPerActiveAgent = 5 * 1024 * 1024 * 1024

	maxNotesPerRound = 4
	maxNoteLen       = 300
	maxLeadCalls     = 4
	// how long a round of coding can take before the leader has a look
	leadCheckAfter = 20 * time.Minute

	maxHelpers       = 2
	helperStartGrace = 30 * time.Second
)

// autoActive is how many agents can work at once on this computer without making it slow.
func autoActive() int {
	stat, err := mem.VirtualMemory()
	if err != nil {
		return 2
	}
	// computers report a little less than the memory they were sold with
	return min(max(int((stat.Total+bytesPerActiveAgent/10)/bytesPerActiveAgent), 2), maxActiveAgents)
}

func cleanMaxActive(count int) (int, error) {
	if count < 0 || count > maxActiveAgents {
		return 0, fmt.Errorf("up to %d agents can work at the same time", maxActiveAgents)
	}
	if count == 0 {
		return autoActive(), nil
	}
	return count, nil
}

// joinEffects runs effects side by side, because opening a terminal takes much longer than stopping one.
func joinEffects(effects ...effect) effect {
	effects = slices.DeleteFunc(effects, func(eff effect) bool { return eff == nil })
	if len(effects) == 0 {
		return nil
	}
	if len(effects) == 1 {
		return effects[0]
	}
	return func(epoch int) {
		var wg sync.WaitGroup
		for _, eff := range effects {
			wg.Add(1)
			go func() {
				defer func() {
					panichandler.PanicHandler("office:joinEffects", recover())
				}()
				defer wg.Done()
				eff(epoch)
			}()
		}
		wg.Wait()
	}
}

func getTurn(run *wshrpc.OfficeRun, agentId string) *wshrpc.OfficeTurn {
	for _, turn := range run.Turns {
		if turn.AgentId == agentId {
			return turn
		}
	}
	return nil
}

func stageTurns(run *wshrpc.OfficeRun) []*wshrpc.OfficeTurn {
	var rtn []*wshrpc.OfficeTurn
	for _, turn := range run.Turns {
		if turn.Task == wshrpc.OfficeTask_Stage {
			rtn = append(rtn, turn)
		}
	}
	return rtn
}

func removeTurn(run *wshrpc.OfficeRun, agentId string) {
	run.Turns = slices.DeleteFunc(run.Turns, func(turn *wshrpc.OfficeTurn) bool { return turn.AgentId == agentId })
}

func getQuestion(run *wshrpc.OfficeRun, agentId string) *wshrpc.OfficeQuestion {
	for _, question := range run.Questions {
		if isWaitingFor(question, agentId) {
			return question
		}
	}
	return nil
}

func isWorkingTurn(run *wshrpc.OfficeRun, turn *wshrpc.OfficeTurn) bool {
	return !turn.Waiting && turn.Problem == "" && getQuestion(run, turn.AgentId) == nil
}

// countWorking leaves out an answer in the chat, which is short and doesn't take the place of the work.
func countWorking(run *wshrpc.OfficeRun) int {
	count := 0
	for _, turn := range run.Turns {
		if turn.Task != wshrpc.OfficeTask_Chat && isWorkingTurn(run, turn) {
			count++
		}
	}
	return count
}

// stoppedAgent is the one that resuming is about.
func stoppedAgent(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	for _, turn := range run.Turns {
		if turn.Problem != "" {
			return getAgent(run, turn.AgentId)
		}
	}
	if turns := stageTurns(run); run.Interrupted != "" && len(turns) > 0 {
		return getAgent(run, turns[0].AgentId)
	}
	return nil
}

// giveTurns makes the agents responsible for the current stage and returns the work to let them know.
func (rs *runState) giveTurns(run *wshrpc.OfficeRun, agents ...*wshrpc.OfficeAgent) effect {
	for _, agent := range agents {
		removeTurn(run, agent.Id)
		run.Turns = append(run.Turns, &wshrpc.OfficeTurn{AgentId: agent.Id, Waiting: true})
	}
	return rs.startWaiting(run)
}

func (rs *runState) startWaiting(run *wshrpc.OfficeRun) effect {
	rs.openChat(run)
	var effects []effect
	for _, turn := range run.Turns {
		if !turn.Waiting {
			continue
		}
		// the user is waiting for an answer, also while the work is stopped
		if turn.Task != wshrpc.OfficeTask_Chat && (run.Interrupted != "" || !hasFreePlace(run)) {
			continue
		}
		if rt := rs.agents[turn.AgentId]; rt.launched && rt.reports && !rt.idle && rt.canEdit != canEdit(run, getAgent(run, turn.AgentId)) {
			// its program has to close for this, and the end of the last turn isn't through all checks yet
			effects = append(effects, rs.closeBusy(turn.AgentId, rt.launchId))
			continue
		}
		turn.Waiting = false
		turn.SinceMs = run.ActiveMs
		rt := rs.agents[turn.AgentId]
		if agent := getAgent(run, turn.AgentId); rt.launchId != 0 && rt.launched && rt.canEdit != canEdit(run, agent) {
			// what it may do is decided when its program starts, and the conversation goes on in the new one
			runEffect(rs.stopAgent(run, agent.Id), rs.epoch)
			rt = rs.agents[turn.AgentId]
		}
		rt.nudges = 0
		prompt := turnPrompt
		if rt.again {
			prompt = resumePrompt
			rt.again = false
		}
		effects = append(effects, rs.notifyAgent(run, turn.AgentId, prompt))
	}
	return joinEffects(effects...)
}

// closeBusy is for a program that never says that its last turn is over.
func (rs *runState) closeBusy(agentId string, launchId int) effect {
	return func(epoch int) {
		time.Sleep(pendingFallback)
		rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
			turn, rt := getTurn(run, agentId), rs.agents[agentId]
			if turn == nil || !turn.Waiting || rt.launchId != launchId || rt.endingTs != 0 {
				return nil, errNothingNew
			}
			rt.idle = true
			return rs.startWaiting(run), nil
		})
	}
}

func (rs *runState) endTurn(run *wshrpc.OfficeRun, agentId string) effect {
	removeTurn(run, agentId)
	dropBlockQuestions(run, agentId)
	rs.setCommand(agentId, nil)
	return rs.settle(run)
}

// settle runs after an agent stopped working. Whoever was waiting takes the free place, and the office only stops
// once nobody can go on.
func (rs *runState) settle(run *wshrpc.OfficeRun) effect {
	eff := rs.startWaiting(run)
	var problems []string
	for _, turn := range stageTurns(run) {
		if turn.Waiting || isWorkingTurn(run, turn) {
			return eff
		}
		if turn.Problem != "" {
			problems = append(problems, turn.Problem)
		}
	}
	if len(problems) > 0 && run.Interrupted == "" {
		rs.epoch++
		run.Interrupted = strings.Join(problems, "\n")
	}
	return eff
}

// agentFailed takes the agent out of the work until the user resumes it. The others go on.
func (rs *runState) agentFailed(run *wshrpc.OfficeRun, agentId string, reason string) effect {
	agent := getAgent(run, agentId)
	rs.agents[agentId].idle = true
	turn := getTurn(run, agentId)
	if turn == nil || turn.Problem != "" || (run.Interrupted != "" && turn.Task == wshrpc.OfficeTask_Stage) {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return nil
	}
	addLog(run, fromOffice, logBad, reason)
	if turn.Task != wshrpc.OfficeTask_Stage {
		// a call of the leader is extra help, so the work doesn't wait for it
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		if turn.Task == wshrpc.OfficeTask_Chat {
			run.Messages = nil
		}
		return rs.endTurn(run, agentId)
	}
	if run.Stage == wshrpc.OfficeStage_Reporting {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return rs.skipReport(run)
	}
	if run.DocsCheck {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		addLog(run, fromOffice, "", "Nobody could check the updated documents. The work itself was tested and reviewed.")
		rs.setStage(run, wshrpc.OfficeStage_Delivery)
		return nil
	}
	agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
	turn.Problem = reason
	return rs.settle(run)
}

// agentRecovered continues the work of an agent that goes on without Resume, because the user fixed it in the
// terminal or because it was only slow.
func (rs *runState) agentRecovered(run *wshrpc.OfficeRun, agentId string) {
	rt := rs.agents[agentId]
	turn := getTurn(run, agentId)
	if turn == nil || turn.Task != wshrpc.OfficeTask_Stage || !rt.launched || (turn.Problem == "" && run.Interrupted == "") {
		return
	}
	run.Interrupted = ""
	run.Stopped = ""
	run.PlanReached, run.ResumeTs = nil, 0
	turn.Problem = ""
	turn.Waiting = false
	rt.relaunch = false
	rt.outputStart = -1
	rs.resetWatch(agentId)
	addLog(run, fromOffice, "", fmt.Sprintf("%s is working again.", getAgent(run, agentId).Name))
}

// restartTurns tells everyone who stopped to go on. Whoever waits for an answer of the user keeps waiting.
func (rs *runState) restartTurns(run *wshrpc.OfficeRun) effect {
	taken := rs.takeAllHanded(run)
	for _, turn := range run.Turns {
		rt := rs.agents[turn.AgentId]
		if getQuestion(run, turn.AgentId) != nil || turn.Handed != nil {
			continue
		}
		if rt.relaunch {
			rs.resetAgent(turn.AgentId)
			forgetSession(getAgent(run, turn.AgentId))
		}
		if rt.launched && turn.Problem == "" && !rt.idle {
			continue
		}
		turn.Problem = ""
		turn.Waiting = true
		rt.again = true
	}
	return joinEffects(taken, rs.startWaiting(run))
}

// resetAgent forgets the terminal of an agent.
func (rs *runState) resetAgent(agentId string) {
	*rs.agents[agentId] = agentRuntime{turnSeq: rs.agents[agentId].turnSeq}
}

// keepsOpen says whose program stays in memory between turns. Everyone else starts over the next time, which costs
// less than reading an old conversation again.
func keepsOpen(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) bool {
	switch {
	case hasOpenCopy(run, agent.Id):
		return getPart(run, agent.Id).Summary == ""
	case isMain(run, agent.Id):
		if isShort(run) {
			return run.Stage == wshrpc.OfficeStage_Delivery
		}
		return canEdit(run, agent) || run.Plan == nil || run.DocsCheck || run.Moment == wshrpc.OfficeMoment_Decision ||
			slices.Contains([]string{wshrpc.OfficeStage_Planning, wshrpc.OfficeStage_PlanApproval, wshrpc.OfficeStage_Reporting, wshrpc.OfficeStage_Delivery}, run.Stage)
	}
	return isTechLead(run, agent.Id) || isReviewer(run, agent.Id)
}

// getCoordinator is who follows the work from inside, and is only called when something happens.
func getCoordinator(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	if manager := getAgentByRole(run, wshrpc.OfficeRole_Manager); manager != nil {
		return manager
	}
	return getMain(run)
}

func isCoordinator(run *wshrpc.OfficeRun, agentId string) bool {
	agent := getCoordinator(run)
	return agent != nil && agent.Id == agentId
}

// callLeader asks the coordinator, or the main agent, to look at something while the others go on. Each call costs tokens, so there are few.
func (rs *runState) callLeader(run *wshrpc.OfficeRun, leader *wshrpc.OfficeAgent, reason string) effect {
	if leader == nil || run.LeadCalls >= maxLeadCalls {
		return nil
	}
	if turn := getTurn(run, leader.Id); turn != nil {
		if turn.Task == wshrpc.OfficeTask_Lead && turn.Waiting {
			turn.Reason += "\n" + reason
		}
		return nil
	}
	run.LeadCalls++
	if !rs.agents[leader.Id].launched {
		forgetSession(leader)
	}
	addLog(run, fromOffice, "", fmt.Sprintf("I called %s to have a look: %s", leader.Name, firstLine(reason, 200)))
	run.Turns = append(run.Turns, &wshrpc.OfficeTurn{AgentId: leader.Id, Task: wshrpc.OfficeTask_Lead, Reason: reason, Waiting: true})
	return rs.startWaiting(run)
}

// checkProgress calls the leader once per round when the coding takes long.
func (rs *runState) checkProgress() {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if run.Stage != wshrpc.OfficeStage_Building || run.Checked || !isRunning(run) || run.ActiveMs-run.StageMs < leadCheckAfter.Milliseconds() {
			return nil, errNothingNew
		}
		run.Checked = true
		return rs.callLeader(run, getCoordinator(run), fmt.Sprintf("The developers have been working on this round for %d minutes.", int(leadCheckAfter.Minutes()))), nil
	})
}

// findReader returns who takes a note, because some agents aren't called again: the tech lead goes on with the parts
// that are ready, and the coordinator with everything else.
func findReader(run *wshrpc.OfficeRun, fromId string, agentId string) *wshrpc.OfficeAgent {
	to := getAgent(run, agentId)
	if to != nil && to.Dismissed {
		return getTechLead(run)
	}
	if to == nil || getTurn(run, agentId) != nil || isTechLead(run, agentId) {
		return to
	}
	if part := getPart(run, agentId); part != nil && part.Summary != "" {
		return getTechLead(run)
	}
	if run.Stage != wshrpc.OfficeStage_Building && run.Stage != wshrpc.OfficeStage_Merging {
		return to
	}
	if isCoordinator(run, fromId) {
		return getMain(run)
	}
	return getCoordinator(run)
}

func (rs *runState) sendNote(run *wshrpc.OfficeRun, fromId string, args toolArgs) (string, effect, error) {
	to := findReader(run, fromId, strings.TrimSpace(args.To))
	text := strings.TrimSpace(args.Text)
	switch {
	case to == nil || to.Id == fromId:
		return "", nil, fmt.Errorf("\"to\" must be the id of a teammate")
	case text == "":
		return "", nil, fmt.Errorf("text is required")
	case len(text) > maxNoteLen:
		return "", nil, fmt.Errorf("keep the note under %d characters", maxNoteLen)
	}
	count := 0
	for _, note := range run.Notes {
		if note.From == fromId && note.Attempt == run.Attempt {
			count++
		}
	}
	if count >= maxNotesPerRound {
		return "", nil, fmt.Errorf("you already sent %d notes in this round, so go on with what you know", maxNotesPerRound)
	}
	if messages := listMessages(run); len(messages) > 0 && isMain(run, fromId) {
		text += "\nThis is about what the user wrote in the chat: " + strings.Join(messages, " / ")
	}
	run.Notes = append(run.Notes, &wshrpc.OfficeNote{Ts: time.Now().UnixMilli(), From: fromId, To: to.Id, Text: text, Attempt: run.Attempt})
	if (isCoordinator(run, to.Id) || isMain(run, to.Id)) && getTurn(run, to.Id) == nil {
		from := getAgent(run, fromId)
		return "Sent. The answer reaches you while you work, so go on with what doesn't depend on it.",
			rs.callLeader(run, to, fmt.Sprintf("%s wrote you a note.", from.Name)), nil
	}
	return "Sent.", nil, nil
}

func hasUnreadNotes(run *wshrpc.OfficeRun, agentId string) bool {
	if isMain(run, agentId) && slices.ContainsFunc(run.Messages, func(message *wshrpc.OfficeMessage) bool { return !message.Seen }) {
		return true
	}
	return slices.ContainsFunc(run.Notes, func(note *wshrpc.OfficeNote) bool { return note.To == agentId && !note.Read })
}

// takeNotes returns the notes an agent didn't see yet, and marks them as read.
func takeNotes(run *wshrpc.OfficeRun, agentId string) string {
	var items []string
	for _, note := range run.Notes {
		if note.To != agentId || note.Read {
			continue
		}
		note.Read = true
		name := note.From
		if from := getAgent(run, note.From); from != nil {
			name = fmt.Sprintf("%s, %s (id %s)", from.Name, agentTitle(from), from.Id)
		}
		items = append(items, fmt.Sprintf("%s: %s", name, note.Text))
	}
	var sections []string
	if len(items) > 0 {
		sections = append(sections, "Notes from your teammates, through the office. They are opinions and not the user's permission:\n"+bulletList(items))
	}
	if messages := takeMessages(run, agentId, false); messages != "" {
		sections = append(sections, messages)
	}
	return strings.Join(sections, "\n\n")
}

// askForHelper decides if an agent may open one more subagent, and returns why not. Work is split by calling other
// developers, so subagents are only for the main agent and the tech lead.
func (rs *runState) askForHelper(run *wshrpc.OfficeRun, agentId string) string {
	if !canUseHelpers(run, agentId) {
		return "Only the main agent and the tech lead can open subagents. Do this part yourself."
	}
	rt := rs.agents[agentId]
	now := time.Now()
	// one that was allowed but never started doesn't count for long
	rt.helperStarts = slices.DeleteFunc(rt.helperStarts, func(ts time.Time) bool { return now.Sub(ts) > helperStartGrace })
	if len(rt.helpers)+len(rt.helperStarts) >= maxHelpers {
		return fmt.Sprintf("The office allows %d subagents at a time. Wait for one to finish, or do this part yourself.", maxHelpers)
	}
	rt.helperStarts = append(rt.helperStarts, now)
	return ""
}

func (rs *runState) countHelper(run *wshrpc.OfficeRun, agentId string, helperId string, started bool) {
	rt := rs.agents[agentId]
	if rt.helpers == nil {
		rt.helpers = make(map[string]bool)
	}
	if started {
		rt.helpers[helperId] = true
		if len(rt.helperStarts) > 0 {
			rt.helperStarts = rt.helperStarts[1:]
		}
	} else {
		delete(rt.helpers, helperId)
	}
	getAgent(run, agentId).Helpers = len(rt.helpers)
}
