// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The tech lead isn't always alone: other developers and the frontend designer can take some of the plan's tasks. Each
// one works on a copy of the project, so that two agents never write to the same files. The office joins the copies
// before the tests, and only calls the tech lead when two of them changed the same lines.

const maxPartReasonLen = 500

// The project manager only pays off from this many people building at the same time, with the tech lead. With fewer,
// the main agent coordinates.
const minManagedFronts = 3

// The end of the folder and branch of each copy. It is always the same for each agent, because programs ask the user
// to trust every new folder.
var copySuffixes = map[string]string{
	wshrpc.OfficeRole_Developer: "-2",
	wshrpc.OfficeRole_ThirdDev:  "-3",
	wshrpc.OfficeRole_Designer:  "-4",
}

var (
	backendFileRe  = regexp.MustCompile(`(?i)\.(go|rs|py|rb|java|sql|tf|c|cc|cpp|h|hpp|sh)$|(^|/)(migrations?|\.github)/|(^|/)Dockerfile[^/]*$`)
	frontendPathRe = regexp.MustCompile(`(?i)(^|/)(ui|views?|templates?|components?|screens?|pages|frontend|client)/`)
)

type partArgs struct {
	Agent string `json:"agent"`
	Tasks []int  `json:"tasks"`
}

// getPart returns what an agent does, or did, next to the tech lead.
func getPart(run *wshrpc.OfficeRun, agentId string) *wshrpc.OfficePart {
	for _, part := range run.Parts {
		if part.AgentId == agentId && (part.State == wshrpc.OfficePart_Accepted || part.State == wshrpc.OfficePart_Merged) {
			return part
		}
	}
	return nil
}

func findPart(run *wshrpc.OfficeRun, state string) *wshrpc.OfficePart {
	for _, part := range run.Parts {
		if part.State == state {
			return part
		}
	}
	return nil
}

// hasOpenCopy says if an agent works on a copy that wasn't joined yet.
func hasOpenCopy(run *wshrpc.OfficeRun, agentId string) bool {
	part := getPart(run, agentId)
	return part != nil && part.State == wshrpc.OfficePart_Accepted
}

// canEdit is the only place that decides who may change files.
func canEdit(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) bool {
	return canMake(run, agent) || canWriteDocs(run, agent)
}

// canMake says who produces the work right now.
func canMake(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) bool {
	if hasOpenCopy(run, agent.Id) {
		return true
	}
	if !isTechLead(run, agent.Id) {
		return false
	}
	// someone who produces and also plans or gives opinions only gets the files when it is time to produce
	return (agent.Role == wshrpc.OfficeRole_Builder && !isShort(run)) || run.Stage == wshrpc.OfficeStage_Building || run.Stage == wshrpc.OfficeStage_Merging
}

func canTakePart(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) bool {
	if agent.Dismissed || agent.Asked || isTechLead(run, agent.Id) || isMain(run, agent.Id) {
		return false
	}
	if agent.Role == wshrpc.OfficeRole_Custom {
		return hasDuty(agent, wshrpc.OfficeDuty_Make)
	}
	return copySuffixes[agent.Role] != "" && (agent.Role != wshrpc.OfficeRole_ThirdDev || run.MaxActive >= 3)
}

// findSuffix gives each agent that isn't a default one the first free place after theirs.
func findSuffix(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	if suffix := copySuffixes[agent.Role]; suffix != "" {
		return suffix
	}
	for place := len(copySuffixes) + 2; ; place++ {
		suffix := fmt.Sprintf("-%d", place)
		if !slices.ContainsFunc(run.Parts, func(part *wshrpc.OfficePart) bool { return part.Worktree == run.Worktree+suffix }) {
			return suffix
		}
	}
}

// partWorkers are the ones who could take tasks, also those who weren't called yet.
func partWorkers(run *wshrpc.OfficeRun) []*wshrpc.OfficeAgent {
	return slices.DeleteFunc(slices.Concat(run.Team, run.Bench), func(agent *wshrpc.OfficeAgent) bool {
		return !canTakePart(run, agent)
	})
}

