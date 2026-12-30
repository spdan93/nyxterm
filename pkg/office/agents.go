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
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/blockcontroller"
	"github.com/spdan93/nyxterm/pkg/office/officelaunch"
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
	Hook_Usage      = "usage"   // carries an OfficeStatusLine
	Hook_ToolUse    = "tooluse" // the answer reaches the agent, which is how notes arrive during the work
	// about subagents. The answer to the first one is why it can't start, or empty.
	Hook_HelperAsk   = "helperask"
	Hook_HelperStart = "helperstart"
	Hook_HelperStop  = "helperstop"
	// the answer is the id of a question for the user, whose answer the next one asks for
	Hook_PermissionWait = "permissionwait"
	Hook_PermissionDone = "permissiondone" // the user answered in the terminal
	Hook_Asks           = "asks"           // the program shows something that only its terminal can answer
)

const launchScriptName = "launch.sh"

const (
	clearLineKey = "\x15"
	clearLines   = 20
)

const (
	// agents draw a full-screen UI, and Enter sent together with the text can be taken as part of a paste
	enterDelay = 400 * time.Millisecond
	// an agent that never reports that it stopped still gets its task after this long
	pendingFallback = 30 * time.Second
	// the first start in a new folder usually stops at a "do you trust this folder?" question
	startupGrace = 25 * time.Second
	// OpenCode downloads what plugins need the first time that it runs with one
	opencodeStartupGrace = 150 * time.Second
	maxNudges            = 2
	// how long a program waits for the user before its own terminal is the only place to answer
	permissionTimeout = 12 * time.Hour
	engineCacheTTL    = 5 * time.Minute
	dbTimeout         = 5 * time.Second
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
	for _, engine := range officeEngines {
		rtn[engine] = hasProgram(ctx, engine)
	}
	// a program that is missing may be installed at any moment, so only a full set is worth remembering for long
	if ctx.Err() == nil && !slices.ContainsFunc(officeEngines, func(engine string) bool { return !rtn[engine] }) {
		engineCache.engines = rtn
		engineCache.ts = time.Now()
	}
	return rtn
}

func getWshPath() string {
	name := "wsh"
	if runtime.GOOS == "windows" {
		name = "wsh.exe"
	}
	return filepath.Join(wavebase.GetWaveDataDir(), shellutil.WaveHomeBinDir, name)
}

func shQuote(text string) string {
	return "'" + strings.ReplaceAll(text, "'", `'\''`) + "'"
}

func shJoin(args []string) string {
	quoted := make([]string, len(args))
	for idx, arg := range args {
		quoted[idx] = shQuote(arg)
	}
	return strings.Join(quoted, " ")
}

// jsonStr is also a valid TOML basic string, which is what codex -c takes.
func jsonStr(val any) string {
	data, _ := json.Marshal(val)
	return string(data)
}

func makeMcpArgs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) []string {
	args := []string{"office", "mcp"}
	if isMain(run, agent.Id) {
		args = append(args, "--main")
		if getSetup(run).NewAgents != wshrpc.OfficeNewAgents_Never {
			args = append(args, "--create")
		}
	}
	if isPlanner(run, agent.Id) && !isMain(run, agent.Id) {
		args = append(args, "--plan")
	}
	if isCoordinator(run, agent.Id) {
		args = append(args, "--lead")
	}
	if canMake(run, agent) {
		args = append(args, "--edit")
	}
	if isReviewer(run, agent.Id) {
		args = append(args, "--review")
	}
	if isSpecialist := len(agentMoments(agent)) > 0 || len(args) == 2; isSpecialist && !isMain(run, agent.Id) {
		args = append(args, "--advise")
	}
	return args
}

