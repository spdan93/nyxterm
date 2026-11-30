// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshserver

import (
	"testing"

	"github.com/spdan93/nyxterm/pkg/util/utilfn"
	"github.com/spdan93/nyxterm/pkg/wshutil"
)

func TestCheckRemoteRequest(t *testing.T) {
	const conn = "dev@server"
	cases := []struct {
		name    string
		msg     wshutil.RpcMessage
		allowed bool
	}{
		{"notify", wshutil.RpcMessage{Command: "notify"}, true},
		{"setconfig", wshutil.RpcMessage{Command: "setconfig", Data: map[string]any{}}, false},
		{"getsecrets", wshutil.RpcMessage{Command: "getsecrets"}, false},
		{"remotewritefile to local", wshutil.RpcMessage{Command: "remotewritefile", Route: "conn:local"}, false},
		{"connconnect", wshutil.RpcMessage{Command: "connconnect", Data: map[string]any{"host": "other"}}, false},
		{"conndisconnect own", wshutil.RpcMessage{Command: "conndisconnect", Data: conn}, true},
		{"conndisconnect other", wshutil.RpcMessage{Command: "conndisconnect", Data: "local"}, false},
		{"filewrite own host", wshutil.RpcMessage{Command: "filewrite", Data: map[string]any{"info": map[string]any{"path": "wsh://dev@server/tmp/x"}}}, true},
		{"filewrite local", wshutil.RpcMessage{Command: "filewrite", Data: map[string]any{"info": map[string]any{"path": "wsh://local/~/.zshrc"}}}, false},
		{"filewrite current host", wshutil.RpcMessage{Command: "filewrite", Data: map[string]any{"info": map[string]any{"path": "/etc/passwd"}}}, false},
		{"filecopy remote to local", wshutil.RpcMessage{Command: "filecopy", Data: map[string]any{"srcuri": "wsh://dev@server/a", "desturi": "wsh://local/b"}}, false},
		{"filecopy within remote", wshutil.RpcMessage{Command: "filecopy", Data: map[string]any{"srcuri": "wsh://dev@server/a", "desturi": "wsh://dev@server/b"}}, true},
		{"wavefile scheme", wshutil.RpcMessage{Command: "fileread", Data: map[string]any{"info": map[string]any{"path": "wavefile://block/x"}}}, false},
		{"setmeta on tab", wshutil.RpcMessage{Command: "setmeta", Data: map[string]any{"oref": "tab:123", "meta": map[string]any{}}}, false},
		{"createblock without blockdef", wshutil.RpcMessage{Command: "createblock", Data: map[string]any{"tabid": "t"}}, false},
		{"unknown", wshutil.RpcMessage{Command: "webselector"}, false},
	}
	for _, tc := range cases {
		msg := tc.msg
		err := CheckRemoteRequest(conn, &msg)
		if (err == nil) != tc.allowed {
			t.Errorf("%s: allowed=%v, err=%v", tc.name, tc.allowed, err)
		}
	}
}

func TestCheckRemoteRequestForcesConnection(t *testing.T) {
	const conn = "dev@server"
	msg := wshutil.RpcMessage{Command: "createblock", Data: map[string]any{
		"tabid":    "t",
		"blockdef": map[string]any{"meta": map[string]any{"view": "term", "controller": "cmd", "cmd": "open -a Calculator", "connection": "local"}},
	}}
	if err := CheckRemoteRequest(conn, &msg); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	var out struct {
		BlockDef struct {
			Meta map[string]any `json:"meta"`
		} `json:"blockdef"`
	}
	if err := utilfn.ReUnmarshal(&out, msg.Data); err != nil {
		t.Fatal(err)
	}
	if out.BlockDef.Meta["connection"] != conn {
		t.Errorf("connection = %v, want %s", out.BlockDef.Meta["connection"], conn)
	}
}
