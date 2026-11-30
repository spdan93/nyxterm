// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"context"
	"fmt"
	"strings"

	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wconfig"
)

func isLocalConnName(conn string) bool {
	return conn == "" || conn == "local" || strings.HasPrefix(conn, "local:")
}

// CreateProjectTab opens a saved project in a new tab. The tab starts with only the agent terminal;
// tab:projectlayout tells the tab's frontend to build the rest of the project layout around it
// (explorer, auxiliary terminal, editor slot), reusing the same code as the sidebar "explorer" button.
func CreateProjectTab(ctx context.Context, workspaceId string, projectKey string) (string, error) {
	project, ok := wconfig.GetWatcher().GetFullConfig().Projects[projectKey]
	if !ok {
		return "", fmt.Errorf("project %q not found in projects.json", projectKey)
	}
	if project.Dir == "" {
		return "", fmt.Errorf("project %q has no dir", projectKey)
	}
	name := project.Name
	if name == "" {
		name = TabNameFromDir(project.Dir, isLocalConnName(project.Connection))
	}
	tabMeta := waveobj.MetaMapType{waveobj.MetaKey_TabProjectLayout: true}
	if isLocalConnName(project.Connection) {
		tabMeta[waveobj.MetaKey_TabCwd] = project.Dir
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
	if err := ApplyPortableLayout(ctx, tab.OID, layout, true); err != nil {
		return tab.OID, fmt.Errorf("error applying project layout: %w", err)
	}
	if err := SetActiveTab(ctx, workspaceId, tab.OID); err != nil {
		return tab.OID, fmt.Errorf("error activating project tab: %w", err)
	}
	return tab.OID, nil
}
