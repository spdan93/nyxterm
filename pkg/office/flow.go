// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	testTimeout  = 20 * time.Minute
	setupTimeout = 20 * time.Minute
)

var autoPlanPause = 3 * time.Second

func (rs *runState) setStage(run *wshrpc.OfficeRun, stage string) {
	checkMove(run, stage)
	if !rs.meterTs.IsZero() {
		rs.moveClock(run, time.Now())
	}
	countStep(run)
	rs.epoch++
	if rs.stageCancel != nil {
		rs.stageCancel()
	}
	rs.stageCtx, rs.stageCancel = context.WithCancel(context.Background())
	run.Stage = stage
	run.Interrupted = ""
	run.Stopped = ""
	run.Blocked = ""
	run.CanAccept = false
	run.Moment = ""
	run.PlanReached, run.ResumeTs = nil, 0
	run.StageMs = run.ActiveMs
	run.Checked = false
	run.Concern = nil
	run.DocsCheck = false
	// the leader can still be busy with a call
	run.Turns = slices.DeleteFunc(run.Turns, func(turn *wshrpc.OfficeTurn) bool { return turn.Task == wshrpc.OfficeTask_Stage })
	run.Questions = slices.DeleteFunc(run.Questions, func(question *wshrpc.OfficeQuestion) bool {
		return question.Block == wshrpc.OfficeBlock_Commit || getTurn(run, question.AgentId) == nil
	})
}

func workDir(run *wshrpc.OfficeRun) string {
	return filepath.Join(run.Worktree, filepath.FromSlash(run.SubDir))
}

// agentRoot is the copy of the project that an agent works in.
func agentRoot(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	if hasOpenCopy(run, agent.Id) {
		return partCopy(run, getPart(run, agent.Id)).Worktree
	}
	return run.Worktree
}

func agentWorkDir(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	if hasOpenCopy(run, agent.Id) {
		return workDir(partCopy(run, getPart(run, agent.Id)))
	}
	return workDir(run)
}

// interrupt stops the current stage because something outside the workflow broke (git, a closed terminal). The
// user can resume it.
func (rs *runState) interrupt(epoch int, reason string) {
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		rs.epoch++
		run.Interrupted = reason
		addLog(run, fromOffice, logBad, reason)
		return nil, nil
	})
}

func (rs *runState) enterPreparing(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_Preparing)
	return rs.prepare
}

// tidyStart leaves the copy as the project is in Git, whatever the setup and the first tests did to it.
func (rs *runState) tidyStart(ctx context.Context) error {
	run := rs.snapshot()
	packages, err := findPackageDirs(ctx, run, nil)
	if err != nil {
		return err
	}
	run.Generated = packages
	added, changed, err := leaveOut(ctx, run, true)
	if err != nil {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Generated = packages
		addGenerated(run, added)
		logRestored(run, changed)
		return nil, nil
	})
}

func (rs *runState) prepare(epoch int) {
	ctx := rs.getStageCtx()
	if err := rs.startBase(ctx); err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't read the project folder: %v", err))
		return
	}
	if !rs.isCurrent(epoch) {
		return
	}
	run := rs.snapshot()
	_, err := rs.claimWorktree(ctx)
	if err == nil {
		err = placeDots(run)
	}
	if err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't create the separate copy of the project: %v", err))
		return
	}
	dropLeftEnv(ctx, run.Worktree)
	submodules := listSubmodules(ctx, run.Worktree)
	missing, err := fillCopy(ctx, run)
	if err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't create the separate copy of the project: %v", err))
		return
	}
	if run.SetupCmd != "" {
		result := runInProject(ctx, run, run.SetupCmd, setupTimeout)
		if rs.stopUnreachable(epoch, result) {
			return
		}
		if !result.Passed {
			rs.interrupt(epoch, fmt.Sprintf("The setup command (%s) failed:\n%s", run.SetupCmd, tailText(result.Output, 2000)))
			return
		}
	}
	var baseline *wshrpc.OfficeTestResult
	if run.TestCmd != "" {
		baseline = runInProject(ctx, run, run.TestCmd, testTimeout)
		if rs.stopUnreachable(epoch, baseline) {
			return
		}
	}
	oldChecks := runChecks(ctx, run, false)
	if rs.stopUnreachable(epoch, findUnreachable(oldChecks)) {
		return
	}
	rule := ""
	if refusal := checkCommitText(ctx, run); refusal != nil {
		rule = refusal.text
	}
	if !rs.isCurrent(epoch) {
		return
	}
	if err := rs.tidyStart(ctx); err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't read the changes: %v", err))
		return
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Tests = nil
		run.CheckResults = nil
		for _, result := range oldChecks {
			result.Attempt = 0
			run.CheckResults = append(run.CheckResults, result)
			if !result.Passed {
				addLog(run, fromOffice, logBad, fmt.Sprintf("`%s` already fails before any change, so the reviewer compares it.", result.Command))
			}
		}
		run.Feedback = ""
		run.Submodules = submodules
		run.CommitRule = rule
		if len(missing) > 0 {
			addLog(run, fromOffice, logBad, fmt.Sprintf("These submodules are empty in the team's copy, because your folder doesn't have them either: %s.", shortList(missing)))
		}
		if baseline == nil {
			if isSoftware(run) {
				addLog(run, fromOffice, "", "There is no test command yet. The plan can bring one, and without it only the reviewer checks this work.")
			}
		} else {
			run.Tests = []*wshrpc.OfficeTestResult{baseline}
			if baseline.Passed {
				addLog(run, fromOffice, logGood, "The tests pass before any change.")
			} else {
				return rs.enterBaseline(run), nil
			}
		}
		return rs.enterStart(run), nil
	})
}

// enterBaseline is about tests that failed before the team touched anything. Without an answer the team would spend its
// rounds on a problem that isn't part of the goal.
func (rs *runState) enterBaseline(run *wshrpc.OfficeRun) effect {
	if run.OldFailures == wshrpc.OfficeOldFailures_Ask && run.AutoPlan {
		run.OldFailures = wshrpc.OfficeOldFailures_Compare
	}
	switch run.OldFailures {
	case wshrpc.OfficeOldFailures_Fix:
		addLog(run, fromOffice, logBad, "The tests already fail before any change, so fixing them is part of this goal.")
		return rs.enterStart(run)
	case wshrpc.OfficeOldFailures_Compare:
		addLog(run, fromOffice, logBad, "The tests already fail before any change, so the reviewer compares the failures from before and after.")
		return rs.enterStart(run)
	}
	rs.setStage(run, wshrpc.OfficeStage_Baseline)
	addLog(run, fromOffice, logBad, "The tests already fail before any change. You decide what to do about them.")
	return nil
}

func hadOldFailures(run *wshrpc.OfficeRun) bool {
	return len(run.Tests) > 0 && run.Tests[0].Attempt == 0 && !run.Tests[0].Passed
}

