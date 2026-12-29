// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Besides the tests, the office runs the other commands that show if the work is right, such as lint, types and build, and
// the ones that the plan names for its criteria. It only finds out by itself what the project already defines.

const (
	maxChecks        = 8
	maxProofs        = 10
	maxCheckFeedback = 3000
	manualTries      = 2
)

type projectCommands struct {
	test   string
	setup  string
	checks []*wshrpc.OfficeFoundCheck
}

func (pc *projectCommands) addCheck(kind string, command string, isOn bool) {
	pc.checks = append(pc.checks, &wshrpc.OfficeFoundCheck{Kind: kind, Command: command, On: isOn})
}

// the names that people give to the scripts, by what they check
var scriptKinds = []struct {
	kind  string
	names []string
	isOn  bool
}{
	{wshrpc.OfficeCheckKind_Types, []string{"typecheck", "type-check", "check-types", "types:check", "check:types", "tsc"}, true},
	{wshrpc.OfficeCheckKind_Lint, []string{"lint", "lint:check", "eslint", "check:lint"}, true},
	{wshrpc.OfficeCheckKind_Build, []string{"build"}, false},
}

func hasAny(dir string, names ...string) bool {
	return slices.ContainsFunc(names, func(name string) bool { return fileExists(filepath.Join(dir, name)) })
}

func hasMatch(dir string, patterns ...string) bool {
	return slices.ContainsFunc(patterns, func(pattern string) bool {
		files, _ := filepath.Glob(filepath.Join(dir, pattern))
		return len(files) > 0
	})
}

func readText(dir string, name string) string {
	data, _ := os.ReadFile(filepath.Join(dir, name))
	return string(data)
}

func findNodeCommands(dir string) *projectCommands {
	var pkg struct {
		Scripts map[string]string `json:"scripts"`
	}
	json.Unmarshal([]byte(readText(dir, "package.json")), &pkg)
	runner, rtn := "npm", &projectCommands{setup: "npm install --no-package-lock"}
	switch {
	case hasAny(dir, "pnpm-lock.yaml"):
		runner, rtn.setup = "pnpm", "pnpm install --frozen-lockfile"
	case hasAny(dir, "yarn.lock"):
		runner, rtn.setup = "yarn", "yarn install"
	case hasAny(dir, "bun.lock", "bun.lockb"):
		runner, rtn.setup = "bun", "bun install --frozen-lockfile"
	case hasAny(dir, "package-lock.json"):
		rtn.setup = "npm ci"
	}
	if script := pkg.Scripts["test"]; script != "" && !strings.Contains(script, "no test specified") {
		rtn.test = runner + " test"
		if runner == "bun" {
			rtn.test = "bun run test"
		}
	}
	for _, item := range scriptKinds {
		for _, name := range item.names {
			if pkg.Scripts[name] != "" {
				rtn.addCheck(item.kind, runner+" run "+name, item.isOn)
				break
			}
		}
	}
	return rtn
}

func findPythonCommands(dir string) *projectCommands {
	config := readText(dir, "pyproject.toml") + readText(dir, "setup.cfg")
	rtn := &projectCommands{test: "pytest"}
	if hasAny(dir, "manage.py") && !hasAny(dir, "pytest.ini") && !strings.Contains(config, "pytest") {
		rtn.test = "python manage.py test"
	}
	if hasAny(dir, "uv.lock") {
		rtn.setup, rtn.test = "uv sync", "uv run "+rtn.test
	}
	if hasAny(dir, "ruff.toml", ".ruff.toml") || strings.Contains(config, "[tool.ruff") {
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "ruff check .", true)
	}
	if hasAny(dir, "mypy.ini", ".mypy.ini") || strings.Contains(config, "mypy]") {
		rtn.addCheck(wshrpc.OfficeCheckKind_Types, "mypy .", true)
	}
	return rtn
}

func findDartCommands(dir string) *projectCommands {
	program := "dart"
	if strings.Contains(readText(dir, "pubspec.yaml"), "sdk: flutter") {
		program = "flutter"
	}
	rtn := &projectCommands{setup: program + " pub get"}
	if hasAny(dir, "test") {
		rtn.test = program + " test"
	}
	rtn.addCheck(wshrpc.OfficeCheckKind_Lint, program+" analyze", true)
	return rtn
}

