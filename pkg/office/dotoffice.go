// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/spdan93/nyxterm/pkg/util/fileutil"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The .office folder is what a project remembers between goals: rules that only the user writes, a map of the
// project's documents, and short notes that the main agent keeps up to date. It belongs to the project and goes into
// Git, unless the user prefers to keep it on this computer.

const (
	dotDir         = ".office"
	rulesPath      = dotDir + "/rules.md"
	mapPath        = dotDir + "/map.md"
	memoryPath     = dotDir + "/memory"
	deliveriesPath = memoryPath + "/deliveries"
	docsPath       = dotDir + "/docs"
	assetsPath     = dotDir + "/assets"

	maxDotFileSize    = 1024 * 1024 // of what the office reads as text
	maxMemoryFileLen  = 4000
	maxMapLen         = 12000
	maxDocLen         = 40000
	maxMemoryFiles    = 40
	maxDeliveries     = 30
	maxDeliveriesRead = 5

	excludeNote = "# The user keeps the memory of the NyxTerm office on this computer"
	excludeLine = "/" + dotDir + "/"
	rulesTitle  = "# Rules of this project"
)

// readDot returns the text of a file, or nothing when it isn't there. A link that leads out of the project isn't followed.
func readDot(dir string, name string) string {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return ""
	}
	defer root.Close()
	file, err := root.Open(name)
	if err != nil {
		return ""
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxDotFileSize))
	if err != nil {
		return ""
	}
	return strings.ReplaceAll(string(bytes.ToValidUTF8(data, nil)), "\r\n", "\n")
}

func writeDot(dir string, name string, data []byte) error {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	if err := root.MkdirAll(path.Dir(name), 0755); err != nil {
		return err
	}
	return root.WriteFile(name, data, 0644)
}

func removeDot(dir string, name string) error {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	if err := root.Remove(name); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

// listDot returns the regular files below a folder of .office, in order.
func listDot(dir string, sub string) []string {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil
	}
	defer root.Close()
	var rtn []string
	fs.WalkDir(root.FS(), sub, func(name string, entry fs.DirEntry, err error) error {
		if err == nil && entry.Type().IsRegular() && entry.Name() != ".DS_Store" {
			rtn = append(rtn, name)
		}
		return nil
	})
	return rtn
}

func readDotBytes(dir string, name string) ([]byte, bool) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, false
	}
	defer root.Close()
	data, err := root.ReadFile(name)
	return data, err == nil
}

// sameDot compares a file of two folders. It is also true when neither has it.
func sameDot(dir string, other string, name string) bool {
	path, otherPath := filepath.Join(dir, filepath.FromSlash(name)), filepath.Join(other, filepath.FromSlash(name))
	finfo, err := os.Lstat(path)
	otherInfo, otherErr := os.Lstat(otherPath)
	if err != nil || otherErr != nil {
		return os.IsNotExist(err) && os.IsNotExist(otherErr)
	}
	if finfo.Size() != otherInfo.Size() {
		return false
	}
	if finfo.Size() <= maxDotFileSize {
		data, found := readDotBytes(dir, name)
		otherData, otherFound := readDotBytes(other, name)
		return found && otherFound && bytes.Equal(data, otherData)
	}
	hash, _, err := hashFile(path)
	otherHash, _, otherErr := hashFile(otherPath)
	return err == nil && otherErr == nil && hash == otherHash
}

// copyDot makes one file the same as in another folder, also when it isn't there.
func copyDot(from string, to string, name string) error {
	data, found := readDotBytes(from, name)
	if !found {
		return removeDot(to, name)
	}
	return writeDot(to, name, data)
}

// replaceDots makes the whole .office folder the same as in another folder.
func replaceDots(from string, to string) error {
	if err := os.MkdirAll(to, 0700); err != nil {
		return err
	}
	for _, name := range joinLists(listDot(from, dotDir), listDot(to, dotDir)) {
		if sameDot(from, to, name) {
			continue
		}
		if err := copyDot(from, to, name); err != nil {
			return err
		}
	}
	return nil
}

