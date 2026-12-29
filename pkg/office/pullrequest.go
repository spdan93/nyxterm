// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A pull request is only opened when the user asks for it, with their own Git and gh. From then on the office follows
// its checks, and the team can fix what fails there.

const (
	pushTimeout     = 10 * time.Minute
	ghTimeout       = time.Minute
	prCheckInterval = time.Minute
	// a pull request that nobody touches is looked at less often
	prSlowInterval = 10 * time.Minute
	maxPrWatch     = 14 * 24 * time.Hour
	maxAutoFixes   = 2
	maxPrTitle     = 72
)

var githubRemoteRe = regexp.MustCompile(`^(?:https?://(?:[^@/]+@)?|ssh://(?:[^@/]+@)?|(?:[^@/]+@)?)([\w.-]*github[\w.-]*)[:/]+([\w.-]+/[\w.-]+?)(?:\.git)?/?$`)
var jobUrlRe = regexp.MustCompile(`/actions/runs/\d+/job/(\d+)`)

// runTool runs one of the user's programs as in their own terminal, where it finds their login.
func runTool(ctx context.Context, dir string, timeout time.Duration, args ...string) (string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, timeout)
	defer cancelFn()
	cmd, err := makeProgramCmd(ctx, args)
	if err != nil {
		return "", err
	}
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GH_PROMPT_DISABLED=1", "GH_NO_UPDATE_NOTIFIER=1", "NO_COLOR=1", "TERM=dumb", "LC_ALL=C")
	cmd.WaitDelay = killWaitDelay
	setupProcessGroup(cmd)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		text := strings.TrimSpace(shellNoiseRe.ReplaceAllString(ansiRe.ReplaceAllString(stderr.String(), ""), ""))
		if text == "" {
			text = strings.TrimSpace(stdout.String())
		}
		return stdout.String(), fmt.Errorf("%s: %w: %s", args[0], err, tailText(text, 1500))
	}
	return stdout.String(), nil
}

func hasGh(ctx context.Context) bool {
	ctx, cancelFn := context.WithTimeout(ctx, 10*time.Second)
	defer cancelFn()
	return hasProgram(ctx, "gh")
}

func getRemote(ctx context.Context, run *wshrpc.OfficeRun) (name string, address string) {
	names := []string{"origin"}
	if run.BaseBranch != "" {
		if own, err := gitLine(ctx, run.Dir, "config", "branch."+run.BaseBranch+".remote"); err == nil && own != "." {
			names = append([]string{own}, names...)
		}
	}
	if all, err := gitLine(ctx, run.Dir, "remote"); err == nil {
		names = append(names, strings.Fields(all)...)
	}
	for _, name := range names {
		if address, err := gitLine(ctx, run.Dir, "remote", "get-url", "--push", name); err == nil && address != "" {
			return name, address
		}
	}
	return "", ""
}

// getRemoteBase returns the branch that the pull request goes to, empty for the main one of the repository.
func getRemoteBase(ctx context.Context, run *wshrpc.OfficeRun, remote string) string {
	if run.BaseBranch == "" {
		return ""
	}
	out, err := runTool(ctx, run.Dir, ghTimeout, "git", "ls-remote", "--heads", remote, "refs/heads/"+run.BaseBranch)
	if err != nil || strings.TrimSpace(out) == "" {
		return ""
	}
	return run.BaseBranch
}

func fetchBase(ctx context.Context, run *wshrpc.OfficeRun) (string, error) {
	branch := run.Pr.Base
	if branch == "" {
		branch = "HEAD"
	}
	if _, err := runTool(ctx, run.Dir, pushTimeout, "git", "fetch", "--no-tags", run.Pr.Remote, branch); err != nil {
		return "", err
	}
	return gitLine(ctx, run.Dir, "rev-parse", "FETCH_HEAD")
}

// The functions below get the repository that a pull request is about, which is empty when the project is one itself.

func viewPlace(run *wshrpc.OfficeRun, place string) *wshrpc.OfficeRun {
	if repo := getRepo(run, place); repo != nil {
		return viewRepo(run, repo)
	}
	return run
}

func getPr(run *wshrpc.OfficeRun, place string) *wshrpc.OfficePr {
	return viewPlace(run, place).Pr
}

func setPr(run *wshrpc.OfficeRun, place string, pr *wshrpc.OfficePr) {
	if repo := getRepo(run, place); repo != nil {
		repo.Pr = pr
		return
	}
	run.Pr = pr
}

