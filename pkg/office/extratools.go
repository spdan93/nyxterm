// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/secretstore"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The user can give some agents more tools, as MCP servers. The app runs them and passes the messages on, so an agent
// never has the passwords that they need, and only reaches the servers that the user gave to it.

const (
	extraToolsFile   = "tools.json"
	maxExtraTools    = 30
	maxToolSecrets   = 10
	maxSecretLen     = 8000
	maxMcpMessage    = 32 * 1024 * 1024
	extraToolTimeout = 10 * time.Minute
	officeServerName = "office"
)

var toolIdRe = regexp.MustCompile(`^[a-z][a-z0-9-]{0,30}$`)
var toolEnvRe = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,60}$`)
var toolHeaderRe = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9-]{0,60}$`)

var extraToolsLock sync.Mutex

func cleanToolIds(ids []string) []string {
	var rtn []string
	for _, id := range ids {
		if toolIdRe.MatchString(id) && !slices.Contains(rtn, id) {
			rtn = append(rtn, id)
		}
	}
	return rtn
}

func readExtraTools() []*wshrpc.OfficeExtraTool {
	var rtn []*wshrpc.OfficeExtraTool
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), extraToolsFile))
	if err == nil {
		json.Unmarshal(data, &rtn)
	}
	return slices.DeleteFunc(rtn, func(tool *wshrpc.OfficeExtraTool) bool { return tool == nil })
}

// the store asks the app for the key that it encrypts with, so tests put their own function here
var getSecret = secretstore.GetSecret

func toolSecretName(toolId string, name string) string {
	return "office_" + strings.ReplaceAll(toolId+"_"+name, "-", "_")
}

// listExtraTools also says which passwords the user still has to type.
func listExtraTools() []*wshrpc.OfficeExtraTool {
	tools := readExtraTools()
	for _, tool := range tools {
		tool.Missing = nil
		for _, name := range tool.Secrets {
			if _, found, err := getSecret(toolSecretName(tool.Id, name)); err != nil || !found {
				tool.Missing = append(tool.Missing, name)
			}
		}
	}
	return tools
}

func findExtraTool(toolId string) *wshrpc.OfficeExtraTool {
	for _, tool := range readExtraTools() {
		if tool.Id == toolId {
			return tool
		}
	}
	return nil
}

// agentTools leaves out the ones that the user deleted since.
func agentTools(agent *wshrpc.OfficeAgent) []*wshrpc.OfficeExtraTool {
	if len(agent.Tools) == 0 {
		return nil
	}
	return slices.DeleteFunc(readExtraTools(), func(tool *wshrpc.OfficeExtraTool) bool { return !slices.Contains(agent.Tools, tool.Id) })
}

func makeExtraToolArgs(tool *wshrpc.OfficeExtraTool) []string {
	return []string{"office", "tool", tool.Id}
}

func cleanExtraTool(tool *wshrpc.OfficeExtraTool) (*wshrpc.OfficeExtraTool, error) {
	if tool == nil || !toolIdRe.MatchString(tool.Id) || tool.Id == officeServerName {
		return nil, fmt.Errorf("invalid tool")
	}
	rtn := &wshrpc.OfficeExtraTool{Id: tool.Id, Name: firstLine(tool.Name, 40), Kind: tool.Kind}
	if rtn.Name == "" {
		return nil, fmt.Errorf("the tool needs a name")
	}
	nameRe := toolEnvRe
	switch tool.Kind {
	case wshrpc.OfficeToolKind_Command:
		rtn.Command = strings.TrimSpace(tool.Command)
		if rtn.Command == "" || len(rtn.Command) > maxCommandLen || strings.ContainsAny(rtn.Command, "\r\n") {
			return nil, fmt.Errorf("write the command of the tool in one line")
		}
	case wshrpc.OfficeToolKind_Http:
		nameRe = toolHeaderRe
		rtn.Url = strings.TrimSpace(tool.Url)
		address, err := url.Parse(rtn.Url)
		if err != nil || address.Host == "" || (address.Scheme != "http" && address.Scheme != "https") {
			return nil, fmt.Errorf("the address of the tool must start with http:// or https://")
		}
	default:
		return nil, fmt.Errorf("invalid tool")
	}
	for _, name := range tool.Secrets {
		if name = strings.TrimSpace(name); name == "" || slices.Contains(rtn.Secrets, name) {
			continue
		}
		if !nameRe.MatchString(name) {
			return nil, fmt.Errorf("%q can't be the name of a password", name)
		}
		rtn.Secrets = append(rtn.Secrets, name)
	}
	if len(rtn.Secrets) > maxToolSecrets {
		return nil, fmt.Errorf("a tool can have up to %d passwords", maxToolSecrets)
	}
	return rtn, nil
}