func makeClaudeArgs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, agentDir string, prompt string) ([]string, error) {
	hook := func(event string) []map[string]any {
		return []map[string]any{{"hooks": []map[string]any{{"type": "command", "command": getHookProgram() + " office hook " + event, "timeout": 10}}}}
	}
	helperAsk := hook(Hook_HelperAsk)
	helperAsk[0]["matcher"] = "Agent|Task"
	permission := hook(Hook_Permission)
	permission[0]["hooks"].([]map[string]any)[0]["timeout"] = int(permissionTimeout.Seconds())
	asks := hook(Hook_Asks)
	asks[0]["matcher"] = "permission_prompt|elicitation_dialog|elicitation_url_dialog"
	guard := map[string]any{"matcher": strings.Join(append(claudeShellTools(), "Monitor", "mcp__.*"), "|"),
		"hooks": []map[string]any{{"type": "command", "command": getHookProgram() + " office guard", "timeout": 10}}}
	hooks := map[string]any{
		"SessionStart":      hook(Hook_Ready),
		"UserPromptSubmit":  hook(Hook_Working),
		"PostToolUse":       hook(Hook_ToolUse),
		"PermissionRequest": permission,
		"Notification":      asks,
		"Stop":              hook(Hook_Stop),
		"StopFailure":       hook(Hook_Failed),
		"PreToolUse":        append(helperAsk, guard),
		"SubagentStart":     hook(Hook_HelperStart),
		"SubagentStop":      hook(Hook_HelperStop),
	}
	if err := os.MkdirAll(getDraftDir(run), 0700); err != nil {
		return nil, err
	}
	settings := map[string]any{"hooks": hooks, "statusLine": map[string]any{"type": "command", "command": getHookProgram() + " office statusline"}}
	permissions := map[string]any{"deny": append(claudeDenyRules(run), deniedServers(agent)...), "ask": claudeAskRules()}
	addRepoRules(run, agent, hooks, permissions)
	settings["permissions"] = permissions
	if refused := refusedServers(run); len(refused) > 0 {
		settings["disabledMcpjsonServers"] = refused
	}
	if len(run.Servers) > 0 {
		settings["enabledMcpjsonServers"] = run.Servers
	}
	if sandbox := makeClaudeSandbox(run, agent); sandbox != nil {
		settings["sandbox"] = sandbox
	}
	servers := map[string]any{"office": map[string]any{
		"type": "stdio", "command": getWshPath(), "args": makeMcpArgs(run, agent),
		// the first message must wait for these tools, or the agent looks for a tool that isn't there yet
		"alwaysLoad": true,
	}}
	allowed := append([]string{"mcp__office__*"}, run.AllowedTools...)
	for _, tool := range agentTools(agent) {
		// the user picked these for the agent, so they don't wait for a search as the rest of the user's servers do
		servers[tool.Id] = map[string]any{"type": "stdio", "command": getWshPath(), "args": makeExtraToolArgs(tool), "alwaysLoad": true}
		allowed = append(allowed, fmt.Sprintf("mcp__%s__*", tool.Id))
	}
	mcp := map[string]any{"mcpServers": servers}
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
	permissionMode := func(mode string) []string {
		if run.Autonomous {
			// Claude Code reviews each action itself, and only asks when it keeps refusing them
			return []string{"--permission-mode", "auto"}
		}
		return []string{"--permission-mode", mode}
	}
	args := []string{"claude",
		"--settings", filepath.Join(agentDir, "settings.json"),
		"--mcp-config", filepath.Join(agentDir, "mcp.json"),
		"--append-system-prompt-file", filepath.Join(agentDir, "prompt.md"),
	}
	if canEdit(run, agent) {
		args = append(args, permissionMode("acceptEdits")...)
		args = append(args, "--disallowedTools")
		if !canUseHelpers(run, agent.Id) {
			args = append(args, "Agent", "Task")
		}
		args = append(args, allowCommand("git push:*")...)
		if run.TestCmd != "" {
			allowed = append(allowed, allowCommand(run.TestCmd)...)
		}
		for _, command := range run.Checks {
			allowed = append(allowed, allowCommand(command)...)
		}
	} else {
		args = append(args, permissionMode("default")...)
		args = append(args, "--disallowedTools", "Edit", "Write", "NotebookEdit")
		if !canUseHelpers(run, agent.Id) {
			args = append(args, "Agent", "Task")
		}
		args = append(args, allowCommand("git push:*")...)
	}
	args = append(args, "--tools", strings.Join(claudeTools(run, agent), ","))
	for _, sub := range []string{"diff", "log", "show", "status"} {
		allowed = append(allowed, allowCommand(fmt.Sprintf("git %s:*", sub))...)
	}
	args = append(args, "--allowedTools")
	args = append(args, allowed...)
	if agent.Model != "" {
		args = append(args, "--model", resolveModel(agent.Engine, agent.Model))
	}
	if effort := agentEffort(agent); effort != "" {
		args = append(args, "--effort", effort)
	}
	if hasConversation(agent) {
		args = append(args, "--resume", agent.SessionId)
	} else if sessionIdRe.MatchString(agent.SessionId) {
		args = append(args, "--session-id", agent.SessionId)
	}
	return append(args, "--", prompt), nil
}

