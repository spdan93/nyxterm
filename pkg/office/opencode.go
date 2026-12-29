// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// OpenCode runs models of many companies with the accounts that the user connected in it. It has no hooks on the
// command line, so a small plugin of ours reports to the office.

const opencodePluginName = "office-plugin.js"

//go:embed opencode-plugin.js
var opencodePlugin string

var opencodeModelRe = regexp.MustCompile(`(?m)^([^\s/{}"]+/[^\s{}"]+)\n\{`)

// opencodePermissions is a list of rules where the last match wins.
func opencodePermissions(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) json.RawMessage {
	canWrite := canEdit(run, agent)
	action := func(allowed bool) string {
		if allowed {
			return "allow"
		}
		return "deny"
	}
	// OpenCode has no sandbox and nothing that reviews commands, so this and our plugin only stop the obvious ones
	bash := `{"*":"allow","git push*":"deny","sudo *":"deny"}`
	outside := "deny"
	if !run.Autonomous {
		outside = "ask"
		bash = `{"*":"ask"`
		for _, sub := range []string{"diff", "log", "show", "status"} {
			bash += fmt.Sprintf(`,"git %s*":"allow"`, sub)
		}
		if canWrite && run.TestCmd != "" {
			bash += fmt.Sprintf(`,%s:"allow"`, jsonStr(run.TestCmd))
		}
		for _, command := range run.Checks {
			if canWrite {
				bash += fmt.Sprintf(`,%s:"allow"`, jsonStr(command))
			}
		}
		bash += `,"git push*":"deny"}`
	}
	// written by hand, because the order matters and Go sorts the keys of a map
	return json.RawMessage(fmt.Sprintf(`{"*":"allow","read":%s,"edit":%s,"task":"%s","todowrite":"%s","skill":"%s","question":"deny","external_directory":"%s","bash":%s}`,
		opencodeFileRules(run, true), opencodeFileRules(run, canWrite), action(canUseHelpers(run, agent.Id)), action(canWrite), action(!agent.NoSkills), outside, bash))
}

func makeOpencodeConfig(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, agentDir string) string {
	build := map[string]any{}
	if effort := agentEffort(agent); effort != "" {
		build["variant"] = effort
	}
	// a path on Windows starts with a letter, which would be read as the host
	pluginPath := "/" + strings.TrimPrefix(filepath.ToSlash(filepath.Join(agentDir, opencodePluginName)), "/")
	pluginUrl := url.URL{Scheme: "file", Path: pluginPath}
	instructions := []string{filepath.ToSlash(filepath.Join(agentDir, "prompt.md"))}
	// with the project's settings off, OpenCode doesn't look for these either
	for _, name := range []string{"AGENTS.md", "CLAUDE.md"} {
		path := filepath.Join(agentWorkDir(run, agent), name)
		if finfo, err := os.Stat(path); err == nil && finfo.Mode().IsRegular() {
			instructions = append(instructions, filepath.ToSlash(path))
			break
		}
	}
	servers := map[string]any{"office": map[string]any{
		"type": "local", "command": append([]string{getWshPath()}, makeMcpArgs(run, agent)...), "enabled": true,
	}}
	for _, tool := range agentTools(agent) {
		servers[tool.Id] = map[string]any{"type": "local", "command": append([]string{getWshPath()}, makeExtraToolArgs(tool)...), "enabled": true}
	}
	return jsonStr(map[string]any{
		"autoupdate":    false,
		"share":         "disabled",
		"default_agent": "build",
		"instructions":  instructions,
		"plugin":        []string{pluginUrl.String()},
		// a title for the conversation would be one more request
		"agent": map[string]any{"build": build, "title": map[string]any{"disable": true}},
		"mcp":   servers,
	})
}

func makeOpencodeArgs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, agentDir string, prompt string) ([]string, error) {
	settings := jsonStr(map[string]any{"wsh": getWshPath(), "dir": agentDir, "permission": opencodePermissions(run, agent), "noServers": append([]string{}, agent.NoServers...)})
	files := map[string]string{
		opencodePluginName: "const Office = " + settings + ";\n" + opencodePlugin,
		"prompt.md":        makeSystemPrompt(run, agent),
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(agentDir, name), []byte(content), 0600); err != nil {
			return nil, err
		}
	}
	args := []string{"opencode", "--prompt", prompt}
	if agent.Model != "" {
		args = append(args, "--model", agent.Model)
	}
	if hasConversation(agent) {
		args = append(args, "--session", agent.SessionId)
	}
	return args, nil
}

// parseOpencodeModels reads the output of "opencode models --verbose": a line with the id and then its JSON.
func parseOpencodeModels(output []byte) *wshrpc.OfficeEngineModels {
	rtn := &wshrpc.OfficeEngineModels{}
	for _, loc := range opencodeModelRe.FindAllSubmatchIndex(output, -1) {
		var model struct {
			Name         string `json:"name"`
			ProviderId   string `json:"providerID"`
			Status       string `json:"status"`
			Capabilities struct {
				ToolCall bool `json:"toolcall"`
			} `json:"capabilities"`
			Variants map[string]any `json:"variants"`
		}
		if json.NewDecoder(bytes.NewReader(output[loc[1]-1:])).Decode(&model) != nil || !model.Capabilities.ToolCall || model.Status == "deprecated" {
			continue
		}
		item := &wshrpc.OfficeModel{Id: string(output[loc[2]:loc[3]]), Label: fmt.Sprintf("%s (%s)", model.Name, model.ProviderId)}
		for effort := range model.Variants {
			item.Efforts = append(item.Efforts, effort)
		}
		slices.Sort(item.Efforts)
		rtn.Models = append(rtn.Models, item)
	}
	return rtn
}

func (ur *usageReader) readOpencodeLine(line []byte) {
	var entry struct {
		Input  int64   `json:"input"`
		Cached int64   `json:"cached"`
		Output int64   `json:"output"`
		Cost   float64 `json:"cost"`
	}
	if json.Unmarshal(line, &entry) != nil {
		return
	}
	addUsage(&ur.usage, &wshrpc.OfficeUsage{InputTokens: entry.Input, CachedTokens: entry.Cached, OutputTokens: entry.Output, CostUsd: entry.Cost})
}