func writeExtraTool(tool *wshrpc.OfficeExtraTool, values map[string]string) error {
	extraToolsLock.Lock()
	defer extraToolsLock.Unlock()
	tools := readExtraTools()
	idx := slices.IndexFunc(tools, func(item *wshrpc.OfficeExtraTool) bool { return item.Id == tool.Id })
	if idx < 0 && len(tools) >= maxExtraTools {
		return fmt.Errorf("you can have up to %d extra tools", maxExtraTools)
	}
	for name, value := range values {
		if !slices.Contains(tool.Secrets, name) || strings.TrimSpace(value) == "" {
			continue
		}
		if len(value) > maxSecretLen || strings.ContainsAny(value, "\x00\r\n") {
			return fmt.Errorf("the value of %s can't be used", name)
		}
		if err := secretstore.SetSecret(toolSecretName(tool.Id, name), value); err != nil {
			return fmt.Errorf("couldn't keep %s: %w", name, err)
		}
	}
	if idx < 0 {
		tools = append(tools, tool)
	} else {
		dropToolSecrets(tools[idx], tool.Secrets)
		tools[idx] = tool
	}
	saveOfficeFile(extraToolsFile, tools)
	return nil
}

func dropToolSecrets(tool *wshrpc.OfficeExtraTool, except []string) {
	for _, name := range tool.Secrets {
		if !slices.Contains(except, name) {
			secretstore.DeleteSecret(toolSecretName(tool.Id, name))
		}
	}
}

func SaveExtraTool(data wshrpc.CommandOfficeSaveExtraToolData) ([]*wshrpc.OfficeExtraTool, error) {
	tool, err := cleanExtraTool(data.Tool)
	if err != nil {
		return nil, err
	}
	if err := writeExtraTool(tool, data.Values); err != nil {
		return nil, err
	}
	toolConns.closeAll(func(conn *toolConn) bool { return conn.toolId == tool.Id })
	return listExtraTools(), nil
}

func removeExtraTool(toolId string) {
	extraToolsLock.Lock()
	defer extraToolsLock.Unlock()
	tools := readExtraTools()
	for _, tool := range tools {
		if tool.Id == toolId {
			dropToolSecrets(tool, nil)
		}
	}
	saveOfficeFile(extraToolsFile, slices.DeleteFunc(tools, func(tool *wshrpc.OfficeExtraTool) bool { return tool.Id == toolId }))
}

func DeleteExtraTool(toolId string) []*wshrpc.OfficeExtraTool {
	removeExtraTool(toolId)
	toolConns.closeAll(func(conn *toolConn) bool { return conn.toolId == toolId })
	return listExtraTools()
}

func readToolSecrets(tool *wshrpc.OfficeExtraTool) (map[string]string, error) {
	rtn := make(map[string]string)
	for _, name := range tool.Secrets {
		value, found, err := secretstore.GetSecret(toolSecretName(tool.Id, name))
		if err != nil {
			return nil, fmt.Errorf("couldn't read the passwords of %s: %w", tool.Name, err)
		}
		if !found {
			return nil, fmt.Errorf("%s needs %s, which the user didn't fill in", tool.Name, name)
		}
		rtn[name] = value
	}
	return rtn, nil
}