// comparesFailures says if the work can go on with failing tests, because they failed before it too.
func comparesFailures(run *wshrpc.OfficeRun) bool {
	return run.OldFailures == wshrpc.OfficeOldFailures_Compare && hadOldFailures(run)
}

func (rs *runState) enterPlanning(run *wshrpc.OfficeRun, feedback string) effect {
	rs.setStage(run, wshrpc.OfficeStage_Planning)
	run.Feedback = feedback
	return rs.giveTurns(run, getPlanner(run))
}

func (rs *runState) enterBuilding(run *wshrpc.OfficeRun, feedback string) effect {
	rs.setStage(run, wshrpc.OfficeStage_Building)
	run.Feedback = feedback
	run.Report = nil
	run.Retests = 0
	run.AsItIs = false
	agents := []*wshrpc.OfficeAgent{getTechLead(run)}
	for _, part := range run.Parts {
		if part.State == wshrpc.OfficePart_Accepted && part.Summary == "" {
			agents = append(agents, getAgent(run, part.AgentId))
		}
	}
	return rs.giveTurns(run, agents...)
}

func (rs *runState) enterTesting(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_Testing)
	return rs.runTests
}

func (rs *runState) enterReviewing(run *wshrpc.OfficeRun) effect {
	run.Feedback = ""
	reviewer := getReviewer(run)
	if reviewer == nil {
		addLog(run, fromOffice, "", "Nobody in this team checks the result, so the last look is yours.")
		return rs.enterChecks(run)
	}
	rs.setStage(run, wshrpc.OfficeStage_Reviewing)
	return rs.giveTurns(run, reviewer)
}

// enterCorrection sends the work back to the builder, or stops and calls the user when the rounds are used up.
func (rs *runState) enterCorrection(run *wshrpc.OfficeRun, kind string, reason string, feedback string) effect {
	if run.Attempt >= run.MaxAttempts {
		return rs.enterStuck(run, fmt.Sprintf("%s after %d rounds.", reason, run.Attempt), feedback)
	}
	run.Attempt++
	addRework(run, kind, getObjection(run, kind, reason))
	if leader := getCoordinator(run); leader != nil && run.Attempt == run.MaxAttempts {
		run.Feedback = feedback
		return rs.enterAdvising(run, wshrpc.OfficeMoment_Direction, []string{leader.Id})
	}
	return rs.enterBuilding(run, feedback)
}

// stopUnreachable waits for the user when the server of the project doesn't answer. The team did nothing wrong.
func (rs *runState) stopUnreachable(epoch int, result *wshrpc.OfficeTestResult) bool {
	if result == nil || !result.Unreachable {
		return false
	}
	rs.interrupt(epoch, result.Output)
	return true
}

func (rs *runState) runTests(epoch int) {
	run := rs.snapshot()
	ctx := rs.getStageCtx()
	var result *wshrpc.OfficeTestResult
	var added, changed []string
	touched := findTouchedSubmodules(ctx, run)
	guarded, err := guardDots(ctx, run)
	if err == nil {
		if refusal := tryCommit(ctx, run); refusal != nil {
			rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
				return rs.commitRefused(run, refusal), nil
			})
			return
		}
	}
	var tree string
	if err == nil {
		// before the tests, so that what they write isn't taken for the team's work
		tree, err = snapshotTree(ctx, run)
	}
	var made []string
	if err == nil {
		made, err = findLarge(ctx, run)
	}
	if err == nil && run.TestCmd != "" {
		if run.Plan != nil && run.Plan.SetupCmd != "" {
			// the team only creates what this installs, so it couldn't run at the start
			result = runInProject(ctx, run, run.Plan.SetupCmd, setupTimeout)
		}
		if result == nil || result.Passed {
			result = runInProject(ctx, run, run.TestCmd, testTimeout)
		}
		if rs.stopUnreachable(epoch, result) {
			return
		}
		result.Attempt = run.Attempt
	}
	var checks []*wshrpc.OfficeCheckResult
	if err == nil && (result == nil || result.Passed || comparesFailures(run)) {
		checks = runChecks(ctx, run, true)
		if rs.stopUnreachable(epoch, findUnreachable(checks)) {
			return
		}
	}
	if err == nil && (result != nil || len(checks) > 0) {
		added, changed, err = leaveOut(context.Background(), run, true)
		added = slices.DeleteFunc(added, func(name string) bool { return slices.Contains(made, name) })
	}
	var stat string
	if err == nil {
		stat, err = diffStat(ctx, run, tree)
	}
	var large []*wshrpc.OfficeLargeFile
	if err == nil {
		work := *run
		work.Generated = append(slices.Clone(run.Generated), added...)
		large, err = readLarge(context.Background(), &work)
	}
	var findings []*wshrpc.OfficeFinding
	var leaks []string
	if err == nil {
		findings, leaks, err = inspectChange(ctx, run, tree)
	}
	if err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't read the changes: %v", err))
		return
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		addGenerated(run, added)
		logRestored(run, changed)
		run.TestedTree = tree
		run.Large = large
		run.DocsOpen = false
		if len(guarded) > 0 {
			addLog(run, fromOffice, logBad, fmt.Sprintf("The team changed the rules or the map of the project, which only you do. I put them back: %s.", shortList(guarded)))
		}
		if len(touched) > 0 {
			addLog(run, fromOffice, logBad, fmt.Sprintf("The team changed files in submodules, which aren't delivered: %s.", shortList(touched)))
		}
		run.DiffStat = stat
		run.Findings = findings
		if len(leaks) > 0 {
			addLog(run, fromOffice, logBad, fmt.Sprintf("A password from the user's files is in the work: %s. It goes back before anything else.", shortList(leaks)))
			return rs.enterCorrection(run, wshrpc.OfficeRework_Secret, "A password from the user's files is in the work", fmt.Sprintf("These files have a value from the user's files with passwords: %s. "+
				"Take it out and read it from the environment by its name. Put only the name in the example file.", strings.Join(leaks, ", "))), nil
		}
		if result != nil {
			run.Tests = append(run.Tests, result)
			switch {
			case !result.Passed && comparesFailures(run):
				addLog(run, fromOffice, logBad, "The tests fail, as they did before the work. The reviewer compares the failures.")
			case !result.Passed:
				addLog(run, fromOffice, logBad, fmt.Sprintf("Tests failed (round %d of %d).", run.Attempt, run.MaxAttempts))
				return rs.enterCorrection(run, wshrpc.OfficeRework_Tests, "The tests still fail", fmt.Sprintf("The test command `%s` failed. End of its output:\n\n%s", run.TestCmd, result.Output)), nil
			}
			if result.Passed {
				addLog(run, fromOffice, logGood, "Tests passed.")
			}
		}
		if toFix := takeChecks(run, checks); toFix != "" {
			addLog(run, fromOffice, logBad, fmt.Sprintf("The other checks of the project failed (round %d of %d).", run.Attempt, run.MaxAttempts))
			return rs.enterCorrection(run, wshrpc.OfficeRework_Checks, "The other checks still fail", toFix), nil
		}
		if len(checks) > 0 && !slices.ContainsFunc(checks, func(check *wshrpc.OfficeCheckResult) bool { return !check.Passed }) {
			addLog(run, fromOffice, logGood, "The other checks passed too.")
		}
		if stat == "" && len(changedLarge(run)) == 0 {
			return rs.enterCorrection(run, wshrpc.OfficeRework_Empty, "Nothing was changed", "There are no changes in the project folder. Make sure you edit the files in your current folder."), nil
		}
		if len(run.Large) == 0 && !isGroup(run) {
			run.PassedTree = tree
		}
		return rs.enterReviewing(run), nil
	})
}

