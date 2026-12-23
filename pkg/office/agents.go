// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/blockcontroller"
	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/util/shellutil"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wcore"
	"github.com/spdan93/nyxterm/pkg/wps"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	Hook_Ready      = "ready"
	Hook_Working    = "working"
	Hook_Stop       = "stop"
	Hook_Permission = "permission"
	Hook_Failed     = "failed"
	Hook_Usage      = "usage" // carries an OfficeStatusLine
)

const (
	// agents draw a full-screen UI, and Enter sent together with the text can be taken as part of a paste
	enterDelay = 400 * time.Millisecond
	// an agent that never reports that it stopped still gets its task after this long
	pendingFallback = 30 * time.Second
	// the first start in a new folder usually stops at a "do you trust this folder?" question
	startupGrace   = 25 * time.Second
	maxNudges      = 2
	engineCacheTTL = 5 * time.Minute
	dbTimeout      = 5 * time.Second
)

type engineCacheType struct {
	lock    sync.Mutex
	engines map[string]bool
	ts      time.Time
}

var engineCache = &engineCacheType{}

func findEngines(ctx context.Context) map[string]bool {
	engineCache.lock.Lock()
	defer engineCache.lock.Unlock()
	if engineCache.engines != nil && time.Since(engineCache.ts) < engineCacheTTL {
		return engineCache.engines
	}
	ctx, cancelFn := context.WithTimeout(ctx, 10*time.Second)
	defer cancelFn()
	rtn := make(map[string]bool)
	for _, engine := range []string{wshrpc.OfficeEngine_Claude, wshrpc.OfficeEngine_Codex} {
		args := userShellArgs("command -v " + engine)
		cmd := exec.CommandContext(ctx, args[0], args[1:]...)
		cmd.WaitDelay = time.Second
		setupProcessGroup(cmd)
		rtn[engine] = cmd.Run() == nil
	}
	if ctx.Err() == nil && rtn[wshrpc.OfficeEngine_Claude] && rtn[wshrpc.OfficeEngine_Codex] {
		engineCache.engines = rtn
		engineCache.ts = time.Now()
	}
	return rtn
}

func getWshPath() string {
	return filepath.Join(wavebase.GetWaveDataDir(), shellutil.WaveHomeBinDir, "wsh")
}

func shQuote(text string) string {
	return "'" + strings.ReplaceAll(text, "'", `'\''`) + "'"
}

// jsonStr is also a valid TOML basic string, which is what codex -c takes.
func jsonStr(val any) string {
	data, _ := json.Marshal(val)
	return string(data)
}

func makeClaudeArgs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, agentDir string, prompt string) ([]string, error) {
	hook := func(event string) []map[string]any {
		return []map[string]any{{"hooks": []map[string]any{{"type": "command", "command": shQuote(getWshPath()) + " office hook " + event, "timeout": 10}}}}
	}
	settings := map[string]any{"hooks": map[string]any{
		"SessionStart":      hook(Hook_Ready),
		"UserPromptSubmit":  hook(Hook_Working),
		"PostToolUse":       hook(Hook_Working),
		"PermissionRequest": hook(Hook_Permission),
		"Stop":              hook(Hook_Stop),
		"StopFailure":       hook(Hook_Failed),
	}, "statusLine": map[string]any{"type": "command", "command": shQuote(getWshPath()) + " office statusline"}}
	mcp := map[string]any{"mcpServers": map[string]any{"office": map[string]any{
		"type": "stdio", "command": getWshPath(), "args": []string{"office", "mcp", "--role", agent.Role},
	}}}
	files := map[string]string{
		"settings.json": jsonStr(settings),
		"mcp.json":      jsonStr(mcp),
		"prompt.md":     makeSystemPrompt(run, agent),
	}
	for name, content := range files {
		if err := os.WriteFile(filepath.Join(agentDir, name), []byte(content), 0600); err != nil {
			return nil, err
		}
	}
	permissions := func(mode string) []string {
		if run.Autonomous {
			return []string{"--dangerously-skip-permissions"}
		}
		return []string{"--permission-mode", mode}
	}
	allowed := []string{"mcp__office__*"}
	args := []string{"claude",
		"--settings", filepath.Join(agentDir, "settings.json"),
		"--mcp-config", filepath.Join(agentDir, "mcp.json"), "--strict-mcp-config",
		"--append-system-prompt-file", filepath.Join(agentDir, "prompt.md"),
	}
	if agent.Role == wshrpc.OfficeRole_Builder {
		args = append(args, permissions("acceptEdits")...)
		if run.TestCmd != "" {
			allowed = append(allowed, fmt.Sprintf("Bash(%s)", run.TestCmd))
		}
	} else {
		args = append(args, permissions("default")...)
		args = append(args, "--disallowedTools", "Edit", "Write", "NotebookEdit")
	}
	for _, sub := range []string{"diff", "log", "show", "status"} {
		allowed = append(allowed, fmt.Sprintf("Bash(git %s:*)", sub))
	}
	args = append(args, "--allowedTools")
	args = append(args, allowed...)
	if agent.Model != "" {
		args = append(args, "--model", resolveModel(agent.Engine, agent.Model))
	}
	if effort := agentEffort(run, agent); effort != "" {
		args = append(args, "--effort", effort)
	}
	if hasConversation(agent) {
		args = append(args, "--resume", agent.SessionId)
	}
	return append(args, "--", prompt), nil
}