func listPlaces(run *wshrpc.OfficeRun) []string {
	if !isGroup(run) {
		return []string{""}
	}
	return repoNames(run)
}

func listPrs(run *wshrpc.OfficeRun) []*wshrpc.OfficePr {
	var rtn []*wshrpc.OfficePr
	for _, place := range listPlaces(run) {
		if pr := getPr(run, place); pr != nil {
			rtn = append(rtn, pr)
		}
	}
	return rtn
}

func listOpenPrs(run *wshrpc.OfficeRun) []string {
	return slices.DeleteFunc(listPlaces(run), func(place string) bool { return !hasOpenPr(getPr(run, place)) })
}

func addPrLog(run *wshrpc.OfficeRun, place string, from string, kind string, text string) {
	addLog(run, from, kind, text)
	run.Log[len(run.Log)-1].Repo = place
}

func (rs *runState) startPr(run *wshrpc.OfficeRun, place string) (effect, error) {
	if isGroup(run) && getRepo(run, place) == nil {
		return nil, fmt.Errorf("this goal has no such repository")
	}
	view := viewPlace(run, place)
	if run.Stage != wshrpc.OfficeStage_Done || view.Commit == "" {
		return nil, fmt.Errorf("approve the delivery first")
	}
	if isBusyOutside(run) {
		return nil, fmt.Errorf("the office is still busy with the delivery")
	}
	if view.BaseHead == "" {
		return nil, fmt.Errorf("this project has no commit yet. Bring the work into your folder and make the first commit")
	}
	pr := view.Pr
	if pr == nil {
		pr = &wshrpc.OfficePr{}
	}
	pr.State, pr.Error = wshrpc.OfficePr_Busy, ""
	setPr(run, place, pr)
	addPrLog(run, place, fromUser, "", "Open a pull request.")
	return func(epoch int) { rs.openPr(place) }, nil
}

func (rs *runState) failPr(place string, err error) {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		pr := getPr(run, place)
		pr.State, pr.Error = wshrpc.OfficePr_Failed, err.Error()
		addPrLog(run, place, fromOffice, logBad, fmt.Sprintf("Couldn't open the pull request: %v", err))
		return nil, nil
	})
}

func (rs *runState) openPr(place string) {
	ctx := context.Background()
	leave := rs.leaveOwnChanges
	if place != "" {
		leave = func(ctx context.Context) error { return rs.leaveRepoChanges(ctx, place) }
	}
	if err := leave(ctx); err != nil {
		rs.failPr(place, err)
		return
	}
	run := viewPlace(rs.snapshot(), place)
	remote, address := getRemote(ctx, run)
	if remote == "" {
		rs.failPr(place, errors.New("this project has no remote repository, such as GitHub"))
		return
	}
	pushOutput, err := pushBranch(ctx, run, remote)
	if err != nil {
		rs.failPr(place, err)
		return
	}
	pr := &wshrpc.OfficePr{State: wshrpc.OfficePr_Open, Remote: remote, Base: getRemoteBase(ctx, run, remote), Pushed: run.Commit, Ts: time.Now().UnixMilli()}
	match := githubRemoteRe.FindStringSubmatch(address)
	if match != nil && hasGh(ctx) {
		pr.Url, err = createPr(ctx, run, pr.Base, place == "" || isIssueOf(run.Issue, address))
	} else {
		err = errors.New("the program gh isn't installed")
	}
	if pr.Url == "" {
		// the branch is there, so the user only has to press a button on the site
		pr.State = wshrpc.OfficePr_Link
		pr.Url = makePrLink(match, pr.Base, run.Branch, pushOutput)
		if match != nil {
			pr.Error = err.Error()
		}
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		setPr(run, place, pr)
		if pr.State == wshrpc.OfficePr_Open {
			addPrLog(run, place, fromOffice, logGood, fmt.Sprintf("The pull request is open: %s", pr.Url))
		} else {
			addPrLog(run, place, fromOffice, "", fmt.Sprintf("The branch %s is on the server. Open the pull request there.", run.Branch))
		}
		return nil, nil
	})
}

func pushBranch(ctx context.Context, run *wshrpc.OfficeRun, remote string) (string, error) {
	ref := "refs/heads/" + run.Branch
	ctx, cancelFn := context.WithTimeout(ctx, pushTimeout)
	defer cancelFn()
	// the address for an own pull request comes in the messages, which some servers send
	cmd, err := makeProgramCmd(ctx, []string{"git", "push", remote, ref + ":" + ref})
	if err != nil {
		return "", err
	}
	cmd.Dir = run.Dir
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "LC_ALL=C")
	cmd.WaitDelay = killWaitDelay
	setupProcessGroup(cmd)
	out, err := cmd.CombinedOutput()
	text := strings.TrimSpace(shellNoiseRe.ReplaceAllString(string(out), ""))
	if err != nil {
		return "", fmt.Errorf("git push: %w: %s", err, tailText(text, 1500))
	}
	return text, nil
}

