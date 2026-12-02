// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0
package wcore

import (
	"context"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wstore"
)

func makeTestTab(t *testing.T, ctx context.Context) *waveobj.Tab {
	t.Helper()
	tab := &waveobj.Tab{OID: uuid.NewString(), Name: "T1", Meta: waveobj.MetaMapType{}}
	if err := wstore.DBInsert(ctx, tab); err != nil {
		t.Fatalf("insert tab: %v", err)
	}
	return tab
}

func makeTestBlock(t *testing.T, ctx context.Context, tabId string, view string) string {
	t.Helper()
	block, err := createBlockObj(ctx, tabId, &waveobj.BlockDef{Meta: waveobj.MetaMapType{"view": view}}, nil)
	if err != nil {
		t.Fatalf("create block: %v", err)
	}
	return block.OID
}

func TestMoveBlock_TabToGroupAndBack(t *testing.T) {
	ctx := initTestWStore(t)
	tab := makeTestTab(t, ctx)
	termId := makeTestBlock(t, ctx, tab.OID, "term")
	groupId := makeTestBlock(t, ctx, tab.OID, "blockgroup")

	if err := MoveBlock(ctx, termId, waveobj.MakeORef(waveobj.OType_Block, groupId)); err != nil {
		t.Fatalf("move into group: %v", err)
	}
	gotTab, _ := wstore.DBMustGet[*waveobj.Tab](ctx, tab.OID)
	if slices.Contains(gotTab.BlockIds, termId) {
		t.Errorf("tab still lists moved block: %v", gotTab.BlockIds)
	}
	group, _ := wstore.DBMustGet[*waveobj.Block](ctx, groupId)
	if !slices.Equal(group.SubBlockIds, []string{termId}) {
		t.Errorf("group subblockids = %v, want [%s]", group.SubBlockIds, termId)
	}
	term, _ := wstore.DBMustGet[*waveobj.Block](ctx, termId)
	if term.ParentORef != waveobj.MakeORef(waveobj.OType_Block, groupId).String() {
		t.Errorf("parentoref = %q", term.ParentORef)
	}
	foundTab, err := wstore.DBFindTabForBlockId(ctx, termId)
	if err != nil || foundTab != tab.OID {
		t.Errorf("DBFindTabForBlockId = %q, %v", foundTab, err)
	}

	if err := MoveBlock(ctx, termId, waveobj.MakeORef(waveobj.OType_Tab, tab.OID)); err != nil {
		t.Fatalf("move back to tab: %v", err)
	}
	gotTab, _ = wstore.DBMustGet[*waveobj.Tab](ctx, tab.OID)
	if !slices.Contains(gotTab.BlockIds, termId) {
		t.Errorf("tab does not list block after moving back: %v", gotTab.BlockIds)
	}
	group, _ = wstore.DBMustGet[*waveobj.Block](ctx, groupId)
	if len(group.SubBlockIds) != 0 {
		t.Errorf("group still has children: %v", group.SubBlockIds)
	}
}

func TestMoveBlock_RejectsOtherTabAndSelf(t *testing.T) {
	ctx := initTestWStore(t)
	tab1 := makeTestTab(t, ctx)
	tab2 := makeTestTab(t, ctx)
	termId := makeTestBlock(t, ctx, tab1.OID, "term")
	otherGroupId := makeTestBlock(t, ctx, tab2.OID, "blockgroup")

	if err := MoveBlock(ctx, termId, waveobj.MakeORef(waveobj.OType_Tab, tab2.OID)); err == nil {
		t.Errorf("expected error moving block to another tab")
	}
	if err := MoveBlock(ctx, termId, waveobj.MakeORef(waveobj.OType_Block, otherGroupId)); err == nil {
		t.Errorf("expected error moving block into a group of another tab")
	}
	if err := MoveBlock(ctx, termId, waveobj.MakeORef(waveobj.OType_Block, termId)); err == nil {
		t.Errorf("expected error moving block into itself")
	}
}
