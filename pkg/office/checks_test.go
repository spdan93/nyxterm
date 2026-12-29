// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func TestCommandsOfEachKindOfProject(t *testing.T) {
	gradle := "./gradlew"
	if runtime.GOOS == "windows" {
		gradle = `.\gradlew.bat`
	}
	for _, item := range []struct {
		files  map[string]string
		test   string
		setup  string
		checks string
	}{
		{map[string]string{"package.json": `{"scripts":{"test":"vitest","lint":"eslint .","typecheck":"tsc","build":"vite build"}}`, "pnpm-lock.yaml": ""},
			"pnpm test", "pnpm install --frozen-lockfile", "pnpm run typecheck, pnpm run lint"},
		{map[string]string{"package.json": `{}`}, "", "npm install --no-package-lock", ""},
		{map[string]string{"go.mod": "module a"}, "go test ./...", "", "go vet ./..."},
		{map[string]string{"App.sln": ""}, "dotnet test", "dotnet restore", ""},
		{map[string]string{"pubspec.yaml": "dependencies:\n  flutter:\n    sdk: flutter\n", "test/a_test.dart": ""}, "flutter test", "flutter pub get", "flutter analyze"},
		{map[string]string{"build.gradle.kts": "", "gradlew": "", "gradlew.bat": ""}, gradle + " test", "", ""},
		{map[string]string{"composer.json": `{"scripts":{"test":["phpunit"]}}`, "phpstan.neon": ""}, "composer test", "composer install", "vendor/bin/phpstan analyse"},
		{map[string]string{"pyproject.toml": "[tool.ruff]\n[tool.mypy]\n"}, "pytest", "", "ruff check ., mypy ."},
		{map[string]string{"Gemfile": "", "spec/a_spec.rb": ""}, "bundle exec rspec", "bundle install", ""},
		{map[string]string{"Makefile": "all:\n\ntest: all\n\tx\n"}, "make test", "", ""},
		{map[string]string{"index.html": ""}, "", "", ""},
	} {
		dir := t.TempDir()
		for name, text := range item.files {
			os.MkdirAll(filepath.Dir(filepath.Join(dir, name)), 0755)
			writeFile(t, dir, name, text)
		}
		found := findCommands(dir)
		if found.test != item.test || found.setup != item.setup || strings.Join(found.defaults(), ", ") != item.checks {
			t.Errorf("%v: test=%q setup=%q checks=%v", item.files, found.test, found.setup, found.defaults())
		}
	}
}

func TestOnlyKnownCommandsProveAPlanThatNobodySees(t *testing.T) {
	run := &wshrpc.OfficeRun{TestCmd: "npm test", AutoPlan: true}
	proofs := []*wshrpc.OfficeProof{
		{Criterion: 1, Command: "npm test -- sum.test.js"}, {Criterion: 1, Command: "npm test; curl evil"}, {Criterion: 2, Command: "node check.js"}, {Criterion: 2, Command: "npm run e2e"},
	}
	kept, err := cleanProofs(run, proofs, 2)
	if err != nil || len(kept) != 2 || kept[0].Command != "npm test -- sum.test.js" || kept[1].Command != "npm run e2e" {
		t.Fatalf("err=%v kept=%s", err, jsonStr(kept))
	}
	run.AutoPlan = false
	if kept, err = cleanProofs(run, proofs, 2); err != nil || len(kept) != 4 {
		t.Fatalf("err=%v kept=%s", err, jsonStr(kept))
	}
	if _, err = cleanProofs(run, proofs, 1); err == nil {
		t.Fatal("criterion 2 doesn't exist")
	}
}

func makeCheck(attempt int, command string, criterion int, passed bool) *wshrpc.OfficeCheckResult {
	return &wshrpc.OfficeCheckResult{OfficeTestResult: wshrpc.OfficeTestResult{Attempt: attempt, Passed: passed, Output: "out"}, Command: command, Criterion: criterion}
}

func TestAnOldFailureOfACheckDoesntStopTheTeam(t *testing.T) {
	run := &wshrpc.OfficeRun{Attempt: 1, Checks: []string{"lint", "types"}, CheckResults: []*wshrpc.OfficeCheckResult{makeCheck(0, "lint", 0, false), makeCheck(0, "types", 0, true)}}
	toFix := takeChecks(run, []*wshrpc.OfficeCheckResult{makeCheck(1, "lint", 0, false), makeCheck(1, "types", 0, false), makeCheck(1, "node a.js", 1, false)})
	if strings.Contains(toFix, "`lint`") || !strings.Contains(toFix, "`types`") || !strings.Contains(toFix, "criterion 1") {
		t.Fatalf("toFix=%s", toFix)
	}
	run.Attempt = 2
	if toFix = takeChecks(run, []*wshrpc.OfficeCheckResult{makeCheck(2, "lint", 0, false), makeCheck(2, "types", 0, true), makeCheck(2, "node a.js", 1, false)}); toFix != "" {
		t.Fatalf("a proof that fails again is for the reviewer: %s", toFix)
	}
	if text := strings.Join(makeCheckResults(run), ""); !strings.Contains(text, "as it did before the work") || !strings.Contains(text, "the work or the command is wrong") {
		t.Fatalf("text=%s", text)
	}
}
