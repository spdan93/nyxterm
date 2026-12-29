// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	maxDocumentLen = 6000
	maxNotes       = 15
	// the second time that the same agent objects, somebody else decides
	maxObjections = 2
)

// blockingMoments are the ones where a specialist can hold the work back.
var blockingMoments = []string{wshrpc.OfficeMoment_Decision, wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery, wshrpc.OfficeMoment_Ruling}

// optionalMoments are the ones where a specialist can say that the goal has nothing for them.
var optionalMoments = []string{wshrpc.OfficeMoment_BeforePlan, wshrpc.OfficeMoment_AfterPlan, wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery}

func cycleOpinions(run *wshrpc.OfficeRun) []*wshrpc.OfficeOpinion {
	return run.Opinions[min(run.CycleStart, len(run.Opinions)):]
}

func lastOpinion(run *wshrpc.OfficeRun, agentId string, moment string) *wshrpc.OfficeOpinion {
	var rtn *wshrpc.OfficeOpinion
	for _, opinion := range cycleOpinions(run) {
		if opinion.AgentId == agentId && opinion.Moment == moment {
			rtn = opinion
		}
	}
	return rtn
}

func isObjection(opinion *wshrpc.OfficeOpinion) bool {
	return opinion != nil && opinion.Verdict == wshrpc.OfficeVerdict_Block && !opinion.Overruled
}

func wasHeard(run *wshrpc.OfficeRun, moment string) bool {
	return slices.ContainsFunc(cycleOpinions(run), func(opinion *wshrpc.OfficeOpinion) bool { return opinion.Moment == moment })
}

// hasNothingToDo is about the default specialists. The user chose when their own agents are called.
func hasNothingToDo(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) bool {
	if agent.Role == wshrpc.OfficeRole_Custom {
		return false
	}
	if run.Plan != nil && slices.Contains(run.Plan.Skip, agent.Id) {
		return true
	}
	return slices.ContainsFunc(run.Opinions, func(opinion *wshrpc.OfficeOpinion) bool {
		return opinion.AgentId == agent.Id && opinion.Verdict == wshrpc.OfficeVerdict_Nothing
	})
}

// specialistsFor returns who still has to be heard at a moment. Whoever already agreed isn't called again after a
// correction.
func specialistsFor(run *wshrpc.OfficeRun, moment string) []string {
	if isShort(run) {
		return nil
	}
	var rtn []string
	for _, agent := range run.Team {
		if agent.Dismissed || !slices.Contains(agentMoments(agent), moment) || hasNothingToDo(run, agent) {
			continue
		}
		if moment == wshrpc.OfficeMoment_Review && isReviewer(run, agent.Id) {
			// already looked at all of it
			continue
		}
		if moment != wshrpc.OfficeMoment_BeforePlan && (getPart(run, agent.Id) != nil || (agent.Role == wshrpc.OfficeRole_Custom && isTechLead(run, agent.Id))) {
			// nobody approves their own work
			continue
		}
		if agent.Role == wshrpc.OfficeRole_Manager && run.Plan != nil && len(run.Plan.Tasks) < 2 {
			continue
		}
		if last := lastOpinion(run, agent.Id, moment); last == nil || isObjection(last) {
			rtn = append(rtn, agent.Id)
		}
	}
	return rtn
}

// enterAdvising calls the specialists side by side.
func (rs *runState) enterAdvising(run *wshrpc.OfficeRun, moment string, queue []string) effect {
	if len(queue) == 0 {
		return rs.leaveMoment(run, moment)
	}
	rs.setStage(run, wshrpc.OfficeStage_Advising)
	run.Moment = moment
	var agents []*wshrpc.OfficeAgent
	for _, agentId := range queue {
		agent := getAgent(run, agentId)
		if !rs.agents[agentId].launched && hasConversation(agent) {
			// the task has everything they need, and reading the old conversation again costs more than starting over
			forgetSession(agent)
		}
		agents = append(agents, agent)
	}
	return rs.giveTurns(run, agents...)
}

func (rs *runState) leaveMoment(run *wshrpc.OfficeRun, moment string) effect {
	switch moment {
	case wshrpc.OfficeMoment_BeforePlan:
		return rs.enterPlanning(run, run.Feedback)
	case wshrpc.OfficeMoment_Decision:
		cto := getAgentByRole(run, wshrpc.OfficeRole_Cto)
		if last := lastOpinion(run, cto.Id, moment); isObjection(last) {
			return rs.enterPlanning(run, "The CTO asks you to change the plan:\n"+formatOpinion(run, last))
		}
		return rs.enterPlanApproval(run)
	case wshrpc.OfficeMoment_AfterPlan:
		return rs.enterWork(run)
	case wshrpc.OfficeMoment_Direction:
		last := run.Opinions[len(run.Opinions)-1]
		return rs.enterBuilding(run, run.Feedback+"\n\nDirection for this last round:\n"+formatOpinion(run, last))
	case wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery:
		return rs.weighObjections(run, moment)
	case wshrpc.OfficeMoment_Ruling:
		return rs.applyRuling(run)
	}
	return rs.enterBlocked(run, run.StuckReason, run.Feedback)
}