func canSplit(run *wshrpc.OfficeRun) bool {
	return !isShort(run) && run.MaxActive >= 2 && len(partWorkers(run)) > 0 && findPart(run, wshrpc.OfficePart_Accepted) == nil &&
		findPart(run, wshrpc.OfficePart_Merged) == nil
}

func cleanTasks(numbers []int, count int) ([]int, error) {
	tasks := slices.Clone(numbers)
	slices.Sort(tasks)
	tasks = slices.Compact(tasks)
	if len(tasks) == 0 || tasks[0] < 1 || tasks[len(tasks)-1] > count {
		return nil, fmt.Errorf("each part takes numbers of the plan's tasks, from 1 to %d", count)
	}
	return tasks, nil
}

// askForParts records how the coordinator splits the work. The user sees it with the plan, and is only asked on its
// own about a third developer who wasn't there.
func askForParts(run *wshrpc.OfficeRun, agentId string, args toolArgs) error {
	if len(args.Parts) == 0 || !isCoordinator(run, agentId) || !canSplit(run) {
		return nil
	}
	reason := strings.TrimSpace(args.PartsReason)
	if reason == "" || len(reason) > maxPartReasonLen {
		return fmt.Errorf("partsreason is required with parts, with up to %d characters", maxPartReasonLen)
	}
	workers := partWorkers(run)
	owners := make(map[int]string)
	var parts []*wshrpc.OfficePart
	var roles, seen []string
	for _, item := range args.Parts {
		idx := slices.IndexFunc(workers, func(agent *wshrpc.OfficeAgent) bool { return agent.Id == item.Agent })
		if idx < 0 {
			return fmt.Errorf("%q can't take a part. %s does what isn't in parts", item.Agent, getTechLead(run).Name)
		}
		tasks, err := cleanTasks(item.Tasks, len(run.Plan.Tasks))
		if err != nil {
			return err
		}
		for _, task := range tasks {
			if owners[task] != "" {
				return fmt.Errorf("task %d is in two parts", task)
			}
			owners[task] = item.Agent
		}
		if slices.Contains(seen, item.Agent) {
			return fmt.Errorf("%q is there twice", item.Agent)
		}
		seen = append(seen, item.Agent)
		roles = append(roles, workers[idx].Role)
		parts = append(parts, &wshrpc.OfficePart{AgentId: item.Agent, AskedBy: agentId, Reason: reason, Tasks: tasks, State: wshrpc.OfficePart_Asked})
	}
	if len(owners) == len(run.Plan.Tasks) {
		return fmt.Errorf("leave at least one task for %s", getTechLead(run).Name)
	}
	second := slices.IndexFunc(workers, func(agent *wshrpc.OfficeAgent) bool { return agent.Role == wshrpc.OfficeRole_Developer })
	if second >= 0 && slices.Contains(roles, wshrpc.OfficeRole_ThirdDev) && !slices.Contains(roles, wshrpc.OfficeRole_Developer) {
		return fmt.Errorf("call %q before a third developer", workers[second].Id)
	}
	for _, part := range parts {
		// the user already saw this one with the plan
		if idx := slices.IndexFunc(run.Parts, func(old *wshrpc.OfficePart) bool { return old.AgentId == part.AgentId }); idx >= 0 {
			part.AskedBy = run.Parts[idx].AskedBy
		}
	}
	run.Parts = parts
	return nil
}

// findManager returns the project manager who can still be called for the plan.
func findManager(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	idx := slices.IndexFunc(run.Bench, func(agent *wshrpc.OfficeAgent) bool { return agent.Role == wshrpc.OfficeRole_Manager })
	if idx < 0 || run.MaxActive < minManagedFronts {
		return nil
	}
	return run.Bench[idx]
}

func askForManager(run *wshrpc.OfficeRun, wanted bool) error {
	manager := findManager(run)
	if !wanted || manager == nil {
		return nil
	}
	if len(run.Parts)+1 < minManagedFronts {
		return fmt.Errorf("callmanager is only for %d or more people building at the same time, with whoever leads the work. Coordinate it yourself", minManagedFronts)
	}
	run.Plan.Coordinator = manager.Id
	return nil
}