func makeCodexArgs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, prompt string) []string {
	sandbox := "read-only"
	if agent.Role == wshrpc.OfficeRole_Builder {
		sandbox = "workspace-write"
	}
	permissions := []string{"--sandbox", sandbox, "--ask-for-approval", "never"}
	if run.Autonomous {
		permissions = []string{"--dangerously-bypass-approvals-and-sandbox"}
	}
	args := []string{"codex"}
	if hasConversation(agent) {
		args = append(args, "resume")
	}
	args = append(args, permissions...)
	args = append(args,
		"-c", "developer_instructions="+jsonStr(makeSystemPrompt(run, agent)+"\n\n"+codexMarker(run, agent)),
		"-c", "mcp_servers.office.command="+jsonStr(getWshPath()),
		"-c", "mcp_servers.office.args="+jsonStr([]string{"office", "mcp", "--role", agent.Role}),
		"-c", `mcp_servers.office.env_vars=["NYXTERM_JWT","NYXTERM_BLOCKID"]`,
		"-c", `mcp_servers.office.default_tools_approval_mode="approve"`,
		"-c", "notify="+jsonStr([]string{getWshPath(), "office", "hook", Hook_Stop}),
	)
	if agent.Model != "" {
		args = append(args, "--model", resolveModel(agent.Engine, agent.Model))
	}
	if effort := agentEffort(run, agent); effort != "" {
		args = append(args, "-c", "model_reasoning_effort="+jsonStr(effort))
	}
	args = append(args, "--")
	if hasConversation(agent) {
		args = append(args, agent.SessionId)
	}
	return append(args, prompt)
}

func writeLaunchScript(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, prompt string) (string, error) {
	agentDir := filepath.Join(getRunDir(run.RunId), agent.Id)
	if err := os.MkdirAll(agentDir, 0700); err != nil {
		return "", err
	}
	args := makeCodexArgs(run, agent, prompt)
	if agent.Engine == wshrpc.OfficeEngine_Claude {
		var err error
		args, err = makeClaudeArgs(run, agent, agentDir, prompt)
		if err != nil {
			return "", err
		}
	}
	quoted := make([]string, len(args))
	for idx, arg := range args {
		quoted[idx] = shQuote(arg)
	}
	script := fmt.Sprintf("export NYXTERM_BLOCKID=%s\ncd %s || exit 1\nset -- %s\n",
		shQuote(agent.BlockId), shQuote(workDir(run)), strings.Join(quoted[1:], " "))
	if agent.Engine == wshrpc.OfficeEngine_Codex {
		// newer versions share one background server, which would start our MCP server with another terminal's identity
		script += "if codex --help 2>/dev/null | grep -q -e --no-daemon; then set -- --no-daemon \"$@\"; fi\n"
	}
	script += "exec " + quoted[0] + " \"$@\"\n"
	scriptPath := filepath.Join(agentDir, "launch.sh")
	return scriptPath, os.WriteFile(scriptPath, []byte(script), 0600)
}