func createPr(ctx context.Context, run *wshrpc.OfficeRun, base string, isFromHere bool) (string, error) {
	dir, err := os.MkdirTemp("", "nyxterm-office-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	bodyFile := filepath.Join(dir, "body.md")
	if err := os.WriteFile(bodyFile, []byte(makePrBody(run, isFromHere)), 0600); err != nil {
		return "", err
	}
	args := []string{"gh", "pr", "create", "--head", run.Branch, "--title", firstLine(run.Goal, maxPrTitle), "--body-file", bodyFile}
	if base != "" {
		args = append(args, "--base", base)
	}
	out, err := runTool(ctx, run.Dir, ghTimeout, args...)
	if err != nil {
		// it is there already, from an earlier try that was cut short
		if seen, viewErr := runTool(ctx, run.Dir, ghTimeout, "gh", "pr", "view", run.Branch, "--json", "url", "--jq", ".url"); viewErr == nil {
			out, err = seen, nil
		}
	}
	return lastUrl(out), err
}

func lastUrl(text string) string {
	words := strings.Fields(text)
	for _, word := range slices.Backward(words) {
		if strings.HasPrefix(word, "https://") || strings.HasPrefix(word, "http://") {
			return word
		}
	}
	return ""
}

func makePrLink(match []string, base string, branch string, pushOutput string) string {
	if match == nil {
		return lastUrl(pushOutput)
	}
	spec := url.PathEscape(branch)
	if base != "" {
		spec = url.PathEscape(base) + "..." + spec
	}
	return fmt.Sprintf("https://%s/%s/compare/%s?expand=1", match[1], match[2], spec)
}

// isIssueOf tells the repository of the issue from the other ones of the folder, where the same number is something else.
func isIssueOf(issue *wshrpc.OfficeIssue, address string) bool {
	match := githubRemoteRe.FindStringSubmatch(address)
	return issue != nil && match != nil && strings.Contains(strings.ToLower(issue.Url), strings.ToLower("/"+match[1]+"/"+match[2]+"/issues/"))
}

func makePrBody(run *wshrpc.OfficeRun, isFromHere bool) string {
	closes := ""
	if run.Issue != nil && isFromHere {
		closes = fmt.Sprintf("\n\nCloses #%d", run.Issue.Number)
	} else if run.Issue != nil {
		closes = "\n\n" + run.Issue.Url
	}
	if run.Report == nil {
		return run.WorkSummary + closes
	}
	text := run.Report.Summary + "\n\n" + bulletList(run.Report.Done)
	for _, items := range [][]string{run.Report.Decisions, run.Report.Try, run.Report.Open} {
		if len(items) > 0 {
			text += "\n\n---\n\n" + bulletList(items)
		}
	}
	return text + closes + "\n"
}

func takeOwnOut(ctx context.Context, run *wshrpc.OfficeRun) (string, error) {
	tree, conflicts, err := mergeTrees(ctx, run.Dir, run.BaseCommit, run.BaseHead, run.Commit)
	if err != nil {
		return "", err
	}
	if len(conflicts) > 0 {
		return "", fmt.Errorf("the work builds on changes of yours that have no commit yet, in %s. Commit them, put the work on top of them and try again", shortList(conflicts))
	}
	return tree, nil
}

// leaveOwnChanges takes the user's changes without a commit out of the branch, which the team started from but which
// nobody asked to publish.
func (rs *runState) leaveOwnChanges(ctx context.Context) error {
	run := rs.snapshot()
	if run.BaseCommit == run.BaseHead || (run.Pr != nil && run.Pr.Remote != "") {
		return nil
	}
	tree, err := takeOwnOut(ctx, run)
	if err != nil {
		return err
	}
	commit, err := commitTree(ctx, run.Dir, tree, getCommitText(run), run.BaseHead)
	if err != nil {
		return err
	}
	if _, err := runGit(ctx, run.Worktree, "reset", "-q", "--soft", commit); err != nil {
		return err
	}
	if _, err := runGit(ctx, run.Worktree, "read-tree", "--reset", "-u", tree); err != nil {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.BaseCommit, run.Commit, run.TestedTree = run.BaseHead, commit, tree
		return nil, nil
	})
}