// canTakePassed is for a goal that ran out of money in the middle of a correction, when an earlier round already worked.
func canTakePassed(run *wshrpc.OfficeRun) bool {
	return run.Stopped == wshrpc.OfficeStopped_Limit && canMove(run.Stage, wshrpc.OfficeStage_Delivery) && run.PassedTree != "" && run.MergeParent == "" && !run.DocsOpen
}

// takePassed puts the last version that passed the tests back, without what the team was still changing.
func (rs *runState) takePassed(epoch int) {
	rs.closing.Wait()
	ctx := context.Background()
	run := rs.snapshot()
	stat, err := restoreTree(ctx, run, run.PassedTree)
	var findings []*wshrpc.OfficeFinding
	if err == nil {
		findings, _, err = inspectChange(ctx, run, run.PassedTree)
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		if err != nil {
			addLog(run, fromOffice, logBad, fmt.Sprintf("Couldn't put back the version that passed the tests: %v", err))
			return nil, nil
		}
		addLog(run, fromUser, logGood, "Take the version that passed the tests.")
		run.TestedTree, run.DiffStat, run.Findings = run.PassedTree, stat, findings
		overruleObjections(run)
		run.AsItIs = true
		run.Turns, run.Questions, run.Report = nil, nil, nil
		return rs.skipReport(run), nil
	})
}

func (rs *runState) finishReview(epoch int, review *wshrpc.OfficeReview) {
	tree, err := rs.settleTree(context.Background())
	if err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't read the changes: %v", err))
		return
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		return rs.applyReview(run, review, tree), nil
	})
}

func (rs *runState) applyReview(run *wshrpc.OfficeRun, review *wshrpc.OfficeReview, tree string) effect {
	const objection = "The reviewer still asks for changes"
	run.Reviews = append(run.Reviews, review)
	if !review.Approved {
		if countRejections(run) >= maxObjections && canRule(run) {
			return rs.enterRuling(run, objection, formatReview(review))
		}
		return rs.enterCorrection(run, wshrpc.OfficeRework_Review, objection, formatReview(review))
	}
	if tree != workId(run.TestedTree, run.Large) {
		return rs.retest(run, "Files changed after the tests, so I'm running them again.")
	}
	return rs.enterChecks(run)
}

func formatReview(review *wshrpc.OfficeReview) string {
	text := "The reviewer asked for changes: " + review.Summary
	for _, issue := range review.Issues {
		text += "\n- " + issue
	}
	return text
}

func (rs *runState) deliver(epoch int) {
	ctx := context.Background()
	err := rs.dropDocs(ctx)
	tree := ""
	if err == nil {
		tree, err = rs.settleTree(ctx)
	}
	run := rs.snapshot()
	if err == nil && tree != workId(run.TestedTree, run.Large) && !run.AsItIs {
		rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
			return rs.retest(run, "Files changed after the tests, so I'm testing and reviewing again before delivering."), nil
		})
		return
	}
	var commit string
	var beside []string
	if err == nil {
		if err := writeDelivery(run); err != nil {
			log.Printf("[office] error writing down the delivery: %v\n", err)
		}
	}
	if err == nil && run.Local {
		if err = refreshMirror(ctx, run.Dir); err == nil {
			beside, err = returnDots(run)
		}
		if err == nil {
			err = pushDots(ctx, run.Dir)
		}
	}
	var outside []string
	if err == nil {
		var refusal *commitRefusal
		if isGroup(run) {
			if outside, refusal, err = commitRepos(ctx, run, false); err == nil && refusal == nil {
				commit, err = commitWork(ctx, run, getCommitText(run), true)
			}
		} else {
			commit, err = commitWork(ctx, run, getCommitText(run), false)
			refusal = findRefusal(ctx, run, err)
		}
		if refusal != nil {
			rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
				return rs.commitRefused(run, refusal), nil
			})
			return
		}
	}
	if err != nil {
		rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
			run.Interrupted = fmt.Sprintf("Couldn't commit the work: %v", err)
			addLog(run, fromOffice, logBad, run.Interrupted)
			return nil, nil
		})
		return
	}
	dropCopyBranches(ctx, run)
	repos := run.Repos
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Commit, run.Repos = commit, repos
		rs.setStage(run, wshrpc.OfficeStage_Done)
		run.Turns = nil
		run.MergeParent = ""
		rememberPlanCommands(run)
		if delivered := listDelivered(run); len(delivered) > 0 {
			addLog(run, fromOffice, logGood, fmt.Sprintf("Delivered on branch %s, in each repository that changed: %s.", run.Branch, strings.Join(delivered, ", ")))
		} else {
			addLog(run, fromOffice, logGood, fmt.Sprintf("Delivered on branch %s.", run.Branch))
		}
		if len(outside) > 0 {
			addLog(run, fromOffice, "", fmt.Sprintf("These files are in none of the repositories, so they only reach you with \"Bring to my folder\": %s.", shortList(outside)))
		}
		if len(beside) > 0 {
			addLog(run, fromOffice, "", fmt.Sprintf("You changed the same files in .office, so yours stay and the team's version is next to them: %s.", shortList(beside)))
		}
		stop := rs.stopAgents(run)
		if places := listOpenPrs(run); len(places) > 0 {
			for _, place := range places {
				getPr(run, place).State = wshrpc.OfficePr_Busy
			}
			return joinEffects(stop, func(epoch int) {
				for _, place := range places {
					rs.updatePr(context.Background(), place)
				}
			}), nil
		}
		if run.BaseHead == "" && len(listDelivered(run)) == 0 {
			// there is no branch to merge into, so the folder is the only place for the work
			bring, err := rs.startBring(run)
			return joinEffects(stop, bring), err
		}
		return stop, nil
	})
}