// acceptPart brings in whoever does the part. An agent that is still open from an earlier task has to start again,
// because it can't edit files and is in another folder.
func (rs *runState) acceptPart(run *wshrpc.OfficeRun, part *wshrpc.OfficePart) {
	rs.joinTeam(run, part.AgentId)
	agent := getAgent(run, part.AgentId)
	part.State = wshrpc.OfficePart_Accepted
	suffix := findSuffix(run, agent)
	part.Worktree = run.Worktree + suffix
	part.Branch = run.Branch + suffix
	if rs.agents[agent.Id].launched {
		runEffect(rs.stopAgent(run, agent.Id), rs.epoch)
	}
	forgetSession(agent)
	addLog(run, fromOffice, "", fmt.Sprintf("%s works on a separate copy of the project.", agent.Name))
}

func getHire(run *wshrpc.OfficeRun) *wshrpc.OfficePart {
	for _, part := range run.Parts {
		if part.State != wshrpc.OfficePart_Asked || isMain(run, part.AskedBy) {
			continue
		}
		if agent := findMember(run, part.AgentId); agent != nil && agent.Role == wshrpc.OfficeRole_ThirdDev {
			return part
		}
	}
	return nil
}

// enterWork starts the coding. The user already approved the parts that came with the plan.
func (rs *runState) enterWork(run *wshrpc.OfficeRun) effect {
	if getHire(run) != nil && !run.AutoChange {
		rs.setStage(run, wshrpc.OfficeStage_Hiring)
		return nil
	}
	for _, part := range run.Parts {
		if part.State == wshrpc.OfficePart_Asked {
			rs.acceptPart(run, part)
		}
	}
	return rs.enterBuilding(run, run.Feedback)
}

func (rs *runState) decideHire(run *wshrpc.OfficeRun, accepted bool, text string) effect {
	part := getHire(run)
	if accepted {
		addLog(run, fromUser, logGood, "Bring the third developer.")
		rs.acceptPart(run, part)
	} else {
		addLog(run, fromUser, "", "Go on without a third developer.")
		part.State = wshrpc.OfficePart_Declined
	}
	if text != "" {
		addLog(run, fromUser, "", text)
		run.Feedback = strings.TrimSpace(run.Feedback + "\n\nThe user said: " + text)
	}
	return rs.enterWork(run)
}

// partCopy is the run as the folder of a part sees it.
func partCopy(run *wshrpc.OfficeRun, part *wshrpc.OfficePart) *wshrpc.OfficeRun {
	rtn := *run
	rtn.Worktree = part.Worktree
	rtn.Branch = part.Branch
	return &rtn
}

func prepareCopy(ctx context.Context, run *wshrpc.OfficeRun, part *wshrpc.OfficePart) error {
	copyRun := partCopy(run, part)
	if branch, err := getWorktreeBranch(ctx, copyRun); err == nil && branch != copyRun.Branch && strings.HasPrefix(branch, "office/") {
		// another goal was stopped here, and its files belong on its own branch
		if _, err := commitWork(ctx, copyRun, "WIP (paused)", true); err != nil {
			return err
		}
	}
	created, err := prepareWorktree(ctx, copyRun)
	if err != nil {
		return fmt.Errorf("couldn't create another copy of the project: %w", err)
	}
	if created {
		if _, err := fillCopy(ctx, copyRun); err != nil {
			return fmt.Errorf("couldn't create another copy of the project: %w", err)
		}
	}
	if run.Local && created {
		if err := replaceDots(run.Worktree, copyRun.Worktree); err != nil {
			return err
		}
	}
	if !created || run.SetupCmd == "" {
		return nil
	}
	if result := runInProject(ctx, copyRun, run.SetupCmd, setupTimeout); !result.Passed {
		return fmt.Errorf("the setup command (%s) failed in another copy:\n%s", run.SetupCmd, tailText(result.Output, 2000))
	}
	return nil
}

