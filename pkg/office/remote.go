// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha1"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/remote"
	"github.com/spdan93/nyxterm/pkg/remote/conncontroller"
	"github.com/spdan93/nyxterm/pkg/wconfig"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A project on a server. The agents work on this computer, where their programs and accounts are, on a mirror of the
// project that Git fills through the user's own connection. What the project itself runs, such as its tests, runs on the
// server, where its programs, its data and its passwords are. The mirror has no passwords: their values are only in
// memory, to hide them from what a command prints.

const (
	remotePrefix       = "ssh://"
	mirrorsDir         = "ssh"
	remotesFileName    = "remotes.json"
	remoteSyncTimeout  = 20 * time.Minute
	remoteConnTimeout  = 90 * time.Second
	remoteCheckEvery   = 5 * time.Minute
	refPicture         = "refs/nyxterm/picture"
	remoteHeaderEnd    = "=====\n"
	maxRemoteHeader    = 16 * 1024 * 1024
	remoteExitNoDir    = 41
	remoteExitNoGit    = 42
	remoteExitMerging  = 43
	remoteExitChanged  = 44
	remoteExitBlocked  = 45
	remoteExitTooBroad = 46
	remoteExitOldGit   = 47
	remoteWorkRef      = "refs/nyxterm/work/"
)

//go:embed remote.sh
var remoteScript string

var errRemoteChanged = errors.New("files on the server changed")

type remoteProject struct {
	Conn string `json:"conn"`
	Dir  string `json:"dir"` // the main folder of the project on the server
}

// spec is how the user writes it.
func (rp *remoteProject) spec() string {
	return remotePrefix + rp.Conn + "/" + strings.TrimPrefix(rp.Dir, "/")
}

func remoteSpec(mirror string) string {
	if project := remotes.get(mirror); project != nil {
		return project.spec()
	}
	return ""
}

// remoteBook knows which mirror belongs to which server, and keeps what must not be on the disk.
type remoteBook struct {
	lock     sync.Mutex
	projects map[string]*remoteProject    // by mirror
	specs    map[string]string            // the folder in a mirror, by what the user typed
	env      map[string]map[string][]byte // files with passwords, by mirror
	large    map[string][]string          // files that are only on the server, by mirror
	sent     map[string]string            // the last tree in a copy on the server
	checked  map[string]time.Time
	syncs    map[string]*sync.Mutex
}

var remotes = makeRemoteBook()

func makeRemoteBook() *remoteBook {
	return &remoteBook{specs: make(map[string]string), env: make(map[string]map[string][]byte), sent: make(map[string]string), large: make(map[string][]string),
		checked: make(map[string]time.Time), syncs: make(map[string]*sync.Mutex)}
}

func (rb *remoteBook) load_nolock() {
	if rb.projects != nil {
		return
	}
	rb.projects = make(map[string]*remoteProject)
	if data, err := os.ReadFile(filepath.Join(getOfficeDir(), remotesFileName)); err == nil {
		json.Unmarshal(data, &rb.projects)
	}
}

func (rb *remoteBook) get(mirror string) *remoteProject {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.load_nolock()
	return rb.projects[mirror]
}

func (rb *remoteBook) set(mirror string, project *remoteProject) {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.load_nolock()
	if old := rb.projects[mirror]; old != nil && *old == *project {
		return
	}
	rb.projects[mirror] = project
	saveOfficeFile(remotesFileName, rb.projects)
}

func (rb *remoteBook) getSpec(spec string) string {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	return rb.specs[spec]
}

func (rb *remoteBook) setSpec(spec string, dir string) {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.specs[spec] = dir
}

func (rb *remoteBook) getEnv(mirror string) map[string][]byte {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	return rb.env[mirror]
}

func (rb *remoteBook) setEnv(mirror string, files map[string][]byte) {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.env[mirror] = files
}

func (rb *remoteBook) getLarge(mirror string) []string {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	return rb.large[mirror]
}

func (rb *remoteBook) setLarge(mirror string, files []string) {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.large[mirror] = files
}

func (rb *remoteBook) forget(mirror string) {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.load_nolock()
	delete(rb.projects, mirror)
	maps.DeleteFunc(rb.specs, func(spec string, dir string) bool {
		return dir == mirror || strings.HasPrefix(dir, mirror+string(filepath.Separator))
	})
	saveOfficeFile(remotesFileName, rb.projects)
}

