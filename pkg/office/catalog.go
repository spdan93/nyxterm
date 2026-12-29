// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"gopkg.in/yaml.v3"
)

// The catalog shows what the user already has in their programs and in the project. The office doesn't own any of it,
// and the programs find it by themselves: this is only so that the user knows what the team works with.

const (
	maxCatalogItems = 400
	maxCatalogAbout = 220
	maxSkillHead    = 16 * 1024
	maxAgentSkills  = 12
)

type catalogDir struct {
	dir     string
	scope   string
	engines []string
}

type skillHead struct {
	Name        string `yaml:"name"`
	Description string `yaml:"description"`
	Manual      bool   `yaml:"disable-model-invocation"`
}

type claudePlugin struct {
	name string
	dir  string
}

type catalogBuilder struct {
	root  string
	items []*wshrpc.OfficeCatalogItem
}

var claudeOnly = []string{wshrpc.OfficeEngine_Claude}
var codexOnly = []string{wshrpc.OfficeEngine_Codex}
var opencodeOnly = []string{wshrpc.OfficeEngine_OpenCode}

func (cb *catalogBuilder) add(item *wshrpc.OfficeCatalogItem) {
	if item.Name == "" || len(cb.items) >= maxCatalogItems {
		return
	}
	item.About = cutText(item.About, maxCatalogAbout)
	for _, other := range cb.items {
		if other.Kind == item.Kind && other.Name == item.Name && other.Scope == item.Scope {
			for _, engine := range item.Engines {
				if !slices.Contains(other.Engines, engine) {
					other.Engines = append(slices.Clone(other.Engines), engine)
				}
			}
			return
		}
	}
	cb.items = append(cb.items, item)
}

func opencodeHome() string {
	if dir := os.Getenv("XDG_CONFIG_HOME"); dir != "" {
		return filepath.Join(dir, "opencode")
	}
	return filepath.Join(wavebase.GetHomeDir(), ".config", "opencode")
}

func listSkillDirs(root string) []catalogDir {
	home := wavebase.GetHomeDir()
	shared := []string{wshrpc.OfficeEngine_Codex, wshrpc.OfficeEngine_OpenCode}
	withClaude := []string{wshrpc.OfficeEngine_Claude, wshrpc.OfficeEngine_OpenCode}
	return []catalogDir{
		{filepath.Join(root, ".claude", "skills"), wshrpc.OfficeScope_Project, withClaude},
		{filepath.Join(root, ".agents", "skills"), wshrpc.OfficeScope_Project, shared},
		{filepath.Join(root, ".codex", "skills"), wshrpc.OfficeScope_Project, codexOnly},
		{filepath.Join(root, ".opencode", "skills"), wshrpc.OfficeScope_Project, opencodeOnly},
		{filepath.Join(claudeHome(), "skills"), wshrpc.OfficeScope_Account, withClaude},
		{filepath.Join(home, ".agents", "skills"), wshrpc.OfficeScope_Account, shared},
		{filepath.Join(codexHome(), "skills"), wshrpc.OfficeScope_Account, codexOnly},
		{filepath.Join(opencodeHome(), "skills"), wshrpc.OfficeScope_Account, opencodeOnly},
	}
}

// readHead reads what a skill or command says about itself, which is between the first two lines with ---.
func readHead(path string) skillHead {
	var rtn skillHead
	file, err := os.Open(path)
	if err != nil {
		return rtn
	}
	defer file.Close()
	data := make([]byte, maxSkillHead)
	count, _ := file.Read(data)
	text := strings.ReplaceAll(string(data[:count]), "\r\n", "\n")
	text, isHead := strings.CutPrefix(strings.TrimPrefix(text, "\ufeff"), "---\n")
	head, _, isWhole := strings.Cut(text, "\n---")
	if !isHead || !isWhole {
		return rtn
	}
	if yaml.Unmarshal([]byte(head), &rtn) == nil {
		return rtn
	}
	// a description with a colon isn't valid, and the programs take it anyway
	for _, line := range strings.Split(head, "\n") {
		if value, isIt := strings.CutPrefix(line, "description:"); isIt {
			rtn.Description = strings.Trim(strings.TrimSpace(value), `"'`)
		}
	}
	return rtn
}