func joinLists(lists ...[]string) []string {
	rtn := slices.Concat(lists...)
	slices.Sort(rtn)
	return slices.Compact(rtn)
}

// firstTitle is how a file calls itself in its first lines.
func firstTitle(text string) string {
	if strings.HasPrefix(text, "---\n") {
		if _, rest, found := strings.Cut(text[4:], "\n---\n"); found {
			text = rest
		}
	}
	for idx, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if title := strings.TrimSpace(strings.TrimLeft(line, "#")); title != "" && title != line {
			return firstLine(title, 120)
		}
		if idx > 20 {
			break
		}
	}
	return ""
}

func cleanRules(text string) string {
	text = strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
	if rest, found := strings.CutPrefix(text, rulesTitle); found {
		return strings.TrimSpace(rest)
	}
	return text
}

func readRules(dir string) string {
	return cleanRules(readDot(dir, rulesPath))
}

func hashRules(rules string) string {
	if rules == "" {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte(rules)))
}

func checkRules(rules string) error {
	if utf8.RuneCountInString(rules) > maxRulesLen {
		return errors.New("the rules of this project are too long. Shorten them in the lobby")
	}
	if isSecretText(rules) {
		return errors.New("there is a password or a key in the rules. Take it out, because every agent reads them")
	}
	return nil
}

func isSecretText(text string) bool {
	return slices.ContainsFunc(strings.Split(text, "\n"), isSecretLine)
}

// saveRules is only for the user, so what they write counts as accepted.
func saveRules(dir string, rules string) error {
	rules = cleanRules(rules)
	if err := checkRules(rules); err != nil {
		return err
	}
	var err error
	if rules == "" {
		err = removeDot(dir, rulesPath)
	} else {
		err = writeDot(dir, rulesPath, []byte(rulesTitle+"\n\n"+rules+"\n"))
	}
	if err != nil {
		return err
	}
	return acceptRules(dir, hashRules(rules))
}

func acceptRules(dir string, hash string) error {
	_, err := updateProject(dir, func(project *projectMemory) error {
		project.RulesHash = hash
		return nil
	})
	return err
}

// checkAccepted makes sure that the user saw the rules that the agents will follow, because somebody else can have
// written them.
func checkAccepted(dir string, accepted string) (string, error) {
	rules := readRules(dir)
	hash := hashRules(rules)
	if hash == "" || hash == loadProject(dir).RulesHash {
		return rules, checkRules(rules)
	}
	if hash != accepted {
		return "", errors.New("the rules of this project are new or changed. Read them in the lobby before you start")
	}
	if err := checkRules(rules); err != nil {
		return "", err
	}
	return rules, acceptRules(dir, hash)
}

func getExcludeFile(ctx context.Context, dir string) (string, error) {
	name, err := gitLine(ctx, dir, "rev-parse", "--git-path", "info/exclude")
	if err != nil || filepath.IsAbs(name) {
		return name, err
	}
	return filepath.Join(dir, name), nil
}

// readKept says if Git leaves the folder out, and why the user can't change that here.
func readKept(ctx context.Context, dir string) (local bool, kept string) {
	if files, _ := gitLine(ctx, dir, "ls-files", "--", dotDir); files != "" {
		return false, wshrpc.OfficeKept_Tracked
	}
	source, _ := gitLine(ctx, dir, "check-ignore", "-v", "--no-index", rulesPath)
	if source == "" {
		return false, ""
	}
	if strings.Contains(source, "info/exclude:") {
		return true, ""
	}
	return true, wshrpc.OfficeKept_Ignored
}