func (rb *remoteBook) getSent(copyDir string) string {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	return rb.sent[copyDir]
}

func (rb *remoteBook) setSent(copyDir string, tree string) {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.sent[copyDir] = tree
}

// isDue says if it is time to look at the server again, and notes that it happens now.
func (rb *remoteBook) isDue(mirror string) bool {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	if time.Since(rb.checked[mirror]) < remoteCheckEvery {
		return false
	}
	rb.checked[mirror] = time.Now()
	return true
}

// lockFor keeps two goals from filling the same mirror or the same copy together.
func (rb *remoteBook) lockFor(dir string) *sync.Mutex {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	if rb.syncs[dir] == nil {
		rb.syncs[dir] = &sync.Mutex{}
	}
	return rb.syncs[dir]
}

func (rb *remoteBook) list() []string {
	rb.lock.Lock()
	defer rb.lock.Unlock()
	rb.load_nolock()
	return slices.Sorted(maps.Keys(rb.projects))
}

func isRemote(dir string) bool {
	return remotes.get(dir) != nil
}

// parseRemote splits ssh://user@host/path/to/project. The path can start in the user's folder, as in ssh://host/~/project.
func parseRemote(spec string) (*remoteProject, error) {
	conn, dir, found := strings.Cut(strings.TrimPrefix(strings.TrimSpace(spec), remotePrefix), "/")
	if !found || conn == "" || strings.TrimSpace(dir) == "" {
		return nil, errors.New("Enter the connection and the full path of the project on the server.")
	}
	if dir != "~" && !strings.HasPrefix(dir, "~/") {
		dir = path.Clean("/" + dir)
	}
	return &remoteProject{Conn: conn, Dir: dir}, nil
}

type remoteResult struct {
	stdout io.Reader
	wait   func() error // the exit code comes as an exitCoder
}

type exitCoder interface {
	ExitStatus() int
}

// startRemote is replaced in tests, which have no server.
var startRemote = func(ctx context.Context, conn string, cmd string, stdin io.Reader, stderr io.Writer) (*remoteResult, error) {
	connCtx, cancelFn := context.WithTimeout(ctx, remoteConnTimeout)
	defer cancelFn()
	opts, err := remote.ParseOpts(conn)
	if err != nil {
		return nil, err
	}
	sshConn := conncontroller.GetConn(opts)
	if sshConn != nil && sshConn.DeriveConnStatus().Status == conncontroller.Status_Error {
		// an earlier try failed, and this one can go better
		err = sshConn.Connect(connCtx, &wconfig.ConnKeywords{})
	} else {
		err = conncontroller.EnsureConnection(connCtx, conn)
	}
	if err != nil {
		return nil, fmt.Errorf("couldn't connect to %s: %w", conn, err)
	}
	if sshConn == nil || sshConn.GetClient() == nil {
		return nil, fmt.Errorf("couldn't connect to %s: %w", conn, errors.New("no connection"))
	}
	session, err := sshConn.GetClient().NewSession()
	if err != nil {
		return nil, fmt.Errorf("couldn't connect to %s: %w", conn, err)
	}
	stdout, err := session.StdoutPipe()
	if err != nil {
		session.Close()
		return nil, err
	}
	session.Stderr = stderr
	input, err := session.StdinPipe()
	if err != nil {
		session.Close()
		return nil, err
	}
	if err := session.Start(cmd); err != nil {
		session.Close()
		return nil, err
	}
	stop := context.AfterFunc(ctx, func() { session.Close() })
	go func() {
		io.Copy(input, stdin)
		input.Close()
	}()
	return &remoteResult{stdout: stdout, wait: func() error {
		defer session.Close()
		defer stop()
		return session.Wait()
	}}, nil
}

var isConnected = func(conn string) bool {
	opts, err := remote.ParseOpts(conn)
	if err != nil {
		return false
	}
	sshConn := conncontroller.MaybeGetConn(opts)
	return sshConn != nil && sshConn.GetClient() != nil
}