// cancel keeps the work: whatever is in the worktree is committed on the office branch, which also leaves the
// worktree clean for the next run.
func (rs *runState) cancel(run *wshrpc.OfficeRun) (effect, error) {
	hadWorktree := run.Stage != wshrpc.OfficeStage_Preparing && run.Stage != wshrpc.OfficeStage_Queued
	rs.setStage(run, wshrpc.OfficeStage_Cancelled)
	run.Turns = nil
	addLog(run, fromUser, "", "Cancelled.")
	stop := rs.stopAgents(run)
	return func(epoch int) {
		stop(epoch)
		if !hadWorktree {
			return
		}
		snap := rs.snapshot()
		var repoErr error
		if isGroup(snap) {
			_, _, repoErr = commitRepos(context.Background(), snap, true)
		}
		commit, err := commitUnfinished(context.Background(), snap)
		err = errors.Join(err, repoErr)
		saved, savedErr := saveCopies(context.Background(), snap)
		err = errors.Join(err, savedErr)
		if err == nil {
			err = takeDotsAway(snap, false)
		}
		dropCopyBranches(context.Background(), snap)
		rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
			if err != nil {
				addLog(run, fromOffice, logBad, fmt.Sprintf("Couldn't save the unfinished work: %v. The files are still in %s.", err, run.Worktree))
				return nil, nil
			}
			for _, part := range run.Parts {
				if branch := saved[part.AgentId]; branch != "" {
					addLog(run, fromOffice, "", fmt.Sprintf("The part of %s is saved on branch %s.", getAgent(run, part.AgentId).Name, branch))
				}
			}
			run.Commit = commit
			run.WipCommit = ""
			if commit != run.BaseCommit {
				addLog(run, fromOffice, "", fmt.Sprintf("The unfinished work is saved on branch %s.", run.Branch))
			}
			return nil, nil
		})
	}, nil
}

// stopAll closes every agent and command at once. The run stays exactly where it is, for resume or for the
// decision it was waiting for.
func (rs *runState) stopAll(run *wshrpc.OfficeRun, kind string, reason string) effect {
	rs.epoch++
	if rs.stageCancel != nil {
		rs.stageCancel()
	}
	rs.stageCtx, rs.stageCancel = context.WithCancel(context.Background())
	if isRunning(run) {
		run.Interrupted = reason
		run.Stopped = kind
	}
	run.ResumeTs = 0
	dropChat(run)
	return rs.stopAgents(run)
}

// endChat closes what is left open after the work ended.
func (rs *runState) endChat(run *wshrpc.OfficeRun) effect {
	run.Turns = nil
	run.Messages = nil
	return rs.stopAgents(run)
}

// park takes the goal off the screen of its office. The work goes on, and the user can come back at any time.
func (rs *runState) park(run *wshrpc.OfficeRun) effect {
	run.Parked = true
	if isFinishedStage(run.Stage) {
		return rs.endChat(run)
	}
	return nil
}

// putAway is for a goal that lost its office, and its terminals with it.
func (rs *runState) putAway(run *wshrpc.OfficeRun, reason string) effect {
	run.Parked = true
	if run.Stage == wshrpc.OfficeStage_Queued {
		run.Interrupted = queueNoOffice
		return nil
	}
	return rs.stopAll(run, wshrpc.OfficeStopped_User, reason)
}

// withWorktree makes sure that the project's folder has this run's files before its agents go on. Another goal may
// have used it in the meantime.
func (rs *runState) withWorktree(eff effect) effect {
	return func(epoch int) {
		run := rs.snapshot()
		ctx := rs.getStageCtx()
		if err := needRemoteEnv(ctx, run.Dir); err != nil {
			rs.interrupt(epoch, fmt.Sprintf("Couldn't reach the server of the project: %v", err))
			return
		}
		swapped, err := rs.claimWorktree(ctx)
		if err != nil {
			rs.interrupt(epoch, fmt.Sprintf("Couldn't bring back the files of this goal: %v", err))
			return
		}
		if swapped && run.SetupCmd != "" && run.Stage != wshrpc.OfficeStage_Preparing && run.Stage != wshrpc.OfficeStage_Delivery && run.Stage != wshrpc.OfficeStage_Done {
			if result := runInProject(ctx, run, run.SetupCmd, setupTimeout); !result.Passed {
				rs.interrupt(epoch, fmt.Sprintf("The setup command (%s) failed:\n%s", run.SetupCmd, tailText(result.Output, 2000)))
				return
			}
		}
		eff(epoch)
	}
}

func (rs *runState) resume(run *wshrpc.OfficeRun, engine string, model *string) (effect, error) {
	agent := stoppedAgent(run)
	if run.Interrupted == "" && agent == nil {
		return nil, fmt.Errorf("nothing to resume")
	}
	for _, item := range run.Team {
		item.FellBack = false
	}
	var stops effect
	if agent != nil && engine != "" && engine != agent.Engine {
		from := agent.Engine
		stops = rs.switchEngine(run, from, engine)
		addLog(run, fromOffice, "", fmt.Sprintf("Whoever used %s now works with %s, until the end of this goal.", engineNames[from], engineNames[engine]))
	}
	if agent != nil && model != nil && canUseModel(agent.Engine, *model) && resolveModel(agent.Engine, *model) != agent.Model {
		agent.Model = resolveModel(agent.Engine, *model)
		rs.agents[agent.Id].relaunch = true
	}
	run.Interrupted = ""
	run.Stopped = ""
	run.PlanReached, run.ResumeTs = nil, 0
	if len(stageTurns(run)) > 0 {
		return joinEffects(stops, rs.restartTurns(run)), nil
	}
	eff, err := rs.enterAgain(run)
	return joinEffects(stops, rs.restartTurns(run), eff), err
}

// enterAgain starts a stage over that was stopped while the office itself was working.
func (rs *runState) enterAgain(run *wshrpc.OfficeRun) (effect, error) {
	switch run.Stage {
	case wshrpc.OfficeStage_Preparing:
		return rs.enterPreparing(run), nil
	case wshrpc.OfficeStage_Choosing:
		return rs.enterChoosing(run), nil
	case wshrpc.OfficeStage_Reporting:
		if run.DocsOpen {
			return rs.giveTurns(run, getPlanner(run)), nil
		}
		return rs.enterReporting(run), nil
	case wshrpc.OfficeStage_Planning:
		return rs.enterPlanning(run, run.Feedback), nil
	case wshrpc.OfficeStage_Building:
		return rs.enterBuilding(run, run.Feedback), nil
	case wshrpc.OfficeStage_Testing:
		return rs.enterTesting(run), nil
	case wshrpc.OfficeStage_Reviewing:
		if run.DocsCheck {
			return rs.enterDocsCheck(run), nil
		}
		return rs.enterReviewing(run), nil
	case wshrpc.OfficeStage_Advising:
		return rs.enterAdvising(run, run.Moment, specialistsFor(run, run.Moment)), nil
	case wshrpc.OfficeStage_Merging:
		return rs.enterMerging(run), nil
	}
	return nil, fmt.Errorf("can't resume from %s", run.Stage)
}