// applyLocal tells Git what the user chose. The file is only in this copy of the repository, so nobody else is affected.
func applyLocal(ctx context.Context, dir string, local bool) error {
	isLocal, kept := readKept(ctx, dir)
	if kept != "" || isLocal == local {
		return nil
	}
	fileName, err := getExcludeFile(ctx, dir)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(fileName)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	lines := slices.DeleteFunc(strings.Split(strings.TrimRight(string(data), "\n"), "\n"), func(line string) bool {
		line = strings.TrimSpace(line)
		return line == excludeLine || line == excludeNote
	})
	if local {
		lines = append(lines, excludeNote, excludeLine)
	}
	if err := os.MkdirAll(filepath.Dir(fileName), 0755); err != nil {
		return err
	}
	return fileutil.AtomicWriteFile(fileName, []byte(strings.TrimLeft(strings.Join(lines, "\n"), "\n")+"\n"), 0644)
}

func listMemory(dir string) []*wshrpc.OfficeMemoryFile {
	var rtn []*wshrpc.OfficeMemoryFile
	for _, name := range joinLists(listDot(dir, memoryPath), listDot(dir, docsPath)) {
		if !strings.HasPrefix(name, deliveriesPath+"/") {
			rtn = append(rtn, &wshrpc.OfficeMemoryFile{Path: name, Title: firstTitle(readDot(dir, name))})
		}
	}
	return rtn
}

func makeMemory(ctx context.Context, project *projectFolder) *wshrpc.OfficeMemory {
	root := project.root
	saved := loadProject(root)
	rtn := &wshrpc.OfficeMemory{Rules: readRules(root), Files: listMemory(root), Docs: listDocs(root), Local: saved.Local, Deliveries: len(listDot(root, deliveriesPath)), Catalog: makeCatalog(root, saved, chooseRepos(project.repos, saved.SkipRepos)), Team: readProjectTeam(root, saved)}
	rtn.RulesHash = hashRules(rtn.Rules)
	switch {
	case rtn.RulesHash == "" || rtn.RulesHash == saved.RulesHash:
	case saved.RulesHash == "":
		rtn.RulesState = wshrpc.OfficeRules_New
	default:
		rtn.RulesState = wshrpc.OfficeRules_Changed
	}
	if !project.isRepo {
		return rtn
	}
	local, kept := readKept(ctx, root)
	if rtn.Kept = kept; kept != "" || local {
		rtn.Local = local
	}
	return rtn
}

func findOpenProject(ctx context.Context, dir string) (*projectFolder, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	return findProject(ctx, dir)
}

// SaveMemory writes what the user changed in the lobby into their own folder.
func SaveMemory(ctx context.Context, data wshrpc.CommandOfficeSaveMemoryData) (*wshrpc.OfficeMemory, error) {
	project, err := findOpenProject(ctx, data.Dir)
	if err != nil {
		return nil, err
	}
	if err := refreshMirror(ctx, project.root); err != nil {
		return nil, err
	}
	if data.Rules != nil {
		if err := saveRules(project.root, *data.Rules); err != nil {
			return nil, err
		}
	}
	if len(data.Docs) > 0 {
		if err := saveDocs(project.root, data.Docs); err != nil {
			return nil, err
		}
	}
	if data.Local != nil {
		if _, err := updateProject(project.root, func(saved *projectMemory) error {
			saved.Local = *data.Local
			return nil
		}); err != nil {
			return nil, err
		}
		if project.isRepo {
			if err := applyLocal(ctx, project.root, *data.Local); err != nil {
				return nil, err
			}
		}
		if err := setRemoteLocal(ctx, project.root, *data.Local); err != nil {
			return nil, err
		}
	}
	if data.ShareTeam != nil {
		if err := shareTeam(project.root, *data.ShareTeam); err != nil {
			return nil, err
		}
	}
	if data.TeamSeen != "" {
		if err := rememberTeam(project.root, data.TeamSeen); err != nil {
			return nil, err
		}
	}
	if data.SkipRepos != nil {
		if _, err := updateProject(project.root, func(saved *projectMemory) error {
			saved.SkipRepos = *data.SkipRepos
			return nil
		}); err != nil {
			return nil, err
		}
	}
	if len(data.Servers) > 0 || data.OwnConfig != nil {
		if _, err := updateProject(project.root, func(saved *projectMemory) error {
			for name, isAllowed := range data.Servers {
				saved.allowServer(project.root, name, isAllowed)
			}
			if data.OwnConfig != nil {
				saved.OwnConfig = *data.OwnConfig
			}
			return nil
		}); err != nil {
			return nil, err
		}
	}
	if err := pushDots(ctx, project.root); err != nil {
		return nil, err
	}
	return makeMemory(ctx, project), nil
}