func createAgentBlock(ctx context.Context, run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) (*waveobj.Block, error) {
	scriptPath := filepath.Join(getRunDir(run.RunId), agent.Id, "launch.sh")
	shellArgs := userShellArgs("exec sh " + shQuote(scriptPath))
	for idx, arg := range shellArgs {
		shellArgs[idx] = shQuote(arg)
	}
	return wcore.CreateSubBlock(ctx, run.BlockId, &waveobj.BlockDef{Meta: waveobj.MetaMapType{
		waveobj.MetaKey_View:       "term",
		waveobj.MetaKey_Controller: blockcontroller.BlockController_Cmd,
		waveobj.MetaKey_Cmd:        "exec " + strings.Join(shellArgs, " "),
		waveobj.MetaKey_CmdCwd:     workDir(run),
		waveobj.MetaKey_CmdJwt:     true,
		// opening the tab again must not start the agent again
		waveobj.MetaKey_CmdRunOnce: true,
	}})
}

func (rs *runState) launchAgent(epoch int, agentId string, prompt string) error {
	rs.closing.Wait()
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	run := rs.snapshot()
	agent := getAgent(run, agentId)
	oldBlockId := agent.BlockId
	ctx = waveobj.ContextWithUpdates(ctx)
	block, err := createAgentBlock(ctx, run, agent)
	if err != nil {
		return err
	}
	agent.BlockId = block.OID
	if !hasConversation(agent) {
		prompt = firstPrompt
	}
	if _, err := writeLaunchScript(run, agent, prompt); err != nil {
		return err
	}
	err = rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		getAgent(run, agentId).BlockId = block.OID
		return nil, nil
	})
	if err != nil {
		deleteAgentBlock(ctx, block.OID)
		return nil
	}
	wps.Broker.SendUpdateEvents(waveobj.ContextGetUpdatesRtn(ctx))
	if oldBlockId != "" {
		// only now that the run points to the new terminal, or closing the old one would count as losing the agent
		closeTerminal(oldBlockId, nil)
		deleteAgentBlock(ctx, oldBlockId)
	}
	err = blockcontroller.ResyncController(context.Background(), run.TabId, block.OID, nil, false)
	if !rs.isLaunched(agentId, block.OID) {
		blockcontroller.DestroyBlockController(block.OID)
		return nil
	}
	return err
}

func (rs *runState) isLaunched(agentId string, blockId string) bool {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	return rs.agents[agentId].launched && getAgent(rs.run, agentId).BlockId == blockId
}

func deleteAgentBlock(ctx context.Context, blockId string) {
	ctx = waveobj.ContextWithUpdates(ctx)
	if err := wcore.DeleteBlock(ctx, blockId, false); err != nil {
		log.Printf("[office] error deleting agent terminal %s: %v\n", blockId, err)
		return
	}
	wps.Broker.SendUpdateEvents(waveobj.ContextGetUpdatesRtn(ctx))
}

func removeAgentBlocks(run *wshrpc.OfficeRun) {
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	for _, agent := range run.Team {
		if agent.BlockId != "" {
			deleteAgentBlock(ctx, agent.BlockId)
		}
	}
}

func typeInTerminal(blockId string, text string) error {
	if err := blockcontroller.SendInput(blockId, &blockcontroller.BlockInputUnion{InputData: []byte(text)}); err != nil {
		return err
	}
	time.Sleep(enterDelay)
	return blockcontroller.SendInput(blockId, &blockcontroller.BlockInputUnion{InputData: []byte("\r")})
}

// giveTurn makes the agent responsible for the current stage and returns the work to let it know.
func (rs *runState) giveTurn(run *wshrpc.OfficeRun, role string) effect {
	return rs.giveTurnTo(run, getAgentByRole(run, role))
}

func (rs *runState) giveTurnTo(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) effect {
	run.TurnAgentId = agent.Id
	rs.agents[agent.Id].nudges = 0
	if rs.resuming {
		return rs.notifyAgent(run, agent.Id, resumePrompt)
	}
	return rs.notifyAgent(run, agent.Id, turnPrompt)
}

func (rs *runState) wakeAgent(run *wshrpc.OfficeRun, agentId string) effect {
	return rs.notifyAgent(run, agentId, answerPrompt)
}

