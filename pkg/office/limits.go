// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/util/fileutil"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// What an agent can't do, set in its own program: reading files with passwords, writing outside of its copy of the
// project, and pushing. The rules of the prompts only explain it. Claude Code has a sandbox on macOS and Linux and
// Codex everywhere. OpenCode has none, so there only the names of files and commands are checked.

const pushBlocker = "nyxterm-office-does-not-push://"

// hosts that installing a package needs. For any other one, Claude Code asks or lets its own check decide.
var packageHosts = []string{"registry.npmjs.org", "registry.yarnpkg.com", "pypi.org", "files.pythonhosted.org", "index.crates.io",
	"static.crates.io", "proxy.golang.org", "sum.golang.org", "rubygems.org", "repo.maven.apache.org", "repo1.maven.org", "plugins.gradle.org",
	"api.nuget.org", "repo.packagist.org", "pub.dev"}

// where package managers keep what they download, below the user's folder. Nothing in them is on the PATH.
var packageCaches = []string{".npm", ".cache", ".pnpm-store", ".local/share/pnpm/store", "Library/Caches", "Library/pnpm/store", ".yarn/berry",
	".bun/install/cache", "go/pkg", ".cargo/registry", ".cargo/git", ".gradle/caches", ".m2/repository", ".nuget/packages", ".pub-cache/hosted"}

// Codex has three sandboxes on Windows, and closes when the one in use can't keep files from being read. The first is
// for newer versions of Windows. The other asks the user for administrator rights, once.
var codexWindowsSandbox = []string{"-c", "features.prefer_mxc=true", "-c", `windows.sandbox="elevated"`}

// folders that no goal has to do with
var privateDirs = []string{".ssh", ".aws", ".azure", ".gnupg", ".kube", ".config/gcloud", ".config/gh", ".docker"}

