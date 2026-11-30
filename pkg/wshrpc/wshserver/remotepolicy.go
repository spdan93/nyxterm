// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshserver

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/remote/connparse"
	"github.com/spdan93/nyxterm/pkg/util/utilfn"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wps"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wshutil"
	"github.com/spdan93/nyxterm/pkg/wstore"
)

const remotePolicyDBTimeout = 2 * time.Second

// Requests from an SSH connection that expose nothing about local blocks, tabs or terminals and have no effect
// outside the remote's own blocks. Reads of block or tab state are checked per object below, because block
// metadata carries local paths, URLs and commands.
var remoteAllowedCommands = map[string]bool{
	"badgewatchpid":      true,
	"connstatus":         true,
	"connupdatewsh":      true,
	"electronsystembell": true,
	"eventunsub":         true,
	"eventunsuball":      true,
	"getfullconfig":      true,
	"getjwtpublickey":    true,
	"getupdatechannel":   true,
	"jobcmdexited":       true,
	"message":            true,
	"notify":             true,
	"path":               true,
	"resolveids":         true,
	"streamdata":         true,
	"streamdataack":      true,
	"waitforroute":       true,
	"waveinfo":           true,
}

var remoteFileCommands = map[string]bool{
	"fileappend":     true,
	"filecopy":       true,
	"filecreate":     true,
	"filedelete":     true,
	"fileinfo":       true,
	"filejoin":       true,
	"filelist":       true,
	"fileliststream": true,
	"filemkdir":      true,
	"filemove":       true,
	"fileread":       true,
	"filestream":     true,
	"filewrite":      true,
}

func InitRemoteRequestPolicy() {
	wshutil.RemoteRequestPolicy = CheckRemoteRequest
}