func (rs *runState) notifyAgent(run *wshrpc.OfficeRun, agentId string, prompt string) effect {
	agent := getAgent(run, agentId)
	rt := rs.agents[agentId]
	rt.turnSeq++
	turnSeq := rt.turnSeq
	rs.resetWatch(agentId)
	if !rt.launched {
		*rt = agentRuntime{launched: true, turnSeq: turnSeq, launchTs: time.Now().UnixMilli(), resumed: hasConversation(agent)}
		agent.Status = wshrpc.OfficeAgentStatus_Starting
		agent.Says = ""
		return func(epoch int) {
			if err := rs.launchAgent(epoch, agentId, prompt); err != nil {
				rs.interrupt(epoch, fmt.Sprintf("Couldn't open the terminal of %s: %v", agent.Name, err))
				return
			}
			time.Sleep(startupGrace)
			rs.flagSilentStart(epoch, agentId)
		}
	}
	agent.Status = wshrpc.OfficeAgentStatus_Working
	if rt.idle {
		rt.idle = false
		blockId := agent.BlockId
		return func(epoch int) { rs.typePrompt(epoch, blockId, agent.Name, prompt) }
	}
	rt.pending = true
	return func(epoch int) {
		time.Sleep(pendingFallback)
		rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
			if !rt.pending || rt.turnSeq != turnSeq {
				return nil, nil
			}
			return rs.sendPending(run, agentId), nil
		})
	}
}

func (rs *runState) typePrompt(epoch int, blockId string, agentName string, prompt string) {
	rs.setOutputStart(blockId, getOutputState(blockId).size)
	if err := typeInTerminal(blockId, prompt); err != nil {
		rs.interrupt(epoch, fmt.Sprintf("Couldn't write to the terminal of %s: %v", agentName, err))
	}
}

func (rs *runState) sendPending(run *wshrpc.OfficeRun, agentId string) effect {
	agent := getAgent(run, agentId)
	rt := rs.agents[agentId]
	rt.pending = false
	rt.idle = false
	agent.Status = wshrpc.OfficeAgentStatus_Working
	blockId := agent.BlockId
	return func(epoch int) { rs.typePrompt(epoch, blockId, agent.Name, turnPrompt) }
}

func (rs *runState) flagSilentStart(epoch int, agentId string) {
	rs.update(epoch, func(run *wshrpc.OfficeRun) (effect, error) {
		if rs.agents[agentId].seen {
			return nil, nil
		}
		agent := getAgent(run, agentId)
		agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
		question := "to trust the folder or to log in"
		if run.Autonomous {
			question = "to trust the folder, to accept working without permission prompts or to log in"
		}
		addLog(run, fromOffice, "", fmt.Sprintf("%s is waiting in the terminal, probably asking you %s. Open it to continue.", agent.Name, question))
		return nil, nil
	})
}

func (rs *runState) agentSeen(run *wshrpc.OfficeRun, agentId string) {
	rt := rs.agents[agentId]
	agent := getAgent(run, agentId)
	rt.seen = true
	if agent.Status == wshrpc.OfficeAgentStatus_Starting || (agent.Status == wshrpc.OfficeAgentStatus_NeedsYou && run.Question == nil) {
		agent.Status = wshrpc.OfficeAgentStatus_Working
	}
}

func HandleHook(data wshrpc.CommandOfficeHookData) error {
	rs, agentId := mgr.findAgent(data.BlockId)
	if rs == nil {
		return fmt.Errorf("this terminal isn't part of an office")
	}
	if data.Event == Hook_Usage {
		return rs.handleStatusLine(agentId, data.Text)
	}
	if !rs.hookChangesState(agentId, data.Event) {
		return nil
	}
	return rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		return rs.handleHook(run, agentId, data.Event, data.Text), nil
	})
}

// "working" arrives after every tool call; skipping the ones that say nothing new avoids a save and an event each.
func (rs *runState) hookChangesState(agentId string, event string) bool {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	rt := rs.agents[agentId]
	return event != Hook_Working || !rt.seen || rt.idle || getAgent(rs.run, agentId).Status != wshrpc.OfficeAgentStatus_Working
}

