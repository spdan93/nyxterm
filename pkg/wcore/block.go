// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"context"
	"fmt"
	"log"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/filestore"
	"github.com/spdan93/nyxterm/pkg/util/utilfn"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wps"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wstore"
)

func CreateSubBlock(ctx context.Context, blockId string, blockDef *waveobj.BlockDef) (*waveobj.Block, error) {
	if blockDef == nil {
		return nil, fmt.Errorf("blockDef is nil")
	}
	if blockDef.Meta == nil || blockDef.Meta.GetString(waveobj.MetaKey_View, "") == "" {
		return nil, fmt.Errorf("no view provided for new block")
	}
	blockData, err := createSubBlockObj(ctx, blockId, blockDef)
	if err != nil {
		return nil, fmt.Errorf("error creating sub block: %w", err)
	}
	return blockData, nil
}

func createSubBlockObj(ctx context.Context, parentBlockId string, blockDef *waveobj.BlockDef) (*waveobj.Block, error) {
	return wstore.WithTxRtn(ctx, func(tx *wstore.TxWrap) (*waveobj.Block, error) {
		parentBlock, _ := wstore.DBGet[*waveobj.Block](tx.Context(), parentBlockId)
		if parentBlock == nil {
			return nil, fmt.Errorf("parent block not found: %q", parentBlockId)
		}
		blockId := uuid.NewString()
		blockData := &waveobj.Block{
			OID:         blockId,
			ParentORef:  waveobj.MakeORef(waveobj.OType_Block, parentBlockId).String(),
			RuntimeOpts: nil,
			Meta:        blockDef.Meta,
		}
		wstore.DBInsert(tx.Context(), blockData)
		parentBlock.SubBlockIds = append(parentBlock.SubBlockIds, blockId)
		wstore.DBUpdate(tx.Context(), parentBlock)
		return blockData, nil
	})
}

func CreateBlock(ctx context.Context, tabId string, blockDef *waveobj.BlockDef, rtOpts *waveobj.RuntimeOpts) (rtnBlock *waveobj.Block, rtnErr error) {
	var blockCreated bool
	var newBlockOID string
	defer func() {
		if rtnErr == nil {
			return
		}
		// if there was an error, and we created the block, clean it up since the function failed
		if blockCreated && newBlockOID != "" {
			deleteBlockObj(ctx, newBlockOID)
			filestore.WFS.DeleteZone(ctx, newBlockOID)
		}
	}()
	if blockDef == nil {
		return nil, fmt.Errorf("blockDef is nil")
	}
	if blockDef.Meta == nil || blockDef.Meta.GetString(waveobj.MetaKey_View, "") == "" {
		return nil, fmt.Errorf("no view provided for new block")
	}
	blockData, err := createBlockObj(ctx, tabId, blockDef, rtOpts)
	if err != nil {
		return nil, fmt.Errorf("error creating block: %w", err)
	}
	blockCreated = true
	newBlockOID = blockData.OID
	// upload the files if present
	if len(blockDef.Files) > 0 {
		for fileName, fileDef := range blockDef.Files {
			err := filestore.WFS.MakeFile(ctx, newBlockOID, fileName, fileDef.Meta, wshrpc.FileOpts{})
			if err != nil {
				return nil, fmt.Errorf("error making blockfile %q: %w", fileName, err)
			}
			err = filestore.WFS.WriteFile(ctx, newBlockOID, fileName, []byte(fileDef.Content))
			if err != nil {
				return nil, fmt.Errorf("error writing blockfile %q: %w", fileName, err)
			}
		}
	}
	return blockData, nil
}

func createBlockObj(ctx context.Context, tabId string, blockDef *waveobj.BlockDef, rtOpts *waveobj.RuntimeOpts) (*waveobj.Block, error) {
	return wstore.WithTxRtn(ctx, func(tx *wstore.TxWrap) (*waveobj.Block, error) {
		tab, _ := wstore.DBGet[*waveobj.Tab](tx.Context(), tabId)
		if tab == nil {
			return nil, fmt.Errorf("tab not found: %q", tabId)
		}
		blockId := uuid.NewString()
		blockData := &waveobj.Block{
			OID:         blockId,
			ParentORef:  waveobj.MakeORef(waveobj.OType_Tab, tabId).String(),
			RuntimeOpts: rtOpts,
			Meta:        blockDef.Meta,
		}
		wstore.DBInsert(tx.Context(), blockData)
		tab.BlockIds = append(tab.BlockIds, blockId)
		wstore.DBUpdate(tx.Context(), tab)
		return blockData, nil
	})
}