// CheckRemoteRequest is the gate for requests that come in over an SSH connection and target this machine.
// A compromised server, or anything there that can read the wsh token, must not be able to run commands,
// read or write local files, or drive local terminals. Remote commands are confined to the remote's own
// blocks and files; everything not listed here is denied.
func CheckRemoteRequest(remoteConn string, msg *wshutil.RpcMessage) error {
	if remoteConn == "" || remoteConn == wshrpc.LocalConnName {
		return fmt.Errorf("invalid remote connection")
	}
	if remoteAllowedCommands[msg.Command] {
		return nil
	}
	if remoteFileCommands[msg.Command] {
		return checkRemoteFileRequest(remoteConn, msg)
	}
	ctx, cancelFn := context.WithTimeout(context.Background(), remotePolicyDBTimeout)
	defer cancelFn()
	switch msg.Command {
	case "createblock":
		var data wshrpc.CommandCreateBlockData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.BlockDef == nil {
			return fmt.Errorf("missing blockdef")
		}
		if data.TargetAction == "replace" {
			if err := checkBlockOnConn(ctx, data.TargetBlockId, remoteConn); err != nil {
				return err
			}
		}
		if data.BlockDef.Meta == nil {
			data.BlockDef.Meta = waveobj.MetaMapType{}
		}
		data.BlockDef.Meta[waveobj.MetaKey_Connection] = remoteConn
		msg.Data = data
		return nil
	case "createsubblock":
		var data wshrpc.CommandCreateSubBlockData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.BlockDef == nil {
			return fmt.Errorf("missing blockdef")
		}
		if err := checkBlockOnConn(ctx, data.ParentBlockId, remoteConn); err != nil {
			return err
		}
		if data.BlockDef.Meta == nil {
			data.BlockDef.Meta = waveobj.MetaMapType{}
		}
		data.BlockDef.Meta[waveobj.MetaKey_Connection] = remoteConn
		msg.Data = data
		return nil
	case "setmeta":
		var data wshrpc.CommandSetMetaData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.ORef.OType != waveobj.OType_Block {
			return fmt.Errorf("can only set metadata on blocks")
		}
		if connVal, ok := data.Meta[waveobj.MetaKey_Connection]; ok && connVal != remoteConn {
			return fmt.Errorf("cannot change a block's connection")
		}
		return checkBlockOnConn(ctx, data.ORef.OID, remoteConn)
	case "setrtinfo":
		var data wshrpc.CommandSetRTInfoData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.ORef.OType != waveobj.OType_Block {
			return fmt.Errorf("can only set runtime info on blocks")
		}
		return checkBlockOnConn(ctx, data.ORef.OID, remoteConn)
	case "getmeta":
		var data wshrpc.CommandGetMetaData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkORefOnConn(ctx, data.ORef, remoteConn)
	case "getrtinfo":
		var data wshrpc.CommandGetRTInfoData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkORefOnConn(ctx, data.ORef, remoteConn)
	case "blockinfo", "blockjobstatus", "setblockfocus":
		blockId, ok := msg.Data.(string)
		if !ok {
			return fmt.Errorf("invalid block id")
		}
		return checkBlockOnConn(ctx, blockId, remoteConn)
	case "gettab":
		tabId, ok := msg.Data.(string)
		if !ok {
			return fmt.Errorf("invalid tab id")
		}
		return checkTabOnConn(ctx, tabId, remoteConn)
	case "getvar", "getallvars":
		var data wshrpc.CommandVarData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkBlockOnConn(ctx, data.ZoneId, remoteConn)
	case "eventsub":
		var data wps.SubscriptionRequest
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkRemoteEventScopes(ctx, data.Event, data.Scopes, data.AllScopes, remoteConn)
	case "eventpublish":
		var data wps.WaveEvent
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.Event != wps.Event_Badge && data.Event != wps.Event_SysInfo {
			return fmt.Errorf("cannot publish %q events", data.Event)
		}
		if err := checkRemoteEventScopes(ctx, data.Event, data.Scopes, false, remoteConn); err != nil {
			return err
		}
		if data.Event == wps.Event_Badge {
			var badge struct {
				ORef string `json:"oref"`
			}
			if err := utilfn.ReUnmarshal(&badge, data.Data); err != nil {
				return err
			}
			return checkORefStrOnConn(ctx, badge.ORef, remoteConn)
		}
		return nil
	case "deleteblock", "deletesubblock":
		var data wshrpc.CommandDeleteBlockData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkBlockOnConn(ctx, data.BlockId, remoteConn)
	case "controllerinput":
		var data wshrpc.CommandBlockInputData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkBlockOnConn(ctx, data.BlockId, remoteConn)
	case "controllerresync":
		var data wshrpc.CommandControllerResyncData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkBlockOnConn(ctx, data.BlockId, remoteConn)
	case "setvar":
		var data wshrpc.CommandVarData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkBlockOnConn(ctx, data.ZoneId, remoteConn)
	case "wavefilereadstream":
		var data wshrpc.CommandWaveFileReadStreamData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		return checkBlockOnConn(ctx, data.ZoneId, remoteConn)
	case "termgetscrollbacklines":
		blockId, ok := strings.CutPrefix(msg.Route, wshutil.RoutePrefix_FeBlock)
		if !ok {
			return fmt.Errorf("invalid route %q", msg.Route)
		}
		return checkBlockOnConn(ctx, blockId, remoteConn)
	case "connensure", "connreinstallwsh":
		var data wshrpc.ConnExtData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.ConnName != remoteConn {
			return fmt.Errorf("can only manage its own connection")
		}
		return nil
	case "conndisconnect":
		connName, ok := msg.Data.(string)
		if !ok || connName != remoteConn {
			return fmt.Errorf("can only manage its own connection")
		}
		return nil
	case "jobcontrollerreconnectjobsforconn":
		connName, ok := msg.Data.(string)
		if !ok || connName != remoteConn {
			return fmt.Errorf("can only manage its own jobs")
		}
		return nil
	case "jobcontrollerstartjob":
		var data wshrpc.CommandJobControllerStartJobData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.ConnName != remoteConn {
			return fmt.Errorf("can only start jobs on its own connection")
		}
		return nil
	}
	return fmt.Errorf("command %q is not allowed", msg.Command)
}