// makeRemoteCmd is one word for the user's shell on the server, which can be any one.
func makeRemoteCmd(action string, vars map[string]string) string {
	var sb strings.Builder
	for _, name := range slices.Sorted(maps.Keys(vars)) {
		fmt.Fprintf(&sb, "%s=%s\n", name, shQuote(vars[name]))
	}
	return "sh -c " + shQuote(sb.String()+remoteScript+"\n"+action+"\n")
}

func explainRemote(err error, stderr string, project *remoteProject) error {
	if err == nil {
		return nil
	}
	var coder exitCoder
	if errors.As(err, &coder) {
		switch coder.ExitStatus() {
		case remoteExitNoDir:
			return errors.New("This folder doesn't exist on the server.")
		case remoteExitNoGit:
			return errors.New("Git isn't installed on the server. The office needs it to copy the project.")
		case remoteExitOldGit:
			return errors.New("Git on the server is too old. The office needs version 2.26 or newer there.")
		case remoteExitMerging:
			return errMerging
		case remoteExitChanged:
			return errRemoteChanged
		case remoteExitTooBroad:
			return errors.New("Choose a folder for the project, not the one with everything on the server.")
		case remoteExitBlocked:
			return fmt.Errorf("the server couldn't save the files: %s", tailText(strings.TrimSpace(stderr), 1500))
		}
	}
	text := tailText(strings.TrimSpace(shellNoiseRe.ReplaceAllString(stderr, "")), 1500)
	if text == "" {
		text = err.Error()
	}
	return fmt.Errorf("%s: %s", project.Conn, text)
}

func remoteCommand(action string) string {
	return "find_project && " + action
}

// callRemote runs a part of the script and returns everything it prints.
func callRemote(ctx context.Context, project *remoteProject, action string, vars map[string]string, input io.Reader) (string, error) {
	if input == nil {
		input = strings.NewReader("")
	}
	var stderr bytes.Buffer
	result, err := startRemote(ctx, project.Conn, makeRemoteCmd(action, vars), input, &stderr)
	if err != nil {
		return "", err
	}
	out, readErr := io.ReadAll(result.stdout)
	if err := result.wait(); err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return string(out), explainRemote(err, stderr.String(), project)
	}
	return string(out), readErr
}

func mirrorPath(project *remoteProject) string {
	sum := sha1.Sum([]byte(project.spec()))
	return filepath.Join(getCopiesDir(), mirrorsDir, fmt.Sprintf("%s-%x", makeSlug(path.Base(project.Dir)), sum[:4]))
}

func remoteVars(project *remoteProject) map[string]string {
	var names []string
	for _, name := range slices.Concat(packageDirs, officeguard.EnvNames) {
		names = append(names, name)
	}
	return map[string]string{"DIR": project.Dir, "SKIP": strings.Join(names, " "), "MAXSIZE": strconv.Itoa(maxGitFileSize)}
}

type remoteHeader struct {
	fields map[string]string
	env    map[string][]byte
	large  []string
}

func readRemoteHeader(data []byte) (*remoteHeader, []byte, error) {
	text, rest, found := bytes.Cut(data, []byte(remoteHeaderEnd))
	if !found {
		return nil, nil, errors.New("the server sent something that the office doesn't understand")
	}
	rtn := &remoteHeader{fields: make(map[string]string), env: make(map[string][]byte)}
	for _, line := range strings.Split(string(text), "\n") {
		name, value, _ := strings.Cut(line, " ")
		if name == "LARGE" {
			if file, err := base64.StdEncoding.DecodeString(value); err == nil {
				rtn.large = append(rtn.large, string(file))
			}
			continue
		}
		if name != "ENV" {
			rtn.fields[name] = value
			continue
		}
		pathText, dataText, _ := strings.Cut(value, " ")
		file, pathErr := base64.StdEncoding.DecodeString(pathText)
		content, dataErr := base64.StdEncoding.DecodeString(dataText)
		if pathErr != nil || dataErr != nil {
			continue
		}
		if name := path.Clean(string(file)); officeguard.IsEnvFile(path.Base(name)) && filepath.IsLocal(filepath.FromSlash(name)) {
			rtn.env[name] = content
		}
	}
	return rtn, rest, nil
}