func (rs *runState) handleHook(run *wshrpc.OfficeRun, agentId string, event string, text string) effect {
	agent := getAgent(run, agentId)
	rt := rs.agents[agentId]
	if !rt.launched {
		return nil
	}
	rs.agentSeen(run, agentId)
	switch event {
	case Hook_Working:
		rt.idle = false
		rs.agentRecovered(run, agentId)
		if run.Question == nil || run.Question.AgentId != agentId {
			agent.Status = wshrpc.OfficeAgentStatus_Working
		}
	case Hook_Permission:
		agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
	case Hook_Stop:
		rt.idle = true
		return rs.agentStopped(run, agent, rt)
	case Hook_Failed:
		rt.pending = false
		rs.agentFailed(run, agentId, failureReason(agent, text))
	}
	return nil
}

func (rs *runState) agentStopped(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, rt *agentRuntime) effect {
	if rt.pending {
		return rs.sendPending(run, agent.Id)
	}
	if run.Question != nil && run.Question.AgentId == agent.Id {
		return nil
	}
	if run.TurnAgentId != agent.Id && !isCore(agent.Role) {
		// specialists start over the next time they are called, so there is no reason to keep them in memory
		return rs.stopAgent(run, agent.Id)
	}
	if run.TurnAgentId != agent.Id || run.Interrupted != "" {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return nil
	}
	if rt.nudges >= maxNudges {
		agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
		addLog(run, fromOffice, logBad, fmt.Sprintf("%s stopped without finishing. Open the terminal to see why.", agent.Name))
		return nil
	}
	rt.nudges++
	rt.idle = false
	blockId := agent.BlockId
	return func(epoch int) { rs.typePrompt(epoch, blockId, agent.Name, nudgePrompt(agent.Role)) }
}

func (rs *runState) agentGone(agentId string, blockDeleted bool) {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := getAgent(run, agentId)
		if blockDeleted {
			agent.BlockId = ""
		}
		if !rs.agents[agentId].launched {
			return nil, nil
		}
		rt := *rs.agents[agentId]
		*rs.agents[agentId] = agentRuntime{turnSeq: rt.turnSeq}
		agent.Status = wshrpc.OfficeAgentStatus_Offline
		agent.MemoryBytes = 0
		if rt.resumed && !rt.seen {
			// the program couldn't open that conversation, so the next try starts a new one
			forgetSession(agent)
		}
		if run.TurnAgentId == agentId && isRunning(run) {
			rs.epoch++
			run.Interrupted = fmt.Sprintf("The terminal of %s was closed.", agent.Name)
			addLog(run, fromOffice, logBad, run.Interrupted)
		}
		return func(epoch int) { killProcs(rt.procs) }, nil
	})
}

// closeTerminal ends the program of a terminal and everything it started, including what left its process group.
func closeTerminal(blockId string, procs map[int32]int64) {
	all := makeProcTable().tree(blockcontroller.GetLocalPid(blockId))
	maps.Copy(all, procs)
	blockcontroller.DestroyBlockController(blockId)
	killProcs(all)
}

// stopAgent closes the agent's program to free memory. Its terminal stays, with everything it printed.
func (rs *runState) stopAgent(run *wshrpc.OfficeRun, agentId string) effect {
	agent := getAgent(run, agentId)
	procs := rs.agents[agentId].procs
	*rs.agents[agentId] = agentRuntime{turnSeq: rs.agents[agentId].turnSeq}
	agent.Status = wshrpc.OfficeAgentStatus_Offline
	agent.MemoryBytes = 0
	blockId := agent.BlockId
	rs.closing.Add(1)
	return func(epoch int) {
		defer rs.closing.Done()
		if blockId != "" {
			closeTerminal(blockId, procs)
		}
		rs.readUsage(agentId)
		rs.tickMeter(time.Now())
	}
}

func (rs *runState) stopAgents(run *wshrpc.OfficeRun) effect {
	var stops []effect
	for _, agent := range run.Team {
		stops = append(stops, rs.stopAgent(run, agent.Id))
	}
	return func(epoch int) {
		var wg sync.WaitGroup
		for _, stop := range stops {
			wg.Add(1)
			go func() {
				defer func() {
					panichandler.PanicHandler("office:stopAgents", recover())
				}()
				defer wg.Done()
				stop(epoch)
			}()
		}
		wg.Wait()
	}
}
