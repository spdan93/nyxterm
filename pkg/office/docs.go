// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// While the main agent writes the report, it also brings the documents of the project and the .office folder up to
// date. What it may touch is decided here and not by its instructions: everything else goes back to how the tests and
// the reviewer saw it.

const (
	docsForAll   = "all"
	docsForCore  = "coordinate"
	maxDocsShown = 30
	maxDocWalk   = 20000
	maxDocDepth  = 5
	maxDocTries  = 2
	maxProposals = 10
)

var docExts = []string{".md", ".mdx", ".rst", ".adoc"}
var docAccesses = []string{wshrpc.OfficeAccess_Update, wshrpc.OfficeAccess_Propose, wshrpc.OfficeAccess_Leave}

// Files that other agents obey, so a change in them is a rule.
var instructionRe = regexp.MustCompile(`(?i)(^|/)(CLAUDE|AGENTS|GEMINI)(\.local)?\.md$|(^|/)\.(claude|codex|cursor|github)/`)
var plainDocRe = regexp.MustCompile(`(?i)(^|/)(readme|changelog)[^/]*\.txt$|(^|/)docs?/.*\.txt$`)

func isDocFile(name string) bool {
	return slices.Contains(docExts, strings.ToLower(path.Ext(name))) || plainDocRe.MatchString(name)
}

func isDotFile(name string) bool {
	return name == dotDir || strings.HasPrefix(name, dotDir+"/")
}