// findBackendFiles returns what a frontend designer changed outside of the frontend, as far as the names tell.
func findBackendFiles(ctx context.Context, run *wshrpc.OfficeRun, part *wshrpc.OfficePart) []string {
	var rtn []string
	for _, args := range [][]string{{"diff", "--name-only", run.BaseCommit}, {"ls-files", "--others", "--exclude-standard", "--full-name", ":/"}} {
		out, err := gitLine(ctx, part.Worktree, args...)
		if err != nil {
			continue
		}
		for _, name := range strings.Split(out, "\n") {
			if !isGenerated(run, name) && backendFileRe.MatchString(name) && !frontendPathRe.MatchString(name) {
				rtn = append(rtn, name)
			}
		}
	}
	return rtn
}

// checkWork returns what is still wrong with the files of an agent.
func checkWork(run *wshrpc.OfficeRun, agentId string) error {
	part := getPart(run, agentId)
	if run.Stage == wshrpc.OfficeStage_Merging {
		if files := findConflictMarks(run, getConflict(run)); len(files) > 0 {
			return fmt.Errorf("there are still conflict marks in %s", strings.Join(files, ", "))
		}
	}
	if files := findMarks(run, run.Unsolved); len(files) > 0 && part == nil {
		return fmt.Errorf("there are still conflict marks in %s", strings.Join(files, ", "))
	}
	return nil
}

// readHandIn asks Git about the work of an agent, before the office waits for the answer with its lock.
func (rs *runState) readHandIn(agentId string, args *toolArgs) error {
	ctx, cancelFn := context.WithTimeout(context.Background(), gitTimeout)
	defer cancelFn()
	run := rs.snapshot()
	agent, part := getAgent(run, agentId), getPart(run, agentId)
	workspace := run.Worktree
	if part != nil {
		workspace = partCopy(run, part).Worktree
	}
	args.ignored = listIgnored(ctx, workspace, args.Keep)
	if part == nil || agent.Role != wshrpc.OfficeRole_Designer {
		return nil
	}
	if files := findBackendFiles(ctx, run, part); len(files) > 0 {
		return fmt.Errorf("you only change the frontend. Undo your changes in %s, and tell %s with send_note what is needed there",
			strings.Join(files, ", "), getTechLead(run).Id)
	}
	return nil
}

// submitWork leaves the work with the agent until its program ends the turn, because the user's own checks run then and
// can still send it back to change something.
func (rs *runState) submitWork(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	if err := checkWork(run, agentId); err != nil {
		return "", nil, err
	}
	if message := strings.TrimSpace(args.CommitMessage); message != "" {
		run.CommitText = message
	}
	if rs.agents[agentId].reports && getAgent(run, agentId).Engine != wshrpc.OfficeEngine_OpenCode {
		getTurn(run, agentId).Handed = &wshrpc.OfficeHanded{Summary: args.Summary, Keep: args.Keep, Ignored: args.ignored}
		return "Work received. The office takes it when your turn ends. If a check of the user's environment asks for something then, do it and call submit_work again." + endTurnNote, nil, nil
	}
	return rs.takeWork(run, agentId, &wshrpc.OfficeHanded{Summary: args.Summary, Keep: args.Keep, Ignored: args.ignored})
}

func (rs *runState) takeWork(run *wshrpc.OfficeRun, agentId string, work *wshrpc.OfficeHanded) (string, effect, error) {
	if err := checkWork(run, agentId); err != nil {
		return "", nil, err
	}
	agent, part := getAgent(run, agentId), getPart(run, agentId)
	if conflict := getConflict(run); conflict != nil && run.Stage == wshrpc.OfficeStage_Merging {
		conflict.Solved = true
	}
	if part == nil {
		run.Unsolved = nil
	}
	keepFiles(run, work.Keep)
	keepIgnored(run, work.Ignored)
	addLog(run, agentId, "", work.Summary)
	addLog(run, fromOffice, "", fmt.Sprintf("%s finished and reported to the team.", agent.Name))
	switch {
	case part != nil:
		part.Summary = work.Summary
	case run.Stage == wshrpc.OfficeStage_Merging:
		run.WorkSummary += "\n" + work.Summary
	default:
		run.WorkSummary = work.Summary
	}
	eff := rs.endTurn(run, agentId)
	if len(stageTurns(run)) > 0 {
		return "Work received. Teammates are still working." + endTurnNote, eff, nil
	}
	if findPart(run, wshrpc.OfficePart_Accepted) != nil {
		return "Work received. The office is joining the parts." + endTurnNote, joinEffects(eff, rs.enterMerging(run)), nil
	}
	return "Work received. The office is running the tests." + endTurnNote, joinEffects(eff, rs.enterTesting(run)), nil
}