func removeBlockFromParent(ctx context.Context, parentORef *waveobj.ORef, blockId string) error {
	switch parentORef.OType {
	case waveobj.OType_Tab:
		tab, _ := wstore.DBGet[*waveobj.Tab](ctx, parentORef.OID)
		if tab == nil {
			return fmt.Errorf("tab not found: %q", parentORef.OID)
		}
		tab.BlockIds = utilfn.RemoveElemFromSlice(tab.BlockIds, blockId)
		wstore.DBUpdate(ctx, tab)
	case waveobj.OType_Block:
		parentBlock, _ := wstore.DBGet[*waveobj.Block](ctx, parentORef.OID)
		if parentBlock == nil {
			return fmt.Errorf("parent block not found: %q", parentORef.OID)
		}
		parentBlock.SubBlockIds = utilfn.RemoveElemFromSlice(parentBlock.SubBlockIds, blockId)
		wstore.DBUpdate(ctx, parentBlock)
	default:
		return fmt.Errorf("invalid parent type: %q", parentORef.OType)
	}
	return nil
}

func addBlockToParent(ctx context.Context, parentORef *waveobj.ORef, blockId string) error {
	switch parentORef.OType {
	case waveobj.OType_Tab:
		tab, _ := wstore.DBGet[*waveobj.Tab](ctx, parentORef.OID)
		if tab == nil {
			return fmt.Errorf("tab not found: %q", parentORef.OID)
		}
		tab.BlockIds = append(tab.BlockIds, blockId)
		wstore.DBUpdate(ctx, tab)
	case waveobj.OType_Block:
		parentBlock, _ := wstore.DBGet[*waveobj.Block](ctx, parentORef.OID)
		if parentBlock == nil {
			return fmt.Errorf("parent block not found: %q", parentORef.OID)
		}
		parentBlock.SubBlockIds = append(parentBlock.SubBlockIds, blockId)
		wstore.DBUpdate(ctx, parentBlock)
	default:
		return fmt.Errorf("invalid parent type: %q", parentORef.OType)
	}
	return nil
}

// MoveBlock reparents a block inside its tab (tab <-> block group). The block keeps its id, so its
// controller and terminal history survive the move.
func MoveBlock(ctx context.Context, blockId string, newParent waveobj.ORef) error {
	tabId, err := wstore.DBFindTabForBlockId(ctx, blockId)
	if err != nil {
		return fmt.Errorf("error finding tab for block: %w", err)
	}
	switch newParent.OType {
	case waveobj.OType_Tab:
		if newParent.OID != tabId {
			return fmt.Errorf("cannot move block to another tab")
		}
	case waveobj.OType_Block:
		if newParent.OID == blockId {
			return fmt.Errorf("cannot move block into itself")
		}
		targetTabId, err := wstore.DBFindTabForBlockId(ctx, newParent.OID)
		if err != nil {
			return fmt.Errorf("error finding tab for target block: %w", err)
		}
		if targetTabId != tabId {
			return fmt.Errorf("cannot move block to another tab")
		}
	default:
		return fmt.Errorf("invalid parent type: %q", newParent.OType)
	}
	return wstore.WithTx(ctx, func(tx *wstore.TxWrap) error {
		block, _ := wstore.DBGet[*waveobj.Block](tx.Context(), blockId)
		if block == nil {
			return fmt.Errorf("block not found: %q", blockId)
		}
		if newParent.OType == waveobj.OType_Block {
			target, _ := wstore.DBGet[*waveobj.Block](tx.Context(), newParent.OID)
			if target == nil {
				return fmt.Errorf("target block not found: %q", newParent.OID)
			}
			if len(block.SubBlockIds) > 0 {
				return fmt.Errorf("cannot nest a block that has sub-blocks")
			}
		}
		if block.ParentORef == newParent.String() {
			return nil
		}
		oldParent, err := waveobj.ParseORef(block.ParentORef)
		if err != nil {
			return fmt.Errorf("bad block parent oref: %w", err)
		}
		if err := removeBlockFromParent(tx.Context(), &oldParent, blockId); err != nil {
			return err
		}
		if err := addBlockToParent(tx.Context(), &newParent, blockId); err != nil {
			return err
		}
		block.ParentORef = newParent.String()
		wstore.DBUpdate(tx.Context(), block)
		return nil
	})
}