func describeRemote(ctx context.Context, project *remoteProject) (*remoteHeader, error) {
	out, err := callRemote(ctx, project, remoteCommand("describe && echo ====="), remoteVars(project), nil)
	if err != nil {
		return nil, err
	}
	header, _, err := readRemoteHeader([]byte(out))
	return header, err
}

// needRemoteEnv reads the files with passwords again after the app was closed. Nothing can be hidden or checked before.
func needRemoteEnv(ctx context.Context, mirror string) error {
	project := remotes.get(mirror)
	if project == nil || remotes.getEnv(mirror) != nil {
		return nil
	}
	ctx, cancelFn := context.WithTimeout(ctx, remoteConnTimeout)
	defer cancelFn()
	header, err := describeRemote(ctx, project)
	if err != nil {
		return err
	}
	remotes.setEnv(mirror, header.env)
	return nil
}

// syncRemote makes the mirror equal to the project on the server, and returns the folder in it that the user picked.
func syncRemote(ctx context.Context, project *remoteProject) (string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, remoteSyncTimeout)
	defer cancelFn()
	header, err := describeRemote(ctx, project)
	if err != nil {
		return "", err
	}
	found := &remoteProject{Conn: project.Conn, Dir: header.fields["TOP"]}
	mirror := mirrorPath(found)
	lock := remotes.lockFor(mirror)
	lock.Lock()
	defer lock.Unlock()
	if err := fillMirror(ctx, found, mirror); err != nil {
		return "", err
	}
	remotes.set(mirror, found)
	return filepath.Join(mirror, filepath.FromSlash(header.fields["REL"])), nil
}

func fetchBundle(ctx context.Context, dir string, bundle []byte, from string, to string) error {
	if len(bundle) == 0 {
		return nil
	}
	file, err := os.CreateTemp("", "nyxterm-office-")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = file.Write(bundle)
	if err := errors.Join(err, file.Close()); err != nil {
		return err
	}
	_, err = runGit(ctx, dir, "fetch", "-q", "--no-tags", file.Name(), "+"+from+":"+to)
	return err
}

// stageMirror puts everything into the index, also the .office folder when the user keeps it out of Git.
func stageMirror(ctx context.Context, mirror string, env []string) error {
	if _, err := runGitWith(ctx, mirror, env, "", "add", "-A"); err != nil {
		return err
	}
	if !fileExists(filepath.Join(mirror, dotDir)) {
		return nil
	}
	_, err := runGitWith(ctx, mirror, env, "", "add", "-A", "-f", "--", dotDir)
	return err
}

// mirrorTree is takePicture for a mirror, which has no packages, passwords or large files.
func mirrorTree(ctx context.Context, mirror string) (string, error) {
	index, removeIndex, err := makeTempIndex()
	if err != nil {
		return "", err
	}
	defer removeIndex()
	env := []string{"GIT_INDEX_FILE=" + index}
	if _, err := runGitWith(ctx, mirror, env, "", "read-tree", refPicture); err != nil {
		return "", err
	}
	if err := stageMirror(ctx, mirror, env); err != nil {
		return "", err
	}
	tree, err := runGitWith(ctx, mirror, env, "", "write-tree")
	return strings.TrimSpace(tree), err
}