func (cb *catalogBuilder) addSkills(from catalogDir, prefix string) {
	files, _ := filepath.Glob(filepath.Join(from.dir, "*", "SKILL.md"))
	for _, file := range files {
		head := readHead(file)
		item := &wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Skill, Name: prefix + filepath.Base(filepath.Dir(file)), About: head.Description, Scope: from.scope, Engines: from.engines}
		if head.Manual {
			item.State = wshrpc.OfficeCatalogState_Manual
		}
		cb.add(item)
	}
}

func (cb *catalogBuilder) addCommands(dir string, scope string, prefix string) {
	files, _ := filepath.Glob(filepath.Join(dir, "*.md"))
	for _, file := range files {
		head := readHead(file)
		item := &wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Skill, Name: prefix + strings.TrimSuffix(filepath.Base(file), ".md"), About: head.Description, Scope: scope, Engines: claudeOnly}
		if head.Manual {
			item.State = wshrpc.OfficeCatalogState_Manual
		}
		cb.add(item)
	}
}

func (cb *catalogBuilder) addServers(servers map[string]json.RawMessage, scope string, engines []string, prefix string) {
	for _, name := range slices.Sorted(maps.Keys(servers)) {
		cb.add(&wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Server, Name: prefix + name, About: describeServer(servers[name]), Scope: scope, Engines: engines})
	}
}

// describeServer leaves out the arguments, because people write keys there.
func describeServer(config json.RawMessage) string {
	var server struct {
		Command any    `json:"command"`
		Url     string `json:"url"`
	}
	json.Unmarshal(config, &server)
	if server.Url != "" {
		address, _, _ := strings.Cut(server.Url, "?")
		return serverLoginRe.ReplaceAllString(address, "//")
	}
	switch command := server.Command.(type) {
	case string:
		return filepath.Base(command)
	case []any:
		if len(command) > 0 {
			name, _ := command[0].(string)
			return filepath.Base(name)
		}
	}
	return ""
}

var serverLoginRe = regexp.MustCompile(`//[^/@]*@`)

func (cb *catalogBuilder) addHooks(settings *claudeSettings, scope string, engines []string) {
	for _, event := range slices.Sorted(maps.Keys(settings.Hooks)) {
		for _, group := range settings.Hooks[event] {
			for _, hook := range group.Hooks {
				name := cutText(hook.Command, 160)
				if name == "" {
					name = hook.Type
				}
				cb.add(&wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Hook, Name: name, About: strings.TrimSpace(event + " " + group.Matcher), Scope: scope, Engines: engines})
			}
		}
	}
}

// managedSettingFiles are those that a company puts on the computers of its people.
func managedSettingFiles() []string {
	dir := "/etc/claude-code"
	switch runtime.GOOS {
	case "darwin":
		dir = "/Library/Application Support/ClaudeCode"
	case "windows":
		dir = filepath.Join(cmp.Or(os.Getenv("ProgramFiles"), `C:\Program Files`), "ClaudeCode")
	}
	more, _ := filepath.Glob(filepath.Join(dir, "managed-settings.d", "*.json"))
	return append([]string{filepath.Join(dir, "managed-settings.json"), filepath.Join(claudeHome(), "remote-settings.json")}, more...)
}

func listClaudePlugins(root string) []claudePlugin {
	var installed struct {
		Plugins map[string]json.RawMessage `json:"plugins"`
	}
	readJson(filepath.Join(claudeHome(), "plugins", "installed_plugins.json"), &installed)
	enabled := make(map[string]bool)
	for _, file := range append(claudeSettingFiles(root), managedSettingFiles()...) {
		var settings struct {
			Plugins map[string]any `json:"enabledPlugins"`
		}
		readJson(file, &settings)
		for name, value := range settings.Plugins {
			enabled[name] = value != false
		}
	}
	type place struct {
		Dir     string `json:"installPath"`
		Project string `json:"projectPath"`
	}
	var rtn []claudePlugin
	for _, key := range slices.Sorted(maps.Keys(installed.Plugins)) {
		if !enabled[key] {
			continue
		}
		var places []place
		if json.Unmarshal(installed.Plugins[key], &places) != nil {
			var one place
			json.Unmarshal(installed.Plugins[key], &one)
			places = []place{one}
		}
		for _, item := range places {
			if item.Dir == "" || (item.Project != "" && item.Project != root) {
				continue
			}
			name, _, _ := strings.Cut(key, "@")
			rtn = append(rtn, claudePlugin{name: name, dir: item.Dir})
			break
		}
	}
	return rtn
}

