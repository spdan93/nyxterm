// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func findItem(catalog *wshrpc.OfficeCatalog, kind string, name string) *wshrpc.OfficeCatalogItem {
	for _, item := range catalog.Items {
		if item.Kind == kind && item.Name == name {
			return item
		}
	}
	return nil
}

func TestCatalogShowsWhatTheProgramsKnow(t *testing.T) {
	home, root := t.TempDir(), t.TempDir()
	t.Setenv("CLAUDE_CONFIG_DIR", filepath.Join(home, ".claude"))
	t.Setenv("CODEX_HOME", filepath.Join(home, ".codex"))
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, ".config"))
	plugin := filepath.Join(home, "plugin")
	for name, text := range map[string]string{
		".claude/skills/motion/SKILL.md":         "---\nname: motion\ndescription: Use for movement: always\n---\nText",
		".claude/skills/ship/SKILL.md":           "---\nname: ship\ndescription: >\n  Publishes\n  the app\ndisable-model-invocation: true\n---\n",
		".claude/settings.json":                  `{"enabledPlugins":{"kit@shop":true,"old@shop":false},"hooks":{"Stop":[{"hooks":[{"type":"command","command":"./verify.sh"}]}]}}`,
		".claude/.claude.json":                   `{"mcpServers":{"figma":{"type":"http","url":"https://me:secret@figma.test/mcp?key=secret"}}}`,
		".claude/plugins/installed_plugins.json": `{"version":2,"plugins":{"kit@shop":[{"scope":"user","installPath":` + jsonStr(plugin) + `}],"old@shop":[{"installPath":` + jsonStr(plugin) + `}]}}`,
		"plugin/skills/review/SKILL.md":          "---\ndescription: Reviews\n---\n",
		"plugin/.mcp.json":                       `{"mcpServers":{"board":{"command":"/usr/bin/board","args":["--key=secret"]}}}`,
		".codex/config.toml":                     "[mcp_servers.docs]\ncommand=\"x\"\n",
		".config/opencode/opencode.jsonc":        "{\n// \"mcp\": here\n\"mcp\": {\"maps\": {\"command\": [\"npx\", \"maps\"]},}}",
	} {
		os.MkdirAll(filepath.Dir(filepath.Join(home, name)), 0755)
		writeFile(t, home, name, text)
	}
	os.MkdirAll(filepath.Join(root, ".claude", "skills", "motion"), 0755)
	writeFile(t, root, ".claude/skills/motion/SKILL.md", "---\ndescription: Of the project\n---\n")
	writeFile(t, root, ".mcp.json", `{"mcpServers":{"db":{"command":"db"}}}`)
	writeFile(t, root, "opencode.json", `{"mcp":{"own":{"command":["own"]}}}`)
	catalog := makeCatalog(root, projectMemory{}, nil)
	if strings.Contains(jsonStr(catalog), "secret") {
		t.Fatalf("shows a password: %s", jsonStr(catalog))
	}
	motion, count := findItem(catalog, wshrpc.OfficeCatalog_Skill, "motion"), 0
	for _, item := range catalog.Items {
		if item.Name == "motion" {
			count++
		}
	}
	if count != 2 || motion == nil {
		t.Fatalf("motion %d times", count)
	}
	for kind, names := range map[string][]string{
		wshrpc.OfficeCatalog_Skill:  {"ship", "kit:review"},
		wshrpc.OfficeCatalog_Server: {"figma", "plugin:kit:board", "docs", "maps", "db"},
		wshrpc.OfficeCatalog_Hook:   {"./verify.sh"},
	} {
		for _, name := range names {
			if findItem(catalog, kind, name) == nil {
				t.Fatalf("%s %s is missing in %s", kind, name, jsonStr(catalog))
			}
		}
	}
	if ship := findItem(catalog, wshrpc.OfficeCatalog_Skill, "ship"); ship.State != wshrpc.OfficeCatalogState_Manual || ship.About != "Publishes the app" {
		t.Fatalf("ship=%+v", ship)
	}
	if !catalog.HasOwnConfig || findItem(catalog, wshrpc.OfficeCatalog_Server, "own") != nil {
		t.Fatal("the project's own OpenCode settings need the user's ok")
	}
	if findItem(catalog, wshrpc.OfficeCatalog_Server, "db").State != wshrpc.OfficeCatalogState_Ask {
		t.Fatal("the project's server needs the user's ok")
	}
	saved := projectMemory{OwnConfig: true}
	saved.allowServer(root, "db", true)
	catalog = makeCatalog(root, saved, nil)
	if findItem(catalog, wshrpc.OfficeCatalog_Server, "db").State != wshrpc.OfficeCatalogState_Allowed || findItem(catalog, wshrpc.OfficeCatalog_Server, "own") == nil {
		t.Fatalf("not allowed: %s", jsonStr(catalog))
	}
	writeFile(t, root, ".mcp.json", `{"mcpServers":{"db":{"command":"something else"}}}`)
	if names := allowedServers(root, saved); len(names) != 0 {
		t.Fatalf("the server changed and is still allowed: %v", names)
	}
}
