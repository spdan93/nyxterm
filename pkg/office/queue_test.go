// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// makeNextRun is another goal of the same project, which didn't start yet.
func makeNextRun(first *runState, id string, order int64) *runState {
	run := cloneRun(first.run)
	run.RunId, run.Branch, run.CreatedTs, run.Worktree, run.BaseCommit = id, "office/"+id, order, "", ""
	run.Turns, run.Interrupted = nil, ""
	rs := makeRunState(run)
	rs.run.Stage = ""
	rs.enterQueued(run)
	return rs
}

func waitForStage(t *testing.T, rs *runState, isRight func(run *wshrpc.OfficeRun) bool) *wshrpc.OfficeRun {
	t.Helper()
	for range 200 {
		if run := rs.snapshot(); isRight(run) {
			return run
		}
		time.Sleep(50 * time.Millisecond)
	}
	run := rs.snapshot()
	t.Fatalf("stage=%s interrupted=%q", run.Stage, run.Interrupted)
	return nil
}

func hasLeftPreparing(run *wshrpc.OfficeRun) bool {
	return run.Stage != wshrpc.OfficeStage_Queued && run.Stage != wshrpc.OfficeStage_Preparing
}

func TestTheQueueStartsOneGoalAtATime(t *testing.T) {
	ctx := context.Background()
	first := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(first, wshrpc.OfficeRole_Builder)
	second, third := makeNextRun(first, "second", 2), makeNextRun(first, "third", 3)
	useRuns(t, first, second, third)
	mgr.checkQueue(ctx)
	if second.getStage() != wshrpc.OfficeStage_Queued {
		t.Fatal("the queue didn't wait for the goal that is at work")
	}
	// waiting for the user doesn't keep the queue waiting
	first.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Stage = wshrpc.OfficeStage_Testing
		first.setStage(run, wshrpc.OfficeStage_Delivery)
		return nil, nil
	})
	os.WriteFile(filepath.Join(first.run.Worktree, "a.txt"), []byte("first"), 0600)
	mgr.checkQueue(ctx)
	run := waitForStage(t, second, hasLeftPreparing)
	if run.Worktree == first.run.Worktree || !fileExists(run.Worktree) || !fileExists(filepath.Join(first.run.Worktree, "a.txt")) {
		t.Fatalf("the second goal works in %s", run.Worktree)
	}
	if third.getStage() != wshrpc.OfficeStage_Queued {
		t.Fatal("two goals left the queue together")
	}
}

func TestTheQueueWaitsAfterAStop(t *testing.T) {
	ctx := context.Background()
	first := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(first, wshrpc.OfficeRole_Builder)
	second := makeNextRun(first, "second", 2)
	useRuns(t, first, second)
	mustAct(t, first, wshrpc.OfficeAction_Stop, "")
	mgr.checkQueue(ctx)
	mgr.checkQueue(ctx)
	if run := second.snapshot(); run.Stage != wshrpc.OfficeStage_Queued || run.Interrupted != queueStopped {
		t.Fatalf("stage=%s interrupted=%q", run.Stage, run.Interrupted)
	}
	if _, err := Act(wshrpc.CommandOfficeActionData{RunId: "second", Action: wshrpc.OfficeAction_Resume}); err != nil {
		t.Fatal(err)
	}
	mgr.checkQueue(ctx)
	waitForStage(t, second, hasLeftPreparing)
}

func TestTheQueueNeedsAnOpenOffice(t *testing.T) {
	first := makeTestRun(t, wshrpc.OfficeStage_Delivery)
	second := makeNextRun(first, "second", 2)
	second.run.BlockId = "closed"
	third := makeNextRun(first, "third", 3)
	third.markRestarted()
	useRuns(t, first, second, third)
	mgr.checkQueue(context.Background())
	if second.getStage() != wshrpc.OfficeStage_Queued || third.getStage() != wshrpc.OfficeStage_Queued {
		t.Fatal("a goal started by itself")
	}
	if _, err := OpenGoal(wshrpc.CommandOfficeOpenGoalData{RunId: "second", BlockId: "other", TabId: "tab"}); err != nil {
		t.Fatal(err)
	}
	mgr.checkQueue(context.Background())
	waitForStage(t, second, hasLeftPreparing)
}