// Claude Code on Windows runs commands in PowerShell, in Git Bash or in both.
func claudeShellTools() []string {
	if runtime.GOOS == "windows" {
		return []string{"Bash", "PowerShell"}
	}
	return []string{"Bash"}
}

func allowCommand(rule string) []string {
	var rtn []string
	for _, tool := range claudeShellTools() {
		rtn = append(rtn, fmt.Sprintf("%s(%s)", tool, rule))
	}
	return rtn
}

// claudeTools are the ones that each role needs. The full set is several times larger, and is read again with every
// request.
func claudeTools(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) []string {
	rtn := append(claudeShellTools(), "Read", "WebSearch", "WebFetch")
	if canEdit(run, agent) {
		rtn = append(rtn, "Edit", "Write", "NotebookEdit")
	}
	if canUseHelpers(run, agent.Id) {
		rtn = append(rtn, "Agent")
	}
	if !agent.NoSkills {
		rtn = append(rtn, "Skill")
	}
	// finds the tools of the user's own servers, so that they only cost tokens once somebody needs them
	return append(rtn, "ToolSearch")
}

// Codex never asks to leave its sandbox, because there is run_command for that. It only asks about the tools of the user's
// own servers, and says so in the terminal in a way that the office can find.
const codexApproval = "{granular={sandbox_approval=false,rules=false,mcp_elicitations=true,request_permissions=false,skill_approval=true}}"

var codexAskArgs = []string{"-c", `tui.notifications=["approval-requested"]`, "-c", `tui.notification_condition="always"`, "-c", `tui.notification_method="osc9"`}

// Codex can control the screen, the pointer and the user's own browser without a question that the office would see, so
// a report of what an agent did there would come too late.
var codexNoScreenArgs = []string{"-c", "features.computer_use=false", "-c", "features.browser_use_external=false",
	"-c", "plugins.unified-computer-use@openai-bundled.enabled=false"}

func makeCodexArgs(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, prompt string) []string {
	permissions := append([]string{"-c", "approval_policy=" + codexApproval}, makeCodexLimits(run, agent)...)
	args := []string{"codex"}
	if hasConversation(agent) {
		args = append(args, "resume")
	}
	args = append(args, permissions...)
	args = append(args,
		"-c", "developer_instructions="+jsonStr(makeSystemPrompt(run, agent)+"\n\n"+codexMarker(run, agent)),
		"-c", "mcp_servers.office.command="+jsonStr(getWshPath()),
		"-c", "mcp_servers.office.args="+jsonStr(makeMcpArgs(run, agent)),
		"-c", `mcp_servers.office.env_vars=["NYXTERM_JWT","NYXTERM_BLOCKID"]`,
		"-c", `mcp_servers.office.default_tools_approval_mode="approve"`,
		"-c", "notify="+jsonStr([]string{getWshPath(), "office", "hook", Hook_Stop}),
	)
	for _, tool := range agentTools(agent) {
		key := "mcp_servers." + tool.Id
		args = append(args, "-c", key+".command="+jsonStr(getWshPath()), "-c", key+".args="+jsonStr(makeExtraToolArgs(tool)),
			"-c", key+`.env_vars=["NYXTERM_JWT","NYXTERM_BLOCKID"]`, "-c", key+`.default_tools_approval_mode="approve"`,
			"-c", fmt.Sprintf("%s.tool_timeout_sec=%d", key, int(extraToolTimeout.Seconds())))
	}
	args = append(args, codexAskArgs...)
	args = append(args, codexNoScreenArgs...)
	for _, name := range agent.NoServers {
		if serverNameRe.MatchString(name) && slices.Contains(codexServerNames(run), name) {
			args = append(args, "-c", fmt.Sprintf("mcp_servers.%s.enabled=false", name))
		}
	}
	helpers := 1
	if canUseHelpers(run, agent.Id) {
		helpers = maxHelpers
	}
	args = append(args, "-c", fmt.Sprintf("agents.max_concurrent_threads_per_session=%d", helpers),
		"-c", "agents.default_subagent_model="+jsonStr(codexSmallModel), "-c", "agents.default_subagent_reasoning_effort="+jsonStr(smallChoice.Effort))
	if agent.Model != "" {
		args = append(args, "--model", resolveModel(agent.Engine, agent.Model))
	}
	if effort := agentEffort(agent); effort != "" {
		args = append(args, "-c", "model_reasoning_effort="+jsonStr(effort))
	}
	args = append(args, "--")
	if hasConversation(agent) {
		args = append(args, agent.SessionId)
	}
	return append(args, prompt)
}