// enterChecks hears the specialists who still have to look at the work, and then hands it to the user.
func (rs *runState) enterChecks(run *wshrpc.OfficeRun) effect {
	for _, moment := range []string{wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery} {
		if queue := specialistsFor(run, moment); len(queue) > 0 {
			return rs.enterAdvising(run, moment, queue)
		}
	}
	return rs.enterReporting(run)
}

func (rs *runState) weighObjections(run *wshrpc.OfficeRun, moment string) effect {
	var texts, names []string
	repeated := false
	for _, agent := range run.Team {
		last := lastOpinion(run, agent.Id, moment)
		if agent.Dismissed || !isObjection(last) {
			continue
		}
		count := 0
		for _, opinion := range cycleOpinions(run) {
			if opinion.AgentId == agent.Id && opinion.Moment != wshrpc.OfficeMoment_Decision && isObjection(opinion) {
				count++
			}
		}
		repeated = repeated || count >= maxObjections
		names = append(names, agent.Name)
		texts = append(texts, formatOpinion(run, last))
	}
	if len(texts) == 0 {
		return rs.enterChecks(run)
	}
	reason := fmt.Sprintf("%s still asks for changes", names[0])
	if len(names) > 1 {
		// the screen translates this, so there is no word between the names
		reason = fmt.Sprintf("%s still ask for changes", strings.Join(names, " & "))
	}
	feedback := strings.Join(texts, "\n\n")
	if repeated {
		return rs.enterRuling(run, reason, feedback)
	}
	return rs.enterCorrection(run, wshrpc.OfficeRework_Advice, reason, feedback)
}

func canRule(run *wshrpc.OfficeRun) bool {
	return getAgentByRole(run, wshrpc.OfficeRole_Cto) != nil && !wasHeard(run, wshrpc.OfficeMoment_Ruling)
}

// enterRuling lets the CTO settle a disagreement, once. Without a CTO, the user does.
func (rs *runState) enterRuling(run *wshrpc.OfficeRun, reason string, feedback string) effect {
	if !canRule(run) {
		return rs.enterStuck(run, fmt.Sprintf("%s after a correction.", reason), feedback)
	}
	run.Feedback = feedback
	addLog(run, fromOffice, "", fmt.Sprintf("%s after a correction, so the CTO decides.", reason))
	return rs.enterAdvising(run, wshrpc.OfficeMoment_Ruling, []string{getAgentByRole(run, wshrpc.OfficeRole_Cto).Id})
}

func (rs *runState) applyRuling(run *wshrpc.OfficeRun) effect {
	cto := getAgentByRole(run, wshrpc.OfficeRole_Cto)
	ruling := lastOpinion(run, cto.Id, wshrpc.OfficeMoment_Ruling)
	if ruling.Verdict == wshrpc.OfficeVerdict_Block {
		return rs.enterCorrection(run, wshrpc.OfficeRework_Advice, "The CTO still asks for changes", "The CTO settled the disagreement. Do this:\n"+formatOpinion(run, ruling))
	}
	overruleObjections(run)
	run.Feedback = ""
	return rs.enterChecks(run)
}

func overruleObjections(run *wshrpc.OfficeRun) {
	for _, opinion := range run.Opinions {
		if opinion.Verdict == wshrpc.OfficeVerdict_Block && opinion.Moment != wshrpc.OfficeMoment_Ruling {
			opinion.Overruled = true
		}
	}
	for _, review := range run.Reviews {
		if !review.Approved {
			review.Overruled = true
		}
	}
}

// countRejections returns how many times in a row the reviewer asked for changes.
func countRejections(run *wshrpc.OfficeRun) int {
	count := 0
	for i := len(run.Reviews) - 1; i >= 0 && !run.Reviews[i].Approved && !run.Reviews[i].Overruled; i-- {
		count++
	}
	return count
}

