// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The second developer takes some of the plan's tasks and works on a copy of its own, so that two agents never write
// to the same files. The office joins both copies before the tests, and only calls the first developer when they
// changed the same lines.

const (
	hiredAgentId = "builder2"
	hiredLook    = "violet"
	hiredName    = "Teo"
	hiredTitle   = "Developer"
	hiredPersona = "Focused and quick to understand. Takes a well-defined part, does it completely and leaves the rest alone. " +
		"Warns early when something touches a teammate's part."
)

func isHired(run *wshrpc.OfficeRun, agentId string) bool {
	return run.Hire != nil && agentId == hiredAgentId
}

func canHire(run *wshrpc.OfficeRun) bool {
	return run.MaxActive >= 2 && run.Plan != nil && len(run.Plan.Tasks) >= 2 && getAgent(run, hiredAgentId) == nil
}

// askForHire records the request of the leader. The user decides, unless the team works on its own.
func askForHire(run *wshrpc.OfficeRun, agentId string, args toolArgs) error {
	if len(args.HireTasks) == 0 {
		return nil
	}
	if !isLeader(run, agentId) || !canHire(run) {
		return nil
	}
	tasks := slices.Clone(args.HireTasks)
	slices.Sort(tasks)
	tasks = slices.Compact(tasks)
	if tasks[0] < 1 || tasks[len(tasks)-1] > len(run.Plan.Tasks) {
		return fmt.Errorf("hiretasks takes numbers of the plan's tasks, from 1 to %d", len(run.Plan.Tasks))
	}
	if len(tasks) == len(run.Plan.Tasks) {
		return fmt.Errorf("leave at least one task for the first developer")
	}
	reason := strings.TrimSpace(args.HireReason)
	if reason == "" {
		return fmt.Errorf("hirereason is required with hiretasks")
	}
	run.Hire = &wshrpc.OfficeHire{AskedBy: agentId, Reason: reason, Tasks: tasks, State: wshrpc.OfficeHire_Asked}
	return nil
}

func (rs *runState) acceptHire(run *wshrpc.OfficeRun) {
	first := getAgentByRole(run, wshrpc.OfficeRole_Builder)
	run.Team = append(run.Team, &wshrpc.OfficeAgent{
		Id: hiredAgentId, Role: wshrpc.OfficeRole_Builder, Name: hiredName, Title: hiredTitle, Look: hiredLook, Persona: hiredPersona,
		Engine: first.Engine, Model: first.Model, Skills: first.Skills, Status: wshrpc.OfficeAgentStatus_Offline,
	})
	rs.agents[hiredAgentId] = &agentRuntime{}
	run.Hire.State = wshrpc.OfficeHire_Accepted
	run.Hire.AgentId = hiredAgentId
	run.Hire.Worktree = run.Worktree + "-2"
	run.Hire.Branch = run.Branch + "-2"
	addLog(run, fromOffice, logGood, fmt.Sprintf("%s joined the team and works on a separate copy of the project.", hiredName))
}

// enterWork starts the coding, after the question about the second developer is settled.
func (rs *runState) enterWork(run *wshrpc.OfficeRun) effect {
	if run.Hire != nil && run.Hire.State == wshrpc.OfficeHire_Asked {
		if !run.Autonomous {
			rs.setStage(run, wshrpc.OfficeStage_Hiring)
			return nil
		}
		rs.acceptHire(run)
	}
	return rs.enterBuilding(run, run.Feedback)
}

func (rs *runState) decideHire(run *wshrpc.OfficeRun, accepted bool, text string) effect {
	if accepted {
		addLog(run, fromUser, logGood, "Bring the second developer.")
		rs.acceptHire(run)
	} else {
		addLog(run, fromUser, "", "Go on without a second developer.")
		run.Hire.State = wshrpc.OfficeHire_Declined
	}
	if text != "" {
		addLog(run, fromUser, "", text)
		run.Feedback = strings.TrimSpace(run.Feedback + "\n\nThe user said: " + text)
	}
	return rs.enterBuilding(run, run.Feedback)
}

// secondCopy is the run as the second developer's folder sees it.
func secondCopy(run *wshrpc.OfficeRun) *wshrpc.OfficeRun {
	rtn := *run
	rtn.Worktree = run.Hire.Worktree
	rtn.Branch = run.Hire.Branch
	return &rtn
}

func prepareSecondCopy(ctx context.Context, run *wshrpc.OfficeRun) error {
	copyRun := secondCopy(run)
	if branch, err := getWorktreeBranch(ctx, copyRun); err == nil && branch != copyRun.Branch && strings.HasPrefix(branch, "office/") {
		// another goal was stopped here, and its files belong on its own branch
		if _, err := commitWork(ctx, copyRun, "WIP (paused)", true); err != nil {
			return err
		}
	}
	created, err := prepareWorktree(ctx, copyRun)
	if err != nil {
		return fmt.Errorf("couldn't create the second copy of the project: %w", err)
	}
	if !created || run.SetupCmd == "" {
		return nil
	}
	if result := runUserCommand(ctx, workDir(copyRun), run.SetupCmd, setupTimeout); !result.Passed {
		return fmt.Errorf("the setup command (%s) failed in the second copy:\n%s", run.SetupCmd, tailText(result.Output, 2000))
	}
	return nil
}