func blockedEnvNames(run *wshrpc.OfficeRun) []string {
	names := slices.Clone(officeguard.EnvNames)
	for _, file := range findEnvFiles(run.Dir) {
		if name := path.Base(file); !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}

func existingDirs(parent string, names []string) []string {
	var rtn []string
	for _, name := range names {
		dir := filepath.Join(parent, filepath.FromSlash(name))
		if finfo, err := os.Stat(dir); err == nil && finfo.IsDir() {
			rtn = append(rtn, dir)
		}
	}
	return rtn
}

// claudeDenyRules are for its own tools. A path that starts at the root of the disk needs two slashes.
func claudeDenyRules(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, name := range blockedEnvNames(run) {
		rtn = append(rtn, fmt.Sprintf("Read(//**/%s)", name), fmt.Sprintf("Edit(//**/%s)", name))
	}
	for _, name := range privateDirs {
		rtn = append(rtn, fmt.Sprintf("Read(~/%s/**)", name))
	}
	if dataDir := filepath.ToSlash(wavebase.GetWaveDataDir()); strings.HasPrefix(dataDir, "/") {
		rtn = append(rtn, fmt.Sprintf("Read(/%s/**)", dataDir))
	}
	return rtn
}

// getDraftDir is for what an agent writes to try something out. The system clears the folder around it by itself.
func getDraftDir(run *wshrpc.OfficeRun) string {
	dir := os.TempDir()
	if real, err := filepath.EvalSymlinks(dir); err == nil {
		dir = real
	}
	return filepath.Join(dir, "nyxterm-office-"+run.RunId)
}

// makeClaudeSandbox limits the commands of Claude Code. When a command needs more, there is run_command.
func makeClaudeSandbox(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) map[string]any {
	if runtime.GOOS == "windows" {
		return nil
	}
	denyRead := []string{wavebase.GetWaveDataDir(), wavebase.GetWaveConfigDir()}
	for _, file := range findEnvFiles(run.Dir) {
		denyRead = append(denyRead, filepath.Join(run.Dir, filepath.FromSlash(file)))
	}
	denyRead = append(denyRead, existingDirs(wavebase.GetHomeDir(), privateDirs)...)
	gitDir := filepath.Join(run.Dir, ".git")
	if isGroup(run) {
		gitDir = groupGitDir(run.Dir)
	}
	// what runs outside of the sandbox later, when the office does the commit, and the rules of the user
	denyWrite := append([]string{filepath.Join(gitDir, "hooks"), filepath.Join(gitDir, "config")}, guardedByUser(run, agent)...)
	for _, repo := range run.Repos {
		gitDir := filepath.Join(joinPath(run.Dir, repo.Path), ".git")
		denyWrite = append(denyWrite, filepath.Join(gitDir, "hooks"), filepath.Join(gitDir, "config"))
	}
	return map[string]any{
		"enabled": true,
		// with the limits in place there is nothing left to ask, as in Codex. Autonomous mode has its own check.
		"autoAllowBashIfSandboxed": true,
		"allowUnsandboxedCommands": false,
		"filesystem": map[string]any{
			"allowWrite": append(existingDirs(wavebase.GetHomeDir(), packageCaches), getDraftDir(run)),
			"denyRead":   denyRead,
			"denyWrite":  denyWrite,
		},
		"network": map[string]any{"allowedDomains": packageHosts, "allowLocalBinding": true},
	}
}

// makeCodexLimits writes a permission profile for the command line. In it, a rule that denies wins over the others.
func makeCodexLimits(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) []string {
	base := ":read-only"
	if canEdit(run, agent) {
		base = ":workspace"
	}
	var inside, outside []string
	for _, name := range blockedEnvNames(run) {
		inside = append(inside, fmt.Sprintf(`%s="deny"`, jsonStr("**/"+name)))
	}
	denied := []string{wavebase.GetWaveDataDir(), wavebase.GetWaveConfigDir()}
	for _, file := range findEnvFiles(run.Dir) {
		denied = append(denied, filepath.Join(run.Dir, filepath.FromSlash(file)))
	}
	denied = append(denied, existingDirs(wavebase.GetHomeDir(), privateDirs)...)
	for _, name := range denied {
		if fileExists(name) {
			outside = append(outside, fmt.Sprintf(`%s="deny"`, jsonStr(name)))
		}
	}
	if canEdit(run, agent) {
		for _, name := range guardedByUser(run, agent) {
			outside = append(outside, fmt.Sprintf(`%s="read"`, jsonStr(name)))
		}
	}
	filesystem := append(outside, fmt.Sprintf(`":workspace_roots"={%s}`, strings.Join(inside, ",")), fmt.Sprintf("glob_scan_max_depth=%d", maxEnvDepth))
	profile := fmt.Sprintf(`{extends=%s,filesystem={%s}`, jsonStr(base), strings.Join(filesystem, ","))
	if run.Autonomous && canEdit(run, agent) {
		// installing packages needs the network, and writing outside the project's copy stays blocked
		profile += ",network={enabled=true}"
	}
	args := []string{"-c", "permissions.office=" + profile + "}", "-c", `default_permissions="office"`}
	if runtime.GOOS == "windows" {
		args = append(args, codexWindowsSandbox...)
	}
	return args
}

// writeGitConfig makes every push fail, however the command is written, and keeps the rest of the user's settings.
func writeGitConfig() (string, error) {
	home := wavebase.GetHomeDir()
	configHome := os.Getenv("XDG_CONFIG_HOME")
	if configHome == "" {
		configHome = filepath.Join(home, ".config")
	}
	sources := []string{filepath.Join(configHome, "git", "config"), filepath.Join(home, ".gitconfig")}
	if own := os.Getenv("GIT_CONFIG_GLOBAL"); own != "" {
		sources = []string{own}
	}
	var sb strings.Builder
	sb.WriteString("# Written by the NyxTerm office for its agents. Only the user pushes.\n")
	for _, source := range sources {
		fmt.Fprintf(&sb, "[include]\n\tpath = %s\n", jsonStr(filepath.ToSlash(source)))
	}
	fmt.Fprintf(&sb, "[url %q]\n", pushBlocker)
	for _, prefix := range []string{"https://", "http://", "ssh://", "git://", "file://", "git@", "/", "."} {
		fmt.Fprintf(&sb, "\tpushInsteadOf = %q\n", prefix)
	}
	dir := filepath.Join(home, worktreeRootName)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	fileName := filepath.Join(dir, "gitconfig")
	return fileName, fileutil.AtomicWriteFile(fileName, []byte(sb.String()), 0600)
}

// opencodeFileRules is a list where the last match wins.
func opencodeFileRules(run *wshrpc.OfficeRun, allowed bool) string {
	if !allowed {
		return `"deny"`
	}
	rules := []string{`"*":"allow"`}
	for _, name := range blockedEnvNames(run) {
		rules = append(rules, fmt.Sprintf(`%s:"deny"`, jsonStr(name)), fmt.Sprintf(`%s:"deny"`, jsonStr("*/"+name)))
	}
	return "{" + strings.Join(rules, ",") + "}"
}

type sandboxCheckType struct {
	once  sync.Once
	works bool
}

var sandboxCheck = &sandboxCheckType{}

// hasSandbox says if the commands of Claude Code can be limited on this computer.
func hasSandbox() bool {
	switch runtime.GOOS {
	case "darwin":
		return true
	case "linux":
		sandboxCheck.once.Do(func() {
			ctx, cancelFn := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancelFn()
			_, socatErr := exec.LookPath("socat")
			sandboxCheck.works = socatErr == nil && exec.CommandContext(ctx, "bwrap", "--ro-bind", "/", "/", "--unshare-net", "true").Run() == nil
		})
		return sandboxCheck.works
	}
	return false
}
