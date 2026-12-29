// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The programs only read the settings of the folder that they start in, which here is the one above the repositories. The
// hooks and rules that a repository brings protect it all the same, so the office hands them over. They count for the
// whole goal, because a hook can't tell which repository a command is about.

type repoSettings struct {
	Hooks           map[string][]map[string]any `json:"hooks"`
	DisableAllHooks bool                        `json:"disableAllHooks"`
	Permissions     struct {
		Deny []string `json:"deny"`
		Ask  []string `json:"ask"`
	} `json:"permissions"`
}

var fileRuleRe = regexp.MustCompile(`^(Read|Edit|Write|Glob|Grep|NotebookEdit)\((.+)\)$`)

// moveRule makes a rule about files of a repository one about the same files seen from the folder above.
func moveRule(rule string, repo string) string {
	match := fileRuleRe.FindStringSubmatch(rule)
	if match == nil {
		return rule
	}
	name := match[2]
	if strings.HasPrefix(name, "//") || strings.HasPrefix(name, "~") {
		return rule
	}
	// like in a .gitignore, a name without a folder counts everywhere below
	if clean := strings.TrimSuffix(name, "/"); !strings.Contains(clean, "/") {
		return rule
	}
	return fmt.Sprintf("%s(./%s)", match[1], path.Join(repo, strings.TrimPrefix(strings.TrimPrefix(name, "."), "/")))
}

func moveHook(hook any, dir string) any {
	item, _ := hook.(map[string]any)
	command, _ := item["command"].(string)
	if command == "" || item["args"] != nil {
		return hook
	}
	place := shQuote(filepath.ToSlash(dir))
	item["command"] = fmt.Sprintf("cd %s && export CLAUDE_PROJECT_DIR=%s && {\n%s\n}", place, place, command)
	return item
}

func addRepoRules(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, hooks map[string]any, permissions map[string]any) {
	deny, _ := permissions["deny"].([]string)
	ask, _ := permissions["ask"].([]string)
	for _, repo := range run.Repos {
		own, copyDir := joinPath(run.Dir, repo.Path), joinPath(agentRoot(run, agent), repo.Path)
		for _, file := range []string{filepath.Join(copyDir, ".claude", "settings.json"), filepath.Join(own, ".claude", "settings.local.json")} {
			var settings repoSettings
			readJson(file, &settings)
			for _, rule := range settings.Permissions.Deny {
				deny = append(deny, moveRule(rule, repo.Path))
			}
			for _, rule := range settings.Permissions.Ask {
				ask = append(ask, moveRule(rule, repo.Path))
			}
			if settings.DisableAllHooks {
				continue
			}
			for event, groups := range settings.Hooks {
				all, _ := hooks[event].([]map[string]any)
				for _, group := range groups {
					list, _ := group["hooks"].([]any)
					for idx := range list {
						list[idx] = moveHook(list[idx], copyDir)
					}
					all = append(all, group)
				}
				hooks[event] = all
			}
		}
	}
	permissions["deny"], permissions["ask"] = deny, ask
}

func guardedByUser(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) []string {
	root := agentRoot(run, agent)
	rtn := guardedFiles(root)
	for _, repo := range run.Repos {
		rtn = append(rtn, guardedFiles(joinPath(root, repo.Path))...)
	}
	return rtn
}

func (cb *catalogBuilder) addRepo(dir string) {
	cb.addSkills(catalogDir{filepath.Join(dir, ".claude", "skills"), wshrpc.OfficeScope_Project, claudeOnly}, "")
	cb.addCommands(filepath.Join(dir, ".claude", "commands"), wshrpc.OfficeScope_Project, "")
	for _, name := range []string{"settings.json", "settings.local.json"} {
		var settings claudeSettings
		readJson(filepath.Join(dir, ".claude", name), &settings)
		if !settings.DisableAllHooks {
			cb.addHooks(&settings, wshrpc.OfficeScope_Project, claudeOnly)
		}
	}
}

func listRepoGuides(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, repo := range run.Repos {
		for _, name := range []string{"CLAUDE.md", "AGENTS.md", ".claude/CLAUDE.md", ".claude/rules", ".claude/skills", ".agents/skills"} {
			if fileExists(joinPath(run.Dir, path.Join(repo.Path, name))) {
				rtn = append(rtn, path.Join(repo.Path, name))
			}
		}
	}
	return slices.Compact(rtn)
}