// ListOtherProjects is for bringing rules and documents along to a project.
func ListOtherProjects(ctx context.Context, dir string) ([]*wshrpc.OfficeOtherProject, error) {
	project, err := findOpenProject(ctx, dir)
	if err != nil {
		return nil, err
	}
	roots, err := listProjects()
	if err != nil {
		return nil, err
	}
	rtn := []*wshrpc.OfficeOtherProject{}
	for _, root := range roots {
		if root == project.root {
			continue
		}
		other := &wshrpc.OfficeOtherProject{Root: root, Remote: remoteSpec(root), Rules: readRules(root), Files: listMemory(root)}
		if other.Rules == "" && len(other.Files) == 0 {
			continue
		}
		for _, file := range other.Files {
			file.Exists = fileExists(filepath.Join(project.root, filepath.FromSlash(file.Path)))
		}
		rtn = append(rtn, other)
	}
	return rtn, nil
}

// joinRules adds the lines that aren't there yet.
func joinRules(rules string, more string) string {
	lines := strings.Split(rules, "\n")
	for _, line := range strings.Split(more, "\n") {
		if strings.TrimSpace(line) != "" && !slices.Contains(lines, line) {
			lines = append(lines, line)
		}
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}

// BringMemory copies what the user picked and never replaces a file.
func BringMemory(ctx context.Context, data wshrpc.CommandOfficeBringMemoryData) (*wshrpc.OfficeMemory, error) {
	project, err := findOpenProject(ctx, data.Dir)
	if err != nil {
		return nil, err
	}
	roots, err := listProjects()
	if err != nil {
		return nil, err
	}
	if !slices.Contains(roots, data.From) {
		return nil, errors.New("the office doesn't know this project")
	}
	if err := refreshMirror(ctx, project.root); err != nil {
		return nil, err
	}
	files := listMemory(data.From)
	for _, name := range data.Files {
		if !slices.ContainsFunc(files, func(file *wshrpc.OfficeMemoryFile) bool { return file.Path == name }) {
			return nil, fmt.Errorf("%s isn't there anymore", name)
		}
		if fileExists(filepath.Join(project.root, filepath.FromSlash(name))) {
			return nil, fmt.Errorf("this project already has %s", name)
		}
	}
	for _, name := range data.Files {
		if err := copyDot(data.From, project.root, name); err != nil {
			return nil, err
		}
	}
	if data.Rules {
		if err := saveRules(project.root, joinRules(readRules(project.root), readRules(data.From))); err != nil {
			return nil, err
		}
	}
	if err := pushDots(ctx, project.root); err != nil {
		return nil, err
	}
	return makeMemory(ctx, project), nil
}

// With the folder out of Git, the office itself carries it to the team's copy and back.

func dotStartDir(run *wshrpc.OfficeRun) string {
	return filepath.Join(getRunDir(run.RunId), "office-start")
}

func dotPausedDir(run *wshrpc.OfficeRun) string {
	return filepath.Join(getRunDir(run.RunId), "office-paused")
}

func placeDots(run *wshrpc.OfficeRun) error {
	if !run.Local {
		return nil
	}
	start, paused := dotStartDir(run), dotPausedDir(run)
	if !fileExists(start) {
		if err := replaceDots(run.Dir, start); err != nil {
			return err
		}
	}
	if fileExists(paused) {
		if err := replaceDots(paused, run.Worktree); err != nil {
			return err
		}
		return os.RemoveAll(paused)
	}
	return replaceDots(start, run.Worktree)
}

// takeDotsAway leaves the copy for another goal.
func takeDotsAway(run *wshrpc.OfficeRun, keep bool) error {
	if !run.Local {
		return nil
	}
	if keep {
		if err := replaceDots(run.Worktree, dotPausedDir(run)); err != nil {
			return err
		}
	}
	return os.RemoveAll(filepath.Join(run.Worktree, dotDir))
}

// returnDots brings the changes of the team into the user's folder. What the user changed meanwhile stays, and the
// team's version goes next to it. Those names are returned.
func returnDots(run *wshrpc.OfficeRun) ([]string, error) {
	start := dotStartDir(run)
	var beside []string
	for _, name := range joinLists(listDot(start, dotDir), listDot(run.Worktree, dotDir)) {
		if sameDot(start, run.Worktree, name) || sameDot(run.Dir, run.Worktree, name) {
			continue
		}
		if sameDot(start, run.Dir, name) {
			if err := copyDot(run.Worktree, run.Dir, name); err != nil {
				return beside, err
			}
			continue
		}
		data, found := readDotBytes(run.Worktree, name)
		if !found {
			continue
		}
		ext := path.Ext(name)
		name = strings.TrimSuffix(name, ext) + ".from-office" + ext
		if err := writeDot(run.Dir, name, data); err != nil {
			return beside, err
		}
		beside = append(beside, name)
	}
	// what comes from now on is compared with this delivery
	return beside, replaceDots(run.Worktree, start)
}

// guardDots puts back what only the user, or only the main agent at the end, may change.
func guardDots(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	var restored []string
	for _, name := range []string{rulesPath, mapPath, teamPath} {
		var data []byte
		var found bool
		if run.Local {
			data, found = readDotBytes(dotStartDir(run), name)
		} else {
			base := run.BaseCommit
			if run.MergeParent != "" {
				base = run.MergeParent
			}
			if entry, err := gitLine(ctx, run.Worktree, "ls-tree", "--full-tree", base, "--", name); err != nil {
				return nil, err
			} else if entry != "" {
				// with the line endings that this computer uses
				out, err := runGit(ctx, run.Worktree, "cat-file", "--filters", base+":"+name)
				if err != nil {
					return nil, err
				}
				data, found = []byte(out), true
			}
		}
		now, isThere := readDotBytes(run.Worktree, name)
		if found == isThere && bytes.Equal(data, now) {
			continue
		}
		var err error
		if found {
			err = writeDot(run.Worktree, name, data)
		} else {
			err = removeDot(run.Worktree, name)
		}
		if err != nil {
			return nil, err
		}
		restored = append(restored, name)
	}
	return restored, nil
}

func deliveryName(run *wshrpc.OfficeRun) string {
	return fmt.Sprintf("%s/%s-%s-%s.md", deliveriesPath, time.UnixMilli(run.CreatedTs).Format("2006-01-02"), makeSlug(run.Goal), run.RunId[:min(6, len(run.RunId))])
}

// writeDelivery keeps what the next team should know about this goal. It costs no tokens, because it comes from the report.
func writeDelivery(run *wshrpc.OfficeRun) error {
	text := "# " + firstLine(run.Goal, 100) + "\n"
	if run.Report != nil {
		text += "\n" + formatReport(run.Report) + "\n"
	} else if run.Plan != nil {
		text += "\n" + run.Plan.Summary + "\n"
	}
	text += formatPlanChanges(run)
	name := deliveryName(run)
	if err := writeDot(run.Worktree, name, []byte(hideValues(text, envSecrets(run.Dir)))); err != nil {
		return err
	}
	names := listDot(run.Worktree, deliveriesPath)
	for idx := 0; idx < len(names)-maxDeliveries; idx++ {
		if names[idx] == name {
			continue
		}
		if err := removeDot(run.Worktree, names[idx]); err != nil {
			return err
		}
	}
	return nil
}