// Must delete all blocks individually first.
// Also deletes LayoutState.
// recursive: if true, will recursively close parent tab, window, workspace, if they are empty.
// Returns new active tab id, error.
func DeleteBlock(ctx context.Context, blockId string, recursive bool) error {
	block, err := wstore.DBGet[*waveobj.Block](ctx, blockId)
	if err != nil {
		return fmt.Errorf("error getting block: %w", err)
	}
	if block == nil {
		return nil
	}
	if len(block.SubBlockIds) > 0 {
		for _, subBlockId := range block.SubBlockIds {
			err := DeleteBlock(ctx, subBlockId, recursive)
			if err != nil {
				return fmt.Errorf("error deleting subblock %s: %w", subBlockId, err)
			}
		}
	}
	parentBlockCount, err := deleteBlockObj(ctx, blockId)
	if err != nil {
		return fmt.Errorf("error deleting block: %w", err)
	}
	log.Printf("DeleteBlock: parentBlockCount: %d", parentBlockCount)
	parentORef := waveobj.ParseORefNoErr(block.ParentORef)

	if recursive && parentORef.OType == waveobj.OType_Tab && parentBlockCount == 0 && !IsProtectedDashboardTab(ctx, parentORef.OID) {
		// if parent tab has no blocks, delete the tab
		log.Printf("DeleteBlock: parent tab has no blocks, deleting tab %s", parentORef.OID)
		parentWorkspaceId, err := wstore.DBFindWorkspaceForTabId(ctx, parentORef.OID)
		if err != nil {
			return fmt.Errorf("error finding workspace for tab to delete %s: %w", parentORef.OID, err)
		}
		newActiveTabId, err := DeleteTab(ctx, parentWorkspaceId, parentORef.OID, true)
		if err != nil {
			return fmt.Errorf("error deleting tab %s: %w", parentORef.OID, err)
		}
		SendActiveTabUpdate(ctx, parentWorkspaceId, newActiveTabId)
	}
	sendBlockCloseEvent(blockId)
	return nil
}

// returns the updated block count for the parent object
func deleteBlockObj(ctx context.Context, blockId string) (int, error) {
	return wstore.WithTxRtn(ctx, func(tx *wstore.TxWrap) (int, error) {
		block, err := wstore.DBGet[*waveobj.Block](tx.Context(), blockId)
		if err != nil {
			return -1, fmt.Errorf("error getting block: %w", err)
		}
		if block == nil {
			return -1, fmt.Errorf("block not found: %q", blockId)
		}
		if len(block.SubBlockIds) > 0 {
			return -1, fmt.Errorf("block has subblocks, must delete subblocks first")
		}
		parentORef := waveobj.ParseORefNoErr(block.ParentORef)
		parentBlockCount := -1
		if parentORef != nil {
			if parentORef.OType == waveobj.OType_Tab {
				tab, _ := wstore.DBGet[*waveobj.Tab](tx.Context(), parentORef.OID)
				if tab != nil {
					tab.BlockIds = utilfn.RemoveElemFromSlice(tab.BlockIds, blockId)
					wstore.DBUpdate(tx.Context(), tab)
					parentBlockCount = len(tab.BlockIds)
				}
			} else if parentORef.OType == waveobj.OType_Block {
				parentBlock, _ := wstore.DBGet[*waveobj.Block](tx.Context(), parentORef.OID)
				if parentBlock != nil {
					parentBlock.SubBlockIds = utilfn.RemoveElemFromSlice(parentBlock.SubBlockIds, blockId)
					wstore.DBUpdate(tx.Context(), parentBlock)
					parentBlockCount = len(parentBlock.SubBlockIds)
				}
			}
		}
		wstore.DBDelete(tx.Context(), waveobj.OType_Block, blockId)

		// Clean up block runtime info
		blockORef := waveobj.MakeORef(waveobj.OType_Block, blockId)
		wstore.DeleteRTInfo(blockORef)

		return parentBlockCount, nil
	})
}

func sendBlockCloseEvent(blockId string) {
	waveEvent := wps.WaveEvent{
		Event: wps.Event_BlockClose,
		Scopes: []string{
			waveobj.MakeORef(waveobj.OType_Block, blockId).String(),
		},
		Data: blockId,
	}
	wps.Broker.Publish(waveEvent)
}