func getAgentDir(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) string {
	return filepath.Join(getRunDir(run.RunId), agent.Id)
}

// writeLaunchFile saves how to start the agent: a script for sh, or a list of arguments on Windows.
func writeLaunchFile(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, prompt string) error {
	agentDir := getAgentDir(run, agent)
	if err := os.MkdirAll(agentDir, 0700); err != nil {
		return err
	}
	var args []string
	var err error
	switch agent.Engine {
	case wshrpc.OfficeEngine_Claude:
		args, err = makeClaudeArgs(run, agent, agentDir, prompt)
	case wshrpc.OfficeEngine_OpenCode:
		args, err = makeOpencodeArgs(run, agent, agentDir, prompt)
	default:
		args = makeCodexArgs(run, agent, prompt)
	}
	if err != nil {
		return err
	}
	gitConfig, err := writeGitConfig()
	if err != nil {
		return err
	}
	env := map[string]string{"NYXTERM_BLOCKID": agent.BlockId, "GIT_CONFIG_GLOBAL": gitConfig}
	if agent.Engine == wshrpc.OfficeEngine_Claude {
		// without this, the agent chooses the model of its subagents, which can be a more expensive one than its own
		env["CLAUDE_CODE_SUBAGENT_MODEL_FORCE"] = "1"
		if !smallModelRe.MatchString(agent.Model) {
			env["CLAUDE_CODE_SUBAGENT_MODEL"] = claudeSmallModel
		}
	}
	if agent.Engine == wshrpc.OfficeEngine_OpenCode {
		env["OPENCODE_CONFIG_CONTENT"] = makeOpencodeConfig(run, agent, agentDir)
		if !run.OwnConfig {
			// OpenCode runs the plugins that it finds in a project without asking if the user trusts it
			env["OPENCODE_DISABLE_PROJECT_CONFIG"] = "1"
		}
	}
	if runtime.GOOS == "windows" {
		return officelaunch.WriteSpec(agentDir, officelaunch.Spec{Dir: agentWorkDir(run, agent), Args: args, Env: env})
	}
	script := ""
	for name, value := range env {
		script += fmt.Sprintf("export %s=%s\n", name, shQuote(value))
	}
	script += fmt.Sprintf("cd %s || exit 1\nset -- %s\n", shQuote(agentWorkDir(run, agent)), shJoin(args[1:]))
	if agent.Engine == wshrpc.OfficeEngine_Codex {
		// newer versions share one background server, which would start our MCP server with another terminal's identity
		script += "if codex --help 2>/dev/null | grep -q -e --no-daemon; then set -- --no-daemon \"$@\"; fi\n"
	}
	script += "exec " + args[0] + " \"$@\"\n"
	return os.WriteFile(filepath.Join(agentDir, launchScriptName), []byte(script), 0600)
}

func psQuote(text string) string {
	return "'" + strings.ReplaceAll(text, "'", "''") + "'"
}

func makeTerminalMeta(agentDir string) waveobj.MetaMapType {
	if runtime.GOOS == "windows" {
		return waveobj.MetaMapType{
			waveobj.MetaKey_Cmd: fmt.Sprintf("& %s office launch %s; exit $LASTEXITCODE", psQuote(getWshPath()), psQuote(agentDir)),
			// the user may have chosen another shell for terminals
			waveobj.MetaKey_TermLocalShellPath: shellutil.DetectLocalShellPath(),
			waveobj.MetaKey_TermLocalShellOpts: []string{"-NoLogo", "-NoProfile"},
		}
	}
	args := []string{shellutil.DetectLocalShellPath(), "-lic", "exec sh " + shQuote(filepath.Join(agentDir, launchScriptName))}
	return waveobj.MetaMapType{waveobj.MetaKey_Cmd: "exec " + shJoin(args)}
}