func readServers(path string) map[string]json.RawMessage {
	var config map[string]json.RawMessage
	readJson(path, &config)
	inner, isWrapped := config["mcpServers"]
	if !isWrapped {
		return config
	}
	var servers map[string]json.RawMessage
	json.Unmarshal(inner, &servers)
	return servers
}

func (cb *catalogBuilder) addPlugins() {
	for _, plugin := range listClaudePlugins(cb.root) {
		prefix := plugin.name + ":"
		cb.addSkills(catalogDir{filepath.Join(plugin.dir, "skills"), wshrpc.OfficeScope_Plugin, claudeOnly}, prefix)
		cb.addCommands(filepath.Join(plugin.dir, "commands"), wshrpc.OfficeScope_Plugin, prefix)
		cb.addServers(readServers(filepath.Join(plugin.dir, ".mcp.json")), wshrpc.OfficeScope_Plugin, claudeOnly, "plugin:"+prefix)
		var settings claudeSettings
		readJson(filepath.Join(plugin.dir, "hooks", "hooks.json"), &settings)
		cb.addHooks(&settings, wshrpc.OfficeScope_Plugin, claudeOnly)
	}
}

// addProjectServers has the ones that wait for the user's ok, which Claude Code only asks for in a terminal.
func (cb *catalogBuilder) addProjectServers(allowed []string) {
	servers := readServers(filepath.Join(cb.root, ".mcp.json"))
	refused := refusedServers(&wshrpc.OfficeRun{Dir: cb.root, Worktree: cb.root})
	for _, name := range slices.Sorted(maps.Keys(servers)) {
		item := &wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Server, Name: name, About: describeServer(servers[name]), Scope: wshrpc.OfficeScope_Project, Engines: claudeOnly}
		if slices.Contains(allowed, name) {
			item.State = wshrpc.OfficeCatalogState_Allowed
		} else if slices.Contains(refused, name) {
			item.State = wshrpc.OfficeCatalogState_Ask
		}
		cb.add(item)
	}
}

func readOpencodeServers(dir string) map[string]json.RawMessage {
	rtn := make(map[string]json.RawMessage)
	for _, name := range []string{"config.json", "opencode.json", "opencode.jsonc"} {
		var config struct {
			Servers map[string]json.RawMessage `json:"mcp"`
		}
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil || json.Unmarshal(dropJsonComments(data), &config) != nil {
			continue
		}
		maps.Copy(rtn, config.Servers)
	}
	return rtn
}

// a comment, or a string, which can look like it has one inside
var jsonCommentRe = regexp.MustCompile(`(?s)"(?:[^"\\]|\\.)*"|//[^\n]*|/\*.*?\*/`)
var trailingCommaRe = regexp.MustCompile(`"(?:[^"\\]|\\.)*"|,\s*[}\]]`)

func dropJsonComments(data []byte) []byte {
	data = jsonCommentRe.ReplaceAllFunc(data, func(part []byte) []byte {
		if part[0] == '"' {
			return part
		}
		return nil
	})
	return trailingCommaRe.ReplaceAllFunc(data, func(part []byte) []byte {
		if part[0] == '"' {
			return part
		}
		return part[len(part)-1:]
	})
}

func hasOpencodeConfig(root string) bool {
	return slices.ContainsFunc([]string{"opencode.json", "opencode.jsonc", ".opencode"}, func(name string) bool { return fileExists(filepath.Join(root, name)) })
}

