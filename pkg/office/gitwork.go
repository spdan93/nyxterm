// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"crypto/sha1"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/process"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	gitTimeout       = 60 * time.Second
	commitTimeout    = 5 * time.Minute
	maxOutputTail    = 8 * 1024
	maxDiffBytes     = 400 * 1024
	killWaitDelay    = 5 * time.Second
	worktreeRootName = ".nyxterm-office"
)

var ansiRe = regexp.MustCompile(`\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)`)
var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

func runGit(ctx context.Context, dir string, args ...string) (string, error) {
	out, err := runGitWith(ctx, dir, nil, "", args...)
	if err != nil {
		return "", err
	}
	return out, nil
}

func gitLine(ctx context.Context, dir string, args ...string) (string, error) {
	out, err := runGit(ctx, dir, args...)
	return strings.TrimSpace(out), err
}

func tailText(text string, maxLen int) string {
	if len(text) <= maxLen {
		return text
	}
	text = text[len(text)-maxLen:]
	if idx := strings.IndexByte(text, '\n'); idx >= 0 && idx < len(text)-1 {
		text = text[idx+1:]
	}
	return "[...]\n" + strings.ToValidUTF8(text, "")
}

type tailBuffer struct {
	lock sync.Mutex
	data []byte
}

func (tb *tailBuffer) Write(p []byte) (int, error) {
	tb.lock.Lock()
	defer tb.lock.Unlock()
	tb.data = append(tb.data, p...)
	if len(tb.data) > 8*maxOutputTail {
		tb.data = append([]byte(nil), tb.data[len(tb.data)-2*maxOutputTail:]...)
	}
	return len(p), nil
}

func (tb *tailBuffer) text() string {
	tb.lock.Lock()
	defer tb.lock.Unlock()
	text := ansiRe.ReplaceAllString(strings.ToValidUTF8(string(tb.data), ""), "")
	return tailText(strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n")), maxOutputTail)
}

// runOwned notes the command while it runs, so that nothing of it survives a crash of the app.
func runOwned(cmd *exec.Cmd) error {
	if err := cmd.Start(); err != nil {
		return err
	}
	owner := fmt.Sprintf("command %d", cmd.Process.Pid)
	if startTs, err := (&process.Process{Pid: int32(cmd.Process.Pid)}).CreateTime(); err == nil {
		procBook.setOwned(owner, map[int32]int64{int32(cmd.Process.Pid): startTs})
		defer procBook.setOwned(owner, nil)
	}
	return cmd.Wait()
}

// An interactive shell without a terminal says this before anything else, which looks like the reason of a failure.
var shellNoiseRe = regexp.MustCompile(`(?m)^bash: (cannot set terminal process group .*|no job control in this shell)\r?\n`)

func runUserCommand(ctx context.Context, dir string, cmdStr string, timeout time.Duration) *wshrpc.OfficeTestResult {
	return runUserCommandTo(ctx, dir, cmdStr, timeout, &tailBuffer{})
}

// runUserCommandTo lets others read the output while the command runs.
func runUserCommandTo(ctx context.Context, dir string, cmdStr string, timeout time.Duration, output *tailBuffer) *wshrpc.OfficeTestResult {
	ctx, cancelFn := context.WithTimeout(ctx, timeout)
	defer cancelFn()
	cmd := makeShellCmd(ctx, cmdStr)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "CI=1", "TERM=dumb")
	cmd.Stdout = output
	cmd.Stderr = output
	cmd.WaitDelay = killWaitDelay
	setupProcessGroup(cmd)
	startTs := time.Now()
	err := runOwned(cmd)
	rtn := &wshrpc.OfficeTestResult{Passed: err == nil, DurationMs: time.Since(startTs).Milliseconds(), Output: output.text()}
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		rtn.Output += fmt.Sprintf("\n[stopped after %s]", timeout)
	} else if err != nil {
		rtn.Output += fmt.Sprintf("\n[%v]", err)
	}
	rtn.Output = strings.TrimSpace(shellNoiseRe.ReplaceAllString(rtn.Output, ""))
	return rtn
}

func makeSlug(goal string) string {
	slug := strings.Trim(slugRe.ReplaceAllString(foldAccents(strings.ToLower(goal)), "-"), "-")
	if len(slug) > 40 {
		slug = strings.Trim(slug[:40], "-")
	}
	if slug == "" {
		return "task"
	}
	return slug
}

func foldAccents(text string) string {
	return strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "ä", "a", "é", "e", "ê", "e", "è", "e", "í", "i", "ó", "o",
		"ô", "o", "õ", "o", "ö", "o", "ú", "u", "ü", "u", "ç", "c", "ñ", "n").Replace(text)
}

// The path is stable per project because agents ask the user to trust each new folder they are opened in. It is
// outside the data dir, which has a space in it on macOS and breaks many build tools.
func worktreePath(repoRoot string) string {
	sum := sha1.Sum([]byte(repoRoot))
	return filepath.Join(wavebase.GetHomeDir(), worktreeRootName, fmt.Sprintf("%s-%x", filepath.Base(repoRoot), sum[:4]))
}