func createAgentBlock(ctx context.Context, run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) (*waveobj.Block, error) {
	meta := waveobj.MetaMapType{
		waveobj.MetaKey_View:       "term",
		waveobj.MetaKey_Controller: blockcontroller.BlockController_Cmd,
		waveobj.MetaKey_CmdCwd:     agentWorkDir(run, agent),
		waveobj.MetaKey_CmdJwt:     true,
		waveobj.MetaKey_CmdOffice:  true,
		// opening the tab again must not start the agent again
		waveobj.MetaKey_CmdRunOnce: true,
	}
	maps.Copy(meta, makeTerminalMeta(getAgentDir(run, agent)))
	return wcore.CreateSubBlock(ctx, run.BlockId, &waveobj.BlockDef{Meta: meta})
}

func (rs *runState) launchAgent(launchId int, agentId string, prompt string) error {
	rs.closing.Wait()
	run := rs.snapshot()
	if hasOpenCopy(run, agentId) {
		if err := prepareCopy(rs.getStageCtx(), run, getPart(run, agentId)); err != nil {
			return err
		}
	}
	ctx, cancelFn := context.WithTimeout(context.Background(), dbTimeout)
	defer cancelFn()
	agent := getAgent(run, agentId)
	oldBlockId := agent.BlockId
	ctx = waveobj.ContextWithUpdates(ctx)
	block, err := createAgentBlock(ctx, run, agent)
	if err != nil {
		return err
	}
	agent.BlockId = block.OID
	startSession := ""
	if !hasConversation(agent) {
		if slices.Contains(officePrompts, prompt) {
			prompt = firstPrompt
		} else {
			// words of the user, for a program that doesn't know the task yet
			prompt += "\n\n" + firstPrompt
		}
		if agent.Engine == wshrpc.OfficeEngine_Claude {
			startSession = uuid.NewString()
			agent.SessionId = startSession
		}
	}
	if err := writeLaunchFile(run, agent, prompt); err != nil {
		return err
	}
	err = rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if rs.agents[agentId].launchId != launchId {
			return nil, fmt.Errorf("the office has moved on")
		}
		getAgent(run, agentId).BlockId = block.OID
		rs.agents[agentId].blockId = block.OID
		rs.agents[agentId].startSession = startSession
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

func typeKeys(blockId string, keys string) error {
	return blockcontroller.SendInput(blockId, &blockcontroller.BlockInputUnion{InputData: []byte(keys)})
}

func typeInTerminal(blockId string, text string) error {
	if err := typeKeys(blockId, text); err != nil {
		return err
	}
	time.Sleep(enterDelay)
	return typeKeys(blockId, "\r")
}

// makeTyped keeps the words as they are, and only takes away what a terminal or the program would read as a key or as a
// command of its own.
func makeTyped(words string) string {
	words = strings.Map(func(r rune) rune {
		if r != '\n' && (r < ' ' || r == 0x7f || (r >= 0x80 && r < 0xa0)) {
			return ' '
		}
		return r
	}, strings.ReplaceAll(words, "\r\n", "\n"))
	if words != "" && strings.ContainsRune("/!#@", rune(words[0])) {
		words = " " + words
	}
	return words
}

func (rs *runState) wakeAgent(run *wshrpc.OfficeRun, agentId string) effect {
	return rs.notifyAgent(run, agentId, answerPrompt)
}

// wakeWithWords hands the user's answer to an agent as a message of the user, which is what it is.
func (rs *runState) wakeWithWords(run *wshrpc.OfficeRun, agentId string, words string) effect {
	rt := rs.agents[agentId]
	words = makeTyped(words)
	if rt.launched && !rt.idle {
		rt.words = words
	}
	return rs.notifyAgent(run, agentId, words)
}

func (rs *runState) notifyAgent(run *wshrpc.OfficeRun, agentId string, prompt string) effect {
	agent := getAgent(run, agentId)
	rt := rs.agents[agentId]
	rt.turnSeq++
	turnSeq := rt.turnSeq
	rs.resetWatch(agentId)
	if !rt.launched {
		rs.launches++
		launchId := rs.launches
		*rt = agentRuntime{launched: true, launchId: launchId, canEdit: canEdit(run, agent), turnSeq: turnSeq, launchTs: time.Now().UnixMilli(), turnTs: rt.turnTs, resumed: hasConversation(agent)}
		agent.Status = wshrpc.OfficeAgentStatus_Starting
		agent.Says = ""
		return func(epoch int) {
			if err := rs.launchAgent(launchId, agentId, prompt); err != nil {
				rs.launchFailed(launchId, agentId, fmt.Sprintf("Couldn't open the terminal of %s: %v", agent.Name, err))
				return
			}
			if agent.Engine == wshrpc.OfficeEngine_OpenCode {
				time.Sleep(opencodeStartupGrace)
			} else {
				time.Sleep(startupGrace)
			}
			rs.flagSilentStart(launchId, agentId)
		}
	}
	agent.Status = wshrpc.OfficeAgentStatus_Working
	if rt.idle {
		rt.idle = false
		return rs.typePrompt(run, agentId, prompt)
	}
	rt.pending = true
	return func(epoch int) {
		time.Sleep(pendingFallback)
		rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			if !rt.pending || rt.turnSeq != turnSeq {
				return nil, nil
			}
			return rs.sendPending(run, agentId), nil
		})
	}
}

