// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/util/fileutil"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Files such as .env hold the user's passwords. The agents never get them: they stay out of the copies of the project,
// and only lie there while the office runs a command that needs them. What such a command prints goes through here
// first, so that no value reaches an agent, the screen or the files of the goal.

const (
	maxEnvFiles     = 30
	maxEnvFileBytes = 256 * 1024
	maxEnvDepth     = 6
	envCacheTime    = 5 * time.Second

	envPlacesFileName = "envplaces.json"
	minSecretLen      = 6
	hiddenValue       = "[hidden]"
)

var envNameRe = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_.]*$`)
var bareValueRe = regexp.MustCompile(`^[A-Za-z0-9_./:@%+,-]*$`)
var envLineRe = regexp.MustCompile(`^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$`)

// Values that say nothing. Hiding them would only make the output of a command hard to read.
var plainValueRe = regexp.MustCompile(`(?i)^(true|false|null|none|localhost|development|production|staging|testing|default|disabled|enabled|postgres|https?://(localhost|127\.0\.0\.1)(:\d+)?/?|\d{1,8}|[\d.]+)$`)

// The name of an app or an address is no secret, and hiding it would hide half of the project.
var secretNameRe = regexp.MustCompile(`(?i)pass|pwd|secret|token|key|credential|auth|private|salt|cert|signature|webhook|dsn|session|cookie|jwt`)
var urlPasswordRe = regexp.MustCompile(`://[^/\s:@]*:([^/\s@]+)@`)
var randomValueRe = regexp.MustCompile(`^[A-Za-z0-9+/=_-]{24,}$`)

type envVar struct {
	name  string
	value string
}

// envFileCacheType saves looking through a large project for every task that is handed out.
type envFileCacheType struct {
	lock  sync.Mutex
	files map[string][]string
	times map[string]time.Time
}

var envFileCache = &envFileCacheType{files: make(map[string][]string), times: make(map[string]time.Time)}

func (ec *envFileCacheType) get(dir string) []string {
	ec.lock.Lock()
	defer ec.lock.Unlock()
	if time.Since(ec.times[dir]) >= envCacheTime {
		ec.files[dir] = searchEnvFiles(dir)
		ec.times[dir] = time.Now()
	}
	return slices.Clone(ec.files[dir])
}

func (ec *envFileCacheType) forget(dir string) {
	ec.lock.Lock()
	defer ec.lock.Unlock()
	delete(ec.times, dir)
}

// findEnvFiles returns the paths of the files with values, relative to the folder.
func findEnvFiles(dir string) []string {
	if isRemote(dir) {
		return slices.Sorted(maps.Keys(remotes.getEnv(dir)))
	}
	return envFileCache.get(dir)
}

func searchEnvFiles(dir string) []string {
	var rtn []string
	filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, relErr := filepath.Rel(dir, path)
		if relErr != nil {
			return nil
		}
		if entry.IsDir() {
			if entry.Name() == ".git" || slices.Contains(packageDirs, entry.Name()) || strings.Count(rel, string(filepath.Separator)) >= maxEnvDepth {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.Type().IsRegular() && officeguard.IsEnvFile(entry.Name()) {
			rtn = append(rtn, filepath.ToSlash(rel))
		}
		if len(rtn) >= maxEnvFiles {
			return filepath.SkipAll
		}
		return nil
	})
	return rtn
}

// parseEnv reads what the usual loaders of these files do: one variable for each line, and quotes that can go on over
// several lines.
func parseEnv(text string) []envVar {
	var rtn []envVar
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	for i := 0; i < len(lines); i++ {
		match := envLineRe.FindStringSubmatch(lines[i])
		if match == nil {
			continue
		}
		value := strings.TrimSpace(match[2])
		if value != "" && strings.ContainsRune("\"'`", rune(value[0])) {
			quote := value[:1]
			value = value[1:]
			for !strings.Contains(value, quote) && i+1 < len(lines) {
				i++
				value += "\n" + lines[i]
			}
			value, _, _ = strings.Cut(value, quote)
		} else if comment := strings.Index(value, " #"); comment >= 0 {
			value = strings.TrimSpace(value[:comment])
		}
		rtn = append(rtn, envVar{name: match[1], value: value})
	}
	return rtn
}

func readEnvFile(path string) []envVar {
	if finfo, err := os.Stat(path); err != nil || finfo.Size() > maxEnvFileBytes {
		return nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	return parseEnv(string(data))
}

// readProjectEnv reads one of the files that findEnvFiles returns.
func readProjectEnv(projectDir string, name string) []envVar {
	if isRemote(projectDir) {
		return parseEnv(string(remotes.getEnv(projectDir)[name]))
	}
	return readEnvFile(filepath.Join(projectDir, filepath.FromSlash(name)))
}

func isRandom(value string) bool {
	return randomValueRe.MatchString(value) && strings.ContainsAny(value, "0123456789") && strings.ContainsFunc(value, unicode.IsLetter)
}

// secretParts returns what has to stay hidden in a value.
func secretParts(item envVar) []string {
	if match := urlPasswordRe.FindStringSubmatch(item.value); match != nil {
		return []string{item.value, match[1]}
	}
	if secretNameRe.MatchString(item.name) || isRandom(item.value) {
		return append(strings.Split(item.value, "\n"), item.value)
	}
	return nil
}

// envSecrets are the values that must not leave the files, the longest ones first, because one can be part of another.
func envSecrets(dir string) []string {
	var rtn []string
	if err := needRemoteEnv(context.Background(), dir); err != nil {
		log.Printf("[office] error reading the files with passwords from the server: %v\n", err)
	}
	for _, name := range findEnvFiles(dir) {
		public := make(map[string]bool)
		if example := findExample(dir, name); example != "" {
			for _, item := range readEnvFile(filepath.Join(dir, filepath.FromSlash(example))) {
				public[item.value] = true
			}
		}
		for _, item := range readProjectEnv(dir, name) {
			for _, value := range secretParts(item) {
				value = strings.TrimSpace(value)
				if len(value) >= minSecretLen && !public[value] && !plainValueRe.MatchString(value) && !slices.Contains(rtn, value) {
					rtn = append(rtn, value)
				}
			}
		}
	}
	slices.SortStableFunc(rtn, func(a string, b string) int { return len(b) - len(a) })
	return rtn
}

func hideValues(text string, secrets []string) string {
	for _, value := range secrets {
		text = strings.ReplaceAll(text, value, hiddenValue)
	}
	return secretRe.ReplaceAllString(text, hiddenValue)
}

type envPlace struct {
	users int
	files []string
}

type envPlacesType struct {
	lock   sync.Mutex
	places map[string]*envPlace // by the folder of the copy
}

var envPlaces = &envPlacesType{places: make(map[string]*envPlace)}

// put copies the files with values into a copy of the project, until the last command that needs them ends.
func (ep *envPlacesType) put(projectDir string, copyDir string) error {
	ep.lock.Lock()
	defer ep.lock.Unlock()
	place := ep.places[copyDir]
	if place == nil {
		place = &envPlace{}
		ep.places[copyDir] = place
	}
	place.users++
	if place.users > 1 {
		return nil
	}
	for _, name := range findEnvFiles(projectDir) {
		target := filepath.Join(copyDir, filepath.FromSlash(name))
		if fileExists(target) {
			// the project keeps this one in Git
			continue
		}
		data, err := os.ReadFile(filepath.Join(projectDir, filepath.FromSlash(name)))
		if err != nil {
			return fmt.Errorf("couldn't read %s: %w", name, err)
		}
		if finfo, err := os.Stat(filepath.Dir(target)); err != nil || !finfo.IsDir() {
			// a part of the project that this copy doesn't have
			continue
		}
		place.files = append(place.files, target)
		// before the file is there, or a crash in between would leave it behind
		ep.save_nolock()
		if err := os.WriteFile(target, data, 0600); err != nil {
			return fmt.Errorf("couldn't use %s: %w", name, err)
		}
	}
	return nil
}

// list returns what lies in a copy now, relative to it.
func (ep *envPlacesType) list(copyDir string) []string {
	ep.lock.Lock()
	defer ep.lock.Unlock()
	place := ep.places[copyDir]
	if place == nil {
		return nil
	}
	var rtn []string
	for _, path := range place.files {
		if rel, err := filepath.Rel(copyDir, path); err == nil {
			rtn = append(rtn, filepath.ToSlash(rel))
		}
	}
	return rtn
}

func (ep *envPlacesType) drop(copyDir string) {
	ep.lock.Lock()
	defer ep.lock.Unlock()
	place := ep.places[copyDir]
	if place == nil {
		return
	}
	place.users--
	if place.users > 0 {
		return
	}
	for _, path := range place.files {
		os.Remove(path)
	}
	delete(ep.places, copyDir)
	ep.save_nolock()
}

// save_nolock notes what has to be removed if the app is killed now.
func (ep *envPlacesType) save_nolock() {
	fileName := filepath.Join(getOfficeDir(), envPlacesFileName)
	var files []string
	for _, place := range ep.places {
		files = append(files, place.files...)
	}
	if len(files) == 0 {
		os.Remove(fileName)
		return
	}
	data, _ := json.Marshal(files)
	os.MkdirAll(getOfficeDir(), 0700)
	if err := fileutil.AtomicWriteFile(fileName, data, 0600); err != nil {
		log.Printf("[office] error saving the list of env files: %v\n", err)
	}
}

// endEnvPlaces removes what a crash left behind. It must run before anything new starts.
func endEnvPlaces() {
	fileName := filepath.Join(getOfficeDir(), envPlacesFileName)
	data, err := os.ReadFile(fileName)
	if err != nil {
		return
	}
	var files []string
	json.Unmarshal(data, &files)
	for _, path := range files {
		if officeguard.IsEnvFile(path) {
			os.Remove(path)
		}
	}
	os.Remove(fileName)
}

// dropLeftEnv removes the files with values that a crash left in a copy, or that an agent made there.
func dropLeftEnv(ctx context.Context, copyDir string) {
	for _, name := range searchEnvFiles(copyDir) {
		if tracked, err := gitLine(ctx, copyDir, "ls-files", "--", ":(top,literal)"+name); err == nil && tracked == "" {
			os.Remove(filepath.Join(copyDir, filepath.FromSlash(name)))
		}
	}
}

// runInProject runs a command of the project as the user would, with the files that have the passwords. No value of
// them is left in the output.
func runInProject(ctx context.Context, run *wshrpc.OfficeRun, cmdStr string, timeout time.Duration) *wshrpc.OfficeTestResult {
	return runInProjectTo(ctx, run, cmdStr, timeout, &tailBuffer{})
}

func runInProjectTo(ctx context.Context, run *wshrpc.OfficeRun, cmdStr string, timeout time.Duration, output *tailBuffer) *wshrpc.OfficeTestResult {
	if isRemote(run.Dir) {
		result := runOnServer(ctx, run, cmdStr, timeout, output)
		result.Output = hideValues(result.Output, envSecrets(run.Dir))
		return result
	}
	secrets := envSecrets(run.Dir)
	defer envPlaces.drop(run.Worktree)
	if err := envPlaces.put(run.Dir, run.Worktree); err != nil {
		return &wshrpc.OfficeTestResult{Output: err.Error()}
	}
	result := runUserCommandTo(ctx, workDir(run), cmdStr, timeout, output)
	result.Output = hideValues(result.Output, secrets)
	return result
}

func findExample(dir string, name string) string {
	for _, suffix := range []string{".example", "-example", ".sample", ".template", ".dist"} {
		if path := filepath.Join(dir, filepath.FromSlash(name)+suffix); fileExists(path) {
			return name + suffix
		}
	}
	return ""
}

func envNames(vars []envVar) []string {
	var rtn []string
	for _, item := range vars {
		if !slices.Contains(rtn, item.name) {
			rtn = append(rtn, item.name)
		}
	}
	return rtn
}

// makeEnvSection tells an agent which names there are, and never a value.
func makeEnvSection(run *wshrpc.OfficeRun) []string {
	var items []string
	for _, name := range findEnvFiles(run.Dir) {
		names := envNames(readProjectEnv(run.Dir, name))
		text := fmt.Sprintf("%s, without an example file. Its names: %s", name, strings.Join(names, ", "))
		if example := findExample(run.Worktree, name); example != "" {
			known := envNames(readEnvFile(filepath.Join(run.Worktree, filepath.FromSlash(example))))
			missing := slices.DeleteFunc(names, func(item string) bool { return slices.Contains(known, item) })
			text = fmt.Sprintf("%s, with the example %s", name, example)
			if len(missing) > 0 {
				text += ". Names that the example doesn't have: " + strings.Join(missing, ", ")
			}
		}
		items = append(items, text)
	}
	if len(items) == 0 {
		return nil
	}
	return []string{"# Files with passwords\nThe user has these, and you can't open them. Commands that you run with run_command use them:\n" + bulletList(items)}
}

// findLeaks returns the files of a change that have a value from the user's files.
func findLeaks(files []*changedFile, secrets []string) []string {
	var rtn []string
	for _, file := range files {
		if slices.ContainsFunc(file.added, func(line string) bool {
			return slices.ContainsFunc(secrets, func(value string) bool { return strings.Contains(line, value) })
		}) {
			rtn = append(rtn, file.name)
		}
	}
	return rtn
}

func quoteEnv(value string) string {
	if bareValueRe.MatchString(value) {
		return value
	}
	if !strings.Contains(value, "'") {
		return "'" + value + "'"
	}
	return "\"" + strings.NewReplacer("\\", "\\\\", "\"", "\\\"", "\n", "\\n").Replace(value) + "\""
}

// changeEnvText sets and removes variables and leaves every other line as it is.
func changeEnvText(text string, set []envVar, remove []string) string {
	lines := strings.Split(strings.TrimRight(strings.ReplaceAll(text, "\r\n", "\n"), "\n"), "\n")
	if text == "" {
		lines = nil
	}
	pending := slices.Clone(set)
	var rtn []string
	for i := 0; i < len(lines); i++ {
		match := envLineRe.FindStringSubmatch(lines[i])
		if match == nil {
			rtn = append(rtn, lines[i])
			continue
		}
		last := i
		value := strings.TrimSpace(match[2])
		if value != "" && strings.ContainsRune("\"'`", rune(value[0])) && !strings.Contains(value[1:], value[:1]) {
			for last+1 < len(lines) {
				last++
				if strings.Contains(lines[last], value[:1]) {
					break
				}
			}
		}
		idx := slices.IndexFunc(pending, func(item envVar) bool { return item.name == match[1] })
		switch {
		case idx >= 0:
			rtn = append(rtn, match[1]+"="+quoteEnv(pending[idx].value))
			pending = slices.Delete(pending, idx, idx+1)
		case !slices.Contains(remove, match[1]):
			rtn = append(rtn, lines[i:last+1]...)
		}
		i = last
	}
	for _, item := range pending {
		rtn = append(rtn, item.name+"="+quoteEnv(item.value))
	}
	return strings.Join(rtn, "\n") + "\n"
}

// resolveEnvPath only accepts a file with values inside the project, and never one behind a link.
func resolveEnvPath(projectDir string, name string) (string, error) {
	name = filepath.ToSlash(filepath.Clean(filepath.FromSlash(strings.ReplaceAll(strings.TrimSpace(name), `\`, "/"))))
	if !filepath.IsLocal(filepath.FromSlash(name)) || !officeguard.IsEnvFile(name) {
		return "", fmt.Errorf("file must be the path of a file such as .env, from the main folder of the project")
	}
	path := filepath.Join(projectDir, filepath.FromSlash(name))
	folder, err := filepath.EvalSymlinks(filepath.Dir(path))
	if err != nil {
		return "", fmt.Errorf("the folder of %s doesn't exist in the user's project", name)
	}
	root, err := filepath.EvalSymlinks(projectDir)
	if err != nil {
		return "", err
	}
	if rel, err := filepath.Rel(root, folder); err != nil || !filepath.IsLocal(rel) {
		return "", fmt.Errorf("%s is outside of the project", name)
	}
	if finfo, err := os.Lstat(path); err == nil && !finfo.Mode().IsRegular() {
		return "", fmt.Errorf("%s isn't a normal file", name)
	}
	return name, nil
}

func writeEnvFile(projectDir string, name string, set []envVar, remove []string) error {
	name, err := resolveEnvPath(projectDir, name)
	if err != nil {
		return err
	}
	if isRemote(projectDir) {
		return writeRemoteEnv(projectDir, name, changeEnvText(string(remotes.getEnv(projectDir)[name]), set, remove))
	}
	path := filepath.Join(projectDir, filepath.FromSlash(name))
	perm := os.FileMode(0600)
	data, err := os.ReadFile(path)
	if err == nil {
		if finfo, statErr := os.Stat(path); statErr == nil {
			perm = finfo.Mode().Perm()
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	defer envFileCache.forget(projectDir)
	return fileutil.AtomicWriteFile(path, []byte(changeEnvText(string(data), set, remove)), perm)
}