// enterPlanApproval stops for the user, unless they let the team start on its own. A plan with a new command for the tests
// always waits, because the office runs it outside of any sandbox.
func (rs *runState) enterPlanApproval(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_PlanApproval)
	if !run.AutoPlan || run.Plan.TestCmd != "" || run.Plan.SetupCmd != "" {
		return nil
	}
	return func(epoch int) {
		// the main agent still has to receive the answer to its plan before its program can be closed
		time.Sleep(autoPlanPause)
		rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
			addLog(run, fromOffice, "", planSkippedText)
			return rs.leavePlan(run, nil), nil
		})
	}
}

func (rs *runState) leavePlan(run *wshrpc.OfficeRun, newAgents []string) effect {
	run.Attempt = 1
	// the user's own checks can still run in a program that isn't idle, which then closes at the end of them
	if main := getMain(run); getTurn(run, main.Id) == nil && (rs.agents[main.Id].idle || !rs.agents[main.Id].reports) {
		// on its own, because the rest may still fail to start
		runEffect(rs.stopAgent(run, main.Id), rs.epoch)
	}
	rs.bringNewAgents(run, newAgents)
	run.LeadId = getTechLead(run).Id
	if run.Plan.Coordinator != "" {
		rs.joinTeam(run, run.Plan.Coordinator)
	}
	return rs.enterAdvising(run, wshrpc.OfficeMoment_AfterPlan, specialistsFor(run, wshrpc.OfficeMoment_AfterPlan))
}

func (rs *runState) userAction(run *wshrpc.OfficeRun, data wshrpc.CommandOfficeActionData) (effect, error) {
	action, model := data.Action, data.Model
	text := strings.TrimSpace(data.Text)
	switch {
	case action == wshrpc.OfficeAction_Cancel && !isFinishedStage(run.Stage):
		return rs.cancel(run)
	case action == wshrpc.OfficeAction_Stop && !isFinishedStage(run.Stage):
		addLog(run, fromUser, "", "Stop everything.")
		return rs.stopAll(run, wshrpc.OfficeStopped_User, "You stopped the office. Everything is closed and the work so far is kept."), nil
	case action == wshrpc.OfficeAction_Stop:
		return rs.endChat(run), nil
	case action == wshrpc.OfficeAction_Lobby:
		return rs.park(run), nil
	case run.Stage == wshrpc.OfficeStage_Queued:
		return nil, fmt.Errorf("this goal didn't start yet")
	case action == wshrpc.OfficeAction_SetLimit:
		return rs.startWaiting(run), nil
	case (action == wshrpc.OfficeAction_Allow || action == wshrpc.OfficeAction_Deny) && data.AskId != "":
		return nil, rs.answerEnv(run, data)
	case action == wshrpc.OfficeAction_Bring:
		return rs.startBring(run)
	case action == wshrpc.OfficeAction_OpenPr:
		return rs.startPr(run, data.Repo)
	case overLimit(run) && action != wshrpc.OfficeAction_Decide && action != wshrpc.OfficeAction_Accept && !(action == wshrpc.OfficeAction_Approve && run.Stage == wshrpc.OfficeStage_Delivery):
		return nil, fmt.Errorf("this goal reached its cost limit. Raise the limit to go on")
	case action == wshrpc.OfficeAction_CatchUp:
		return rs.startCatchUp(run)
	case action == wshrpc.OfficeAction_FixChecks:
		return rs.startFixingChecks(run, data.Repo)
	case action == wshrpc.OfficeAction_Resume:
		if agent := stoppedAgent(run); data.Engine == "" || agent == nil || data.Engine == agent.Engine {
			allowPlan(run, time.Now())
		}
		return rs.resume(run, data.Engine, model)
	case action == wshrpc.OfficeAction_Approve && run.Stage == wshrpc.OfficeStage_PlanApproval:
		addLog(run, fromUser, logGood, planApprovedText)
		run.Feedback = text
		takePlanCommands(run, data)
		return rs.leavePlan(run, data.Agents), nil
	case action == wshrpc.OfficeAction_Path && run.Stage == wshrpc.OfficeStage_PlanApproval:
		return rs.switchPath(run)
	case action == wshrpc.OfficeAction_Dismiss && !isFinishedStage(run.Stage):
		return rs.dismissAgent(run, data.AgentId)
	case action == wshrpc.OfficeAction_Keep:
		agent := getAgent(run, data.AgentId)
		if agent == nil || !agent.Temporary {
			return nil, fmt.Errorf("this agent is already in the office")
		}
		return nil, keepAgent(run, agent, wshrpc.OfficePresence_Needed)
	case run.Stage == wshrpc.OfficeStage_Baseline && (action == wshrpc.OfficeAction_Approve || action == wshrpc.OfficeAction_Reject):
		run.OldFailures = wshrpc.OfficeOldFailures_Compare
		if action == wshrpc.OfficeAction_Reject {
			run.OldFailures = wshrpc.OfficeOldFailures_Fix
		}
		return rs.enterBaseline(run), nil
	case run.Stage == wshrpc.OfficeStage_TeamApproval && (action == wshrpc.OfficeAction_Approve || action == wshrpc.OfficeAction_Reject):
		return rs.decideTeam(run, action == wshrpc.OfficeAction_Approve, data.Agents, text), nil
	case run.Stage == wshrpc.OfficeStage_Hiring && (action == wshrpc.OfficeAction_Approve || action == wshrpc.OfficeAction_Reject):
		return rs.decideHire(run, action == wshrpc.OfficeAction_Approve, text), nil
	case action == wshrpc.OfficeAction_Approve && run.Stage == wshrpc.OfficeStage_Delivery:
		run.Interrupted = ""
		rs.epoch++
		addLog(run, fromUser, logGood, "Delivery approved.")
		return rs.deliver, nil
	case action == wshrpc.OfficeAction_Decide:
		return rs.decideProposal(run, data.AskId, text)
	case text == "" && (action == wshrpc.OfficeAction_Reject || action == wshrpc.OfficeAction_Answer || action == wshrpc.OfficeAction_Chat):
		return nil, fmt.Errorf("write your message first")
	case action == wshrpc.OfficeAction_Chat:
		return rs.chat(run, text)
	case action == wshrpc.OfficeAction_Reject && run.Stage == wshrpc.OfficeStage_PlanApproval:
		addLog(run, fromUser, "", text)
		addRework(run, wshrpc.OfficeRework_Plan, text)
		return rs.enterPlanning(run, "The user wants the plan changed: "+text), nil
	case action == wshrpc.OfficeAction_Reject && run.Stage == wshrpc.OfficeStage_Delivery:
		addLog(run, fromUser, "", text)
		run.Attempt = 1
		run.CycleStart = len(run.Opinions)
		addRework(run, wshrpc.OfficeRework_User, text)
		return rs.enterBuilding(run, "The user looked at the result and asks for changes: "+text), nil
	case action == wshrpc.OfficeAction_Continue && run.Stage == wshrpc.OfficeStage_Blocked:
		run.Attempt = 1
		addRework(run, wshrpc.OfficeRework_User, cmp.Or(text, run.Blocked))
		feedback := run.Feedback
		if text != "" {
			addLog(run, fromUser, "", text)
			feedback += "\n\nGuidance from the user: " + text
		}
		return rs.enterBuilding(run, feedback), nil
	case action == wshrpc.OfficeAction_Accept && run.Stage == wshrpc.OfficeStage_Blocked && run.CanAccept:
		addLog(run, fromUser, logGood, "Accept the work as it is.")
		overruleObjections(run)
		run.AsItIs = true
		return rs.enterReporting(run), nil
	case action == wshrpc.OfficeAction_Accept && canTakePassed(run):
		return rs.takePassed, nil
	case action == wshrpc.OfficeAction_Wait && run.Concern != nil:
		rs.waitLonger(run)
		return nil, nil
	case (action == wshrpc.OfficeAction_Allow || action == wshrpc.OfficeAction_Deny || action == wshrpc.OfficeAction_Retry) && data.QuestionId != "":
		return rs.answerQuestion(run, data, text)
	case action == wshrpc.OfficeAction_Retry:
		return nil, fmt.Errorf("this question was already answered")
	case (action == wshrpc.OfficeAction_Allow || action == wshrpc.OfficeAction_Deny) && getQuestion(run, data.AgentId) == nil && findMember(run, data.AgentId) != nil:
		return rs.answerNewAgent(run, data.AgentId, action == wshrpc.OfficeAction_Allow)
	case (action == wshrpc.OfficeAction_Allow || action == wshrpc.OfficeAction_Deny) && run.Interrupted == "":
		return rs.answerRequest(run, data.AgentId, action == wshrpc.OfficeAction_Allow, text)
	case action == wshrpc.OfficeAction_Answer && len(run.Questions) > 0 && run.Interrupted == "":
		return rs.answerQuestion(run, data, text)
	}
	return nil, fmt.Errorf("this isn't possible right now")
}