type mcpMessage struct {
	JsonRpc string          `json:"jsonrpc"`
	Id      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   json.RawMessage `json:"error,omitempty"`
}

// toolConn is one extra tool in use by one terminal.
type toolConn struct {
	blockId string
	toolId  string
	secrets map[string]string
	ctx     context.Context
	cancel  context.CancelFunc

	url string // set for a server that isn't ours to start

	lock    sync.Mutex
	stdin   io.WriteCloser
	pending map[string]chan string // by the id of the request
	session string
	version string
	ended   error
}

type toolConnsType struct {
	lock  sync.Mutex
	conns []*toolConn
}

var toolConns = &toolConnsType{}

func (tc *toolConnsType) closeAll(matches func(conn *toolConn) bool) {
	tc.lock.Lock()
	defer tc.lock.Unlock()
	tc.conns = slices.DeleteFunc(tc.conns, func(conn *toolConn) bool {
		if !matches(conn) {
			return false
		}
		conn.cancel()
		return true
	})
}

func (tc *toolConnsType) open(blockId string, tool *wshrpc.OfficeExtraTool, dir string, isNew bool) (*toolConn, error) {
	if isNew {
		tc.closeAll(func(conn *toolConn) bool { return conn.blockId == blockId && conn.toolId == tool.Id })
	}
	tc.lock.Lock()
	defer tc.lock.Unlock()
	for _, conn := range tc.conns {
		if conn.blockId == blockId && conn.toolId == tool.Id {
			return conn, nil
		}
	}
	secrets, err := readToolSecrets(tool)
	if err != nil {
		return nil, err
	}
	ctx, cancelFn := context.WithCancel(context.Background())
	conn := &toolConn{blockId: blockId, toolId: tool.Id, secrets: secrets, ctx: ctx, cancel: cancelFn, url: tool.Url, pending: make(map[string]chan string)}
	if tool.Kind == wshrpc.OfficeToolKind_Command {
		if err := conn.start(tool.Command, dir); err != nil {
			cancelFn()
			return nil, fmt.Errorf("couldn't start %s: %w", tool.Name, err)
		}
	}
	tc.conns = append(tc.conns, conn)
	return conn, nil
}

func closeAgentTools(blockId string) {
	if blockId != "" {
		toolConns.closeAll(func(conn *toolConn) bool { return conn.blockId == blockId })
	}
}

func (conn *toolConn) start(command string, dir string) error {
	cmd := makeShellCmd(conn.ctx, command)
	cmd.Dir = dir
	cmd.Env = os.Environ()
	for name, value := range conn.secrets {
		cmd.Env = append(cmd.Env, name+"="+value)
	}
	cmd.WaitDelay = time.Second
	setupProcessGroup(cmd)
	var errOutput tailBuffer
	cmd.Stderr = &errOutput
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	conn.stdin = stdin
	go func() {
		defer func() {
			panichandler.PanicHandler("office:extraTool", recover())
		}()
		scanner := bufio.NewScanner(stdout)
		scanner.Buffer(make([]byte, 64*1024), maxMcpMessage)
		for scanner.Scan() {
			conn.receive(scanner.Bytes())
		}
		conn.cancel()
		cmd.Wait()
		conn.finish(fmt.Errorf("the tool stopped. End of its output:\n%s", conn.hide(tailText(errOutput.text(), 1000))))
	}()
	return nil
}

func (conn *toolConn) hide(text string) string {
	var values []string
	for _, value := range conn.secrets {
		values = append(values, value)
	}
	return hideValues(text, values)
}

func (conn *toolConn) write(line []byte) error {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	if conn.ended != nil {
		return conn.ended
	}
	_, err := conn.stdin.Write(append(line, '\n'))
	return err
}