func (rs *runState) enterMerging(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_Merging)
	return rs.joinCopies
}

// getConflict is the joined part that the tech lead still has to put together.
func getConflict(run *wshrpc.OfficeRun) *wshrpc.OfficePart {
	for _, part := range run.Parts {
		if part.State == wshrpc.OfficePart_Merged && len(part.Conflicts) > 0 && !part.Solved {
			return part
		}
	}
	return nil
}

// joinCopies brings in one part after the other, and stops at the first one with a conflict. Once that is solved it
// runs again for the rest.
func (rs *runState) joinCopies(epoch int) {
	// another goal can't take the folder in the middle of this
	rs.closing.Add(1)
	defer rs.closing.Done()
	for {
		run := rs.snapshot()
		part := findPart(run, wshrpc.OfficePart_Accepted)
		if part == nil || getConflict(run) != nil || !rs.isCurrent(epoch) {
			break
		}
		conflicts, err := mergeCopy(context.Background(), run, part)
		var large []*wshrpc.OfficeLargeFile
		var twice []string
		if err == nil {
			large, twice, err = joinLarge(context.Background(), run, partCopy(run, part), part.AgentId)
		}
		if err != nil {
			rs.interrupt(epoch, fmt.Sprintf("Couldn't join the parts of the work: %v", err))
			return
		}
		// also when the office was stopped meanwhile, because the files are already joined
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			joined := getPart(run, part.AgentId)
			joined.State = wshrpc.OfficePart_Merged
			joined.Conflicts = conflicts
			for _, file := range large {
				run.Large = slices.DeleteFunc(run.Large, func(item *wshrpc.OfficeLargeFile) bool { return item.Path == file.Path })
				run.Large = append(run.Large, file)
			}
			if len(twice) > 0 {
				joined.Summary += fmt.Sprintf("\nAnother part has a version of the same large files, so these are next to them: %s", strings.Join(twice, ", "))
			}
			run.WorkSummary = strings.TrimSpace(fmt.Sprintf("%s\n%s: %s", run.WorkSummary, getAgent(run, part.AgentId).Name, joined.Summary))
			return nil, nil
		})
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		var stops []effect
		for _, part := range run.Parts {
			if part.State == wshrpc.OfficePart_Merged && rs.agents[part.AgentId].launched {
				stops = append(stops, rs.stopAgent(run, part.AgentId))
			}
		}
		conflict := getConflict(run)
		if conflict == nil {
			addLog(run, fromOffice, logGood, "The parts of the work are together.")
			return joinEffects(append(stops, rs.enterTesting(run))...), nil
		}
		lead := getTechLead(run)
		addLog(run, fromOffice, "", fmt.Sprintf("%s was changed in two parts, so %s puts it together.", strings.Join(conflict.Conflicts, ", "), lead.Name))
		return joinEffects(append(stops, rs.giveTurns(run, lead))...), nil
	})
}

func (rs *runState) isCurrent(epoch int) bool {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return epoch == rs.epoch
}

// mergeCopy brings the copy of a part into the main one, uncommitted like the rest of the work, and returns the
// files left with conflict marks. Running it again after it was cut short is safe.
func mergeCopy(ctx context.Context, run *wshrpc.OfficeRun, part *wshrpc.OfficePart) ([]string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, commitTimeout)
	defer cancelFn()
	if _, err := gitLine(ctx, run.Worktree, "rev-parse", "--verify", "--quiet", "MERGE_HEAD"); err == nil {
		if _, err := runGit(ctx, run.Worktree, "merge", "--abort"); err != nil {
			return nil, err
		}
	}
	copyRun := partCopy(run, part)
	if branch, err := getWorktreeBranch(ctx, copyRun); err == nil && branch == copyRun.Branch {
		if _, err := commitWork(ctx, copyRun, "WIP (before joining)", true); err != nil {
			return nil, err
		}
	}
	if _, err := commitWork(ctx, run, "WIP (before joining)", true); err != nil {
		return nil, err
	}
	_, mergeErr := runGitWith(ctx, run.Worktree, gitIdentity(ctx, run.Worktree), "", "merge", "--no-commit", "--no-ff", "refs/heads/"+copyRun.Branch)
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
	if err := stageWork(ctx, run); err != nil {
		return nil, err
	}
	for _, args := range [][]string{{"merge", "--quit"}, {"reset", "--soft", run.BaseCommit}} {
		if _, err := runGit(ctx, run.Worktree, args...); err != nil {
			return nil, err
		}
	}
	return conflicts, nil
}

