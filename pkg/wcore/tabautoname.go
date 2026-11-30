// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"context"
	"fmt"
	"regexp"
	"strings"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wstore"
)

var defaultTabNameRe = regexp.MustCompile(`^T\d+$`)

// TabNameFromDir returns the last path element of a directory, as shown in the tab bar.
// It handles both "/" and "\" separators because the cwd may come from a remote or Windows shell.
func TabNameFromDir(dir string, isLocal bool) string {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		return ""
	}
	if isLocal && wavebase.ReplaceHomeDir(dir) == "~" {
		return "~"
	}
	trimmed := strings.TrimRight(dir, "/\\")
	if trimmed == "" {
		return "/"
	}
	idx := strings.LastIndexAny(trimmed, "/\\")
	name := trimmed[idx+1:]
	if name == "" || strings.HasSuffix(name, ":") {
		return trimmed
	}
	return name
}

// AutoNameTabFromBlockCwd renames the block's tab after its new cwd, unless the user renamed the tab by hand.
// A tab counts as user-named when its name is neither the default "T<n>" nor the last name we set automatically
// (kept in tab:autoname), so tabs renamed before this feature existed keep their names too.
func AutoNameTabFromBlockCwd(ctx context.Context, blockId string, cwd string) error {
	block, err := wstore.DBGet[*waveobj.Block](ctx, blockId)
	if err != nil || block == nil {
		return err
	}
	tabId, err := wstore.DBFindTabForBlockId(ctx, blockId)
	if err != nil {
		return fmt.Errorf("finding tab for block %s: %w", blockId, err)
	}
	tab, err := wstore.DBGet[*waveobj.Tab](ctx, tabId)
	if err != nil || tab == nil {
		return err
	}
	if tab.Meta.GetBool(waveobj.MetaKey_TabIsDashboard, false) {
		return nil
	}
	isAutoNamed := defaultTabNameRe.MatchString(tab.Name) || tab.Name == tab.Meta.GetString(waveobj.MetaKey_TabAutoName, "")
	if !isAutoNamed {
		return nil
	}
	conn := block.Meta.GetString(waveobj.MetaKey_Connection, "")
	isLocal := conn == "" || conn == "local" || strings.HasPrefix(conn, "local:")
	newName := TabNameFromDir(cwd, isLocal)
	if newName == "" || newName == tab.Name {
		return nil
	}
	if err := wstore.UpdateTabName(ctx, tabId, newName); err != nil {
		return err
	}
	tabORef := waveobj.ORef{OType: waveobj.OType_Tab, OID: tabId}
	if err := wstore.UpdateObjectMeta(ctx, tabORef, waveobj.MetaMapType{waveobj.MetaKey_TabAutoName: newName}, false); err != nil {
		return err
	}
	SendWaveObjUpdate(tabORef)
	return nil
}