func (conn *toolConn) expect(id string) (chan string, error) {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	if conn.ended != nil {
		return nil, conn.ended
	}
	reply := make(chan string, 1)
	conn.pending[id] = reply
	return reply, nil
}

func (conn *toolConn) takePending(id string) chan string {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	reply := conn.pending[id]
	delete(conn.pending, id)
	return reply
}

func (conn *toolConn) finish(err error) {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	conn.ended = err
	for id, reply := range conn.pending {
		close(reply)
		delete(conn.pending, id)
	}
}

func (conn *toolConn) endReason() error {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	return conn.ended
}

// receive takes a line of the server. A login shell can print other things before the server starts.
func (conn *toolConn) receive(line []byte) {
	var message mcpMessage
	if json.Unmarshal(line, &message) != nil || message.JsonRpc == "" || len(message.Id) == 0 {
		return
	}
	if message.Method != "" {
		// what a server may ask of its client, such as the user's folders, isn't offered here
		reply := map[string]any{"jsonrpc": "2.0", "id": message.Id, "error": map[string]any{"code": -32601, "message": "not supported"}}
		if message.Method == "ping" {
			reply = map[string]any{"jsonrpc": "2.0", "id": message.Id, "result": map[string]any{}}
		}
		data, _ := json.Marshal(reply)
		conn.write(data)
		return
	}
	if reply := conn.takePending(string(message.Id)); reply != nil {
		reply <- string(line)
	}
}

func (conn *toolConn) sendCommand(ctx context.Context, message *mcpMessage, text string) (string, error) {
	var line bytes.Buffer
	if err := json.Compact(&line, []byte(text)); err != nil {
		return "", err
	}
	if len(message.Id) == 0 || message.Method == "" {
		return "", conn.write(line.Bytes())
	}
	reply, err := conn.expect(string(message.Id))
	if err != nil {
		return "", err
	}
	if err := conn.write(line.Bytes()); err != nil {
		conn.takePending(string(message.Id))
		return "", err
	}
	select {
	case answer, ok := <-reply:
		if !ok {
			return "", conn.endReason()
		}
		return answer, nil
	case <-ctx.Done():
		conn.takePending(string(message.Id))
		return "", fmt.Errorf("the tool took too long to answer")
	}
}

func (conn *toolConn) getHttpState() (session string, version string) {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	return conn.session, conn.version
}

func (conn *toolConn) setHttpState(session string, version string) {
	conn.lock.Lock()
	defer conn.lock.Unlock()
	if session != "" {
		conn.session = session
	}
	if version != "" {
		conn.version = version
	}
}

// Servers from before July 2026 keep a session and agree on the version once. Newer ones read both from every request.
func (conn *toolConn) addHeaders(req *http.Request, message *mcpMessage) {
	session, version := conn.getHttpState()
	var params struct {
		Name string `json:"name"`
		Uri  string `json:"uri"`
		Meta struct {
			Version string `json:"io.modelcontextprotocol/protocolVersion"`
		} `json:"_meta"`
	}
	json.Unmarshal(message.Params, &params)
	if params.Meta.Version != "" {
		version = params.Meta.Version
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	set := func(name string, value string) {
		if value != "" {
			req.Header.Set(name, encodeHeader(value))
		}
	}
	set("MCP-Protocol-Version", version)
	set("Mcp-Session-Id", session)
	set("Mcp-Method", message.Method)
	if params.Name != "" {
		set("Mcp-Name", params.Name)
	} else {
		set("Mcp-Name", params.Uri)
	}
	for name, value := range conn.secrets {
		req.Header.Set(name, value)
	}
}

func (conn *toolConn) sendHttp(ctx context.Context, message *mcpMessage, text string) (string, error) {
	ctx, cancelFn := context.WithCancel(ctx)
	defer cancelFn()
	defer context.AfterFunc(conn.ctx, cancelFn)()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, conn.url, strings.NewReader(text))
	if err != nil {
		return "", err
	}
	conn.addHeaders(req, message)
	// a redirect could take the passwords to another address
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return "", errors.New(conn.hide(err.Error()))
	}
	defer resp.Body.Close()
	conn.setHttpState(resp.Header.Get("Mcp-Session-Id"), "")
	if len(message.Id) == 0 {
		return "", nil
	}
	answer, err := readHttpAnswer(resp, message.Id)
	if err != nil {
		return "", err
	}
	if message.Method == "initialize" {
		var reply struct {
			Result struct {
				ProtocolVersion string `json:"protocolVersion"`
			} `json:"result"`
		}
		json.Unmarshal([]byte(answer), &reply)
		conn.setHttpState("", reply.Result.ProtocolVersion)
	}
	return answer, nil
}