// launchFailed puts an agent aside whose terminal didn't open or can't be written to.
func (rs *runState) launchFailed(launchId int, agentId string, reason string) {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if rs.agents[agentId].launchId != launchId {
			return nil, fmt.Errorf("the office has moved on")
		}
		rs.resetAgent(agentId)
		eff := rs.agentFailed(run, agentId, reason)
		getAgent(run, agentId).Status = wshrpc.OfficeAgentStatus_Offline
		return eff, nil
	})
}

func (rs *runState) typePrompt(run *wshrpc.OfficeRun, agentId string, prompt string) effect {
	agent := getAgent(run, agentId)
	rt := rs.agents[agentId]
	blockId, name, launchId, isStuck := agent.BlockId, agent.Name, rt.launchId, rt.stuckText
	rt.stuckText = false
	rt.promptTs = time.Now().UnixMilli()
	return func(epoch int) {
		if isStuck {
			typeKeys(blockId, strings.Repeat(clearLineKey, 2*strings.Count(prompt, "\n")+clearLines))
			time.Sleep(enterDelay)
		}
		rs.setOutputStart(blockId, getOutputState(blockId).size)
		text := prompt
		if strings.Contains(text, "\n") {
			text = "\x1b[200~" + text + "\x1b[201~"
		}
		if err := typeInTerminal(blockId, text); err != nil {
			rs.launchFailed(launchId, agentId, fmt.Sprintf("Couldn't write to the terminal of %s: %v", name, err))
		}
	}
}

func (rs *runState) sendPending(run *wshrpc.OfficeRun, agentId string) effect {
	agent := getAgent(run, agentId)
	rt := rs.agents[agentId]
	rt.pending = false
	rt.idle = false
	agent.Status = wshrpc.OfficeAgentStatus_Working
	if words := rt.words; words != "" {
		rt.words = ""
		return rs.typePrompt(run, agentId, words)
	}
	return rs.typePrompt(run, agentId, turnPrompt)
}

func (rs *runState) flagSilentStart(launchId int, agentId string) {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		if rs.agents[agentId].seen || rs.agents[agentId].launchId != launchId {
			return nil, errNothingNew
		}
		agent := getAgent(run, agentId)
		agent.Status = wshrpc.OfficeAgentStatus_NeedsYou
		addLog(run, fromOffice, "", fmt.Sprintf("%s is waiting in the terminal, probably asking you to trust the folder or to log in. Open it to continue.", agent.Name))
		return nil, nil
	})
}

func (rs *runState) agentSeen(run *wshrpc.OfficeRun, agentId string) {
	rt := rs.agents[agentId]
	agent := getAgent(run, agentId)
	rt.seen = true
	if agent.Status == wshrpc.OfficeAgentStatus_Starting || (agent.Status == wshrpc.OfficeAgentStatus_NeedsYou && getQuestion(run, agentId) == nil) {
		agent.Status = wshrpc.OfficeAgentStatus_Working
	}
}