func makeCatalog(root string, saved projectMemory, repos []string) *wshrpc.OfficeCatalog {
	cb := &catalogBuilder{root: root}
	for _, dir := range listSkillDirs(root) {
		if dir.scope == wshrpc.OfficeScope_Project && filepath.Base(filepath.Dir(dir.dir)) == ".opencode" && !saved.OwnConfig {
			continue
		}
		cb.addSkills(dir, "")
	}
	cb.addCommands(filepath.Join(root, ".claude", "commands"), wshrpc.OfficeScope_Project, "")
	cb.addCommands(filepath.Join(claudeHome(), "commands"), wshrpc.OfficeScope_Account, "")
	account := readClaudeAccount()
	cb.addProjectServers(allowedServers(root, saved))
	cb.addServers(account.Projects[root].Servers, wshrpc.OfficeScope_Account, claudeOnly, "")
	cb.addServers(account.Servers, wshrpc.OfficeScope_Account, claudeOnly, "")
	for _, name := range readCodexServers(filepath.Join(root, ".codex")) {
		cb.add(&wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Server, Name: name, Scope: wshrpc.OfficeScope_Project, Engines: codexOnly})
	}
	for _, name := range readCodexServers(codexHome()) {
		cb.add(&wshrpc.OfficeCatalogItem{Kind: wshrpc.OfficeCatalog_Server, Name: name, Scope: wshrpc.OfficeScope_Account, Engines: codexOnly})
	}
	cb.addServers(readOpencodeServers(opencodeHome()), wshrpc.OfficeScope_Account, opencodeOnly, "")
	if saved.OwnConfig {
		cb.addServers(readOpencodeServers(root), wshrpc.OfficeScope_Project, opencodeOnly, "")
	}
	rtn := &wshrpc.OfficeCatalog{OwnConfig: saved.OwnConfig, HasOwnConfig: hasOpencodeConfig(root)}
	for _, file := range managedSettingFiles() {
		var settings claudeSettings
		if readJson(file, &settings) {
			cb.addHooks(&settings, wshrpc.OfficeScope_Company, claudeOnly)
			rtn.HooksOff = rtn.HooksOff || settings.DisableAllHooks || settings.ManagedHooksOnly
		}
	}
	for idx, file := range claudeSettingFiles(root) {
		var settings claudeSettings
		readJson(file, &settings)
		rtn.HooksOff = rtn.HooksOff || settings.DisableAllHooks
		cb.addHooks(&settings, []string{wshrpc.OfficeScope_Account, wshrpc.OfficeScope_Project, wshrpc.OfficeScope_Project}[idx], claudeOnly)
	}
	for scope, file := range map[string]string{wshrpc.OfficeScope_Account: filepath.Join(codexHome(), "hooks.json"), wshrpc.OfficeScope_Project: filepath.Join(root, ".codex", "hooks.json")} {
		var settings claudeSettings
		readJson(file, &settings)
		cb.addHooks(&settings, scope, codexOnly)
	}
	for _, repo := range repos {
		cb.addRepo(joinPath(root, repo))
	}
	cb.addPlugins()
	slices.SortStableFunc(cb.items, func(a *wshrpc.OfficeCatalogItem, b *wshrpc.OfficeCatalogItem) int {
		return cmp.Or(strings.Compare(a.Kind, b.Kind), strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)))
	})
	rtn.Items = cb.items
	return rtn
}

func hashServer(config json.RawMessage) string {
	hash := sha256.Sum256(config)
	return hex.EncodeToString(hash[:8])
}

// allowedServers leaves out a server that isn't the one that the user said yes to any more. The file comes with the
// project, so somebody else can change which command it runs.
func allowedServers(root string, saved projectMemory) []string {
	servers := readServers(filepath.Join(root, ".mcp.json"))
	var rtn []string
	for _, name := range slices.Sorted(maps.Keys(saved.Servers)) {
		if config, isThere := servers[name]; isThere && saved.Servers[name] == hashServer(config) {
			rtn = append(rtn, name)
		}
	}
	return rtn
}

func (pm *projectMemory) allowServer(root string, name string, isAllowed bool) {
	pm.Servers = maps.Clone(pm.Servers)
	delete(pm.Servers, name)
	config, isThere := readServers(filepath.Join(root, ".mcp.json"))[name]
	if !isAllowed || !isThere {
		return
	}
	if pm.Servers == nil {
		pm.Servers = make(map[string]string)
	}
	pm.Servers[name] = hashServer(config)
}

func cleanSkillNames(names []string) []string {
	var rtn []string
	for _, name := range names {
		if name = cutText(name, 100); name != "" && !slices.Contains(rtn, name) && len(rtn) < maxAgentSkills {
			rtn = append(rtn, name)
		}
	}
	return rtn
}