func findPhpCommands(dir string) *projectCommands {
	var composer struct {
		Scripts map[string]any `json:"scripts"`
	}
	json.Unmarshal([]byte(readText(dir, "composer.json")), &composer)
	rtn := &projectCommands{setup: "composer install"}
	switch {
	case composer.Scripts["test"] != nil:
		rtn.test = "composer test"
	case hasAny(dir, "artisan"):
		rtn.test = "php artisan test"
	case hasAny(dir, "phpunit.xml", "phpunit.xml.dist"):
		rtn.test = "vendor/bin/phpunit"
	}
	if composer.Scripts["lint"] != nil {
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "composer lint", true)
	}
	if hasAny(dir, "phpstan.neon", "phpstan.neon.dist") {
		rtn.addCheck(wshrpc.OfficeCheckKind_Types, "vendor/bin/phpstan analyse", true)
	}
	return rtn
}

func findRubyCommands(dir string) *projectCommands {
	rtn := &projectCommands{setup: "bundle install"}
	switch {
	case hasAny(dir, "spec"):
		rtn.test = "bundle exec rspec"
	case hasAny(dir, "bin/rails"):
		rtn.test = "bin/rails test"
	case hasAny(dir, "Rakefile"):
		rtn.test = "bundle exec rake test"
	}
	if hasAny(dir, ".rubocop.yml") {
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "bundle exec rubocop", true)
	}
	return rtn
}