// updatePr sends a new delivery to the pull request that is already open.
func (rs *runState) updatePr(ctx context.Context, place string) {
	run := viewPlace(rs.snapshot(), place)
	if _, err := pushBranch(ctx, run, run.Pr.Remote); err != nil {
		rs.failPr(place, err)
		return
	}
	rs.update(-1, func(current *wshrpc.OfficeRun) (effect, error) {
		pr := getPr(current, place)
		pr.Pushed, pr.Ts, pr.Checks, pr.Failed, pr.Error = run.Commit, time.Now().UnixMilli(), "", nil, ""
		pr.State = wshrpc.OfficePr_Open
		if pr.Number == 0 && !strings.Contains(pr.Url, "/pull/") {
			pr.State = wshrpc.OfficePr_Link
		}
		addPrLog(current, place, fromOffice, logGood, "The pull request has the new version.")
		return nil, nil
	})
}

type prCheck struct {
	Name       string `json:"name"`
	Context    string `json:"context"`
	Status     string `json:"status"`
	Conclusion string `json:"conclusion"`
	State      string `json:"state"`
	DetailsUrl string `json:"detailsUrl"`
	TargetUrl  string `json:"targetUrl"`
}

type prView struct {
	Number     int        `json:"number"`
	State      string     `json:"state"`
	Mergeable  string     `json:"mergeable"`
	HeadRefOid string     `json:"headRefOid"`
	Rollup     []*prCheck `json:"statusCheckRollup"`
}

func viewPr(ctx context.Context, run *wshrpc.OfficeRun) (*prView, error) {
	out, err := runTool(ctx, run.Dir, ghTimeout, "gh", "pr", "view", run.Pr.Url, "--json", "number,state,mergeable,headRefOid,statusCheckRollup")
	if err != nil {
		return nil, err
	}
	var rtn prView
	// a login shell can print something of its own first
	start := strings.Index(out, "{")
	if start < 0 {
		return nil, errors.New("gh: no answer")
	}
	return &rtn, json.Unmarshal([]byte(out[start:]), &rtn)
}

func (pc *prCheck) result() string {
	switch strings.ToUpper(pc.Conclusion + pc.State) {
	case "SUCCESS", "NEUTRAL", "SKIPPED":
		return wshrpc.OfficeChecks_Passed
	case "FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED", "CANCELLED":
		return wshrpc.OfficeChecks_Failed
	}
	return wshrpc.OfficeChecks_Pending
}

func sumChecks(checks []*prCheck) (string, []*wshrpc.OfficePrCheck) {
	if len(checks) == 0 {
		return "", nil
	}
	state := wshrpc.OfficeChecks_Passed
	var failed []*wshrpc.OfficePrCheck
	for _, check := range checks {
		switch check.result() {
		case wshrpc.OfficeChecks_Failed:
			failed = append(failed, &wshrpc.OfficePrCheck{Name: check.Name + check.Context, Url: check.DetailsUrl + check.TargetUrl})
		case wshrpc.OfficeChecks_Pending:
			state = wshrpc.OfficeChecks_Pending
		}
	}
	// the team gets every failure at once
	if state == wshrpc.OfficeChecks_Passed && len(failed) > 0 {
		state = wshrpc.OfficeChecks_Failed
	}
	return state, failed
}

func watchPrs() {
	defer func() {
		panichandler.PanicHandler("office:watchPrs", recover())
	}()
	checked := make(map[string]time.Time)
	for {
		time.Sleep(prCheckInterval)
		for _, rs := range mgr.allRuns() {
			run := rs.snapshot()
			for _, place := range listOpenPrs(run) {
				pr, key := getPr(run, place), run.RunId+":"+place
				if pr.State != wshrpc.OfficePr_Open || time.Since(time.UnixMilli(pr.Ts)) > maxPrWatch {
					continue
				}
				isQuiet := pr.Checks != wshrpc.OfficeChecks_Pending && time.Since(time.UnixMilli(pr.Ts)) > prSlowInterval
				if isQuiet && time.Since(checked[key]) < prSlowInterval {
					continue
				}
				checked[key] = time.Now()
				rs.checkPr(context.Background(), place)
			}
		}
	}
}