func (rs *runState) answerQuestion(run *wshrpc.OfficeRun, data wshrpc.CommandOfficeActionData, text string) (effect, error) {
	question := run.Questions[0]
	if data.QuestionId != "" || data.AgentId != "" {
		question = findQuestion(run, data.QuestionId, data.AgentId)
	}
	if question == nil || run.Interrupted != "" {
		return nil, fmt.Errorf("this question was already answered")
	}
	switch {
	case question.Kind == wshrpc.OfficeAsk_Block:
		return rs.answerBlock(run, question, data.Action, text)
	case question.Kind == wshrpc.OfficeAsk_Permission:
		if data.Action != wshrpc.OfficeAction_Allow && data.Action != wshrpc.OfficeAction_Deny {
			return nil, fmt.Errorf("allow it or not first")
		}
		return rs.answerPermission(run, question, data.Action, data.Remember)
	case data.Action == wshrpc.OfficeAction_Allow || data.Action == wshrpc.OfficeAction_Deny:
		return rs.answerRequest(run, question.AgentId, data.Action == wshrpc.OfficeAction_Allow, text)
	case question.Command != "" || question.Change != "" || data.Action != wshrpc.OfficeAction_Answer:
		return nil, fmt.Errorf("this isn't possible right now")
	}
	addLog(run, fromUser, "", text)
	addAnswer(run, question, text)
	dropQuestion(run, question)
	return rs.wakeWithWords(run, question.AgentId, text), nil
}

func Act(data wshrpc.CommandOfficeActionData) (*wshrpc.OfficeRun, error) {
	rs := mgr.getRun(data.RunId)
	if rs == nil {
		return nil, fmt.Errorf("run not found")
	}
	if data.CostLimit != nil && *data.CostLimit < 0 {
		return nil, fmt.Errorf("the cost limit can't be negative")
	}
	if data.Engine != "" {
		if err := checkEngine(data.Engine, findEngines(context.Background())); err != nil {
			return nil, err
		}
	}
	mgr.startLock.Lock()
	defer mgr.startLock.Unlock()
	if run := rs.snapshot(); run.Stage == wshrpc.OfficeStage_Queued && (data.Action == wshrpc.OfficeAction_StartNow || data.Action == wshrpc.OfficeAction_Resume) {
		if data.Action == wshrpc.OfficeAction_Resume {
			mgr.releaseQueue(run.Dir, "")
			return rs.snapshot(), nil
		}
		err := rs.startNow()
		return rs.snapshot(), err
	}
	usesFolder := !slices.Contains([]string{wshrpc.OfficeAction_Cancel, wshrpc.OfficeAction_Stop, wshrpc.OfficeAction_Lobby, wshrpc.OfficeAction_SetLimit, wshrpc.OfficeAction_Wait, wshrpc.OfficeAction_Bring, wshrpc.OfficeAction_Keep}, data.Action) &&
		(data.AskId == "" || (data.Action == wshrpc.OfficeAction_Decide && data.Text == wshrpc.OfficeChoice_Write))
	if usesFolder {
		if err := mgr.moveFinished(rs); err != nil {
			return nil, err
		}
		if err := mgr.checkFree(rs.snapshot()); err != nil {
			return nil, err
		}
	}
	var stopped *wshrpc.OfficeAgent
	err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if data.CostLimit != nil {
			run.CostLimit = *data.CostLimit
		}
		if data.PlanLimit != nil {
			if err := checkPlanLimit(*data.PlanLimit); err != nil {
				return nil, err
			}
			run.PlanLimit = *data.PlanLimit
		}
		if data.PlanResume != nil {
			run.PlanResume = *data.PlanResume
		}
		if data.MaxActive != nil {
			maxActive, err := cleanMaxActive(*data.MaxActive)
			if err != nil {
				return nil, err
			}
			run.MaxActive = maxActive
		}
		if agent := stoppedAgent(run); agent != nil {
			stopped = agent
		}
		isCorrection := data.Action == wshrpc.OfficeAction_Reject && (run.Stage == wshrpc.OfficeStage_PlanApproval || run.Stage == wshrpc.OfficeStage_Delivery)
		if data.Remember && isCorrection && strings.TrimSpace(data.Text) != "" {
			if err := addProjectRule(run, data.Text); err != nil {
				return nil, err
			}
		}
		eff, err := rs.userAction(run, data)
		if eff != nil && usesFolder {
			eff = rs.withWorktree(eff)
		}
		return eff, err
	})
	if err != nil {
		return nil, err
	}
	if data.Model != nil && data.Engine == "" && stopped != nil && canUseModel(stopped.Engine, *data.Model) {
		saveAgentModel(rs.snapshot(), stopped.Id, stopped.Engine, resolveModel(stopped.Engine, *data.Model))
	}
	return rs.snapshot(), nil
}

