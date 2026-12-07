// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wconfig"
)

const (
	WorkspaceTemplateDir  = ".nyxterm"
	WorkspaceTemplateFile = "workspace.json"
)

func isLocalConnName(conn string) bool {
	return conn == "" || conn == "local" || strings.HasPrefix(conn, "local:")
}

// CreateProjectTab opens a saved project in a new tab.
func CreateProjectTab(ctx context.Context, workspaceId string, projectKey string) (string, error) {
	project, ok := wconfig.GetWatcher().GetFullConfig().Projects[projectKey]
	if !ok {
		return "", fmt.Errorf("project %q not found in projects.json", projectKey)
	}
	if project.Dir == "" {
		return "", fmt.Errorf("project %q has no dir", projectKey)
	}
	return createProjectTabFromConfig(ctx, workspaceId, project, "")
}

// CreateProjectTabForDir opens any folder (e.g. a recent project) with the project layout,
// starting project:defaultagent only when that setting is set (off by default).
func CreateProjectTabForDir(ctx context.Context, workspaceId string, dir string, connection string) (string, error) {
	if strings.TrimSpace(dir) == "" {
		return "", fmt.Errorf("no dir given")
	}
	if isLocalConnName(connection) {
		connection = ""
	}
	project := wconfig.ProjectConfigType{
		Dir:        dir,
		Connection: connection,
		AgentCmd:   wconfig.GetWatcher().GetFullConfig().Settings.ProjectDefaultAgent,
	}
	return createProjectTabFromConfig(ctx, workspaceId, project, "")
}

// CreateProjectTabForPath opens a local folder or file handed to the app by the OS ("Open with NyxTerm",
// command line, Dock). A file opens its folder as the project, with the file in the editor.
func CreateProjectTabForPath(ctx context.Context, workspaceId string, path string) (string, error) {
	if strings.TrimSpace(path) == "" {
		return "", fmt.Errorf("no path given")
	}
	absPath, err := filepath.Abs(wavebase.ExpandHomeDirSafe(path))
	if err != nil {
		return "", fmt.Errorf("invalid path %q: %w", path, err)
	}
	info, err := os.Stat(absPath)
	if err != nil {
		return "", fmt.Errorf("cannot open %q: %w", absPath, err)
	}
	dir := absPath
	openFile := ""
	if !info.IsDir() {
		dir = filepath.Dir(absPath)
		openFile = absPath
	}
	project := wconfig.ProjectConfigType{
		Dir:      dir,
		AgentCmd: wconfig.GetWatcher().GetFullConfig().Settings.ProjectDefaultAgent,
	}
	return createProjectTabFromConfig(ctx, workspaceId, project, openFile)
}

func hasLocalWorkspaceTemplate(project wconfig.ProjectConfigType) bool {
	if !isLocalConnName(project.Connection) {
		return false
	}
	path := filepath.Join(wavebase.ExpandHomeDirSafe(project.Dir), WorkspaceTemplateDir, WorkspaceTemplateFile)
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

// The tab starts with only the agent terminal; tab:projectlayout tells the tab's frontend to build the
// rest of the project layout around it (explorer, auxiliary terminal, editor slot), reusing the same
// code as the sidebar "explorer" button.
func createProjectTabFromConfig(ctx context.Context, workspaceId string, project wconfig.ProjectConfigType, openFile string) (string, error) {
	name := project.Name
	if name == "" {
		name = TabNameFromDir(project.Dir, isLocalConnName(project.Connection))
	}
	tabMeta := waveobj.MetaMapType{waveobj.MetaKey_TabProjectLayout: true}
	if isLocalConnName(project.Connection) {
		tabMeta[waveobj.MetaKey_TabCwd] = project.Dir
	}
	if openFile != "" {
		tabMeta[waveobj.MetaKey_TabProjectOpenFile] = openFile
	}
	// With a workspace template the frontend creates the agent terminal after the trust question, so
	// it starts once with the template's env instead of being restarted in front of the user.
	if hasLocalWorkspaceTemplate(project) {
		tabMeta[waveobj.MetaKey_TabProjectTemplate] = true
		if agentCmd := strings.TrimSpace(project.AgentCmd); agentCmd != "" {
			tabMeta[waveobj.MetaKey_TabProjectAgentCmd] = agentCmd
		}
		tab, err := createTabObj(ctx, workspaceId, name, tabMeta)
		if err != nil {
			return "", fmt.Errorf("error creating project tab: %w", err)
		}
		if err := SetActiveTab(ctx, workspaceId, tab.OID); err != nil {
			return tab.OID, fmt.Errorf("error activating project tab: %w", err)
		}
		return tab.OID, nil
	}
	tab, err := createTabObj(ctx, workspaceId, name, tabMeta)
	if err != nil {
		return "", fmt.Errorf("error creating project tab: %w", err)
	}
	termMeta := waveobj.MetaMapType{
		waveobj.MetaKey_View:       "term",
		waveobj.MetaKey_Controller: "shell",
		waveobj.MetaKey_CmdCwd:     project.Dir,
	}
	if !isLocalConnName(project.Connection) {
		termMeta[waveobj.MetaKey_Connection] = project.Connection
	}
	if strings.TrimSpace(project.AgentCmd) != "" {
		termMeta[waveobj.MetaKey_CmdInitScript] = strings.TrimSpace(project.AgentCmd) + "\n"
	}
	layout := PortableLayout{
		{IndexArr: []int{0}, BlockDef: &waveobj.BlockDef{Meta: termMeta}, Focused: true},
	}
	if err := ApplyPortableLayout(ctx, tab.OID, layout); err != nil {
		return tab.OID, fmt.Errorf("error applying project layout: %w", err)
	}
	if err := SetActiveTab(ctx, workspaceId, tab.OID); err != nil {
		return tab.OID, fmt.Errorf("error activating project tab: %w", err)
	}
	return tab.OID, nil
}
