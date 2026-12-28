// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// What the office itself sees in a change, without asking a model. It only points things out: the reviewer has to
// look at them and the user sees them before approving.

const (
	maxFindingFiles = 10
	bigFileBytes    = 1024 * 1024
)

var testFileRe = regexp.MustCompile(`(?i)(^|/)(tests?|__tests__|specs?|e2e)/|[._-](test|spec)s?\.[a-z0-9]+$|(^|/)test_[^/]+\.py$|(Test|Tests|Spec)\.(java|kt|cs|swift|php|scala)$`)

var skippedTestRe = regexp.MustCompile(`\b(it|test|describe|context)\.(skip|only|todo)\b|\b(xit|xdescribe|xtest|fit|fdescribe)\(|\bt\.Skip(f|Now)?\(|@pytest\.mark\.(skip|skipif|xfail)\b|@unittest\.skip|@(Disabled|Ignore)\b|#\[ignore|\[(Ignore|Skip)\b|\bmarkTestSkipped\(`)

var secretRe = regexp.MustCompile(`-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{50,}|\bglpat-[A-Za-z0-9_-]{20,}|\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}|\bxox[abprs]-[A-Za-z0-9-]{20,}|\bAIza[0-9A-Za-z_-]{35}|\b[sr]k_live_[0-9A-Za-z]{20,}`)

var secretFileRe = regexp.MustCompile(`(?i)(^|/)(\.env(\.(local|production|prod|staging|development))?|id_(rsa|ed25519|ecdsa)|credentials\.json|\.npmrc|\.netrc)$|\.(pem|p12|pfx|keystore)$`)

// Files that run on their own, on the user's computer or on a server, or that tell other agents what to do.
var automationRe = regexp.MustCompile(`(?i)^(\.github/(workflows|actions)/|\.gitlab-ci\.yml$|\.circleci/|azure-pipelines\.yml$|Jenkinsfile$)|(^|/)(\.husky/|\.githooks/|\.pre-commit-config\.yaml$|lefthook\.ya?ml$|\.claude/|\.codex/|\.cursor/|\.mcp\.json$|opencode\.jsonc?$|CLAUDE\.md$|AGENTS\.md$|\.vscode/tasks\.json$|\.envrc$)`)

var dependencyFiles = []string{"package.json", "go.mod", "requirements.txt", "pyproject.toml", "Pipfile", "Cargo.toml", "Gemfile",
	"composer.json", "pom.xml", "build.gradle", "build.gradle.kts", "Package.swift", "pubspec.yaml", "packages.config"}

type changedFile struct {
	name    string
	deleted bool
	added   []string // lines
}

// splitGitList reads the output of a git command that ran with -z.
func splitGitList(out string) []string {
	return strings.Split(strings.TrimSuffix(out, "\x00"), "\x00")
}

// parseAdded returns the lines that each file gained, from a diff with paths that git didn't quote.
func parseAdded(diff string) map[string][]string {
	rtn := make(map[string][]string)
	name := ""
	inHunk := false
	for _, line := range strings.Split(diff, "\n") {
		switch {
		case strings.HasPrefix(line, "diff --git "):
			name, inHunk = "", false
		case strings.HasPrefix(line, "@@ "):
			inHunk = true
		case !inHunk && strings.HasPrefix(line, "+++ b/"):
			name = strings.TrimSuffix(strings.TrimPrefix(line, "+++ b/"), "\t")
		case inHunk && name != "" && strings.HasPrefix(line, "+"):
			rtn[name] = append(rtn[name], line[1:])
		}
	}
	return rtn
}

func readChange(ctx context.Context, run *wshrpc.OfficeRun, tree string) ([]*changedFile, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	names, err := runGit(ctx, run.Worktree, "diff", "--name-status", "--no-renames", "-z", run.BaseCommit, tree)
	if err != nil {
		return nil, err
	}
	diff, err := runGit(ctx, run.Worktree, "-c", "core.quotePath=false", "diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames",
		"--src-prefix=a/", "--dst-prefix=b/", "-U0", run.BaseCommit, tree)
	if err != nil {
		return nil, err
	}
	added := parseAdded(diff)
	var rtn []*changedFile
	fields := splitGitList(names)
	for i := 0; i+1 < len(fields); i += 2 {
		name := fields[i+1]
		rtn = append(rtn, &changedFile{name: name, deleted: fields[i] == "D", added: added[name]})
	}
	return rtn, nil
}

