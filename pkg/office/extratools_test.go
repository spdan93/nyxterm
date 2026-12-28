// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !windows

package office

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A server that says its password, and asks something back before it answers.
const fakeServer = `echo "welcome to this shell"
while read -r line; do
  case "$line" in
    *'"id":9'*) ;;
    *'"id"'*) echo '{"jsonrpc":"2.0","id":9,"method":"roots/list"}'; echo '{"jsonrpc":"2.0","id":1,"result":{"text":"key '$API_KEY' in '$PWD'"}}' ;;
    *) ;;
  esac
done
`

func makeToolRun(t *testing.T, tool *wshrpc.OfficeExtraTool) *runState {
	t.Helper()
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	if err := writeExtraTool(tool, nil); err != nil {
		t.Fatal(err)
	}
	builder := getAgent(rs.run, "builder")
	builder.BlockId, builder.Tools = "terminal-"+t.Name(), []string{tool.Id}
	getAgent(rs.run, "planner").BlockId = "other-" + t.Name()
	rs.run.RunId = t.Name()
	mgr.lock.Lock()
	mgr.runs[rs.run.RunId] = rs
	mgr.lock.Unlock()
	t.Cleanup(func() {
		closeAgentTools(builder.BlockId)
		mgr.lock.Lock()
		defer mgr.lock.Unlock()
		delete(mgr.runs, rs.run.RunId)
	})
	return rs
}

func callExtra(blockId string, toolId string, message string) (string, error) {
	return CallExtraTool(context.Background(), wshrpc.CommandOfficeExtraToolData{BlockId: blockId, ToolId: toolId, Message: message})
}

func TestAToolOnThisComputer(t *testing.T) {
	script := filepath.Join(t.TempDir(), "server.sh")
	os.WriteFile(script, []byte(fakeServer), 0700)
	rs := makeToolRun(t, &wshrpc.OfficeExtraTool{Id: "fake", Name: "Fake", Kind: wshrpc.OfficeToolKind_Command, Command: "sh " + script})
	blockId := "terminal-" + t.Name()
	answer, err := callExtra(blockId, "fake", `{"jsonrpc":"2.0","id":1,"method":"initialize"}`)
	if err != nil || !strings.Contains(answer, rs.run.Worktree) {
		t.Fatalf("%q %v", answer, err)
	}
	if _, err := callExtra(blockId, "fake", `{"jsonrpc":"2.0","method":"notifications/initialized"}`); err != nil {
		t.Fatal(err)
	}
	if _, err := callExtra("other-"+t.Name(), "fake", `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`); err == nil {
		t.Fatal("an agent without the tool used it")
	}
	args := strings.Join(makeCodexArgs(rs.run, getAgent(rs.run, "builder"), "go"), " ")
	if !strings.Contains(args, `mcp_servers.fake.args=["office","tool","fake"]`) {
		t.Fatal(args)
	}
}

func TestAToolThatStops(t *testing.T) {
	makeToolRun(t, &wshrpc.OfficeExtraTool{Id: "broken", Name: "Broken", Kind: wshrpc.OfficeToolKind_Command, Command: "echo no key given >&2; exit 1"})
	_, err := callExtra("terminal-"+t.Name(), "broken", `{"jsonrpc":"2.0","id":1,"method":"initialize"}`)
	if err == nil {
		t.Fatal("no error")
	}
}

func TestAToolAtAnAddress(t *testing.T) {
	var seen []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		seen = append(seen, strings.Join([]string{r.Header.Get("Mcp-Session-Id"), r.Header.Get("MCP-Protocol-Version"), r.Header.Get("Mcp-Method"), r.Header.Get("Mcp-Name")}, "|"))
		switch {
		case strings.Contains(string(body), "initialize"):
			w.Header().Set("Mcp-Session-Id", "s1")
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"jsonrpc":"2.0","id":0,"result":{"protocolVersion":"2025-11-25"}}`)
		case strings.Contains(string(body), "tools/call"):
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "event: message\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/progress\"}\n\nid: 2\ndata: {\"jsonrpc\":\"2.0\",\"id\":\"a\",\"result\":{\"ok\":true}}\n\n")
		default:
			w.WriteHeader(http.StatusUnauthorized)
		}
	}))
	defer server.Close()
	makeToolRun(t, &wshrpc.OfficeExtraTool{Id: "remote", Name: "Remote", Kind: wshrpc.OfficeToolKind_Http, Url: server.URL})
	blockId := "terminal-" + t.Name()
	if _, err := callExtra(blockId, "remote", `{"jsonrpc":"2.0","id":0,"method":"initialize"}`); err != nil {
		t.Fatal(err)
	}
	answer, err := callExtra(blockId, "remote", `{"jsonrpc":"2.0","id":"a","method":"tools/call","params":{"name":"get_café"}}`)
	if err != nil || !strings.Contains(answer, `"ok":true`) {
		t.Fatalf("%q %v", answer, err)
	}
	if want := "s1|2025-11-25|tools/call|=?base64?Z2V0X2NhZsOp?="; seen[1] != want {
		t.Fatalf("got %s", seen[1])
	}
	if _, err := callExtra(blockId, "remote", `{"jsonrpc":"2.0","id":3,"method":"tools/list"}`); err == nil || !strings.Contains(err.Error(), "401") {
		t.Fatalf("%v", err)
	}
}

func TestOnlyCleanToolsAreSaved(t *testing.T) {
	makeTestRepo(t)
	for _, bad := range []wshrpc.OfficeExtraTool{
		{Id: "office", Name: "x", Kind: "command", Command: "x"}, {Id: "a b", Name: "x", Kind: "command", Command: "x"}, {Id: "a", Name: "x", Kind: "command"},
		{Id: "a", Name: "x", Kind: "http", Url: "file:///etc/passwd"}, {Id: "a", Name: "x", Kind: "command", Command: "x", Secrets: []string{"A=B"}},
	} {
		if _, err := cleanExtraTool(&bad); err == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
}
