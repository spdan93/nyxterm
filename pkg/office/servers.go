// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The tools of the user's own MCP servers are there for every agent, as in the user's own terminal. The user can take
// one away from an agent. What an agent may do in this goal stays as it is: a tool that wasn't allowed yet still asks.

const maxNoServers = 50

var serverNameRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// how Claude Code writes the name of a server in the names of its tools
var serverToolRe = regexp.MustCompile(`[^A-Za-z0-9_-]`)

func cleanServerNames(names []string) []string {
	var rtn []string
	for _, name := range names {
		if name = strings.TrimSpace(name); name != "" && len(name) <= 100 && name != "office" && !slices.Contains(rtn, name) && len(rtn) < maxNoServers {
			rtn = append(rtn, name)
		}
	}
	return rtn
}

// deniedServers are rules of Claude Code, which then doesn't even tell the model about the tools.
func deniedServers(agent *wshrpc.OfficeAgent) []string {
	var rtn []string
	for _, name := range agent.NoServers {
		rtn = append(rtn, "mcp__"+serverToolRe.ReplaceAllString(name, "_"))
	}
	return rtn
}

func readJson(path string, into any) bool {
	data, err := os.ReadFile(path)
	return err == nil && json.Unmarshal(data, into) == nil
}

type claudeSettings struct {
	Hooks map[string][]struct {
		Matcher string `json:"matcher"`
		Hooks   []struct {
			Type    string `json:"type"`
			Command string `json:"command"`
		} `json:"hooks"`
	} `json:"hooks"`
	DisableAllHooks  bool     `json:"disableAllHooks"`
	AllServers       bool     `json:"enableAllProjectMcpServers"`
	EnabledServers   []string `json:"enabledMcpjsonServers"`
	DisabledServers  []string `json:"disabledMcpjsonServers"`
	ManagedHooksOnly bool     `json:"allowManagedHooksOnly"`
}

type claudeProject struct {
	Servers         map[string]json.RawMessage `json:"mcpServers"`
	EnabledServers  []string                   `json:"enabledMcpjsonServers"`
	DisabledServers []string                   `json:"disabledMcpjsonServers"`
}

type claudeAccount struct {
	Servers  map[string]json.RawMessage `json:"mcpServers"`
	Projects map[string]claudeProject   `json:"projects"`
}

func readClaudeAccount() claudeAccount {
	var rtn claudeAccount
	path := filepath.Join(wavebase.GetHomeDir(), ".claude.json")
	if dir := os.Getenv("CLAUDE_CONFIG_DIR"); dir != "" {
		path = filepath.Join(dir, ".claude.json")
	}
	readJson(path, &rtn)
	return rtn
}

// claudeSettingFiles are the ones that count in a project, in the order of who wins last.
func claudeSettingFiles(root string) []string {
	return []string{filepath.Join(claudeHome(), "settings.json"), filepath.Join(root, ".claude", "settings.json"), filepath.Join(root, ".claude", "settings.local.json")}
}

// listProjectServers are the ones that the project itself brings. Claude Code only starts them once the user agreed.
func listProjectServers(root string) []string {
	var config struct {
		Servers map[string]json.RawMessage `json:"mcpServers"`
	}
	readJson(filepath.Join(root, ".mcp.json"), &config)
	return slices.Sorted(maps.Keys(config.Servers))
}

// refusedServers are those of the project that the user didn't agree to. Without this, Claude Code stops at its start
// to ask in the terminal of each agent.
func refusedServers(run *wshrpc.OfficeRun) []string {
	allowed := make(map[string]bool)
	project := readClaudeAccount().Projects[run.Dir]
	enabled, disabled := slices.Clone(project.EnabledServers), slices.Clone(project.DisabledServers)
	for _, file := range claudeSettingFiles(run.Dir) {
		var settings claudeSettings
		readJson(file, &settings)
		if settings.AllServers {
			enabled = append(enabled, listProjectServers(run.Dir)...)
		}
		enabled = append(enabled, settings.EnabledServers...)
		disabled = append(disabled, settings.DisabledServers...)
	}
	for _, name := range append(enabled, run.Servers...) {
		allowed[name] = !slices.Contains(disabled, name) || slices.Contains(run.Servers, name)
	}
	return slices.DeleteFunc(listProjectServers(run.Worktree), func(name string) bool { return allowed[name] })
}

var tomlServerRe = regexp.MustCompile(`(?m)^\s*\[mcp_servers\.(?:"([^"]+)"|([A-Za-z0-9_-]+))[\].]`)

func codexHome() string {
	if dir := os.Getenv("CODEX_HOME"); dir != "" {
		return dir
	}
	return filepath.Join(wavebase.GetHomeDir(), ".codex")
}

func readCodexServers(dir string) []string {
	data, _ := os.ReadFile(filepath.Join(dir, "config.toml"))
	var rtn []string
	for _, match := range tomlServerRe.FindAllStringSubmatch(string(data), -1) {
		if name := match[1] + match[2]; !slices.Contains(rtn, name) {
			rtn = append(rtn, name)
		}
	}
	return rtn
}

func codexServerNames(run *wshrpc.OfficeRun) []string {
	return append(readCodexServers(codexHome()), readCodexServers(filepath.Join(run.Worktree, ".codex"))...)
}

// guardedPaths are where the user's own rules live in a project. An agent that changes them could free itself.
var guardedPaths = []string{".claude/settings.json", ".claude/settings.local.json", ".claude/hooks", ".codex/config.toml", ".codex/hooks.json", ".codex/hooks", ".husky", ".mcp.json"}

// claudeAskRules make a change of them a question for the user, because it can also be what the goal is about.
func claudeAskRules() []string {
	var rtn []string
	for _, name := range guardedPaths {
		rtn = append(rtn, "Edit(//**/"+name+")")
		if filepath.Ext(name) == "" || name == ".husky" {
			rtn = append(rtn, "Edit(//**/"+name+"/**)")
		}
	}
	return rtn
}

// guardedFiles are the ones that exist in a copy, for the sandboxes. A command of an agent can't write there.
func guardedFiles(dir string) []string {
	var rtn []string
	for _, name := range guardedPaths {
		path := filepath.Join(dir, filepath.FromSlash(name))
		if name == ".husky" {
			// Husky itself writes in a folder below when the packages are installed
			files, _ := filepath.Glob(filepath.Join(path, "*"))
			rtn = append(rtn, slices.DeleteFunc(files, func(file string) bool { return filepath.Base(file) == "_" })...)
			continue
		}
		if fileExists(path) {
			rtn = append(rtn, path)
		}
	}
	return rtn
}