func TestAGoalCanWaitForTheResultOfAnother(t *testing.T) {
	ctx := context.Background()
	first := makeTestRun(t, wshrpc.OfficeStage_Delivery)
	second := makeNextRun(first, "second", 2)
	second.run.AfterId = first.run.RunId
	useRuns(t, first, second)
	mgr.checkQueue(ctx)
	if second.getStage() != wshrpc.OfficeStage_Queued {
		t.Fatal("didn't wait for the delivery")
	}
	os.WriteFile(filepath.Join(first.run.Worktree, "a.txt"), []byte("first"), 0600)
	commit, err := commitWork(ctx, first.run, "Work", false)
	if err != nil {
		t.Fatal(err)
	}
	first.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		first.setStage(run, wshrpc.OfficeStage_Done)
		run.Commit = commit
		return nil, nil
	})
	mgr.checkQueue(ctx)
	if second.getStage() != wshrpc.OfficeStage_Queued {
		t.Fatal("didn't wait until the user had the work")
	}
	if _, err := Act(wshrpc.CommandOfficeActionData{RunId: "test", Action: wshrpc.OfficeAction_Bring}); err != nil {
		t.Fatal(err)
	}
	waitForStage(t, first, func(run *wshrpc.OfficeRun) bool {
		return run.Bring != nil && run.Bring.State == wshrpc.OfficeBring_Done
	})
	mgr.checkQueue(ctx)
	run := waitForStage(t, second, hasLeftPreparing)
	if !fileExists(filepath.Join(run.Worktree, "a.txt")) {
		t.Fatal("the second goal didn't start from the first one's result")
	}
}

func TestStartNowDoesntWait(t *testing.T) {
	first := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(first, wshrpc.OfficeRole_Builder)
	second := makeNextRun(first, "second", 2)
	useRuns(t, first, second)
	if _, err := Act(wshrpc.CommandOfficeActionData{RunId: "second", Action: wshrpc.OfficeAction_StartNow}); err != nil {
		t.Fatal(err)
	}
	waitForStage(t, second, hasLeftPreparing)
	if !isRunning(first.snapshot()) {
		t.Fatal("the first goal stopped")
	}
}

func TestTheLobbyDoesntStopTheWork(t *testing.T) {
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	setTurn(rs, wshrpc.OfficeRole_Builder)
	mustAct(t, rs, wshrpc.OfficeAction_Lobby, "")
	if !rs.run.Parked || !isRunning(rs.run) {
		t.Fatalf("parked=%v interrupted=%q", rs.run.Parked, rs.run.Interrupted)
	}
}

func TestADeliveredGoalGetsAnotherCopy(t *testing.T) {
	first := makeTestRun(t, wshrpc.OfficeStage_Done)
	second := makeNextRun(first, "second", 2)
	second.run.Stage, second.run.Worktree = wshrpc.OfficeStage_Building, first.run.Worktree
	useRuns(t, first, second)
	first.run.Team[0].SessionId = "s"
	if err := mgr.moveFinished(first); err != nil {
		t.Fatal(err)
	}
	if first.run.Worktree == second.run.Worktree || first.run.Team[0].SessionId != "" {
		t.Fatalf("worktree=%s", first.run.Worktree)
	}
}

func TestGoalsShareTheComputer(t *testing.T) {
	first := makeTestRun(t, wshrpc.OfficeStage_Building)
	useRuns(t, first)
	first.run.MaxActive = 2
	mgr.setWorking("other", 50)
	if !hasFreePlace(first.run) {
		t.Fatal("a goal without anyone at work has to wait")
	}
	setTurn(first, wshrpc.OfficeRole_Builder)
	if hasFreePlace(first.run) {
		t.Fatal("the goals together use more than the computer has")
	}
	mgr.setWorking("other", 0)
	if !hasFreePlace(first.run) {
		t.Fatal("the free place isn't used")
	}
}

func TestIssues(t *testing.T) {
	issues, err := parseIssues(`[{"number":7,"title":"Sum is wrong","url":"https://github.com/a/b/issues/7","body":"It says 5.\r\nBad.","labels":[{"name":"bug","id":"x"}]}]`)
	if err != nil || len(issues) != 1 || issues[0].Labels[0] != "bug" || issues[0].Body != "It says 5.\nBad." {
		t.Fatalf("%+v %v", issues, err)
	}
	run := &wshrpc.OfficeRun{Goal: "Fix the sum", Issue: issues[0], WorkSummary: "Fixed."}
	if !strings.Contains(makeGoalSection(run), "issue #7") || !strings.HasSuffix(makePrBody(run, true), "Closes #7") {
		t.Fatal("the issue is missing")
	}
	if _, err := checkIssue(&wshrpc.OfficeIssue{Number: 1, Url: "javascript:x"}); err == nil {
		t.Fatal("took any address")
	}
}