// findWrapped prefers the program that comes with the project, which has the right version.
func findWrapped(dir string, wrapper string, windowsWrapper string, program string) string {
	switch {
	case runtime.GOOS == "windows" && hasAny(dir, windowsWrapper):
		return `.\` + windowsWrapper
	case runtime.GOOS != "windows" && hasAny(dir, wrapper):
		return "./" + wrapper
	}
	return program
}

func findJavaCommands(dir string) *projectCommands {
	if hasAny(dir, "pom.xml") {
		rtn := &projectCommands{test: findWrapped(dir, "mvnw", "mvnw.cmd", "mvn") + " test"}
		rtn.addCheck(wshrpc.OfficeCheckKind_Build, strings.TrimSuffix(rtn.test, "test")+"verify", false)
		return rtn
	}
	rtn := &projectCommands{test: findWrapped(dir, "gradlew", "gradlew.bat", "gradle") + " test"}
	rtn.addCheck(wshrpc.OfficeCheckKind_Build, strings.TrimSuffix(rtn.test, "test")+"check", false)
	return rtn
}

// findCommands looks at the files in the main folder of the project. The first kind of project that fits counts.
func findCommands(dir string) *projectCommands {
	switch {
	case hasAny(dir, "package.json"):
		return findNodeCommands(dir)
	case hasAny(dir, "deno.json", "deno.jsonc"):
		rtn := &projectCommands{test: "deno test"}
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "deno lint", true)
		return rtn
	case hasAny(dir, "go.mod"):
		rtn := &projectCommands{test: "go test ./..."}
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "go vet ./...", true)
		return rtn
	case hasAny(dir, "Cargo.toml"):
		rtn := &projectCommands{test: "cargo test"}
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "cargo clippy --all-targets", hasAny(dir, "clippy.toml", ".clippy.toml"))
		return rtn
	case hasMatch(dir, "*.sln", "*.slnx", "*.csproj", "*.fsproj"):
		rtn := &projectCommands{test: "dotnet test", setup: "dotnet restore"}
		rtn.addCheck(wshrpc.OfficeCheckKind_Lint, "dotnet format --verify-no-changes", false)
		rtn.addCheck(wshrpc.OfficeCheckKind_Build, "dotnet build", false)
		return rtn
	case hasAny(dir, "pubspec.yaml"):
		return findDartCommands(dir)
	case hasAny(dir, "pom.xml", "build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"):
		return findJavaCommands(dir)
	case hasAny(dir, "composer.json"):
		return findPhpCommands(dir)
	case hasAny(dir, "Gemfile"):
		return findRubyCommands(dir)
	case hasAny(dir, "mix.exs"):
		return &projectCommands{test: "mix test", setup: "mix deps.get"}
	case hasAny(dir, "Package.swift"):
		return &projectCommands{test: "swift test"}
	case hasAny(dir, "pytest.ini", "pyproject.toml", "manage.py", "tox.ini", "setup.cfg"):
		return findPythonCommands(dir)
	case makeTestRe.MatchString(readText(dir, "Makefile")):
		return &projectCommands{test: "make test"}
	}
	return &projectCommands{}
}

var makeTestRe = regexp.MustCompile(`(?m)^test\s*:([^=]|$)`)

func (pc *projectCommands) defaults() []string {
	var rtn []string
	for _, check := range pc.checks {
		if check.On {
			rtn = append(rtn, check.Command)
		}
	}
	return rtn
}

func cleanCommands(commands []string) []string {
	var rtn []string
	for _, command := range commands {
		if command = strings.TrimSpace(command); command != "" && len(command) <= maxCommandLen && !strings.ContainsAny(command, "\r\n") && !slices.Contains(rtn, command) && len(rtn) < maxChecks {
			rtn = append(rtn, command)
		}
	}
	return rtn
}

// a command that only adds names of files or simple options to one that the project defines
var plainArgsRe = regexp.MustCompile(`^(?: [\w./:=@,-]+)+$`)

func isKnownProof(run *wshrpc.OfficeRun, command string) bool {
	if isOwnCommand(run, command) || projectScriptRe.MatchString(command) {
		return true
	}
	rest, isTest := strings.CutPrefix(command, run.TestCmd)
	return run.TestCmd != "" && isTest && plainArgsRe.MatchString(rest)
}

// cleanProofs keeps the commands that show if a criterion is met. The office runs them outside of any sandbox, so when
// the user doesn't see the plan first, only commands that the project itself defines count.
func cleanProofs(run *wshrpc.OfficeRun, proofs []*wshrpc.OfficeProof, criteria int) ([]*wshrpc.OfficeProof, error) {
	var rtn []*wshrpc.OfficeProof
	for _, proof := range proofs {
		if proof == nil {
			continue
		}
		command := strings.TrimSpace(proof.Command)
		if proof.Criterion < 1 || proof.Criterion > criteria {
			return nil, fmt.Errorf("each proof needs the number of a criterion, from 1 to %d", criteria)
		}
		if command == "" || len(command) > maxCommandLen || strings.ContainsAny(command, "\r\n") {
			return nil, fmt.Errorf("the command that proves criterion %d must be one short line", proof.Criterion)
		}
		if run.AutoPlan && !run.Autonomous && !isKnownProof(run, command) {
			continue
		}
		if len(rtn) < maxProofs {
			rtn = append(rtn, &wshrpc.OfficeProof{Criterion: proof.Criterion, Command: command})
		}
	}
	return rtn, nil
}

func listProofs(run *wshrpc.OfficeRun) []*wshrpc.OfficeProof {
	if run.Plan == nil {
		return nil
	}
	return run.Plan.Proofs
}

func isProof(run *wshrpc.OfficeRun, command string) bool {
	return slices.ContainsFunc(listProofs(run), func(proof *wshrpc.OfficeProof) bool { return proof.Command == command })
}

// runChecks runs everything besides the tests, so that whoever fixes it hears about all of it at once.
func runChecks(ctx context.Context, run *wshrpc.OfficeRun, withProofs bool) []*wshrpc.OfficeCheckResult {
	var rtn []*wshrpc.OfficeCheckResult
	commands := make(map[string]*wshrpc.OfficeTestResult)
	add := func(command string, criterion int) {
		result := commands[command]
		if result == nil {
			result = runInProject(ctx, run, command, testTimeout)
			result.Attempt = run.Attempt
			commands[command] = result
		}
		rtn = append(rtn, &wshrpc.OfficeCheckResult{Command: command, Criterion: criterion, OfficeTestResult: *result})
	}
	for _, command := range run.Checks {
		if ctx.Err() == nil {
			add(command, 0)
		}
	}
	if !withProofs {
		return rtn
	}
	for _, proof := range listProofs(run) {
		if ctx.Err() == nil && proof.Command != run.TestCmd {
			add(proof.Command, proof.Criterion)
		}
	}
	return rtn
}

func findUnreachable(results []*wshrpc.OfficeCheckResult) *wshrpc.OfficeTestResult {
	for _, result := range results {
		if result.Unreachable {
			return &result.OfficeTestResult
		}
	}
	return nil
}

func lastChecks(run *wshrpc.OfficeRun) []*wshrpc.OfficeCheckResult {
	if len(run.CheckResults) == 0 {
		return nil
	}
	attempt := run.CheckResults[len(run.CheckResults)-1].Attempt
	idx := slices.IndexFunc(run.CheckResults, func(result *wshrpc.OfficeCheckResult) bool { return result.Attempt == attempt })
	return run.CheckResults[idx:]
}

func failedBefore(run *wshrpc.OfficeRun, command string) bool {
	return slices.ContainsFunc(run.CheckResults, func(result *wshrpc.OfficeCheckResult) bool {
		return result.Attempt == 0 && result.Command == command && !result.Passed
	})
}

func countFailures(run *wshrpc.OfficeRun, command string, criterion int) int {
	count := 0
	for _, result := range run.CheckResults {
		if result.Attempt > 0 && result.Command == command && result.Criterion == criterion && !result.Passed {
			count++
		}
	}
	return count
}

// takeChecks keeps the results and returns what has to be fixed now. A check that already failed before the work is for the
// reviewer to compare. A proof that fails again can be wrong itself, so the reviewer decides about it too.
func takeChecks(run *wshrpc.OfficeRun, results []*wshrpc.OfficeCheckResult) string {
	run.CheckResults = slices.DeleteFunc(run.CheckResults, func(result *wshrpc.OfficeCheckResult) bool {
		return result.Attempt > 0 && result.Attempt == run.Attempt
	})
	run.CheckResults = append(run.CheckResults, results...)
	var failed []string
	for _, result := range results {
		result.Old = !result.Passed && result.Criterion == 0 && failedBefore(run, result.Command)
		if result.Passed || result.Old || (result.Criterion > 0 && countFailures(run, result.Command, result.Criterion) >= manualTries) {
			continue
		}
		about := ""
		if result.Criterion > 0 {
			about = fmt.Sprintf(", which shows if criterion %d is met,", result.Criterion)
		}
		failed = append(failed, fmt.Sprintf("`%s`%s failed. End of its output:\n%s", result.Command, about, tailText(result.Output, maxCheckFeedback)))
	}
	return strings.Join(failed, "\n\n")
}

func makeChecksSection(run *wshrpc.OfficeRun) []string {
	if len(run.Checks) == 0 && len(listProofs(run)) == 0 {
		return nil
	}
	items := slices.Clone(run.Checks)
	for _, proof := range listProofs(run) {
		items = append(items, fmt.Sprintf("%s (shows if criterion %d is met)", proof.Command, proof.Criterion))
	}
	text := "# Other checks\nThe office also runs these after your work, and they have to pass:\n" + bulletList(items)
	var old []string
	for _, command := range run.Checks {
		if failedBefore(run, command) {
			old = append(old, command)
		}
	}
	if len(old) > 0 {
		text += "\nThese already failed before your work. Leave the old problems alone and don't add new ones: " + strings.Join(old, ", ")
	}
	return []string{text}
}

// makeCheckResults is for the reviewer, who only needs the output of what failed.
func makeCheckResults(run *wshrpc.OfficeRun) []string {
	results := lastChecks(run)
	if len(results) == 0 || results[0].Attempt == 0 {
		return nil
	}
	var items []string
	for _, result := range results {
		text := fmt.Sprintf("`%s`", result.Command)
		if result.Criterion > 0 {
			text += fmt.Sprintf(" for criterion %d", result.Criterion)
		}
		switch {
		case result.Passed:
			text += ": passed"
		case result.Old:
			text += ": fails, as it did before the work. Object to what is new. End of the output:\n" + tailText(result.Output, maxCheckFeedback)
		default:
			text += ": still fails. Find out if the work or the command is wrong. End of the output:\n" + tailText(result.Output, maxCheckFeedback)
		}
		items = append(items, text)
	}
	return []string{"# Other checks\nThe office ran these:\n" + bulletList(items)}
}