func (rs *runState) submitWork(run *wshrpc.OfficeRun, agentId string, summary string) (string, effect, error) {
	if run.Stage == wshrpc.OfficeStage_Merging {
		if files := findConflictMarks(run); len(files) > 0 {
			return "", nil, fmt.Errorf("there are still conflict marks in %s", strings.Join(files, ", "))
		}
	}
	addLog(run, agentId, "", summary)
	switch {
	case isHired(run, agentId):
		run.Hire.Summary = summary
	case run.Stage == wshrpc.OfficeStage_Merging:
		run.WorkSummary += "\n" + summary
	default:
		run.WorkSummary = summary
	}
	eff := rs.endTurn(run, agentId)
	if len(stageTurns(run)) > 0 {
		return "Work received. The other developer is still working." + endTurnNote, eff, nil
	}
	if run.Hire != nil && run.Hire.State == wshrpc.OfficeHire_Accepted {
		return "Work received. The office is joining both copies." + endTurnNote, rs.enterMerging(run), nil
	}
	return "Work received. The office is running the tests." + endTurnNote, rs.enterTesting(run), nil
}

func (rs *runState) enterMerging(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_Merging)
	return rs.joinCopies
}

func (rs *runState) joinCopies(epoch int) {
	// another goal can't take the folder in the middle of this
	rs.closing.Add(1)
	defer rs.closing.Done()
	run := rs.snapshot()
	if run.Hire.State == wshrpc.OfficeHire_Accepted {
		conflicts, err := mergeSecondCopy(context.Background(), run)
		if err != nil {
			rs.interrupt(epoch, fmt.Sprintf("Couldn't join the work of the two developers: %v", err))
			return
		}
		// also when the office was stopped meanwhile, because the files are already joined
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			run.Hire.State = wshrpc.OfficeHire_Merged
			run.Hire.Conflicts = conflicts
			run.WorkSummary = strings.TrimSpace(fmt.Sprintf("%s\n%s: %s", run.WorkSummary, getAgent(run, run.Hire.AgentId).Name, run.Hire.Summary))
			return nil, nil
		})
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		stopHired := rs.stopAgent(run, run.Hire.AgentId)
		if len(run.Hire.Conflicts) == 0 {
			addLog(run, fromOffice, logGood, "The work of both developers is together.")
			return joinEffects(stopHired, rs.enterTesting(run)), nil
		}
		first := getAgentByRole(run, wshrpc.OfficeRole_Builder)
		addLog(run, fromOffice, "", fmt.Sprintf("Both developers changed %s, so %s puts it together.", strings.Join(run.Hire.Conflicts, ", "), first.Name))
		return joinEffects(stopHired, rs.giveTurns(run, first)), nil
	})
}

// mergeSecondCopy brings the second copy into the first one, uncommitted like the rest of the work, and returns the
// files left with conflict marks. Running it again after it was cut short is safe.
func mergeSecondCopy(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	if _, err := gitLine(ctx, run.Worktree, "rev-parse", "--verify", "--quiet", "MERGE_HEAD"); err == nil {
		if _, err := runGit(ctx, run.Worktree, "merge", "--abort"); err != nil {
			return nil, err
		}
	}
	copyRun := secondCopy(run)
	if branch, err := getWorktreeBranch(ctx, copyRun); err == nil && branch == copyRun.Branch {
		if _, err := commitWork(ctx, copyRun, "WIP (before joining)", true); err != nil {
			return nil, err
		}
	}
	if _, err := commitWork(ctx, run, "WIP (before joining)", true); err != nil {
		return nil, err
	}
	_, mergeErr := runGit(ctx, run.Worktree, "merge", "--no-commit", "--no-ff", "refs/heads/"+copyRun.Branch)
	out, err := gitLine(ctx, run.Worktree, "diff", "--name-only", "--diff-filter=U")
	if err != nil {
		return nil, err
	}
	var conflicts []string
	if out != "" {
		conflicts = strings.Split(out, "\n")
	}
	if mergeErr != nil && len(conflicts) == 0 {
		runGit(ctx, run.Worktree, "merge", "--abort")
		return nil, mergeErr
	}
	for _, args := range [][]string{{"add", "-A"}, {"merge", "--quit"}, {"reset", "--soft", run.BaseCommit}} {
		if _, err := runGit(ctx, run.Worktree, args...); err != nil {
			return nil, err
		}
	}
	return conflicts, nil
}

func findConflictMarks(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, name := range run.Hire.Conflicts {
		data, err := os.ReadFile(filepath.Join(run.Worktree, filepath.FromSlash(name)))
		if err != nil {
			continue
		}
		text := "\n" + string(data)
		if strings.Contains(text, "\n<<<<<<< ") || strings.Contains(text, "\n>>>>>>> ") {
			rtn = append(rtn, name)
		}
	}
	return rtn
}

// dropSecondBranch removes the branch of the second copy once its work is part of the delivery.
func dropSecondBranch(ctx context.Context, run *wshrpc.OfficeRun) {
	if run.Hire == nil || run.Hire.State != wshrpc.OfficeHire_Merged {
		return
	}
	copyRun := secondCopy(run)
	if branch, err := getWorktreeBranch(ctx, copyRun); err == nil && branch == copyRun.Branch {
		if _, err := runGit(ctx, copyRun.Worktree, "checkout", "--detach"); err != nil {
			return
		}
	}
	runGit(ctx, run.Dir, "branch", "-D", copyRun.Branch)
}
