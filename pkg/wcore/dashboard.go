// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wconfig"
	"github.com/spdan93/nyxterm/pkg/wstore"
)

const DashboardTabName = "Dashboard"

// Version 2 added the agent panel.
const DashboardVersion = 2

// Insert order matters: an index pair like {0, 0} splits the block already at index 0 into a column.
func GetDashboardLayout() PortableLayout {
	return PortableLayout{
		{IndexArr: []int{0}, BlockDef: &waveobj.BlockDef{
			Meta: waveobj.MetaMapType{
				waveobj.MetaKey_View: "agents",
			},
		}},
		{IndexArr: []int{1}, BlockDef: &waveobj.BlockDef{
			Meta: waveobj.MetaMapType{
				waveobj.MetaKey_View:        "sysinfo",
				waveobj.MetaKey_SysinfoType: "CPU + Mem",
			},
		}},
		{IndexArr: []int{0, 0}, BlockDef: &waveobj.BlockDef{
			Meta: waveobj.MetaMapType{
				waveobj.MetaKey_View: "projects",
			},
		}, Focused: true},
		{IndexArr: []int{1, 1}, BlockDef: &waveobj.BlockDef{
			Meta: waveobj.MetaMapType{
				waveobj.MetaKey_View: "processviewer",
			},
		}},
	}
}

func isDashboardTabEnabled() bool {
	return wconfig.GetWatcher().GetFullConfig().Settings.TabDashboard
}

func IsDashboardTab(tab *waveobj.Tab) bool {
	if tab == nil {
		return false
	}
	return tab.Meta.GetBool(waveobj.MetaKey_TabIsDashboard, false)
}

// The dashboard tab can only be removed together with its workspace, and only while the feature is enabled.
func IsProtectedDashboardTab(ctx context.Context, tabId string) bool {
	if !isDashboardTabEnabled() {
		return false
	}
	tab, err := wstore.DBGet[*waveobj.Tab](ctx, tabId)
	if err != nil {
		return false
	}
	return IsDashboardTab(tab)
}

// Always appends the dashboard tab and never activates it, so callers that create a workspace still focus a regular tab.
func createDashboardTab(ctx context.Context, wsId string) (string, error) {
	tab, err := createTabObj(ctx, wsId, DashboardTabName, waveobj.MetaMapType{
		waveobj.MetaKey_TabIsDashboard:  true,
		waveobj.MetaKey_TabDashboardVer: DashboardVersion,
	})
	if err != nil {
		return "", fmt.Errorf("error creating dashboard tab: %w", err)
	}
	err = ApplyPortableLayout(ctx, tab.OID, GetDashboardLayout())
	if err != nil {
		return tab.OID, fmt.Errorf("error applying dashboard layout: %w", err)
	}
	return tab.OID, nil
}

func findDashboardTabIdx(ctx context.Context, ws *waveobj.Workspace) int {
	for idx, tabId := range ws.TabIds {
		tab, err := wstore.DBGet[*waveobj.Tab](ctx, tabId)
		if err != nil {
			continue
		}
		if IsDashboardTab(tab) {
			return idx
		}
	}
	return -1
}

func findBlockIdByView(ctx context.Context, tab *waveobj.Tab, view string) string {
	for _, blockId := range tab.BlockIds {
		block, err := wstore.DBGet[*waveobj.Block](ctx, blockId)
		if err != nil || block == nil {
			continue
		}
		if block.Meta.GetString(waveobj.MetaKey_View, "") == view {
			return blockId
		}
	}
	return ""
}

// Dashboards created before the agent panel existed get it once, above the first block; closing it afterwards sticks.
func upgradeDashboardTab(ctx context.Context, tabId string) error {
	tab, err := wstore.DBMustGet[*waveobj.Tab](ctx, tabId)
	if err != nil {
		return err
	}
	if tab.Meta.GetInt(waveobj.MetaKey_TabDashboardVer, 0) >= DashboardVersion {
		return nil
	}
	blockData, err := CreateBlock(ctx, tab.OID, &waveobj.BlockDef{
		Meta: waveobj.MetaMapType{waveobj.MetaKey_View: "agents"},
	}, &waveobj.RuntimeOpts{})
	if err != nil {
		return fmt.Errorf("error creating agent panel block: %w", err)
	}
	action := waveobj.LayoutActionData{
		ActionType: LayoutActionDataType_Insert,
		BlockId:    blockData.OID,
	}
	projectsBlockId := findBlockIdByView(ctx, tab, "projects")
	if projectsBlockId != "" {
		action = waveobj.LayoutActionData{
			ActionType:    LayoutActionDataType_SplitVertical,
			BlockId:       blockData.OID,
			TargetBlockId: projectsBlockId,
			Position:      "before",
		}
	}
	err = QueueLayoutActionForTab(ctx, tab.OID, action)
	if err != nil {
		return fmt.Errorf("error adding agent panel to dashboard layout: %w", err)
	}
	return wstore.UpdateObjectMeta(ctx, waveobj.MakeORef(waveobj.OType_Tab, tab.OID), waveobj.MetaMapType{
		waveobj.MetaKey_TabDashboardVer: DashboardVersion,
	}, false)
}

func ensureDashboardTabForWorkspace(ctx context.Context, wsId string) error {
	ws, err := GetWorkspace(ctx, wsId)
	if err != nil {
		return fmt.Errorf("error getting workspace %s: %w", wsId, err)
	}
	dashIdx := findDashboardTabIdx(ctx, ws)
	if dashIdx >= 0 {
		err = upgradeDashboardTab(ctx, ws.TabIds[dashIdx])
		if err != nil {
			log.Printf("error upgrading dashboard tab in workspace %s: %v\n", wsId, err)
		}
	}
	if dashIdx == 0 {
		return nil
	}
	if dashIdx < 0 {
		_, err = createDashboardTab(ctx, wsId)
		if err != nil {
			return err
		}
		ws, err = GetWorkspace(ctx, wsId)
		if err != nil {
			return fmt.Errorf("error getting workspace %s: %w", wsId, err)
		}
		dashIdx = len(ws.TabIds) - 1
	}
	dashTabId := ws.TabIds[dashIdx]
	newTabIds := make([]string, 0, len(ws.TabIds))
	newTabIds = append(newTabIds, dashTabId)
	for idx, tabId := range ws.TabIds {
		if idx == dashIdx {
			continue
		}
		newTabIds = append(newTabIds, tabId)
	}
	return UpdateWorkspaceTabIds(ctx, wsId, newTabIds)
}

// Makes sure every workspace starts with a dashboard tab (created if missing, moved to the first position otherwise).
func EnsureDashboardTabs() {
	if !isDashboardTabEnabled() {
		return
	}
	ctx, cancelFn := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelFn()
	wsIds, err := wstore.DBGetAllOIDsByType(ctx, waveobj.OType_Workspace)
	if err != nil {
		log.Printf("error listing workspaces for dashboard tabs: %v\n", err)
		return
	}
	for _, wsId := range wsIds {
		err = ensureDashboardTabForWorkspace(ctx, wsId)
		if err != nil {
			log.Printf("error ensuring dashboard tab for workspace %s: %v\n", wsId, err)
		}
	}
}