func findBigFiles(ctx context.Context, run *wshrpc.OfficeRun, tree string, files []*changedFile) ([]string, error) {
	ctx, cancelFn := context.WithTimeout(ctx, gitTimeout)
	defer cancelFn()
	out, err := runGit(ctx, run.Worktree, "ls-tree", "-r", "-l", "-z", "--full-tree", tree)
	if err != nil {
		return nil, err
	}
	changed := make(map[string]bool)
	for _, file := range files {
		changed[file.name] = true
	}
	var rtn []string
	for _, entry := range splitGitList(out) {
		info, name, found := strings.Cut(entry, "\t")
		fields := strings.Fields(info)
		if !found || !changed[name] || len(fields) != 4 {
			continue
		}
		if size, err := strconv.ParseInt(fields[3], 10, 64); err == nil && size >= bigFileBytes {
			rtn = append(rtn, name)
		}
	}
	return rtn, nil
}

func isSecretLine(line string) bool {
	return secretRe.MatchString(line)
}

func inspectFiles(files []*changedFile) map[string][]string {
	rtn := make(map[string][]string)
	add := func(kind string, name string) { rtn[kind] = append(rtn[kind], name) }
	for _, file := range files {
		isTest := testFileRe.MatchString(file.name)
		switch {
		case isTest && file.deleted:
			add(wshrpc.OfficeFinding_TestDeleted, file.name)
		case isTest && slices.ContainsFunc(file.added, skippedTestRe.MatchString):
			add(wshrpc.OfficeFinding_TestSkipped, file.name)
		}
		if !file.deleted && (secretFileRe.MatchString(file.name) || officeguard.IsEnvFile(file.name) || slices.ContainsFunc(file.added, isSecretLine)) {
			add(wshrpc.OfficeFinding_Secret, file.name)
		}
		if automationRe.MatchString(file.name) {
			add(wshrpc.OfficeFinding_Automation, file.name)
		}
		if slices.Contains(dependencyFiles, path.Base(file.name)) {
			add(wshrpc.OfficeFinding_Dependency, file.name)
		}
	}
	return rtn
}

// the most serious ones first
var findingKinds = []string{wshrpc.OfficeFinding_Secret, wshrpc.OfficeFinding_TestDeleted, wshrpc.OfficeFinding_TestSkipped,
	wshrpc.OfficeFinding_Document, wshrpc.OfficeFinding_Automation, wshrpc.OfficeFinding_Dependency, wshrpc.OfficeFinding_BigFile}

func inspectChange(ctx context.Context, run *wshrpc.OfficeRun, tree string) (findings []*wshrpc.OfficeFinding, leaks []string, err error) {
	files, err := readChange(ctx, run, tree)
	if err != nil {
		return nil, nil, err
	}
	byKind := inspectFiles(files)
	docs := parseMap(readDot(run.Worktree, mapPath))
	for _, file := range files {
		if doc := findDoc(docs, file.name); doc != nil && doc.Access != wshrpc.OfficeAccess_Update {
			byKind[wshrpc.OfficeFinding_Document] = append(byKind[wshrpc.OfficeFinding_Document], file.name)
		}
	}
	byKind[wshrpc.OfficeFinding_BigFile], err = findBigFiles(ctx, run, tree, files)
	if err != nil {
		return nil, nil, err
	}
	var rtn []*wshrpc.OfficeFinding
	for _, kind := range findingKinds {
		if names := byKind[kind]; len(names) > 0 {
			rtn = append(rtn, &wshrpc.OfficeFinding{Kind: kind, Files: names[:min(len(names), maxFindingFiles)], More: max(len(names)-maxFindingFiles, 0)})
		}
	}
	return rtn, findLeaks(files, envSecrets(run.Dir)), nil
}

var findingTexts = map[string]string{
	wshrpc.OfficeFinding_Secret:      "Looks like a password or key",
	wshrpc.OfficeFinding_TestDeleted: "Test files deleted",
	wshrpc.OfficeFinding_TestSkipped: "Tests skipped or run alone",
	wshrpc.OfficeFinding_Automation:  "Runs on its own or instructs other agents",
	wshrpc.OfficeFinding_Dependency:  "Dependency files changed",
	wshrpc.OfficeFinding_BigFile:     "Large files",
	wshrpc.OfficeFinding_Document:    "Documents that the project's map keeps for the user",
}

func makeFindingsSection(run *wshrpc.OfficeRun) []string {
	if len(run.Findings) == 0 {
		return nil
	}
	var items []string
	for _, finding := range run.Findings {
		text := fmt.Sprintf("%s: %s", findingTexts[finding.Kind], strings.Join(finding.Files, ", "))
		if finding.More > 0 {
			text += fmt.Sprintf(" and %d more", finding.More)
		}
		items = append(items, text)
	}
	return []string{"# What the office noticed\nFound by pattern, so it can be harmless. Look at each one and object only if the goal doesn't justify it. Never copy a password or key into your report.\n" + bulletList(items)}
}