// fillCopy brings what Git doesn't put into a new copy, and returns the submodules that stay empty.
func fillCopy(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	// Git has no empty folders, and the user can start in one
	if err := os.MkdirAll(workDir(run), 0755); err != nil {
		return nil, err
	}
	if err := placeLarge(run); err != nil {
		return nil, err
	}
	if err := placeGuides(ctx, run); err != nil {
		// the work can go on without them
		log.Printf("[office] error bringing the instructions and skills of the project: %v\n", err)
	}
	return fillSubmodules(ctx, run), nil
}

func getWorktreeBranch(ctx context.Context, run *wshrpc.OfficeRun) (string, error) {
	return gitLine(ctx, run.Worktree, "rev-parse", "--abbrev-ref", "HEAD")
}

// prepareWorktree puts the project's office worktree on the run's branch, and says if it was on another one. It
// never discards anything: a worktree that still has uncommitted changes is an error the user has to look at.
func prepareWorktree(ctx context.Context, run *wshrpc.OfficeRun) (bool, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	branchArgs := []string{"-b", run.Branch, run.BaseCommit}
	if _, err := gitLine(ctx, run.Dir, "rev-parse", "--verify", "--quiet", "refs/heads/"+run.Branch); err == nil {
		branchArgs = []string{run.Branch}
	}
	if curBranch, err := getWorktreeBranch(ctx, run); err == nil {
		if curBranch == run.Branch {
			return false, nil
		}
		isDirty, err := hasUnsavedWork(ctx, run, curBranch)
		if err != nil {
			return false, err
		}
		if isDirty {
			return false, fmt.Errorf("the office folder %s has uncommitted changes from an earlier run on branch %s; commit or discard them there first", run.Worktree, curBranch)
		}
		_, err = runGit(ctx, run.Worktree, append([]string{"checkout"}, branchArgs...)...)
		return true, err
	}
	if err := os.MkdirAll(filepath.Dir(run.Worktree), 0700); err != nil {
		return false, err
	}
	runGit(ctx, run.Dir, "worktree", "prune")
	addArgs := []string{"worktree", "add"}
	if len(branchArgs) == 1 {
		addArgs = append(addArgs, run.Worktree, run.Branch)
	} else {
		addArgs = append(addArgs, "-b", run.Branch, run.Worktree, run.BaseCommit)
	}
	_, err := runGit(ctx, run.Dir, addArgs...)
	return true, err
}

// hasUnsavedWork looks for changes that switching to another branch could lose. What commands created for the goal of
// that branch isn't work.
func hasUnsavedWork(ctx context.Context, run *wshrpc.OfficeRun, curBranch string) (bool, error) {
	changed, err := gitLine(ctx, run.Worktree, "status", "--porcelain", "--untracked-files=no", "--ignore-submodules=dirty")
	if err != nil || changed != "" {
		return changed != "", err
	}
	owner := &wshrpc.OfficeRun{Worktree: run.Worktree, Generated: allPatterns()}
	for _, rs := range mgr.allRuns() {
		if other := rs.snapshot(); strings.HasPrefix(curBranch, other.Branch) && other.Dir == run.Dir {
			owner.Generated = append(owner.Generated, other.Generated...)
		}
	}
	names, err := listNewFiles(ctx, owner)
	return len(names) > 0, err
}

// claimWorktree gives the project's folder to this run. Unfinished files of another goal are first saved as a
// commit on that goal's own branch, and this run's own saved files are taken out of theirs.
func (rs *runState) claimWorktree(ctx context.Context) (bool, error) {
	run := rs.snapshot()
	if curBranch, err := getWorktreeBranch(ctx, run); err == nil && curBranch != run.Branch {
		for _, other := range mgr.allRuns() {
			snap := other.snapshot()
			if snap.Worktree != run.Worktree || snap.Branch != curBranch {
				continue
			}
			var err error
			if isFinishedStage(snap.Stage) {
				err = takeDotsAway(snap, false)
			} else {
				err = other.putFilesAway(ctx)
			}
			if err != nil {
				return false, err
			}
		}
	}
	swapped, err := prepareWorktree(ctx, run)
	if err != nil {
		return swapped, err
	}
	if swapped {
		if _, err := fillCopy(ctx, run); err != nil {
			return swapped, err
		}
		if err := placeDots(run); err != nil {
			return swapped, err
		}
	}
	if run.WipCommit == "" {
		return swapped, nil
	}
	if head, err := gitLine(ctx, run.Worktree, "rev-parse", "HEAD"); err != nil {
		return swapped, err
	} else if head == run.WipCommit {
		if _, err := runGit(ctx, run.Worktree, "reset", "--soft", "HEAD~1"); err != nil {
			return swapped, err
		}
	}
	return swapped, rs.setWipCommit("")
}

func (rs *runState) setWipCommit(commit string) error {
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.WipCommit = commit
		return nil, nil
	})
}