// HandleHook takes what a program reports about itself. For some events the answer goes back into the program.
func HandleHook(data wshrpc.CommandOfficeHookData) (string, error) {
	rs, agentId := mgr.findAgent(data.BlockId)
	if rs == nil {
		return "", fmt.Errorf("this terminal isn't part of an office")
	}
	if data.Event == Hook_Usage {
		return "", rs.handleStatusLine(agentId, data.Text)
	}
	if !rs.hookChangesState(agentId, data.Event) {
		return "", nil
	}
	var reply string
	err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		switch data.Event {
		case Hook_Permission:
			rs.agentSeen(run, agentId)
			var eff effect
			reply, eff = rs.askPermission(run, agentId, data.Text)
			return eff, nil
		case Hook_PermissionWait:
			reply = rs.getPermission(run, agentId, data.Text)
			return nil, errNothingNew
		case Hook_PermissionDone:
			dropPermissions(run, agentId)
			return rs.handleHook(run, agentId, Hook_Working, ""), nil
		case Hook_Asks:
			if hasPermissionQuestion(run, agentId) {
				return nil, errNothingNew
			}
			return rs.askUser(run, &wshrpc.OfficeQuestion{AgentId: agentId, Kind: wshrpc.OfficeAsk_Permission, Text: firstLine(data.Text, 300)}), nil
		case Hook_ToolUse:
			rs.agents[agentId].hooked = true
			rs.toolUsed(run, agentId, data.Text)
			eff := rs.handleHook(run, agentId, Hook_Working, "")
			reply = takeNotes(run, agentId)
			return eff, nil
		case Hook_HelperAsk:
			reply = rs.askForHelper(run, agentId)
			return nil, nil
		case Hook_HelperStart, Hook_HelperStop:
			rs.countHelper(run, agentId, data.Text, data.Event == Hook_HelperStart)
			return nil, nil
		}
		rt := rs.agents[agentId]
		rt.reports = rt.reports || data.Event == Hook_Ready
		// the tools of the office report that the program is ready even where its hooks are turned off
		rt.hooked = rt.hooked || data.Event == Hook_Working || data.Event == Hook_Stop
		return rs.handleHook(run, agentId, data.Event, data.Text), nil
	})
	if err == errNothingNew {
		return reply, nil
	}
	return reply, err
}

// "working" arrives after every tool call; skipping the ones that say nothing new avoids a save and an event each.
func (rs *runState) hookChangesState(agentId string, event string) bool {
	rs.lock.Lock()
	defer rs.lock.Unlock()
	rt := rs.agents[agentId]
	if event == Hook_ToolUse && (hasUnreadNotes(rs.run, agentId) || hasPermissionQuestion(rs.run, agentId)) {
		return true
	}
	return (event != Hook_Working && event != Hook_ToolUse) || !rt.seen || !rt.hooked || rt.idle || rt.endingTs != 0 || getAgent(rs.run, agentId).Status != wshrpc.OfficeAgentStatus_Working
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
		rt.endingTs = 0
		rs.agentRecovered(run, agentId)
		if getQuestion(run, agentId) == nil {
			agent.Status = wshrpc.OfficeAgentStatus_Working
		}
	case Hook_Stop:
		if rt.idle {
			return nil
		}
		if rt.reports && agent.Engine != wshrpc.OfficeEngine_OpenCode {
			rt.endingTs = time.Now().UnixMilli()
			return rs.awaitEnd(agentId, rt.launchId, rt.endingTs)
		}
		return rs.agentEnded(run, agentId)
	case Hook_Failed:
		rt.pending = false
		rt.endingTs = 0
		dropPermissions(run, agentId)
		if rt.holds == 0 {
			// it failed after its work was ready
			if eff, isDone := rs.finishHanded(run, agentId); isDone {
				return eff
			}
		}
		return rs.programFailed(run, agentId, failureReason(agent, text))
	}
	return nil
}

func (rs *runState) agentStopped(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, rt *agentRuntime) effect {
	if rt.pending {
		return rs.sendPending(run, agent.Id)
	}
	if getQuestion(run, agent.Id) != nil {
		return nil
	}
	turn := getTurn(run, agent.Id)
	if turn != nil && turn.Task == wshrpc.OfficeTask_Lead && !turn.Waiting {
		// the leader looked, and says something only when it is needed
		eff := rs.endTurn(run, agent.Id)
		return joinEffects(rs.rest(run, agent), eff)
	}
	if turn == nil || turn.Waiting {
		return rs.rest(run, agent)
	}
	if turn.Handed != nil {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return nil
	}
	if turn.Problem != "" || (run.Interrupted != "" && turn.Task == wshrpc.OfficeTask_Stage) {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return nil
	}
	if rt.nudges >= maxNudges && turn.Task == wshrpc.OfficeTask_Chat {
		run.Messages = nil
		addLog(run, fromOffice, logBad, fmt.Sprintf("%s couldn't answer. Open the terminal to see why, or write again.", agent.Name))
		removeTurn(run, agent.Id)
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return nil
	}
	if rt.nudges >= maxNudges && run.Stage == wshrpc.OfficeStage_Reporting {
		agent.Status = wshrpc.OfficeAgentStatus_Idle
		return rs.skipReport(run)
	}
	if rt.nudges >= maxNudges {
		return rs.agentFailed(run, agent.Id, fmt.Sprintf("%s stopped without finishing. Open the terminal to see why.", agent.Name))
	}
	rt.nudges++
	rt.idle = false
	return rs.typePrompt(run, agent.Id, nudgePrompt(run, agent, rt.gotTask))
}