func cleanDocPath(name string) string {
	name = strings.TrimPrefix(strings.ReplaceAll(strings.Trim(strings.TrimSpace(name), "`"), `\`, "/"), "./")
	isDir := strings.HasSuffix(name, "/")
	name = path.Clean(name)
	if name == "." || path.IsAbs(name) || !filepath.IsLocal(filepath.FromSlash(name)) || strings.ContainsAny(name, "|\n") {
		return ""
	}
	if isDir {
		return name + "/"
	}
	return name
}

// parseMap reads the table. The heading and the line below it have no access in the last column, so they fall out.
func parseMap(text string) []*wshrpc.OfficeDoc {
	var rtn []*wshrpc.OfficeDoc
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "|") {
			continue
		}
		cells := strings.Split(strings.Trim(line, "|"), "|")
		if len(cells) != 4 {
			continue
		}
		doc := &wshrpc.OfficeDoc{Path: cleanDocPath(cells[0]), About: strings.TrimSpace(cells[1]), For: strings.ToLower(strings.TrimSpace(cells[2])),
			Access: strings.ToLower(strings.TrimSpace(cells[3])), InMap: true}
		if doc.Path != "" && slices.Contains(docAccesses, doc.Access) {
			rtn = append(rtn, doc)
		}
	}
	return rtn
}

func cleanCell(text string) string {
	return strings.Join(strings.Fields(strings.ReplaceAll(text, "|", "/")), " ")
}

// changeMap replaces the table and keeps the words around it.
func changeMap(text string, docs []*wshrpc.OfficeDoc) string {
	table := []string{"| File | About | For | Office |", "| --- | --- | --- | --- |"}
	for _, doc := range docs {
		reader := cleanCell(doc.For)
		if reader == "" {
			reader = docsForAll
		}
		table = append(table, fmt.Sprintf("| %s | %s | %s | %s |", doc.Path, cleanCell(doc.About), reader, doc.Access))
	}
	lines := strings.Split(strings.TrimSpace(text), "\n")
	isRow := func(line string) bool { return strings.HasPrefix(strings.TrimSpace(line), "|") }
	first := slices.IndexFunc(lines, isRow)
	if first < 0 {
		if strings.TrimSpace(text) == "" {
			text = "# Documents of this project\n\nThe office may update, only propose a change, or leave alone."
		}
		return strings.TrimSpace(text) + "\n\n" + strings.Join(table, "\n") + "\n"
	}
	rest := slices.DeleteFunc(slices.Clone(lines[first:]), isRow)
	return strings.TrimRight(strings.Join(slices.Concat(lines[:first], table, rest), "\n"), "\n") + "\n"
}

// findDoc returns the entry that says the most about a file. An entry can be for a whole folder.
func findDoc(docs []*wshrpc.OfficeDoc, name string) *wshrpc.OfficeDoc {
	var rtn *wshrpc.OfficeDoc
	for _, doc := range docs {
		isMatch := doc.Path == name || (strings.HasSuffix(doc.Path, "/") && strings.HasPrefix(name, doc.Path))
		if isMatch && (rtn == nil || len(doc.Path) >= len(rtn.Path)) {
			rtn = doc
		}
	}
	return rtn
}

func docAccess(docs []*wshrpc.OfficeDoc, name string) string {
	access := wshrpc.OfficeAccess_Update
	if doc := findDoc(docs, name); doc != nil {
		access = doc.Access
	}
	if access == wshrpc.OfficeAccess_Update && instructionRe.MatchString(name) {
		return wshrpc.OfficeAccess_Propose
	}
	return access
}

// keepAccess makes sure that a new version of the map doesn't allow more than the old one did.
func keepAccess(old []*wshrpc.OfficeDoc, now []*wshrpc.OfficeDoc) (docs []*wshrpc.OfficeDoc, changed bool) {
	docs = slices.Clone(now)
	for _, before := range old {
		if before.Access == wshrpc.OfficeAccess_Update {
			continue
		}
		idx := slices.IndexFunc(docs, func(doc *wshrpc.OfficeDoc) bool { return doc.Path == before.Path })
		if idx < 0 {
			docs, changed = append(docs, before), true
		} else if slices.Index(docAccesses, docs[idx].Access) < slices.Index(docAccesses, before.Access) {
			docs[idx].Access, changed = before.Access, true
		}
	}
	for _, doc := range docs {
		// an entry for one file must not open what the user closed with a folder
		if before := findDoc(old, doc.Path); before != nil && slices.Index(docAccesses, doc.Access) < slices.Index(docAccesses, before.Access) {
			doc.Access, changed = before.Access, true
		}
	}
	return docs, changed
}

// scanDocs finds the documents that a project already has, the ones in the main folder first.
func scanDocs(dir string) []string {
	var rtn []string
	visited := 0
	filepath.WalkDir(dir, func(name string, entry fs.DirEntry, err error) error {
		if visited++; visited > maxDocWalk {
			return filepath.SkipAll
		}
		if err != nil {
			return nil
		}
		rel, err := filepath.Rel(dir, name)
		if err != nil || rel == "." {
			return nil
		}
		rel = filepath.ToSlash(rel)
		if entry.IsDir() {
			if strings.HasPrefix(entry.Name(), ".") || slices.Contains(packageDirs, entry.Name()) || isBuildOutput(rel) || strings.Count(rel, "/") >= maxDocDepth {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.Type().IsRegular() && isDocFile(rel) {
			rtn = append(rtn, rel)
		}
		return nil
	})
	slices.SortStableFunc(rtn, func(a string, b string) int { return strings.Count(a, "/") - strings.Count(b, "/") })
	return rtn[:min(len(rtn), maxDocsShown)]
}

func listDocs(dir string) []*wshrpc.OfficeDoc {
	docs := parseMap(readDot(dir, mapPath))
	for _, doc := range docs {
		doc.Gone = !fileExists(filepath.Join(dir, filepath.FromSlash(doc.Path)))
	}
	inMap := slices.Clone(docs)
	for _, name := range scanDocs(dir) {
		if findDoc(inMap, name) == nil {
			docs = append(docs, &wshrpc.OfficeDoc{Path: name, About: firstTitle(readDot(dir, name)), Access: docAccess(nil, name)})
		}
	}
	return docs
}

// saveDocs is for the user, who can allow more than before.
func saveDocs(dir string, changes []*wshrpc.OfficeDoc) error {
	text := readDot(dir, mapPath)
	docs := parseMap(text)
	for _, change := range changes {
		name := cleanDocPath(change.Path)
		if name == "" || isDotFile(name) || !slices.Contains(docAccesses, change.Access) {
			return fmt.Errorf("this isn't a document of the project: %s", change.Path)
		}
		doc := &wshrpc.OfficeDoc{Path: name, About: change.About, For: change.For, Access: change.Access}
		if idx := slices.IndexFunc(docs, func(item *wshrpc.OfficeDoc) bool { return item.Path == name }); idx >= 0 {
			docs[idx] = doc
		} else {
			docs = append(docs, doc)
		}
	}
	return writeDot(dir, mapPath, []byte(changeMap(text, docs)))
}

func dotBeforeDir(run *wshrpc.OfficeRun) string {
	return filepath.Join(getRunDir(run.RunId), "office-before")
}

// openDocs lets the main agent change documents, and remembers how .office was until then.
func openDocs(run *wshrpc.OfficeRun) {
	if run.DocsOpen || run.TestedTree == "" {
		return
	}
	if err := replaceDots(run.Worktree, dotBeforeDir(run)); err != nil {
		addLog(run, fromOffice, logBad, fmt.Sprintf("The documents of the project stay as they are, because I couldn't read .office: %v", err))
		return
	}
	run.DocsOpen = true
}

// canWriteDocs is the only time when someone who doesn't produce the work gets to change files.
func canWriteDocs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) bool {
	return run.Stage == wshrpc.OfficeStage_Reporting && run.DocsOpen && isPlanner(run, agent.Id)
}

type docsResult struct {
	tree      string
	changes   []string // that stay
	restored  []string
	generated []string
	newDocs   []string // that nobody asked for
	problems  []string // that the main agent can still solve
	broke     bool     // the tests failed with the new documents
	stat      string
	findings  []*wshrpc.OfficeFinding
}

// checkDotFile returns what is wrong with a file that the main agent wrote into .office.
func checkDotFile(run *wshrpc.OfficeRun, name string, secrets []string) string {
	text := readDot(run.Worktree, name)
	if isSecretText(text) || slices.ContainsFunc(secrets, func(value string) bool { return strings.Contains(text, value) }) {
		return fmt.Sprintf("%s has a password or a key. Take it out, because everybody who has the project can read it.", name)
	}
	limit := 0
	switch {
	case name == mapPath:
		limit = maxMapLen
	case strings.HasPrefix(name, memoryPath+"/") && path.Ext(name) == ".md":
		limit = maxMemoryFileLen
	case strings.HasPrefix(name, docsPath+"/") && isDocFile(name):
		limit = maxDocLen
	case strings.HasPrefix(name, assetsPath+"/"):
		return ""
	default:
		return fmt.Sprintf("%s doesn't belong there. Notes go into %s as .md files, documents into %s and other files into %s.", name, memoryPath, docsPath, assetsPath)
	}
	if len(text) > limit {
		return fmt.Sprintf("%s has %d characters, and up to %d are allowed. Shorten it, or split it by subject.", name, len(text), limit)
	}
	return ""
}

// settleDots goes through what changed in .office. With isLast, what is still wrong goes back too.
func settleDots(run *wshrpc.OfficeRun, isLast bool, result *docsResult) error {
	before := dotBeforeDir(run)
	secrets := envSecrets(run.Dir)
	oldMap := parseMap(readDot(before, mapPath))
	restore := func(name string) error {
		result.restored = append(result.restored, name)
		return copyDot(before, run.Worktree, name)
	}
	for _, name := range joinLists(listDot(before, dotDir), listDot(run.Worktree, dotDir)) {
		if sameDot(before, run.Worktree, name) {
			continue
		}
		if name == rulesPath || name == teamPath || strings.HasPrefix(name, deliveriesPath+"/") {
			if err := restore(name); err != nil {
				return err
			}
			continue
		}
		problem := ""
		if fileExists(filepath.Join(run.Worktree, filepath.FromSlash(name))) {
			problem = checkDotFile(run, name, secrets)
		}
		if problem != "" {
			if !isLast {
				result.problems = append(result.problems, problem)
			} else if err := restore(name); err != nil {
				return err
			}
			continue
		}
		if name == mapPath {
			text := readDot(run.Worktree, name)
			if docs, changed := keepAccess(oldMap, parseMap(text)); changed {
				if err := writeDot(run.Worktree, name, []byte(changeMap(text, docs))); err != nil {
					return err
				}
			}
		}
		result.changes = append(result.changes, name)
	}
	if notes := len(listMemory(run.Worktree)); notes > maxMemoryFiles && notes > len(listMemory(before)) && !isLast {
		result.problems = append(result.problems, fmt.Sprintf("There are more than %d notes and documents in .office. Join the ones about the same subject, and delete what is no longer true.", maxMemoryFiles))
	}
	return nil
}

func runGitOnFiles(ctx context.Context, run *wshrpc.OfficeRun, names []string, args ...string) error {
	if len(names) == 0 {
		return nil
	}
	specs := make([]string, len(names))
	for idx, name := range names {
		specs[idx] = ":(top,literal)" + name
	}
	_, err := runGitWith(ctx, run.Worktree, nil, strings.Join(specs, "\x00"), append(args, "--pathspec-from-file=-", "--pathspec-file-nul")...)
	return err
}

func checkoutFiles(ctx context.Context, run *wshrpc.OfficeRun, names []string) error {
	return runGitOnFiles(ctx, run, names, "checkout", run.TestedTree)
}

// unstageFiles is needed for what is left out, because "git add" doesn't take back what it added before.
func unstageFiles(ctx context.Context, run *wshrpc.OfficeRun, names []string) error {
	return runGitOnFiles(ctx, run, names, "rm", "-q", "--cached")
}

// settleDocs decides what stays of what changed since the tests. Nothing goes back while there are problems that the
// main agent can solve.
func settleDocs(ctx context.Context, run *wshrpc.OfficeRun, isLast bool) (*docsResult, error) {
	result := &docsResult{}
	tree, err := snapshotTree(ctx, run)
	if err != nil {
		return nil, err
	}
	changes, err := listTreeChanges(ctx, run.Worktree, run.TestedTree, tree)
	if err != nil {
		return nil, err
	}
	sinceTests := *run
	sinceTests.BaseCommit = run.TestedTree
	files, err := readChange(ctx, &sinceTests, tree)
	if err != nil {
		return nil, err
	}
	leaks := findLeaks(files, envSecrets(run.Dir))
	for _, file := range files {
		if slices.ContainsFunc(file.added, isSecretLine) {
			leaks = append(leaks, file.name)
		}
	}
	docs := parseMap(readDot(dotBeforeDir(run), mapPath))
	var kept, restore []string
	for _, change := range changes {
		name := change.name
		wanted := slices.Contains(run.DocsWanted, name)
		switch {
		case isDotFile(name):
		case !isDocFile(name) || change.status == "D":
			if change.status == "A" {
				result.generated = append(result.generated, name)
			} else {
				restore = append(restore, name)
			}
		case slices.Contains(leaks, name) && !isLast:
			result.problems = append(result.problems, fmt.Sprintf("%s has a password or a key. Take it out.", name))
		case slices.Contains(leaks, name) || (!wanted && (change.status == "A" || docAccess(docs, name) != wshrpc.OfficeAccess_Update)):
			if !isLast {
				result.problems = append(result.problems, fmt.Sprintf("You can't change or create %s on your own. Put it back, and tell the user what you would write with \"proposals\".", name))
			} else if change.status == "A" {
				result.generated = append(result.generated, name)
				result.newDocs = append(result.newDocs, name)
			} else {
				restore = append(restore, name)
			}
		default:
			kept = append(kept, name)
		}
	}
	if err := settleDots(run, isLast, result); err != nil {
		return nil, err
	}
	if len(result.problems) > 0 {
		return result, nil
	}
	if err := errors.Join(checkoutFiles(ctx, run, restore), unstageFiles(ctx, run, result.generated)); err != nil {
		return nil, err
	}
	result.restored = append(restore, result.restored...)
	work := *run
	work.Generated = append(slices.Clone(run.Generated), result.generated...)
	if result.tree, err = snapshotTree(ctx, &work); err != nil {
		return nil, err
	}
	if len(kept) > 0 && run.TestCmd != "" && len(run.Tests) > 0 && run.Tests[len(run.Tests)-1].Passed {
		// some projects check their documents or publish them
		tests := runInProject(ctx, run, run.TestCmd, testTimeout)
		if tests.Unreachable {
			return nil, errors.New(tests.Output)
		}
		result.broke = !tests.Passed
		added, _, err := leaveOut(ctx, &work, true)
		if err != nil {
			return nil, err
		}
		result.generated = append(result.generated, added...)
		work.Generated = append(work.Generated, added...)
		if result.broke {
			if err := undoFiles(ctx, &work, kept, changes); err != nil {
				return nil, err
			}
			kept = nil
			if result.tree, err = snapshotTree(ctx, &work); err != nil {
				return nil, err
			}
		}
	}
	result.changes = append(kept, result.changes...)
	if result.stat, err = diffStat(ctx, run, result.tree); err != nil {
		return nil, err
	}
	result.findings, _, err = inspectChange(ctx, run, result.tree)
	return result, err
}

func undoFiles(ctx context.Context, run *wshrpc.OfficeRun, names []string, changes []treeChange) error {
	var old []string
	for _, name := range names {
		if !slices.Contains(changes, treeChange{status: "A", name: name}) {
			old = append(old, name)
			continue
		}
		if err := os.Remove(filepath.Join(run.Worktree, filepath.FromSlash(name))); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	return checkoutFiles(ctx, run, old)
}

// dropDocs takes back everything since the tests, because nobody finished it.
func (rs *runState) dropDocs(ctx context.Context) error {
	run := rs.snapshot()
	if !run.DocsOpen {
		return nil
	}
	tree, err := snapshotTree(ctx, run)
	if err != nil {
		return err
	}
	changes, err := listTreeChanges(ctx, run.Worktree, run.TestedTree, tree)
	if err != nil {
		return err
	}
	var restore, added []string
	for _, change := range changes {
		switch {
		case isDotFile(change.name):
		case change.status == "A":
			added = append(added, change.name)
		default:
			restore = append(restore, change.name)
		}
	}
	if err := errors.Join(checkoutFiles(ctx, run, restore), unstageFiles(ctx, run, added)); err != nil {
		return err
	}
	if err := replaceDots(dotBeforeDir(run), run.Worktree); err != nil {
		return err
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		run.Generated = append(run.Generated, added...)
		run.DocsOpen = false
		return nil, nil
	})
}

func cleanProposals(args []*wshrpc.OfficeProposal) ([]*wshrpc.OfficeProposal, error) {
	var rtn []*wshrpc.OfficeProposal
	for _, item := range args {
		if item == nil {
			continue
		}
		proposal := &wshrpc.OfficeProposal{Id: uuid.NewString(), Kind: item.Kind, Text: strings.TrimSpace(item.Text)}
		switch {
		case proposal.Text == "":
			return nil, fmt.Errorf("each proposal needs a text for the user")
		case item.Kind == wshrpc.OfficeProposal_Doc:
			if proposal.Path = cleanDocPath(item.Path); proposal.Path == "" || !isDocFile(proposal.Path) || isDotFile(proposal.Path) {
				return nil, fmt.Errorf("a proposal for a document needs its path from the main folder of the project, such as docs/setup.md")
			}
		case item.Kind == wshrpc.OfficeProposal_Rule:
			if err := checkRules(proposal.Text); err != nil {
				return nil, err
			}
		default:
			return nil, fmt.Errorf("the kind of a proposal is \"rule\" or \"doc\"")
		}
		rtn = append(rtn, proposal)
	}
	if len(rtn) > maxProposals {
		return nil, fmt.Errorf("send up to %d proposals, only the ones that really help the next goals", maxProposals)
	}
	return rtn, nil
}

func addProposals(run *wshrpc.OfficeRun, proposals []*wshrpc.OfficeProposal) {
	for _, proposal := range proposals {
		idx := slices.IndexFunc(run.Proposals, func(item *wshrpc.OfficeProposal) bool {
			if item.Kind == wshrpc.OfficeProposal_Doc {
				return item.Kind == proposal.Kind && item.Path == proposal.Path
			}
			return item.Kind == proposal.Kind && item.Text == proposal.Text
		})
		if idx < 0 {
			run.Proposals = append(run.Proposals, proposal)
		}
	}
}

// finishReport hands the work to the user, after a look of the reviewer when documents changed.
func (rs *runState) finishReport(epoch int, agentId string, report *wshrpc.OfficeReport) {
	run := rs.snapshot()
	result, err := settleDocs(rs.getStageCtx(), run, run.DocTries >= maxDocTries)
	if err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't read the changes: %v", err))
		return
	}
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		if len(result.problems) > 0 {
			return rs.reopenReport(run, "The office didn't accept the documents yet, so your report wasn't recorded either:\n"+bulletList(result.problems)), nil
		}
		run.DocsOpen = false
		run.Generated = append(run.Generated, result.generated...)
		if len(result.restored) > 0 {
			addLog(run, fromOffice, logBad, fmt.Sprintf("I put these back, because only documents that the project allows can change with the report: %s.", shortList(result.restored)))
		}
		if result.broke {
			addLog(run, fromOffice, logBad, "The tests failed with the updated documents, so I put the documents back.")
		}
		for _, name := range result.newDocs {
			addProposals(run, []*wshrpc.OfficeProposal{{Id: uuid.NewString(), Kind: wshrpc.OfficeProposal_Doc, Path: name, Text: report.Summary}})
		}
		if len(result.changes) > 0 {
			addLog(run, fromOffice, "", fmt.Sprintf("Updated together with this work: %s.", shortList(result.changes)))
		}
		run.TestedTree, run.DiffStat, run.Findings = result.tree, result.stat, result.findings
		run.DocChanges = joinLists(run.DocChanges, result.changes)
		run.DocsWanted = nil
		run.Report = report
		addLog(run, agentId, logGood, report.Summary)
		if reviewer := getReviewer(run); len(result.changes) > 0 && reviewer != nil && reviewer.Id != agentId && !overLimit(run) {
			if !run.DocsLooked {
				return rs.enterDocsCheck(run), nil
			}
			addLog(run, fromOffice, "", fmt.Sprintf("The documents changed as %s asked, without another look at them.", reviewer.Name))
		}
		rs.setStage(run, wshrpc.OfficeStage_Delivery)
		return nil, nil
	})
}

// reopenReport sends the main agent back to the documents and the report.
func (rs *runState) reopenReport(run *wshrpc.OfficeRun, feedback string) effect {
	run.DocTries++
	rs.setStage(run, wshrpc.OfficeStage_Reporting)
	openDocs(run)
	run.Feedback = feedback
	return rs.giveTurns(run, getPlanner(run))
}

func (rs *runState) enterDocsCheck(run *wshrpc.OfficeRun) effect {
	rs.setStage(run, wshrpc.OfficeStage_Reviewing)
	run.DocsCheck = true
	run.Feedback = ""
	return rs.giveTurns(run, getReviewer(run))
}

func (rs *runState) submitDocsReview(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	issues := cleanList(args.Issues)
	if !*args.Approved && len(issues) == 0 {
		return "", nil, fmt.Errorf("list at least one issue when you don't approve")
	}
	const reply = "Review received." + endTurnNote
	run.DocsObjection = ""
	// one look is enough: each more costs as much as a small goal
	run.DocsLooked = true
	if *args.Approved {
		addLog(run, agentId, logGood, args.Summary)
		addLog(run, fromOffice, logGood, fmt.Sprintf("%s checked the documents.", getAgent(run, agentId).Name))
		rs.setStage(run, wshrpc.OfficeStage_Delivery)
		return reply, nil, nil
	}
	addLog(run, agentId, logBad, args.Summary)
	text := args.Summary + "\n" + bulletList(issues)
	if run.DocTries >= maxDocTries || overLimit(run) {
		run.DocsObjection = text
		rs.setStage(run, wshrpc.OfficeStage_Delivery)
		return reply, nil, nil
	}
	addLog(run, fromOffice, logBad, fmt.Sprintf("%s asked for changes in the documents.", getAgent(run, agentId).Name))
	return reply, rs.reopenReport(run, "The reviewer looked at the documents and asks for changes: "+text+"\nFix them and hand in the whole report again."), nil
}

// decideProposal does what the user chose about something that the main agent proposed.
func (rs *runState) decideProposal(run *wshrpc.OfficeRun, id string, choice string) (effect, error) {
	idx := slices.IndexFunc(run.Proposals, func(item *wshrpc.OfficeProposal) bool { return item.Id == id && item.Choice == "" })
	if idx < 0 {
		return nil, fmt.Errorf("this was already decided")
	}
	proposal := run.Proposals[idx]
	isRule := proposal.Kind == wshrpc.OfficeProposal_Rule
	switch {
	case choice == wshrpc.OfficeChoice_Drop:
	case choice == wshrpc.OfficeChoice_Project && isRule:
		rule := "- " + strings.Join(strings.Fields(proposal.Text), " ")
		if err := saveRules(run.Dir, joinRules(readRules(run.Dir), rule)); err != nil {
			return nil, err
		}
		if isRemote(run.Dir) {
			proposal.Choice = choice
			return func(epoch int) { rs.sendRules() }, nil
		}
	case choice == wshrpc.OfficeChoice_Mine && isRule:
		if err := addProjectRule(run, proposal.Text); err != nil {
			return nil, err
		}
	case choice == wshrpc.OfficeChoice_Write && !isRule:
		if run.Stage != wshrpc.OfficeStage_Delivery {
			return nil, fmt.Errorf("the team can only write documents before you approve the delivery")
		}
		if overLimit(run) {
			return nil, fmt.Errorf("this goal reached its cost limit. Raise the limit to go on")
		}
		proposal.Choice = choice
		addLog(run, fromUser, "", fmt.Sprintf("Write %s.", proposal.Path))
		run.DocsWanted = append(run.DocsWanted, proposal.Path)
		run.Interrupted = ""
		keepFiles(run, []string{proposal.Path})
		eff := rs.reopenReport(run, fmt.Sprintf("The user wants the document that you proposed. Write only %s now: %s\nThen hand in the whole report again.", proposal.Path, proposal.Text))
		run.DocTries, run.DocsLooked = 0, false
		return eff, nil
	default:
		return nil, fmt.Errorf("this isn't possible right now")
	}
	proposal.Choice = choice
	return nil, nil
}

func (rs *runState) sendRules() {
	err := pushDots(context.Background(), rs.snapshot().Dir)
	if err == nil {
		return
	}
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		addLog(run, fromOffice, logBad, fmt.Sprintf("Couldn't save the rule on the server: %v", err))
		return nil, nil
	})
}

func makeRulesSections(run *wshrpc.OfficeRun) []string {
	var sections []string
	if run.ProjectRules != "" {
		sections = append(sections, "# Rules of this project\n"+run.ProjectRules)
	}
	if own := strings.TrimSpace(run.MyRules + "\n" + run.Rules); own != "" {
		text := "# What the user wants in every goal of this project\n" + own
		if run.ProjectRules != "" {
			text += "\n\nWhere this disagrees with the rules of the project, the rules of the project count."
		}
		sections = append(sections, text)
	}
	return sections
}

// isForAgent reads the words that a map or a note uses for its readers. They are about what somebody does, and never
// about names, because every person can have another team.
func isForAgent(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, readers string) bool {
	readers = strings.ToLower(readers)
	if readers == "" || strings.Contains(readers, docsForAll) || isMain(run, agent.Id) || isPlanner(run, agent.Id) {
		return true
	}
	isKnown := false
	for word, isDuty := range map[string]bool{
		docsForCore:             false,
		wshrpc.OfficeDuty_Make:  canMake(run, agent) || hasDuty(agent, wshrpc.OfficeDuty_Make),
		wshrpc.OfficeDuty_Check: isReviewer(run, agent.Id),
	} {
		if !strings.Contains(readers, word) {
			continue
		}
		if isDuty {
			return true
		}
		isKnown = true
	}
	return !isKnown
}

var readersRe = regexp.MustCompile(`(?mi)^For: *(.+)$`)

// listNotes is an index, so that each agent only opens what its task needs.
func listNotes(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) []string {
	var items []string
	for _, name := range listDot(run.Worktree, memoryPath) {
		if strings.HasPrefix(name, deliveriesPath+"/") {
			continue
		}
		text := readDot(run.Worktree, name)
		if match := readersRe.FindStringSubmatch(text); match != nil && !isForAgent(run, agent, match[1]) {
			continue
		}
		items = append(items, fmt.Sprintf("%s: %s", name, firstTitle(text)))
	}
	return items[:min(len(items), maxMemoryFiles)]
}

func makeMemorySection(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) []string {
	docs := parseMap(readDot(run.Worktree, mapPath))
	var parts []string
	if notes := listNotes(run, agent); len(notes) > 0 {
		parts = append(parts, "Notes:\n"+bulletList(notes))
	}
	var items []string
	for _, doc := range docs {
		if isForAgent(run, agent, doc.For) && fileExists(filepath.Join(run.Worktree, filepath.FromSlash(doc.Path))) {
			items = append(items, fmt.Sprintf("%s: %s", doc.Path, doc.About))
		}
	}
	if len(docs) == 0 && isPlanner(run, agent.Id) {
		items = scanDocs(run.Worktree)
	}
	if len(items) > 0 {
		parts = append(parts, "Documents:\n"+bulletList(items[:min(len(items), maxDocsShown)]))
	}
	if isPlanner(run, agent.Id) {
		names := listDot(run.Worktree, deliveriesPath)
		slices.Reverse(names)
		var last []string
		for _, name := range names[:min(len(names), maxDeliveriesRead)] {
			last = append(last, fmt.Sprintf("%s: %s", path.Base(name), firstTitle(readDot(run.Worktree, name))))
		}
		if len(last) > 0 {
			parts = append(parts, fmt.Sprintf("Earlier goals, the latest first, in %s:\n%s", deliveriesPath, bulletList(last)))
		}
	}
	if len(parts) == 0 {
		return nil
	}
	text := "# What this project remembers\nOpen only what your task needs. When one of these disagrees with the project itself, look at the project and say so.\n" + strings.Join(parts, "\n")
	if isReviewer(run, agent.Id) {
		text += fmt.Sprintf("\n%s brings the documents up to date after you approve, so an outdated one isn't an issue. "+
			"Work that goes against a decision in one of them, without the plan saying so, is an issue.", getMain(run).Name)
	}
	return []string{text}
}

const docsTask = `First bring the documents up to date, and only where this work made them wrong or incomplete. Read the ones that this change touches, not all of them. Most goals need a few lines, and many need none. Don't add general advice or rules that this goal didn't ask for.
Then the report. `

const docsRules = `You can edit now, but only this. Anything else that changes goes back.
- Documents that the map marks "update", or that aren't in the map. Keep their language, structure and tone.
- %s: one small file for each subject, such as an area of the project, up to %d characters. The first line is a title that says when to read it. If only some need it, the second line is "For: make", "For: check" or "For: coordinate". Write only what the next team can't see quickly in the project itself: decisions with their reason, traps, how something is checked. Change or delete what is no longer true, and never repeat what a document already says. No names of agents, passwords or personal data.
- %s: the map of the documents, a table with the columns File, About, For (make, check, coordinate or all) and Office (update, propose or leave). Add documents that this work made or that you had to look for. You can't allow more than it does now.
The office itself writes a summary of this goal, so don't.
Use "proposals" of submit_report for what only the user decides, and only when it really helps the next goals:
- kind "rule": something that the user corrected or asked for and that counts for every goal. The rules are in %s, which you never change.
- kind "doc": a document that is missing, or a change in one that is marked "propose" or that tells agents what to do, such as CLAUDE.md or AGENTS.md. Never create or change those yourself.`

func makeDocsSection(run *wshrpc.OfficeRun) string {
	sections := []string{"# Documents\n" + fmt.Sprintf(docsRules, memoryPath, maxMemoryFileLen, mapPath, rulesPath)}
	if notes := listNotes(run, getPlanner(run)); len(notes) > 0 {
		sections = append(sections, "Notes that are there:\n"+bulletList(notes))
	}
	docs := listDocs(run.Worktree)
	var known, others []string
	for _, doc := range docs {
		switch {
		case doc.Gone:
			known = append(known, fmt.Sprintf("%s: isn't there anymore, so take it out of the map", doc.Path))
		case doc.InMap:
			known = append(known, fmt.Sprintf("%s: %s", doc.Path, docAccess(docs, doc.Path)))
		default:
			others = append(others, doc.Path)
		}
	}
	if len(known) > 0 {
		sections = append(sections, "Documents in the map:\n"+bulletList(known))
	}
	if len(others) > 0 {
		sections = append(sections, "Documents that aren't in it:\n"+bulletList(others))
	}
	return strings.Join(sections, "\n\n")
}

const docsCheckTask = "Check only the documents. The work itself was already approved. Compare what they say with the change and with the project: every sentence has to be true, and nothing that this change made wrong may stay. " +
	"A note has to be useful to the next team and short. Name everything at once, because you only look once. Then call submit_review without checks. Reject only for something false, misleading or missing that would lead somebody to a mistake."

func makeDocsCheckSections(run *wshrpc.OfficeRun) []string {
	text := "# Documents that changed\n" + bulletList(run.DocChanges)
	if run.Local {
		text += "\nThe files in .office aren't in Git, so read them."
	}
	return []string{fmt.Sprintf("# The change\nSee everything, with the documents, with:\ngit diff --cached %s\n\n%s", run.BaseCommit, run.DiffStat), text}
}