// enterStuck asks the main agent to explain the options before the user has to decide.
func (rs *runState) enterStuck(run *wshrpc.OfficeRun, reason string, feedback string) effect {
	main := getMain(run)
	if main == nil || overLimit(run) {
		return rs.enterBlocked(run, reason, feedback)
	}
	run.Feedback = feedback
	run.StuckReason = reason
	addLog(run, fromOffice, logBad, reason)
	return rs.enterAdvising(run, wshrpc.OfficeMoment_Stuck, []string{main.Id})
}

func (rs *runState) enterBlocked(run *wshrpc.OfficeRun, reason string, feedback string) effect {
	rs.setStage(run, wshrpc.OfficeStage_Blocked)
	run.Blocked = reason
	run.Feedback = feedback
	testsFailed := run.TestCmd != "" && !comparesFailures(run) && (len(run.Tests) == 0 || !run.Tests[len(run.Tests)-1].Passed)
	run.CanAccept = run.DiffStat != "" && !testsFailed
	addLog(run, fromOffice, logBad, reason+" I stopped here so you can decide.")
	return nil
}

func formatOpinion(run *wshrpc.OfficeRun, opinion *wshrpc.OfficeOpinion) string {
	text := opinion.Summary
	if agent := getAgent(run, opinion.AgentId); agent != nil {
		text = fmt.Sprintf("%s (%s): %s", agent.Name, agentTitle(agent), opinion.Summary)
	}
	for _, item := range slices.Concat(opinion.Issues, opinion.Notes) {
		text += "\n- " + item
	}
	if opinion.Document != "" {
		text += "\n\n" + opinion.Document
	}
	return text
}

func makeOpinion(run *wshrpc.OfficeRun, agentId string, args toolArgs) (*wshrpc.OfficeOpinion, error) {
	opinion := &wshrpc.OfficeOpinion{
		AgentId: agentId, Moment: run.Moment, Attempt: run.Attempt, Ts: time.Now().UnixMilli(), Verdict: args.Verdict, Summary: args.Summary,
		Notes: cleanList(args.Notes), Issues: cleanList(args.Issues), Document: strings.TrimSpace(args.Document),
	}
	switch opinion.Verdict {
	case wshrpc.OfficeVerdict_Nothing:
		if !slices.Contains(optionalMoments, run.Moment) {
			return nil, fmt.Errorf("the team is waiting for your decision, so \"nothing\" isn't possible now")
		}
		// what comes with it isn't kept, so that it doesn't reach anyone's task
		return &wshrpc.OfficeOpinion{
			AgentId: agentId, Moment: run.Moment, Attempt: run.Attempt, Verdict: wshrpc.OfficeVerdict_Nothing, Summary: "Nothing for me in this goal.",
		}, nil
	case wshrpc.OfficeVerdict_Block:
		if !slices.Contains(blockingMoments, run.Moment) {
			return nil, fmt.Errorf("there is nothing to block yet. Use verdict \"ok\" and put your concerns in the notes")
		}
		if len(opinion.Issues) == 0 {
			return nil, fmt.Errorf("list at least one issue, with the evidence and the fix, when you block")
		}
	case wshrpc.OfficeVerdict_Ok:
		opinion.Issues = nil
	default:
		return nil, fmt.Errorf("verdict must be \"ok\", \"block\" or \"nothing\"")
	}
	if opinion.Summary == "" {
		return nil, fmt.Errorf("summary is required")
	}
	if len(opinion.Notes) > maxNotes {
		return nil, fmt.Errorf("send up to %d notes, only the ones a teammate needs", maxNotes)
	}
	if len(opinion.Document) > maxDocumentLen {
		return nil, fmt.Errorf("the document is too long. Keep it under one page")
	}
	return opinion, nil
}

func (rs *runState) submitOpinion(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	opinion, err := makeOpinion(run, agentId, args)
	if err != nil {
		return "", nil, err
	}
	if err := askForParts(run, agentId, args); err != nil {
		return "", nil, err
	}
	run.Opinions = append(run.Opinions, opinion)
	kind := ""
	if slices.Contains(blockingMoments, run.Moment) && opinion.Verdict != wshrpc.OfficeVerdict_Nothing {
		kind = logGood
		if opinion.Verdict == wshrpc.OfficeVerdict_Block {
			kind = logBad
		}
	}
	addLog(run, agentId, kind, opinion.Summary)
	if opinion.Verdict == wshrpc.OfficeVerdict_Block {
		logVerdict(run, agentId, false)
	}
	eff := rs.endTurn(run, agentId)
	if len(stageTurns(run)) > 0 {
		return "Received." + endTurnNote, eff, nil
	}
	return "Received." + endTurnNote, joinEffects(eff, rs.leaveMoment(run, run.Moment)), nil
}
