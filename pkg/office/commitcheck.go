// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The Git hooks of a project always run on the commit of the office. They already run before the tests of each round, so
// the team hears early what they ask for, and the user isn't the one to find out after approving the work.

const (
	gitHook_PreCommit  = "pre-commit"
	gitHook_PrepareMsg = "prepare-commit-msg"
	gitHook_CommitMsg  = "commit-msg"

	maxCommitTries   = 2
	maxCommitTextLen = 2000
)

var gitExitRe = regexp.MustCompile(`^git hook: exit status \d+:?\s*`)

type commitRefusal struct {
	hook string
	text string
	repo string // in a folder with several
}

func (cr *commitRefusal) place() string {
	if cr.repo == "" {
		return cr.hook
	}
	return cr.hook + " (" + cr.repo + ")"
}

func getCommitText(run *wshrpc.OfficeRun) string {
	if run.CommitText != "" {
		return tailText(run.CommitText, maxCommitTextLen)
	}
	return firstLine(run.Goal, 72)
}

// runGitHook returns what a hook had against the commit, or nothing. Older versions of Git can't run one on its own, and
// then only the commit itself tells.
func runGitHook(ctx context.Context, run *wshrpc.OfficeRun, name string, args ...string) *commitRefusal {
	args = append([]string{"hook", "run", "--ignore-missing", name}, args...)
	_, err := runGitWith(ctx, run.Worktree, gitIdentity(ctx, run.Worktree), "", args...)
	if err == nil || ctx.Err() != nil {
		return nil
	}
	text := ansiRe.ReplaceAllString(err.Error(), "")
	if strings.Contains(text, "is not a git command") {
		return nil
	}
	text = strings.TrimPrefix(gitExitRe.ReplaceAllString(text, ""), "git hook: ")
	return &commitRefusal{hook: name, text: hideValues(tailText(strings.TrimSpace(text), maxBlockText), envSecrets(run.Dir))}
}

func checkCommitText(ctx context.Context, run *wshrpc.OfficeRun) *commitRefusal {
	if isGroup(run) {
		return checkRepoTexts(ctx, run)
	}
	gitDir, err := gitLine(ctx, run.Worktree, "rev-parse", "--absolute-git-dir")
	if err != nil {
		return nil
	}
	file := filepath.Join(gitDir, "OFFICE_COMMIT_MSG")
	if err := os.WriteFile(file, []byte(getCommitText(run)+"\n"), 0600); err != nil {
		return nil
	}
	defer os.Remove(file)
	if refusal := runGitHook(ctx, run, gitHook_PrepareMsg, "--", file, "message"); refusal != nil {
		return refusal
	}
	return runGitHook(ctx, run, gitHook_CommitMsg, "--", file)
}

// tryCommit lets the hooks look at the work as it would be committed now.
func tryCommit(ctx context.Context, run *wshrpc.OfficeRun) *commitRefusal {
	if isGroup(run) {
		return tryRepoCommits(ctx, run)
	}
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	if err := stageWork(ctx, run); err != nil {
		return nil
	}
	if staged, err := gitLine(ctx, run.Worktree, "diff", "--cached", "--name-only", "--no-ext-diff"); err != nil || (staged == "" && run.MergeParent == "") {
		return nil
	}
	if refusal := runGitHook(ctx, run, gitHook_PreCommit); refusal != nil {
		return refusal
	}
	return checkCommitText(ctx, run)
}

func findRefusal(ctx context.Context, run *wshrpc.OfficeRun, err error) *commitRefusal {
	if err == nil {
		return nil
	}
	return tryCommit(ctx, run)
}

// commitRefused first gives the reason to whoever does the work. When that didn't help, the user hears about it. The same
// reason twice means that the work can't change it, such as a key that is missing.
func (rs *runState) commitRefused(run *wshrpc.OfficeRun, refusal *commitRefusal) effect {
	lead := getTechLead(run)
	isSame := slices.ContainsFunc(run.Blocks, func(block *wshrpc.OfficeBlock) bool {
		return block.Kind == wshrpc.OfficeBlock_Commit && !block.Asked && reasonKey(block.Text) == reasonKey(refusal.text)
	})
	block := addBlock(run, lead.Id, wshrpc.OfficeBlock_Commit, programEvent{text: refusal.text, hook: "git " + refusal.place()})
	run.CommitTries++
	addLog(run, fromOffice, logBad, fmt.Sprintf("The %s hook of the project refuses the commit: %s", refusal.place(), firstLine(refusal.text, 300)))
	if refusal.hook != gitHook_PreCommit {
		run.CommitRule = refusal.text
	}
	if !isSame && run.CommitTries <= maxCommitTries && run.Attempt < run.MaxAttempts {
		return rs.enterCorrection(run, wshrpc.OfficeRework_Hook, "The project's own hooks refuse the commit", formatRefusal(refusal))
	}
	// those rounds weren't about the work itself
	run.Attempt = max(run.Attempt-run.CommitTries+1, 1)
	run.CommitTries = 0
	block.Asked = true
	run.Feedback = formatRefusal(refusal)
	rs.setStage(run, wshrpc.OfficeStage_Testing)
	return rs.askUser(run, &wshrpc.OfficeQuestion{AgentId: lead.Id, Kind: wshrpc.OfficeAsk_Block, Block: wshrpc.OfficeBlock_Commit, Hook: block.Hook, Text: block.Text})
}

func formatRefusal(refusal *commitRefusal) string {
	text := fmt.Sprintf("The %s hook of the project refuses the commit that the office will make. What it said:\n\n%s\n\n", refusal.place(), refusal.text)
	if refusal.hook == gitHook_PreCommit {
		return text + "Change the work so that it passes. Don't change the hook or what it checks. If it can't pass because of something outside of your work, call ask_user."
	}
	return text + "Call submit_work with a commitmessage that follows this rule. Nothing else has to change for it."
}

// makeCommitSection tells whoever does the work what the message of the commit has to look like, once a hook said so.
func makeCommitSection(run *wshrpc.OfficeRun) []string {
	if run.CommitRule == "" {
		return nil
	}
	return []string{fmt.Sprintf("# Message of the commit\nThe office commits the work after the user approves it. A hook of the project refused the message %s:\n%s\n"+
		"Give submit_work a commitmessage that follows this rule.", jsonStr(getCommitText(run)), run.CommitRule)}
}

func (rs *runState) answerCommitBlock(run *wshrpc.OfficeRun, question *wshrpc.OfficeQuestion, action string, text string) (effect, error) {
	switch action {
	case wshrpc.OfficeAction_Retry:
		addLog(run, fromUser, "", "I took care of it. Try again.")
		dropQuestion(run, question)
		return rs.enterTesting(run), nil
	case wshrpc.OfficeAction_Answer:
		if text == "" {
			return nil, fmt.Errorf("write your message first")
		}
		addLog(run, fromUser, "", text)
		dropQuestion(run, question)
		run.Attempt = 1
		addRework(run, wshrpc.OfficeRework_Hook, text)
		return rs.enterBuilding(run, strings.TrimSpace(run.Feedback+"\n\nThe user saw this and says: "+text)), nil
	}
	return nil, fmt.Errorf("the hooks of the project always run on the commit, so the work can't go on without this")
}