func (rs *runState) checkPr(ctx context.Context, place string) {
	before := viewPlace(rs.snapshot(), place)
	view, err := viewPr(ctx, before)
	if err != nil || view.HeadRefOid != before.Pr.Pushed {
		return
	}
	state, failed := sumChecks(view.Rollup)
	conflicts := view.Mergeable == "CONFLICTING"
	pr := before.Pr
	if view.State == "OPEN" && state == pr.Checks && conflicts == pr.Conflicts && pr.Number == view.Number {
		return
	}
	isFixing := false
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		pr := getPr(run, place)
		if pr == nil || pr.Pushed != view.HeadRefOid || pr.State != wshrpc.OfficePr_Open {
			return nil, nil
		}
		pr.Number = view.Number
		switch view.State {
		case "MERGED":
			pr.State = wshrpc.OfficePr_Merged
			if repo := getRepo(run, place); repo != nil {
				repo.Merged = true
			}
			run.Merged = !slices.ContainsFunc(run.Repos, func(repo *wshrpc.OfficeRepo) bool { return repo.Commit != "" && !repo.Merged })
			addPrLog(run, place, fromOffice, logGood, "The pull request was merged.")
			return nil, nil
		case "CLOSED":
			pr.State = wshrpc.OfficePr_Closed
			addPrLog(run, place, fromOffice, "", "The pull request was closed without merging.")
			return nil, nil
		}
		if conflicts && !pr.Conflicts {
			addPrLog(run, place, fromOffice, logBad, "The pull request has conflicts with its target branch.")
		}
		pr.Conflicts = conflicts
		if state == pr.Checks {
			return nil, nil
		}
		pr.Checks, pr.Failed = state, failed
		if state == wshrpc.OfficeChecks_Passed {
			addPrLog(run, place, fromOffice, logGood, "The checks of the pull request passed.")
		}
		if state != wshrpc.OfficeChecks_Failed {
			return nil, nil
		}
		addPrLog(run, place, fromOffice, logBad, fmt.Sprintf("Checks of the pull request failed: %s.", shortList(checkNames(failed))))
		if isFixing = run.AutoPlan && pr.AutoFixes < maxAutoFixes && run.Stage == wshrpc.OfficeStage_Done && officeExists(run.BlockId); isFixing {
			pr.AutoFixes++
		}
		return nil, nil
	})
	if isFixing {
		Act(wshrpc.CommandOfficeActionData{RunId: before.RunId, Action: wshrpc.OfficeAction_FixChecks, Repo: place})
	}
}

func checkNames(checks []*wshrpc.OfficePrCheck) []string {
	var rtn []string
	for _, check := range checks {
		rtn = append(rtn, check.Name)
	}
	return rtn
}

func (rs *runState) startFixingChecks(run *wshrpc.OfficeRun, place string) (effect, error) {
	pr := getPr(run, place)
	if run.Stage != wshrpc.OfficeStage_Done || pr == nil || len(pr.Failed) == 0 {
		return nil, fmt.Errorf("this isn't possible right now")
	}
	addPrLog(run, place, fromUser, "", "Fix the checks that failed.")
	run.Attempt = 1
	addRework(run, wshrpc.OfficeRework_Server, strings.Join(checkNames(pr.Failed), ", "))
	run.Feedback = "The automatic checks of the pull request failed on the server: " + strings.Join(checkNames(pr.Failed), ", ")
	rs.setStage(run, wshrpc.OfficeStage_Building)
	return func(epoch int) { rs.fixChecks(epoch, place) }, nil
}

func (rs *runState) fixChecks(epoch int, place string) {
	run := viewPlace(rs.snapshot(), place)
	ctx := rs.getStageCtx()
	var parts []string
	for _, check := range run.Pr.Failed {
		text := fmt.Sprintf("%s (%s)", check.Name, check.Url)
		if match := jobUrlRe.FindStringSubmatch(check.Url); match != nil {
			if out, err := runTool(ctx, run.Dir, ghTimeout, "gh", "run", "view", "--job", match[1], "--log-failed"); err == nil {
				text += "\nEnd of its output:\n" + tailText(ansiRe.ReplaceAllString(out, ""), maxOutputTail)
			}
		}
		parts = append(parts, hideValues(text, envSecrets(run.Dir)))
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Commit = ""
		where := ""
		if place != "" {
			where = " of the repository " + place
		}
		return rs.enterBuilding(run, "The work is in a pull request"+where+", and these automatic checks failed on the server:\n\n"+strings.Join(parts, "\n\n")+
			"\n\nFind the cause and fix it. If it has nothing to do with the work, such as a server that was down, change nothing and say so in submit_work."), nil
	})
}