func (rs *runState) putFilesAway(ctx context.Context) error {
	rs.closing.Wait()
	run := rs.snapshot()
	head, err := gitLine(ctx, run.Worktree, "rev-parse", "HEAD")
	if err != nil {
		return err
	}
	large, err := readLarge(ctx, run)
	if err != nil {
		return err
	}
	err = rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Large = large
		return nil, nil
	})
	if err != nil {
		return err
	}
	run.Large = large
	commit, err := commitWork(ctx, run, "WIP (paused): "+firstLine(run.Goal, 50), true)
	takeLargeAway(run)
	err = errors.Join(err, takeDotsAway(run, true))
	if err != nil || commit == head {
		return err
	}
	return rs.setWipCommit(commit)
}

// commitUnfinished saves the files of a cancelled run. When another goal took the folder, they already are on the
// run's branch.
func commitUnfinished(ctx context.Context, run *wshrpc.OfficeRun) (string, error) {
	if curBranch, err := getWorktreeBranch(ctx, run); err == nil && curBranch != run.Branch {
		return gitLine(ctx, run.Dir, "rev-parse", "refs/heads/"+run.Branch)
	}
	return commitWork(ctx, run, "WIP (cancelled): "+firstLine(run.Goal, 50), true)
}

// snapshotTree stages everything and returns the resulting tree id, which identifies the exact content that was
// tested and reviewed.
func snapshotTree(ctx context.Context, run *wshrpc.OfficeRun) (string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	if err := stageWork(ctx, run); err != nil {
		return "", err
	}
	return gitLine(ctx, run.Worktree, "write-tree")
}

func diffStat(ctx context.Context, run *wshrpc.OfficeRun, tree string) (string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	return gitLine(ctx, run.Worktree, "diff", "--stat=100", run.BaseCommit, tree)
}

func fullDiff(ctx context.Context, run *wshrpc.OfficeRun) (string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	target := run.Commit
	if target == "" {
		target = run.TestedTree
	}
	if target == "" {
		return "", nil
	}
	out, err := runGit(ctx, run.Worktree, "diff", "--no-color", "--no-ext-diff", run.BaseCommit, target)
	if err != nil {
		return "", err
	}
	if len(out) > maxDiffBytes {
		out = strings.ToValidUTF8(out[:maxDiffBytes], "") + "\n[diff truncated]"
	}
	return out, nil
}

func commitWork(ctx context.Context, run *wshrpc.OfficeRun, message string, skipHooks bool) (string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	if err := stageWork(ctx, run); err != nil {
		return "", err
	}
	staged, err := gitLine(ctx, run.Worktree, "diff", "--cached", "--name-only", "--no-ext-diff")
	if err != nil {
		return "", err
	}
	if run.MergeParent != "" && !skipHooks {
		tree, err := gitLine(ctx, run.Worktree, "write-tree")
		if err != nil {
			return "", err
		}
		head, err := gitLine(ctx, run.Worktree, "rev-parse", "HEAD")
		if err != nil {
			return "", err
		}
		commit, err := commitTree(ctx, run.Worktree, tree, message, head, run.MergeParent)
		if err != nil {
			return "", err
		}
		_, err = runGit(ctx, run.Worktree, "reset", "-q", "--soft", commit)
		return commit, err
	}
	if staged != "" {
		args := []string{"commit", "-q", "-m", message}
		if skipHooks {
			args = append(args, "--no-verify")
		}
		if _, err := runGitWith(ctx, run.Worktree, gitIdentity(ctx, run.Worktree), "", args...); err != nil {
			return "", err
		}
	}
	return gitLine(ctx, run.Worktree, "rev-parse", "HEAD")
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func guessCommands(dir string) (testCmd string, setupCmd string) {
	if data, err := os.ReadFile(filepath.Join(dir, "package.json")); err == nil {
		var pkg struct {
			Scripts map[string]string `json:"scripts"`
		}
		json.Unmarshal(data, &pkg)
		runner := "npm"
		setupCmd = "npm install --no-package-lock"
		if fileExists(filepath.Join(dir, "package-lock.json")) {
			setupCmd = "npm ci"
		}
		if fileExists(filepath.Join(dir, "pnpm-lock.yaml")) {
			runner, setupCmd = "pnpm", "pnpm install --frozen-lockfile"
		} else if fileExists(filepath.Join(dir, "yarn.lock")) {
			runner, setupCmd = "yarn", "yarn install"
		}
		script := pkg.Scripts["test"]
		if script != "" && !strings.Contains(script, "no test specified") {
			testCmd = runner + " test"
		}
		return testCmd, setupCmd
	}
	if fileExists(filepath.Join(dir, "go.mod")) {
		return "go test ./...", ""
	}
	if fileExists(filepath.Join(dir, "Cargo.toml")) {
		return "cargo test", ""
	}
	if fileExists(filepath.Join(dir, "pytest.ini")) || fileExists(filepath.Join(dir, "pyproject.toml")) {
		return "pytest", ""
	}
	return "", ""
}