const (
	Tool_GetTask       = "get_task"
	Tool_SubmitPlan    = "submit_plan"
	Tool_SubmitWork    = "submit_work"
	Tool_SubmitReview  = "submit_review"
	Tool_SubmitOpinion = "submit_opinion"
	Tool_AskUser       = "ask_user"
	Tool_SendNote      = "send_note"
	Tool_ReplyUser     = "reply_user"
	Tool_SuggestTeam   = "suggest_team"
	Tool_SubmitReport  = "submit_report"
	Tool_RunCommand    = "run_command"
	Tool_CheckCommand  = "check_command"
	Tool_StopCommand   = "stop_command"
	Tool_ChangeEnv     = "change_env"
	Tool_CreateAgent   = "create_agent"
	Tool_ChangePlan    = "change_plan"
	Tool_TellUser      = "tell_user"
)

var checkResults = []string{wshrpc.OfficeCheck_Met, wshrpc.OfficeCheck_NotMet, wshrpc.OfficeCheck_Unsure}

const endTurnNote = " End your turn now; you'll get a message here if there is more to do."

type toolArgs struct {
	Summary  string   `json:"summary"`
	Tasks    []string `json:"tasks"`
	Criteria []string `json:"criteria"`
	Approved *bool    `json:"approved"`
	Issues   []string `json:"issues"`
	Question string   `json:"question"`
	Skip     []string `json:"skip"`
	Keep     []string `json:"keep"`
	ignored  []string
	Decision string                `json:"decision"`
	TestCmd  string                `json:"testcmd"`
	SetupCmd string                `json:"setupcmd"`
	Verdict  string                `json:"verdict"`
	Notes    []string              `json:"notes"`
	Document string                `json:"document"`
	Checks   []*wshrpc.OfficeCheck `json:"checks"`
	Proofs   []*wshrpc.OfficeProof `json:"proofs"`
	To       string                `json:"to"`
	Text     string                `json:"text"`
	// the user asked for something that nobody can take now
	NeedsWork bool `json:"needswork"`
	// the plan's tasks that others take from the tech lead
	Parts       []partArgs               `json:"parts"`
	PartsReason string                   `json:"partsreason"`
	CallManager bool                     `json:"callmanager"`
	Agents      []string                 `json:"agents"`
	Path        string                   `json:"path"`
	Reason      string                   `json:"reason"`
	Done        []string                 `json:"done"`
	Try         []string                 `json:"try"`
	Decisions   []string                 `json:"decisions"`
	Open        []string                 `json:"open"`
	Proposals   []*wshrpc.OfficeProposal `json:"proposals"`
	Command     string                   `json:"command"`
	Change      string                   `json:"change"`
	// for a file with passwords
	File   string                 `json:"file"`
	Set    []*wshrpc.OfficeEnvVar `json:"set"`
	Remove []string               `json:"remove"`
	// for a new agent
	Name         string   `json:"name"`
	Title        string   `json:"title"`
	Duty         string   `json:"duty"`
	Moments      []string `json:"moments"`
	Instructions string   `json:"instructions"`
	Size         string   `json:"size"`
	Tools        []string `json:"tools"`
	TaskNumbers  []int    `json:"tasknumbers"`
	// for a project with rules about the message of a commit
	CommitMessage string `json:"commitmessage"`
}

func cleanList(items []string) []string {
	var rtn []string
	for _, item := range items {
		if item = strings.TrimSpace(item); item != "" {
			rtn = append(rtn, item)
		}
	}
	return rtn
}

// canSkip is about the default specialists.
func canSkip(agent *wshrpc.OfficeAgent) bool {
	item := getProfile(agent.Role)
	return item != nil && !item.info.Core
}

// findSkipped keeps the ids that the planner may leave out. An agent that the user made is always called.
func findSkipped(run *wshrpc.OfficeRun, ids []string) []string {
	var rtn []string
	for _, agent := range run.Team {
		if slices.Contains(ids, agent.Id) && canSkip(agent) {
			rtn = append(rtn, agent.Id)
		}
	}
	return rtn
}

// cleanChecks makes sure that the reviewer looked at every criterion, so an approval always comes with its evidence.
func cleanChecks(run *wshrpc.OfficeRun, checks []*wshrpc.OfficeCheck, approved bool) ([]*wshrpc.OfficeCheck, error) {
	if run.Plan == nil {
		return nil, nil
	}
	rtn := make([]*wshrpc.OfficeCheck, len(run.Plan.Criteria))
	for _, check := range checks {
		if check == nil || check.Criterion < 1 || check.Criterion > len(rtn) {
			return nil, fmt.Errorf("each check needs the number of a criterion, from 1 to %d", len(rtn))
		}
		if rtn[check.Criterion-1] != nil {
			return nil, fmt.Errorf("criterion %d is there twice", check.Criterion)
		}
		if !slices.Contains(checkResults, check.Result) {
			return nil, fmt.Errorf("the result of criterion %d must be \"met\", \"notmet\" or \"unsure\"", check.Criterion)
		}
		evidence := strings.TrimSpace(check.Evidence)
		if evidence == "" {
			return nil, fmt.Errorf("criterion %d needs evidence: what you ran or read, and what it showed", check.Criterion)
		}
		if approved && check.Result == wshrpc.OfficeCheck_NotMet {
			return nil, fmt.Errorf("criterion %d isn't met, so the work can't be approved. Ask for the fix in issues", check.Criterion)
		}
		rtn[check.Criterion-1] = &wshrpc.OfficeCheck{Criterion: check.Criterion, Result: check.Result, Evidence: evidence}
	}
	if missing := slices.Index(rtn, nil); missing >= 0 {
		return nil, fmt.Errorf("criterion %d has no check. Send one for each of the %d criteria", missing+1, len(rtn))
	}
	return rtn, nil
}

// logVerdict tells the user what somebody decided. The words are between the agents.
func logVerdict(run *wshrpc.OfficeRun, agentId string, approved bool) {
	if approved {
		addLog(run, fromOffice, logGood, fmt.Sprintf("%s approved the work.", getAgent(run, agentId).Name))
		return
	}
	addLog(run, fromOffice, logBad, fmt.Sprintf("%s asked for changes.", getAgent(run, agentId).Name))
}

// CallTool handles what an agent sends through its MCP tools. Errors go back to the agent as text it can act on.
func CallTool(data wshrpc.CommandOfficeToolData) (string, error) {
	rs, agentId := mgr.findAgent(data.BlockId)
	if rs == nil {
		return "", fmt.Errorf("this terminal isn't part of an office")
	}
	var args toolArgs
	if data.Args != "" {
		if err := json.Unmarshal([]byte(data.Args), &args); err != nil {
			return "", fmt.Errorf("invalid arguments: %w", err)
		}
	}
	args.Summary = strings.TrimSpace(args.Summary)
	if data.Tool == Tool_RunCommand || data.Tool == Tool_CheckCommand || data.Tool == Tool_StopCommand {
		return rs.callCommandTool(agentId, data.Tool, args)
	}
	if data.Tool == Tool_SubmitWork {
		if err := rs.readHandIn(agentId, &args); err != nil {
			return "", err
		}
	}
	var reply string
	err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		rs.agentSeen(run, agentId)
		rs.agentRecovered(run, agentId)
		var eff effect
		var err error
		reply, eff, err = rs.handleTool(run, agentId, data.Tool, args)
		return eff, err
	})
	return reply, err
}