func checkBlockOnConn(ctx context.Context, blockId string, remoteConn string) error {
	if blockId == "" {
		return fmt.Errorf("missing block id")
	}
	block, err := wstore.DBGet[*waveobj.Block](ctx, blockId)
	if err != nil {
		return fmt.Errorf("error reading block: %w", err)
	}
	if block == nil {
		return fmt.Errorf("block not found")
	}
	if block.Meta.GetString(waveobj.MetaKey_Connection, "") != remoteConn {
		return fmt.Errorf("block does not belong to this connection")
	}
	return nil
}

func checkTabOnConn(ctx context.Context, tabId string, remoteConn string) error {
	if tabId == "" {
		return fmt.Errorf("missing tab id")
	}
	tab, err := wstore.DBGet[*waveobj.Tab](ctx, tabId)
	if err != nil {
		return fmt.Errorf("error reading tab: %w", err)
	}
	if tab == nil {
		return fmt.Errorf("tab not found")
	}
	for _, blockId := range tab.BlockIds {
		if checkBlockOnConn(ctx, blockId, remoteConn) == nil {
			return nil
		}
	}
	return fmt.Errorf("tab has no blocks on this connection")
}

func checkORefOnConn(ctx context.Context, oref waveobj.ORef, remoteConn string) error {
	switch oref.OType {
	case waveobj.OType_Block:
		return checkBlockOnConn(ctx, oref.OID, remoteConn)
	case waveobj.OType_Tab:
		return checkTabOnConn(ctx, oref.OID, remoteConn)
	}
	return fmt.Errorf("cannot access %q objects", oref.OType)
}

func checkORefStrOnConn(ctx context.Context, orefStr string, remoteConn string) error {
	oref, err := waveobj.ParseORef(orefStr)
	if err != nil {
		return err
	}
	return checkORefOnConn(ctx, oref, remoteConn)
}

// Events carry local terminal output (blockfile), object updates and prompts, so a remote may only use the few
// events wsh needs, and only scoped to its own blocks or its own connection. Wildcard and all-scope
// subscriptions are refused.
func checkRemoteEventScopes(ctx context.Context, event string, scopes []string, allScopes bool, remoteConn string) error {
	if allScopes || len(scopes) == 0 {
		return fmt.Errorf("events must be scoped")
	}
	switch event {
	case wps.Event_BlockClose, wps.Event_ControllerStatus, wps.Event_BlockJobStatus, wps.Event_Badge:
		for _, scope := range scopes {
			if err := checkORefStrOnConn(ctx, scope, remoteConn); err != nil {
				return err
			}
		}
		return nil
	case wps.Event_ConnChange, wps.Event_SysInfo:
		for _, scope := range scopes {
			if scope != remoteConn {
				return fmt.Errorf("can only use events of its own connection")
			}
		}
		return nil
	}
	return fmt.Errorf("event %q is not allowed", event)
}

func checkRemoteFileRequest(remoteConn string, msg *wshutil.RpcMessage) error {
	var uris []string
	switch msg.Command {
	case "filecopy", "filemove":
		var data wshrpc.CommandFileCopyData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		uris = []string{data.SrcUri, data.DestUri}
	case "filedelete":
		var data wshrpc.CommandDeleteFileData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		uris = []string{data.Path}
	case "filelist", "fileliststream":
		var data wshrpc.FileListData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		uris = []string{data.Path}
	case "filejoin":
		if err := utilfn.ReUnmarshal(&uris, msg.Data); err != nil {
			return err
		}
		if len(uris) > 0 {
			uris = uris[:1]
		}
	case "filestream":
		var data wshrpc.CommandFileStreamData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.Info == nil {
			return fmt.Errorf("missing file info")
		}
		uris = []string{data.Info.Path}
	default:
		var data wshrpc.FileData
		if err := utilfn.ReUnmarshal(&data, msg.Data); err != nil {
			return err
		}
		if data.Info == nil {
			return fmt.Errorf("missing file info")
		}
		uris = []string{data.Info.Path}
	}
	for _, uri := range uris {
		conn, err := connparse.ParseURI(uri)
		if err != nil {
			return err
		}
		if conn.Scheme != connparse.ConnectionTypeWsh || conn.Host != remoteConn {
			return fmt.Errorf("can only access files on its own host")
		}
	}
	return nil
}
