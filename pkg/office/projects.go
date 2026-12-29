// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// What the office remembers about each project between goals. Only the user writes here: an agent that could add a
// rule would be giving orders to every team after it.

const (
	projectsFileName = "projects.json"
	maxRulesLen      = 4000
)

type projectMemory struct {
	Rules     string   `json:"rules,omitempty"`     // of the user, and not in the project's own .office folder
	RulesHash string   `json:"ruleshash,omitempty"` // the rules in .office that the user accepted
	SkipRepos []string `json:"skiprepos,omitempty"` // of a folder with several repositories, the ones that stay out
	TeamHash  string   `json:"teamhash,omitempty"`  // the team that the project suggests, as the user last saw it
	Local     bool     `json:"local,omitempty"`     // the user doesn't want the .office folder in Git
	OfficeId  string   `json:"officeid,omitempty"`  // the last one that worked here
	// what the user allowed of what the project itself brings: MCP servers with what they ran then, and its own OpenCode settings
	Servers   map[string]string `json:"servers,omitempty"`
	OwnConfig bool              `json:"ownconfig,omitempty"`
	// set when the user chose something else than what the office guesses
	TestCmd  *string   `json:"testcmd,omitempty"`
	SetupCmd *string   `json:"setupcmd,omitempty"`
	Checks   *[]string `json:"checks,omitempty"`
}

var projectsLock sync.Mutex

func readProjects_nolock() (map[string]projectMemory, error) {
	rtn := make(map[string]projectMemory)
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), projectsFileName))
	if os.IsNotExist(err) {
		return rtn, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(data, &rtn); err != nil {
		return nil, err
	}
	return rtn, nil
}

func loadProject(root string) projectMemory {
	projectsLock.Lock()
	defer projectsLock.Unlock()
	projects, err := readProjects_nolock()
	if err != nil {
		return projectMemory{}
	}
	return projects[root]
}

func listProjects() ([]string, error) {
	projectsLock.Lock()
	defer projectsLock.Unlock()
	projects, err := readProjects_nolock()
	return slices.Sorted(maps.Keys(projects)), err
}

func updateProject(root string, fn func(project *projectMemory) error) (projectMemory, error) {
	projectsLock.Lock()
	defer projectsLock.Unlock()
	projects, err := readProjects_nolock()
	if err != nil {
		// writing now would lose the rules of every project
		return projectMemory{}, fmt.Errorf("couldn't read %s, where the office keeps the rules of your projects: %w", filepath.Join(getOfficeDir(), projectsFileName), err)
	}
	project := projects[root]
	if err := fn(&project); err != nil {
		return projectMemory{}, err
	}
	project.Rules = strings.TrimSpace(project.Rules)
	if err := checkRules(project.Rules); err != nil {
		return projectMemory{}, err
	}
	projects[root] = project
	saveOfficeFile(projectsFileName, projects)
	return project, nil
}

func chosenCommand(cmd string, guess string) *string {
	if cmd == guess {
		return nil
	}
	return &cmd
}

func rememberStart(folder *projectFolder, data wshrpc.CommandOfficeStartData) (projectMemory, error) {
	found := folder.findCommands()
	return updateProject(folder.root, func(project *projectMemory) error {
		project.TestCmd = chosenCommand(strings.TrimSpace(data.TestCmd), found.test)
		project.SetupCmd = chosenCommand(strings.TrimSpace(data.SetupCmd), found.setup)
		project.Checks = nil
		if checks := cleanCommands(data.Checks); !slices.Equal(checks, found.defaults()) {
			project.Checks = &checks
		}
		if data.Office != nil {
			project.OfficeId = data.Office.Id
		}
		if data.Rules != nil {
			project.Rules = *data.Rules
		}
		return nil
	})
}

func addProjectRule(run *wshrpc.OfficeRun, text string) error {
	rule := "- " + strings.Join(strings.Fields(text), " ")
	project, err := updateProject(run.Dir, func(project *projectMemory) error {
		project.Rules = strings.TrimSpace(project.Rules + "\n" + rule)
		return nil
	})
	if err != nil {
		return err
	}
	run.Rules = project.Rules
	return nil
}

// takePlanCommands gives a new project its commands, as the user approved them with the plan.
func takePlanCommands(run *wshrpc.OfficeRun, data wshrpc.CommandOfficeActionData) {
	if run.TestCmd != "" {
		return
	}
	if data.TestCmd != nil {
		run.Plan.TestCmd = strings.TrimSpace(*data.TestCmd)
	}
	if data.SetupCmd != nil {
		run.Plan.SetupCmd = strings.TrimSpace(*data.SetupCmd)
	}
	run.TestCmd = run.Plan.TestCmd
}

// rememberPlanCommands keeps them for the next goal, now that the files they need are there.
func rememberPlanCommands(run *wshrpc.OfficeRun) {
	if run.Plan == nil || run.Plan.TestCmd == "" {
		return
	}
	testCmd, setupCmd := run.Plan.TestCmd, run.Plan.SetupCmd
	updateProject(run.Dir, func(project *projectMemory) error {
		project.TestCmd, project.SetupCmd = &testCmd, &setupCmd
		return nil
	})
}