// encodeHeader follows the protocol for names that can't be in a header as they are.
func encodeHeader(value string) string {
	isPlain := !strings.ContainsFunc(value, func(r rune) bool { return r < ' ' || r > '~' }) && strings.TrimSpace(value) == value
	if isPlain && !strings.HasPrefix(value, "=?base64?") {
		return value
	}
	return "=?base64?" + base64.StdEncoding.EncodeToString([]byte(value)) + "?="
}

func readHttpAnswer(resp *http.Response, id json.RawMessage) (string, error) {
	isAnswer := func(data []byte) bool {
		var message mcpMessage
		return json.Unmarshal(data, &message) == nil && message.JsonRpc != "" && message.Method == "" && (len(message.Id) == 0 || string(message.Id) == string(id) || string(message.Id) == "null")
	}
	body := io.LimitReader(resp.Body, maxMcpMessage)
	if !strings.HasPrefix(resp.Header.Get("Content-Type"), "text/event-stream") {
		data, err := io.ReadAll(body)
		if err != nil {
			return "", err
		}
		if !isAnswer(data) {
			return "", fmt.Errorf("the tool answered with %s", resp.Status)
		}
		return string(bytes.TrimSpace(data)), nil
	}
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 64*1024), maxMcpMessage)
	var event []string
	for scanner.Scan() {
		line := scanner.Text()
		if data, ok := strings.CutPrefix(line, "data:"); ok {
			event = append(event, strings.TrimPrefix(data, " "))
		}
		if line != "" {
			continue
		}
		if text := strings.Join(event, "\n"); isAnswer([]byte(text)) {
			return text, nil
		}
		event = nil
	}
	if text := strings.Join(event, "\n"); isAnswer([]byte(text)) {
		return text, nil
	}
	return "", fmt.Errorf("the tool closed the connection without an answer")
}

// CallExtraTool passes one message of an agent's program on, and returns the answer.
func CallExtraTool(ctx context.Context, data wshrpc.CommandOfficeExtraToolData) (string, error) {
	rs, agentId := mgr.findAgent(data.BlockId)
	if rs == nil {
		return "", fmt.Errorf("this terminal isn't part of an office")
	}
	run := rs.snapshot()
	agent := getAgent(run, agentId)
	tool := findExtraTool(data.ToolId)
	if tool == nil || !slices.Contains(agent.Tools, data.ToolId) {
		return "", fmt.Errorf("the user didn't give you this tool")
	}
	var message mcpMessage
	if err := json.Unmarshal([]byte(data.Message), &message); err != nil {
		return "", fmt.Errorf("invalid message: %w", err)
	}
	conn, err := toolConns.open(data.BlockId, tool, agentWorkDir(run, agent), message.Method == "initialize")
	if err != nil {
		return "", err
	}
	ctx, cancelFn := context.WithTimeout(ctx, extraToolTimeout)
	defer cancelFn()
	var answer string
	if tool.Kind == wshrpc.OfficeToolKind_Http {
		answer, err = conn.sendHttp(ctx, &message, data.Message)
	} else {
		answer, err = conn.sendCommand(ctx, &message, data.Message)
	}
	if err != nil {
		return "", err
	}
	return conn.hide(answer), nil
}