func fillMirror(ctx context.Context, project *remoteProject, mirror string) error {
	if !fileExists(filepath.Join(mirror, ".git")) {
		if err := os.MkdirAll(mirror, 0700); err != nil {
			return err
		}
		if _, err := runGit(ctx, mirror, "init", "-q"); err != nil {
			return err
		}
	}
	known, _ := gitLine(ctx, mirror, "rev-parse", "--verify", "--quiet", refPicture)
	vars := remoteVars(project)
	vars["KNOWN"] = known
	out, err := callRemote(ctx, project, remoteCommand("send_picture"), vars, nil)
	if err != nil {
		return err
	}
	header, bundle, err := readRemoteHeader([]byte(out))
	if err != nil {
		return err
	}
	picture, head, branch := header.fields["PIC"], header.fields["HEAD"], header.fields["BRANCH"]
	if err := fetchBundle(ctx, mirror, bundle, refPicture, "refs/nyxterm/new"); err != nil {
		return err
	}
	if _, err := gitLine(ctx, mirror, "rev-parse", "--verify", "--quiet", picture+"^{commit}"); err != nil {
		return errors.New("the server didn't send the whole project")
	}
	// what lies in the mirror now, so that what is gone on the server goes away here too
	if err := stageMirror(ctx, mirror, nil); err != nil {
		return err
	}
	if _, err := runGit(ctx, mirror, "read-tree", "--reset", "-u", picture); err != nil {
		return err
	}
	ref := "HEAD"
	if strings.HasPrefix(branch, "office/") {
		// the mirror can have it already, in the copy of a team
		branch = "server/" + branch
	}
	if branch != "" {
		ref = "refs/heads/" + branch
		if _, err := runGit(ctx, mirror, "symbolic-ref", "HEAD", ref); err != nil {
			return err
		}
	}
	if head != "" {
		if _, err := runGit(ctx, mirror, "update-ref", "--no-deref", ref, head); err != nil {
			return err
		}
		_, err = runGit(ctx, mirror, "read-tree", head)
	} else {
		_, err = runGit(ctx, mirror, "read-tree", "--empty")
	}
	if err != nil {
		return err
	}
	if _, err := runGit(ctx, mirror, "update-ref", refPicture, picture); err != nil {
		return err
	}
	setMirrorOrigin(ctx, mirror, header.fields["REMOTE"])
	remotes.setEnv(mirror, header.env)
	remotes.setLarge(mirror, header.large)
	return nil
}

// setMirrorOrigin lets the user open a pull request from this computer, with their own login.
func setMirrorOrigin(ctx context.Context, mirror string, address string) {
	runGit(ctx, mirror, "remote", "remove", "origin")
	// a folder or a name from the server's own settings means nothing here
	if address == "" || strings.HasPrefix(address, "-") || !strings.ContainsAny(address, ":@") {
		return
	}
	if _, err := runGit(ctx, mirror, "remote", "add", "origin", address); err != nil {
		log.Printf("[office] error adding the remote of a mirror: %v\n", err)
	}
}

// refreshMirror reads the server again. It does nothing for a project on this computer.
func refreshMirror(ctx context.Context, mirror string) error {
	project := remotes.get(mirror)
	if project == nil {
		return nil
	}
	_, err := syncRemote(ctx, project)
	return err
}

// refreshOpenMirror looks at the server now and then, and only while the user is connected anyway.
func refreshOpenMirror(mirror string) {
	project := remotes.get(mirror)
	if project == nil || !isConnected(project.Conn) || !remotes.isDue(mirror) {
		return
	}
	if err := refreshMirror(context.Background(), mirror); err != nil {
		log.Printf("[office] error reading %s: %v\n", project.spec(), err)
	}
}

// pushMirror writes on the server what changed in the mirror since the last look. What the user changed there in the
// meantime stays. Where both changed the same lines nothing is written, and those files are returned.
func pushMirror(ctx context.Context, mirror string) ([]string, error) {
	project := remotes.get(mirror)
	if project == nil {
		return nil, nil
	}
	ctx, cancelFn := context.WithTimeout(ctx, remoteSyncTimeout)
	defer cancelFn()
	for range maxBringTries {
		base, err := gitLine(ctx, mirror, "rev-parse", refPicture)
		if err != nil {
			return nil, err
		}
		tree, err := sendChanges(ctx, project, mirror)
		if err == nil {
			return nil, refreshMirror(ctx, mirror)
		}
		if !errors.Is(err, errRemoteChanged) {
			// the mirror must not show what the server doesn't have
			refreshMirror(ctx, mirror)
			return nil, err
		}
		if err := refreshMirror(ctx, mirror); err != nil {
			return nil, err
		}
		merged, conflicts, err := mergeTrees(ctx, mirror, base, refPicture, tree)
		if err != nil || len(conflicts) > 0 {
			return conflicts, err
		}
		changes, err := listTreeChanges(ctx, mirror, refPicture, merged)
		if err != nil {
			return nil, err
		}
		if err := writeTree(ctx, mirror, merged, changes); err != nil {
			return nil, err
		}
	}
	return nil, errFolderChanged
}