// rest is for an agent with nothing to do. Most programs are closed, which frees their memory.
func (rs *runState) rest(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent) effect {
	if !keepsOpen(run, agent) {
		return rs.stopAgent(run, agent.Id)
	}
	agent.Status = wshrpc.OfficeAgentStatus_Idle
	return nil
}

func (rs *runState) agentGone(agentId string, blockId string, blockDeleted bool) {
	rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		agent := getAgent(run, agentId)
		if blockDeleted {
			agent.BlockId = ""
		}
		// the end of a terminal that was closed on purpose can arrive when the agent already starts in a new one
		if !rs.agents[agentId].launched || rs.agents[agentId].blockId != blockId {
			return nil, nil
		}
		closeAgentTools(blockId)
		rt := *rs.agents[agentId]
		rs.resetAgent(agentId)
		agent.MemoryBytes = 0
		agent.Helpers = 0
		if rt.resumed && !rt.seen {
			// the program couldn't open that conversation, so the next try starts a new one
			forgetSession(agent)
		}
		dropPermissions(run, agentId)
		eff, isDone := effect(nil), false
		if rt.holds == 0 {
			eff, isDone = rs.finishHanded(run, agentId)
		}
		if !isDone && getQuestion(run, agentId) == nil {
			eff = rs.terminalClosed(run, agent, rt, blockDeleted)
		}
		if !rs.agents[agentId].launched {
			agent.Status = wshrpc.OfficeAgentStatus_Offline
		}
		return joinEffects(func(epoch int) {
			killProcs(rt.procs)
			procBook.setOwned(blockId, nil)
		}, eff), nil
	})
}

// terminalClosed tells a program that couldn't even start from one that somebody closed.
func (rs *runState) terminalClosed(run *wshrpc.OfficeRun, agent *wshrpc.OfficeAgent, rt agentRuntime, blockDeleted bool) effect {
	turn := getTurn(run, agent.Id)
	if rt.seen || blockDeleted || run.Interrupted != "" || turn == nil || turn.Waiting || turn.Problem != "" || pickFallback(run, agent) == "" {
		return rs.agentFailed(run, agent.Id, fmt.Sprintf("The terminal of %s was closed.", agent.Name))
	}
	if rt.resumed {
		// only the old conversation couldn't be opened, so the same program gets another try
		turn.Waiting = true
		rs.agents[agent.Id].again = true
		return rs.startWaiting(run)
	}
	return rs.programFailed(run, agent.Id, fmt.Sprintf("%s couldn't start %s.", agent.Name, engineNames[agent.Engine]))
}

// closeTerminal ends the program of a terminal and everything it started, including what left its process group.
func closeTerminal(blockId string, procs map[int32]int64) {
	all := makeProcTable().tree(blockcontroller.GetLocalPid(blockId))
	maps.Copy(all, procs)
	blockcontroller.DestroyBlockController(blockId)
	killProcs(all)
	procBook.setOwned(blockId, nil)
}

// stopAgent closes the agent's program to free memory. Its terminal stays, with everything it printed.
func (rs *runState) stopAgent(run *wshrpc.OfficeRun, agentId string) effect {
	agent := getAgent(run, agentId)
	procs := rs.agents[agentId].procs
	rs.setCommand(agentId, nil)
	rs.resetAgent(agentId)
	agent.Status = wshrpc.OfficeAgentStatus_Offline
	agent.MemoryBytes = 0
	agent.Helpers = 0
	blockId := agent.BlockId
	rs.closing.Add(1)
	return func(epoch int) {
		defer rs.closing.Done()
		closeAgentTools(blockId)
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
	return joinEffects(stops...)
}