func findConflictMarks(run *wshrpc.OfficeRun, part *wshrpc.OfficePart) []string {
	if part == nil {
		return nil
	}
	return findMarks(run, part.Conflicts)
}

func findMarks(run *wshrpc.OfficeRun, names []string) []string {
	var rtn []string
	for _, name := range names {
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

// dropCopyBranches removes the branches of the copies once their work is part of the delivery.
func dropCopyBranches(ctx context.Context, run *wshrpc.OfficeRun) {
	for _, part := range run.Parts {
		if part.State != wshrpc.OfficePart_Merged {
			continue
		}
		copyRun := partCopy(run, part)
		if branch, err := getWorktreeBranch(ctx, copyRun); err == nil && branch == copyRun.Branch {
			if _, err := runGit(ctx, copyRun.Worktree, "checkout", "--detach"); err != nil {
				continue
			}
		}
		runGit(ctx, run.Dir, "branch", "-D", copyRun.Branch)
	}
}

// saveCopies commits what is in the copies of a cancelled run, and returns the branches with something in them.
func saveCopies(ctx context.Context, run *wshrpc.OfficeRun) (map[string]string, error) {
	var errs []error
	saved := make(map[string]string)
	for _, part := range run.Parts {
		if part.State != wshrpc.OfficePart_Accepted {
			continue
		}
		commit, err := commitUnfinished(ctx, partCopy(run, part))
		if err != nil {
			errs = append(errs, err)
		} else if commit != run.BaseCommit {
			saved[part.AgentId] = part.Branch
		}
	}
	return saved, errors.Join(errs...)
}

// upgradeRun reads a goal that an older version saved.
func upgradeRun(run *wshrpc.OfficeRun) {
	if run.Version < 2 && run.OldFailures == wshrpc.OfficeOldFailures_Ask {
		// the work of these could only be delivered once every test passed
		run.OldFailures = wshrpc.OfficeOldFailures_Fix
	}
	run.Version = runVersion
	if run.BaseHead == "" {
		// from when a goal could only start from a commit
		run.BaseHead = run.BaseCommit
	}
	if run.Bring != nil && run.Bring.State == wshrpc.OfficeBring_Busy {
		run.Bring.State, run.Bring.Error = wshrpc.OfficeBring_Failed, "NyxTerm was closed while this was running."
	}
	for _, pr := range listPrs(run) {
		if pr.State == wshrpc.OfficePr_Busy {
			pr.State, pr.Error = wshrpc.OfficePr_Failed, "NyxTerm was closed while this was running."
		}
	}
	for _, agent := range slices.Concat(run.Team, run.Bench) {
		// from when the default of the program was allowed
		fillModel(agent)
	}
	hire := run.Hire
	if hire == nil {
		return
	}
	run.Hire = nil
	part := &wshrpc.OfficePart{AgentId: hire.AgentId, AskedBy: hire.AskedBy, Reason: hire.Reason, Tasks: hire.Tasks, State: hire.State,
		Worktree: hire.Worktree, Branch: hire.Branch, Summary: hire.Summary, Conflicts: hire.Conflicts, Solved: run.Stage != wshrpc.OfficeStage_Merging}
	if part.AgentId == "" {
		agent := defaultAgent(getProfile(wshrpc.OfficeRole_ThirdDev))
		if lead := getTechLead(run); lead != nil {
			agent.Engine = lead.Engine
		}
		fillModel(agent)
		run.Bench = append(run.Bench, agent)
		part.AgentId = agent.Id
	}
	run.Parts = append(run.Parts, part)
}