func (rs *runState) handleTool(run *wshrpc.OfficeRun, agentId string, tool string, args toolArgs) (string, effect, error) {
	turn := getTurn(run, agentId)
	isTurn := turn != nil && !turn.Waiting && (run.Interrupted == "" || turn.Task == wshrpc.OfficeTask_Chat)
	if tool == Tool_GetTask {
		if !isTurn {
			return "There is no task for you right now." + endTurnNote, nil, nil
		}
		rs.agents[agentId].pending = false
		rs.agents[agentId].gotTask = true
		return makeBrief(run, getAgent(run, agentId)), nil, nil
	}
	if !isTurn {
		return "", nil, fmt.Errorf("it isn't your turn, so this was not recorded. Call get_task to see if there is work for you")
	}
	if tool == Tool_TellUser {
		return rs.tellUser(run, agentId, args)
	}
	// a program that something held back can still find its own way
	if isAsking(run, agentId) {
		return "", nil, fmt.Errorf("you are waiting for the user's answer, so this was not recorded. End your turn")
	}
	if tool == Tool_ReplyUser {
		return rs.replyUser(run, agentId, args)
	}
	if tool == Tool_ChangeEnv {
		return rs.askEnv(run, agentId, args)
	}
	if tool == Tool_CreateAgent {
		return rs.createAgent(run, agentId, args)
	}
	if tool == Tool_AskUser && turn.Task == wshrpc.OfficeTask_Chat {
		return "", nil, fmt.Errorf("the user is in the chat, so ask with reply_user")
	}
	if tool == Tool_AskUser {
		question := strings.TrimSpace(args.Question)
		if question == "" {
			return "", nil, fmt.Errorf("question is required")
		}
		addLog(run, agentId, "", question)
		run.Log[len(run.Log)-1].Internal = false
		return "The user will see your question. End your turn now; the answer arrives here as a new message.", rs.askInWords(run, agentId, question), nil
	}
	if tool == Tool_SendNote {
		return rs.sendNote(run, agentId, args)
	}
	if turn.Task == wshrpc.OfficeTask_Chat {
		return "", nil, fmt.Errorf("you were only called to answer the user. Use reply_user")
	}
	if turn.Task != wshrpc.OfficeTask_Stage {
		return "", nil, fmt.Errorf("you were only called to have a look. Use send_note if a teammate should know something, and then end your turn")
	}
	if tool == Tool_ChangePlan {
		return rs.changePlan(run, agentId, args)
	}
	if len(run.Messages) > 0 && isMain(run, agentId) {
		return "Not recorded yet, because the user is waiting.\n\n" + takeMessages(run, agentId, true), nil, nil
	}
	if notes := takeNotes(run, agentId); notes != "" {
		return "Not recorded yet, because there is news for you. Take it into account and then report again.\n\n" + notes, nil, nil
	}
	if tool == Tool_SubmitOpinion && run.Stage == wshrpc.OfficeStage_Advising {
		return rs.submitOpinion(run, agentId, args)
	}
	if tool == Tool_SuggestTeam && run.Stage == wshrpc.OfficeStage_Choosing {
		return rs.suggestTeam(run, agentId, args)
	}
	if args.Summary == "" {
		return "", nil, fmt.Errorf("summary is required")
	}
	switch {
	case tool == Tool_SubmitReport && run.Stage == wshrpc.OfficeStage_Reporting:
		return rs.submitReport(run, agentId, args)
	case tool == Tool_SubmitPlan && run.Stage == wshrpc.OfficeStage_Planning:
		plan := &wshrpc.OfficePlan{Summary: args.Summary, Tasks: cleanList(args.Tasks), Criteria: cleanList(args.Criteria),
			Skip: findSkipped(run, args.Skip), Decision: strings.TrimSpace(args.Decision)}
		if len(plan.Tasks) == 0 || len(plan.Criteria) == 0 {
			return "", nil, fmt.Errorf("tasks and criteria each need at least one item")
		}
		var err error
		if plan.Proofs, err = cleanProofs(run, args.Proofs, len(plan.Criteria)); err != nil {
			return "", nil, err
		}
		if run.TestCmd == "" {
			plan.TestCmd, plan.SetupCmd = firstLine(args.TestCmd, maxCommandLen), firstLine(args.SetupCmd, maxCommandLen)
		}
		run.Plan, run.Parts, run.PlanChanges = plan, nil, nil
		run.PassedTree = ""
		if err := askForParts(run, agentId, args); err != nil {
			return "", nil, err
		}
		if err := askForManager(run, args.CallManager); err != nil {
			return "", nil, err
		}
		addLog(run, agentId, "", plan.Summary)
		if cto := getAgentByRole(run, wshrpc.OfficeRole_Cto); cto != nil && plan.Decision != "" && !isShort(run) && !wasHeard(run, wshrpc.OfficeMoment_Decision) {
			return "Plan received. The CTO looks at the decision first." + endTurnNote, rs.enterAdvising(run, wshrpc.OfficeMoment_Decision, []string{cto.Id}), nil
		}
		eff := rs.enterPlanApproval(run)
		if eff != nil {
			return "Plan received. The work starts now." + endTurnNote, eff, nil
		}
		return "Plan received. The user will review it." + endTurnNote, nil, nil
	case tool == Tool_SubmitWork && (run.Stage == wshrpc.OfficeStage_Building || run.Stage == wshrpc.OfficeStage_Merging):
		return rs.submitWork(run, agentId, args)
	case tool == Tool_SubmitReview && run.Stage == wshrpc.OfficeStage_Reviewing:
		if args.Approved == nil {
			return "", nil, fmt.Errorf("approved is required")
		}
		if run.DocsCheck {
			return rs.submitDocsReview(run, agentId, args)
		}
		review := &wshrpc.OfficeReview{Attempt: run.Attempt, Approved: *args.Approved, Summary: args.Summary, Issues: cleanList(args.Issues), Notes: cleanList(args.Notes)}
		if !review.Approved && len(review.Issues) == 0 {
			return "", nil, fmt.Errorf("list at least one issue when you don't approve")
		}
		var err error
		if review.Checks, err = cleanChecks(run, args.Checks, review.Approved); err != nil {
			return "", nil, err
		}
		kind := logGood
		if !review.Approved {
			kind = logBad
		}
		addLog(run, agentId, kind, review.Summary)
		logVerdict(run, agentId, review.Approved)
		removeTurn(run, agentId)
		rs.epoch++
		return "Review received." + endTurnNote, func(epoch int) { rs.finishReview(epoch, review) }, nil
	}
	return "", nil, fmt.Errorf("%s isn't available to you at this stage. Call get_task to see what is expected", tool)
}