func sendChanges(ctx context.Context, project *remoteProject, mirror string) (string, error) {
	lock := remotes.lockFor(mirror)
	lock.Lock()
	defer lock.Unlock()
	tree, err := mirrorTree(ctx, mirror)
	if err != nil {
		return "", err
	}
	patch, err := runGit(ctx, mirror, "diff", "--binary", "--full-index", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", refPicture, tree)
	if err != nil || patch == "" {
		return tree, err
	}
	vars := remoteVars(project)
	if vars["EXPECT"], err = gitLine(ctx, mirror, "rev-parse", refPicture+"^{tree}"); err != nil {
		return "", err
	}
	_, err = callRemote(ctx, project, remoteCommand("take_changes"), vars, strings.NewReader(patch))
	return tree, err
}

// pushDots brings the .office folder to the server after the office wrote in the mirror.
func pushDots(ctx context.Context, mirror string) error {
	conflicts, err := pushMirror(ctx, mirror)
	if err == nil && len(conflicts) > 0 {
		err = fmt.Errorf("these files changed on the server at the same time: %s", shortList(conflicts))
	}
	return err
}

func setRemoteLocal(ctx context.Context, mirror string, local bool) error {
	project := remotes.get(mirror)
	if project == nil {
		return nil
	}
	vars := remoteVars(project)
	vars["NOTE"], vars["LINE"], vars["LOCAL"] = excludeNote, excludeLine, "0"
	if local {
		vars["LOCAL"] = "1"
	}
	_, err := callRemote(ctx, project, remoteCommand("set_local"), vars, nil)
	return err
}

// bringToServer is bringInto for a project on a server.
func bringToServer(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	if err := refreshMirror(ctx, run.Dir); err != nil {
		return nil, err
	}
	// large files don't pass through the mirror
	small := *run
	small.Large = nil
	conflicts, err := bringInto(ctx, &small)
	if err != nil || len(conflicts) > 0 {
		return conflicts, err
	}
	if conflicts, err = pushMirror(ctx, run.Dir); err != nil || len(conflicts) > 0 {
		return conflicts, err
	}
	for _, file := range changedLarge(run) {
		if err := sendLarge(ctx, run.Dir, file); errors.Is(err, errRemoteChanged) {
			conflicts = append(conflicts, file.Path)
		} else if err != nil {
			return nil, err
		}
	}
	return conflicts, nil
}

func sendLarge(ctx context.Context, mirror string, file *wshrpc.OfficeLargeFile) error {
	project := remotes.get(mirror)
	vars := remoteVars(project)
	vars["FILE"], vars["SUM"], vars["EXPECT"] = file.Path, file.Hash, expectedLarge(file)
	var input io.Reader
	if file.Hash != "" {
		source, err := os.Open(versionPath(file.Hash))
		if err != nil {
			return err
		}
		defer source.Close()
		input = source
	}
	_, err := callRemote(ctx, project, remoteCommand("take_large"), vars, input)
	return err
}

// remoteCopyName is different on every computer, because two of them can have a team on the same project.
func remoteCopyName(run *wshrpc.OfficeRun) string {
	host, _ := os.Hostname()
	sum := sha1.Sum([]byte(host + "\n" + run.Worktree))
	return fmt.Sprintf("%s-%x", filepath.Base(run.Worktree), sum[:3])
}

func copyVars(project *remoteProject, run *wshrpc.OfficeRun) map[string]string {
	vars := remoteVars(project)
	vars["COPY"] = remoteCopyName(run)
	vars["REF"] = remoteWorkRef + vars["COPY"]
	return vars
}

// uploadCopy brings the team's files as they are now to their copy on the server. Packages that were installed there
// stay. It returns the tree that both have now.
func uploadCopy(ctx context.Context, project *remoteProject, run *wshrpc.OfficeRun) (string, error) {
	lock := remotes.lockFor(run.Worktree)
	lock.Lock()
	defer lock.Unlock()
	now, err := takePicture(ctx, run.Worktree)
	if err != nil {
		return "", err
	}
	if remotes.getSent(run.Worktree) == now.tree {
		return now.tree, nil
	}
	remotes.setSent(run.Worktree, "")
	base, err := gitLine(ctx, run.Dir, "rev-parse", refPicture)
	if err != nil {
		return "", err
	}
	commit, err := commitTree(ctx, run.Worktree, now.tree, "The team's copy", base)
	if err != nil {
		return "", err
	}
	vars := copyVars(project, run)
	vars["COMMIT"] = commit
	if _, err := runGit(ctx, run.Worktree, "update-ref", vars["REF"], commit); err != nil {
		return "", err
	}
	// everything, when the server doesn't have the start any more
	for _, rest := range [][]string{{"--not", base}, nil} {
		var bundle string
		if bundle, err = runGit(ctx, run.Worktree, append([]string{"bundle", "create", "-", vars["REF"]}, rest...)...); err != nil {
			return "", err
		}
		if _, err = callRemote(ctx, project, remoteCommand("take_copy"), vars, strings.NewReader(bundle)); err == nil || ctx.Err() != nil {
			break
		}
	}
	if err != nil {
		return "", err
	}
	remotes.setSent(run.Worktree, now.tree)
	return now.tree, nil
}

// downloadCopy brings back what a command changed in the copy on the server. What the team changed here in the meantime
// stays.
func downloadCopy(ctx context.Context, project *remoteProject, run *wshrpc.OfficeRun, sent string) error {
	lock := remotes.lockFor(run.Worktree)
	lock.Lock()
	defer lock.Unlock()
	if remotes.getSent(run.Worktree) != sent {
		// another command got newer files, and looks at the copy when it ends
		return nil
	}
	vars := copyVars(project, run)
	out, err := callRemote(ctx, project, remoteCommand("send_copy"), vars, nil)
	if err != nil {
		return err
	}
	header, bundle, err := readRemoteHeader([]byte(out))
	if err != nil {
		return err
	}
	tree := header.fields["TREE"]
	if tree == sent || len(bundle) == 0 {
		return nil
	}
	if err := fetchBundle(ctx, run.Worktree, bundle, vars["REF"], vars["REF"]); err != nil {
		return err
	}
	changes, err := listTreeChanges(ctx, run.Worktree, sent, tree)
	if err != nil {
		return err
	}
	now, err := takePicture(ctx, run.Worktree)
	if err != nil {
		return err
	}
	touched, err := listTreeChanges(ctx, run.Worktree, sent, now.tree)
	if err != nil {
		return err
	}
	changes = slices.DeleteFunc(changes, func(change treeChange) bool {
		return slices.ContainsFunc(touched, func(item treeChange) bool { return item.name == change.name })
	})
	if err := writeTree(ctx, run.Worktree, tree, changes); err != nil {
		return err
	}
	if len(touched) > 0 {
		tree = ""
	}
	remotes.setSent(run.Worktree, tree)
	return nil
}

// unreachable is for a command that didn't run, which says nothing about the work of the team.
func unreachable(err error) *wshrpc.OfficeTestResult {
	return &wshrpc.OfficeTestResult{Unreachable: true, Output: fmt.Sprintf("Couldn't run this on the server: %v", err)}
}

// runOnServer runs a command of the project in the team's copy on the server.
func runOnServer(ctx context.Context, run *wshrpc.OfficeRun, cmdStr string, timeout time.Duration, output *tailBuffer) *wshrpc.OfficeTestResult {
	project := remotes.get(run.Dir)
	if err := needRemoteEnv(ctx, run.Dir); err != nil {
		return unreachable(err)
	}
	sent, err := uploadCopy(ctx, project, run)
	if err != nil {
		return unreachable(err)
	}
	startTs := time.Now()
	vars := copyVars(project, run)
	vars["SUB"], vars["CMD"] = run.SubDir, cmdStr
	ctx, cancelFn := context.WithTimeout(ctx, timeout)
	defer cancelFn()
	stdin, closeStdin := io.Pipe()
	defer closeStdin.Close()
	// closing the input stops the command. The connection stays a bit longer, so that its last words arrive.
	connCtx, cancelConn := context.WithCancel(context.WithoutCancel(ctx))
	defer cancelConn()
	stop := context.AfterFunc(ctx, func() {
		closeStdin.Close()
		time.AfterFunc(2*killWaitDelay, cancelConn)
	})
	defer stop()
	var stderr bytes.Buffer
	result, err := startRemote(connCtx, project.Conn, makeRemoteCmd(remoteCommand("run_command"), vars), stdin, &stderr)
	if err != nil {
		return unreachable(err)
	}
	reader := bufio.NewReader(result.stdout)
	if line, _ := reader.ReadString('\n'); line != remoteHeaderEnd {
		io.Copy(io.Discard, reader)
		return unreachable(explainRemote(errors.Join(errors.New("no answer"), result.wait()), stderr.String(), project))
	}
	io.Copy(output, reader)
	err = result.wait()
	var coder exitCoder
	isLost := err != nil && !errors.As(err, &coder)
	rtn := &wshrpc.OfficeTestResult{Passed: err == nil, DurationMs: time.Since(startTs).Milliseconds(), Output: output.text()}
	switch {
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		rtn.Output += fmt.Sprintf("\n[stopped after %s]", timeout)
	case ctx.Err() != nil:
		rtn.Output += "\n[stopped]"
	case isLost:
		return unreachable(fmt.Errorf("the connection was lost: %w", err))
	case err != nil:
		rtn.Output += fmt.Sprintf("\n[exit status %d]", coder.ExitStatus())
	}
	rtn.Output = strings.TrimSpace(shellNoiseRe.ReplaceAllString(rtn.Output, ""))
	backCtx, cancelBack := context.WithTimeout(context.WithoutCancel(ctx), commitTimeout)
	defer cancelBack()
	if err := downloadCopy(backCtx, project, run, sent); err != nil {
		remotes.setSent(run.Worktree, "")
		rtn.Output += fmt.Sprintf("\n[the files that this changed on the server didn't arrive: %v]", err)
	}
	return rtn
}

func writeRemoteEnv(mirror string, name string, text string) error {
	project := remotes.get(mirror)
	ctx, cancelFn := context.WithTimeout(context.Background(), remoteConnTimeout)
	defer cancelFn()
	vars := remoteVars(project)
	vars["FILE"] = name
	if _, err := callRemote(ctx, project, remoteCommand("take_env"), vars, strings.NewReader(text)); err != nil {
		return err
	}
	files := make(map[string][]byte)
	for file, data := range remotes.getEnv(mirror) {
		files[file] = data
	}
	files[name] = []byte(text)
	remotes.setEnv(mirror, files)
	return nil
}

// dropRemoteCopy deletes a copy of the team on the server. When the server can't be reached, it stays there.
func dropRemoteCopy(ctx context.Context, run *wshrpc.OfficeRun) {
	project := remotes.get(run.Dir)
	if project == nil {
		return
	}
	ctx, cancelFn := context.WithTimeout(ctx, remoteConnTimeout)
	defer cancelFn()
	remotes.setSent(run.Worktree, "")
	if _, err := callRemote(ctx, project, remoteCommand("drop_copy"), copyVars(project, run), nil); err != nil {
		log.Printf("[office] error deleting a copy on %s: %v\n", project.Conn, err)
	}
}

// openRemote returns the folder of the mirror for what the user typed, or for a mirror itself. Any other folder comes back
// as it is. isFresh asks for the files as they are on the server now.
func openRemote(ctx context.Context, dir string, isFresh bool) (string, error) {
	spec := strings.TrimSpace(dir)
	if !strings.HasPrefix(spec, remotePrefix) {
		if spec = remoteSpec(dir); spec == "" {
			return dir, nil
		}
	}
	if known := remotes.getSpec(spec); known != "" && !isFresh {
		return known, nil
	}
	project, err := parseRemote(spec)
	if err != nil {
		return "", err
	}
	mirrorDir, err := syncRemote(ctx, project)
	if err != nil {
		return "", err
	}
	remotes.setSpec(spec, mirrorDir)
	return mirrorDir, os.MkdirAll(mirrorDir, 0700)
}

// makeRemoteSection tells an agent what is different when the project isn't on this computer.
func makeRemoteSection(run *wshrpc.OfficeRun) []string {
	if !isRemote(run.Dir) {
		return nil
	}
	text := "# This project is on a server\nYou work on a copy of its files on this computer. The packages, the services, the databases and the environment of the project are only on the server, so " +
		"install, build, start and test only with run_command. It sends your files there first, runs the command there, and brings back what it changed, apart from what .gitignore names. " +
		"A page that you start with it opens on the server and not here."
	if files := remotes.getLarge(run.Dir); len(files) > 0 {
		text += "\nThese large files are only on the server:\n" + bulletList(files)
	}
	return []string{text}
}
