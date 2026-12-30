// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"os/signal"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/office/officelaunch"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wshrpc/wshclient"
	"github.com/spf13/cobra"
)

const (
	officeExtraToolTimeoutMs = 10 * 60 * 1000
	officeMcpDefaultProtocol = "2025-06-18"
	officeRpcTimeoutMs       = 30000
	officeMaxMcpLine         = 10 * 1024 * 1024
	officeStatusTimeoutMs    = 3000
	officeMaxHookInput       = 20000
	officePermissionPoll     = time.Second
)

// What an agent may do now, which decides the tools that it sees. One agent can have several of these.
type officeDuties struct {
	isMain    bool
	canPlan   bool
	isLead    bool
	canEdit   bool
	canReview bool
	canCreate bool
	canAdvise bool
}

var officeFlagDuties officeDuties
var officeFlagPlain bool

var officeOptionalProps = []string{"testcmd", "setupcmd", "proofs", "set", "remove", "keep", "commitmessage", "issues", "notes", "document", "skip", "decision", "parts", "partsreason", "callmanager", "needswork", "try", "decisions", "open", "proposals", "moments", "size", "tools", "tasknumbers"}

var officeCmd = &cobra.Command{
	Use:    "office",
	Short:  "Used by agents running in a NyxTerm office",
	Hidden: true,
}

var officeMcpCmd = &cobra.Command{
	Use:     "mcp",
	Short:   "MCP server that connects an agent to its office",
	Args:    cobra.NoArgs,
	RunE:    officeMcpRun,
	PreRunE: preRunSetupRpcClient,
}

var officeHookCmd = &cobra.Command{
	Use:   "hook [event]",
	Short: "Report an agent's state to its office",
	// codex appends its own JSON argument
	Args:    cobra.MinimumNArgs(1),
	RunE:    officeHookRun,
	PreRunE: preRunSetupRpcClient,
}

var officeStatusLineCmd = &cobra.Command{
	Use:     "statusline",
	Short:   "Status line of Claude Code in an office, which also feeds the office's meter",
	Args:    cobra.NoArgs,
	RunE:    officeStatusLineRun,
	PreRunE: preRunSetupRpcClient,
}

// Doesn't talk to NyxTerm, because it runs before every command of an agent.
var officeGuardCmd = &cobra.Command{
	Use:   "guard",
	Short: "Check a command of an agent before it runs",
	Args:  cobra.NoArgs,
	RunE:  officeGuardRun,
}

// Doesn't talk to NyxTerm: it only turns into the program of the agent.
var officeLaunchCmd = &cobra.Command{
	Use:   "launch [folder]",
	Short: "Start an agent with the arguments that its office wrote",
	Args:  cobra.ExactArgs(1),
	RunE:  officeLaunchRun,
}

var officeToolCmd = &cobra.Command{
	Use:     "tool [id]",
	Short:   "MCP server that passes messages on to an extra tool, which the app runs",
	Args:    cobra.ExactArgs(1),
	RunE:    officeToolRun,
	PreRunE: preRunSetupRpcClient,
}

func init() {
	flags := officeMcpCmd.Flags()
	flags.BoolVar(&officeFlagDuties.isMain, "main", false, "the agent answers to the user")
	flags.BoolVar(&officeFlagDuties.canPlan, "plan", false, "the agent writes the plan and the report without being the main one")
	flags.BoolVar(&officeFlagDuties.isLead, "lead", false, "the agent coordinates the team")
	flags.BoolVar(&officeFlagDuties.canEdit, "edit", false, "the agent produces some of the work")
	flags.BoolVar(&officeFlagDuties.canReview, "review", false, "the agent checks the work of others")
	flags.BoolVar(&officeFlagDuties.canAdvise, "advise", false, "the agent gives opinions")
	flags.BoolVar(&officeFlagDuties.canCreate, "create", false, "the agent can create others")
	officeHookCmd.Flags().BoolVar(&officeFlagPlain, "plain", false, "print the answer of the office as it is")
	officeCmd.AddCommand(officeMcpCmd, officeToolCmd, officeHookCmd, officeStatusLineCmd, officeLaunchCmd, officeGuardCmd)
	rootCmd.AddCommand(officeCmd)
}

func officeLaunchRun(cmd *cobra.Command, args []string) error {
	spec, err := officelaunch.ReadSpec(args[0])
	if err != nil {
		return err
	}
	program, err := spec.MakeCmd()
	if err != nil {
		return err
	}
	// ctrl-c reaches everything in the terminal, and is for the agent
	signal.Ignore(os.Interrupt)
	err = program.Run()
	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		WshExitCode = exitErr.ExitCode()
		return nil
	}
	return err
}

func officeGuardRun(cmd *cobra.Command, args []string) error {
	var data hookInput
	if err := json.NewDecoder(os.Stdin).Decode(&data); err != nil {
		return fmt.Errorf("reading the command: %w", err)
	}
	var input struct {
		Command string `json:"command"`
	}
	json.Unmarshal(data.ToolInput, &input)
	reason := ""
	if !strings.HasPrefix(data.ToolName, "mcp__") {
		reason = officeguard.CheckCommand(input.Command)
	} else if !strings.HasPrefix(data.ToolName, "mcp__office__") {
		reason = officeguard.CheckTool(data.ToolName, string(data.ToolInput))
	}
	if reason == "" {
		return nil
	}
	return json.NewEncoder(os.Stdout).Encode(makeHookOutput("helperask", reason))
}

type hookInput struct {
	ToolName  string          `json:"tool_name"`
	ToolInput json.RawMessage `json:"tool_input"`
	Message   string          `json:"message"`
	Id        string          `json:"id"`
	AgentId   string          `json:"agent_id"`
}

type mcpRequest struct {
	Id     json.RawMessage `json:"id,omitempty"`
	Method string          `json:"method"`
	Params struct {
		ProtocolVersion string          `json:"protocolVersion"`
		Name            string          `json:"name"`
		Arguments       json.RawMessage `json:"arguments"`
	} `json:"params"`
}

type mcpError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type mcpResponse struct {
	JsonRpc string          `json:"jsonrpc"`
	Id      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *mcpError       `json:"error,omitempty"`
}

func makeOfficeTool(name string, description string, readOnly bool, props map[string]any) map[string]any {
	required := make([]string, 0, len(props))
	for prop := range props {
		if !slices.Contains(officeOptionalProps, prop) {
			required = append(required, prop)
		}
	}
	return map[string]any{
		"name": name, "description": description,
		"inputSchema": map[string]any{"type": "object", "properties": props, "required": required},
		"annotations": map[string]any{"readOnlyHint": readOnly, "destructiveHint": false, "openWorldHint": false},
	}
}

func getOfficeTools(duties officeDuties) []map[string]any {
	str := func(desc string) map[string]any { return map[string]any{"type": "string", "description": desc} }
	list := func(desc string) map[string]any {
		return map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": desc}
	}
	tools := []map[string]any{
		makeOfficeTool("get_task", "Get your current task from the office. Call it whenever you are told there is something new.", true, map[string]any{}),
		makeOfficeTool("ask_user", "Ask the user a question only they can answer. End your turn after calling it.", false,
			map[string]any{"question": str("One clear question, with the options you see")}),
	}
	tools = append(tools,
		makeOfficeTool("run_command", "Run a command of the project as the user would, outside of your sandbox and with the files that have its passwords, such as .env. "+
			"For the app itself, and for tests or builds that need a database or a password. You get what it prints, with the passwords hidden.", false, map[string]any{
			"command": str("One line, run in your current folder"), "reason": str("Why, for the user, in one sentence in the language of the goal"),
		}),
		makeOfficeTool("check_command", "See what the command that you started prints. Waits up to 20 seconds for its end.", true, map[string]any{}),
		makeOfficeTool("stop_command", "Stop the command that you started.", false, map[string]any{}))
	if duties.isMain {
		tools = append(tools, makeOfficeTool("change_env", "Ask the user for a change in a file with passwords, such as .env. Only when the goal needs it. The user decides, and types what only they know.", false, map[string]any{
			"file":   str("Path from the main folder of the project"),
			"reason": str("What it is for, in plain words in the language of the goal"),
			"set": map[string]any{"type": "array", "items": map[string]any{"type": "object", "required": []string{"name"}, "properties": map[string]any{
				"name":  str("The name of the variable"),
				"value": str("Only when it is no secret. Leave it out when the user has to type it"),
				"about": str("What it is and where the user finds it, in the language of the goal"),
			}}},
			"remove": list("Names to take out"),
		}))
	}
	partProps := map[string]any{
		"parts": map[string]any{"type": "array", "description": "Only when others take tasks from whoever leads the work", "items": map[string]any{
			"type": "object", "required": []string{"agent", "tasks"}, "properties": map[string]any{
				"agent": str("Their id"),
				"tasks": map[string]any{"type": "array", "items": map[string]any{"type": "integer"}, "description": "Numbers of the plan's tasks"},
			},
		}},
		"partsreason": str("Why it pays off, for the user, in one sentence in the language of the goal"),
	}
	opinionProps := map[string]any{
		"verdict": map[string]any{"type": "string", "enum": []string{wshrpc.OfficeVerdict_Ok, wshrpc.OfficeVerdict_Block, wshrpc.OfficeVerdict_Nothing},
			"description": "ok to go on, block to hold the work back, nothing when the goal doesn't touch your subject"},
		"summary":  str("Your conclusion in one short sentence"),
		"notes":    list("One fact, decision or constraint each, in short English, naming the file"),
		"issues":   list("Only with block: file, evidence and fix"),
		"document": str("Only for something the user keeps, such as texts, a release note or deploy steps. Under one page"),
	}
	opinionTool := func() map[string]any {
		if duties.isLead && !duties.isMain {
			maps.Copy(opinionProps, partProps)
		}
		return makeOfficeTool("submit_opinion", "Hand in your part.", false, opinionProps)
	}
	if duties.isLead || duties.isMain || duties.canEdit {
		tools = append(tools, makeOfficeTool("send_note", "Send a short note to one teammate. It reaches them while they work.", false, map[string]any{
			"to": str("The teammate's id"), "text": str("One fact, decision or question, in short English"),
		}))
	}
	if duties.isLead || duties.isMain || duties.canEdit {
		tools = append(tools, makeOfficeTool("change_plan", "Ask to do something different from the plan that the user approved, before you do it. Not for how you write the code.", false, map[string]any{
			"change": str("What will be different for the user, in one or two sentences in plain words in the language of the goal"),
			"reason": str("Why the plan doesn't work as it is, with what you found, in the language of the goal"),
		}))
	}
	if duties.isMain {
		tools = append(tools, makeOfficeTool("tell_user", "Explain to the user what the office can't go on without, when your task or a note says that a question waits for them.", false, map[string]any{
			"question": str("The id of the question"),
			"text":     str("Two to four sentences in the user's language and in plain words: what happened, what it means for the goal, what they can do and what you recommend"),
		}), makeOfficeTool("reply_user", "Answer what the user wrote to the team in the chat.", false, map[string]any{
			"text":      str("Your answer, in the user's language"),
			"needswork": map[string]any{"type": "boolean", "description": "true when the user asks for something that has to be changed or built and nobody is working on it"},
		}))
	}
	if duties.canCreate {
		tools = append(tools, makeOfficeTool("create_agent", "Bring in a new agent for this goal, when nobody in the office can do something or it really pays off. The user sees who it is and why, and can send them away.", false, map[string]any{
			"name":         str("A short first name that nobody here has"),
			"title":        str("What they do, in a few words in the language of the goal"),
			"reason":       str("Why they are needed, for the user, in one sentence in the language of the goal"),
			"instructions": str("What they know, what they look at first and how they work. Only what your plan and the office don't already tell them"),
			"duty": map[string]any{"type": "string", "enum": []string{wshrpc.OfficeDuty_Make, wshrpc.OfficeDuty_Check, "advise"},
				"description": "make to produce files, check to approve the result of others, advise to give an opinion without editing"},
			"moments": map[string]any{"type": "array", "items": map[string]any{"type": "string", "enum": []string{wshrpc.OfficeMoment_BeforePlan, wshrpc.OfficeMoment_Review, wshrpc.OfficeMoment_Delivery}},
				"description": "Only with the duty advise: when they are called"},
			"size":        map[string]any{"type": "string", "enum": []string{"small", "strong"}, "description": "The model. strong costs several times more, and is for what really needs it"},
			"tools":       list("Ids of your own extra tools that they need too"),
			"tasknumbers": map[string]any{"type": "array", "items": map[string]any{"type": "integer"}, "description": "Only while the work is being done: the plan's tasks that they take over"},
		}))
	}
	if duties.canEdit {
		tools = append(tools, makeOfficeTool("submit_work", "Report that your work is ready to be joined, tested and reviewed.", false, map[string]any{
			"summary":       str("In short English: what you changed and where, what you checked, and what you could not do"),
			"commitmessage": str("Only when your task names a rule about the message of the commit"),
			"keep":          list("Only for files of your work that the office would leave out: the ones your task lists as left out, and results in a place that .gitignore names, such as a rendered video"),
		}))
	}
	if duties.isMain || duties.canPlan {
		planProps := map[string]any{
			"summary":  str("What will be done and why, what is left out, and any risk"),
			"tasks":    list("Tasks in order, each naming the files involved"),
			"criteria": list("Acceptance criteria that can be checked"),
			"skip":     list("Ids of the teammates with nothing to do in this goal. They won't be called"),
			"decision": str("Only if the plan depends on a technical choice that is expensive to undo: the question for the CTO, with the options"),
		}
		planProps["testcmd"] = str("Only when your task says there is no test command: the one that the team will create")
		planProps["setupcmd"] = str("Only together with testcmd: what has to run before it, such as npm install")
		planProps["proofs"] = map[string]any{"type": "array", "description": "Commands that pass only when a criterion is met. The office runs them after each round, in the project folder", "items": map[string]any{
			"type": "object", "required": []string{"criterion", "command"}, "properties": map[string]any{
				"criterion": map[string]any{"type": "integer", "description": "The criterion's number"},
				"command":   str("One line that ends by itself, needs no answer and changes nothing outside of the project"),
			},
		}}
		if duties.isMain {
			maps.Copy(planProps, partProps)
			planProps["callmanager"] = map[string]any{"type": "boolean", "description": "Only when your task mentions it"}
			tools = append(tools, opinionTool(), makeOfficeTool("suggest_team", "Say who this goal needs besides the ones who are always there.", false, map[string]any{
				"agents": list("Ids from your task, or an empty list"),
				"reason": str("Why, for the user, in one or two sentences in the language of the goal"),
				"path": map[string]any{"type": "string", "enum": []string{wshrpc.OfficePath_Short, wshrpc.OfficePath_Full},
					"description": "Only when your task asks for the path"},
			}))
		}
		tools = append(tools, makeOfficeTool("submit_report", "Hand in the final report for the user. Everything in the language of the goal and in plain words.", false, map[string]any{
			"summary":   str("What the user has now that they didn't have before, in two or three sentences"),
			"done":      list("What was done: one item for each result, saying what changed for the user"),
			"try":       list("Steps to see it working, in order"),
			"decisions": list("Choices the team made that the user may want to know or change, with the reason"),
			"open":      list("What was left out, couldn't be checked or needs attention"),
			"proposals": map[string]any{"type": "array", "description": "Only for what your task lets you propose. The user decides about each one", "items": map[string]any{
				"type": "object", "required": []string{"kind", "text"}, "properties": map[string]any{
					"kind": map[string]any{"type": "string", "enum": []string{wshrpc.OfficeProposal_Rule, wshrpc.OfficeProposal_Doc}},
					"path": str("Only for doc: where it is or would be, from the main folder of the project"),
					"text": str("For a rule: the rule itself, in one sentence that every team can follow. For a doc: what it would say and whom it helps"),
				},
			}},
		}), makeOfficeTool("submit_plan", "Hand in the plan for the user to approve.", false, planProps))
	}
	if duties.canReview {
		tools = append(tools, makeOfficeTool("submit_review", "Hand in your review.", false, map[string]any{
			"approved": map[string]any{"type": "boolean", "description": "true only if every acceptance criterion is met"},
			"summary":  str("Your conclusion in one short sentence"),
			"checks": map[string]any{"type": "array", "description": "One for each acceptance criterion", "items": map[string]any{
				"type": "object", "required": []string{"criterion", "result", "evidence"}, "properties": map[string]any{
					"criterion": map[string]any{"type": "integer", "description": "The criterion's number"},
					"result": map[string]any{"type": "string", "enum": []string{wshrpc.OfficeCheck_Met, wshrpc.OfficeCheck_NotMet, wshrpc.OfficeCheck_Unsure},
						"description": "unsure when it can't be checked here, and the user is told"},
					"evidence": str("In the language of the goal, one sentence: what you ran or read, and what it showed"),
				},
			}},
			"issues": list("What must be fixed: file, problem and fix. Required when not approved"),
			"notes":  list("Confirmed problems that are too small to send the work back. The user reads them in the report"),
		}))
	}
	if duties.canAdvise {
		tools = append(tools, opinionTool())
	}
	return tools
}

func callOfficeTool(name string, args json.RawMessage) map[string]any {
	reply, err := wshclient.OfficeToolCommand(RpcClient, wshrpc.CommandOfficeToolData{
		BlockId: os.Getenv("NYXTERM_BLOCKID"), Tool: name, Args: string(args),
	}, &wshrpc.RpcOpts{Timeout: officeRpcTimeoutMs})
	if err != nil {
		reply = err.Error()
	}
	return map[string]any{"content": []map[string]any{{"type": "text", "text": reply}}, "isError": err != nil}
}

func handleOfficeMcpRequest(req *mcpRequest) (any, *mcpError) {
	switch req.Method {
	case "initialize":
		version := req.Params.ProtocolVersion
		if version == "" {
			version = officeMcpDefaultProtocol
		}
		sendOfficeHook("ready", "")
		return map[string]any{
			"protocolVersion": version,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "office", "version": "1"},
		}, nil
	case "ping":
		return map[string]any{}, nil
	case "tools/list":
		return map[string]any{"tools": getOfficeTools(officeFlagDuties)}, nil
	case "tools/call":
		return callOfficeTool(req.Params.Name, req.Params.Arguments), nil
	}
	return nil, &mcpError{Code: -32601, Message: "method not found: " + req.Method}
}

func officeMcpRun(cmd *cobra.Command, args []string) error {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64*1024), officeMaxMcpLine)
	encoder := json.NewEncoder(os.Stdout)
	for scanner.Scan() {
		var req mcpRequest
		if err := json.Unmarshal(scanner.Bytes(), &req); err != nil {
			encoder.Encode(mcpResponse{JsonRpc: "2.0", Id: json.RawMessage("null"), Error: &mcpError{Code: -32700, Message: "parse error"}})
			continue
		}
		if len(req.Id) == 0 {
			continue
		}
		result, mcpErr := handleOfficeMcpRequest(&req)
		if err := encoder.Encode(mcpResponse{JsonRpc: "2.0", Id: req.Id, Result: result, Error: mcpErr}); err != nil {
			return err
		}
	}
	return scanner.Err()
}

// officeToolRun answers each request on its own, because a program can send the next one before the last is ready.
func officeToolRun(cmd *cobra.Command, args []string) error {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64*1024), officeMaxMcpLine)
	var outputLock sync.Mutex
	var waiting sync.WaitGroup
	write := func(line string) {
		outputLock.Lock()
		defer outputLock.Unlock()
		fmt.Printf("%s\n", line)
	}
	send := func(message string, id json.RawMessage) {
		answer, err := wshclient.OfficeExtraToolCommand(RpcClient, wshrpc.CommandOfficeExtraToolData{
			BlockId: os.Getenv("NYXTERM_BLOCKID"), ToolId: args[0], Message: message,
		}, &wshrpc.RpcOpts{Timeout: officeExtraToolTimeoutMs})
		if err != nil {
			data, _ := json.Marshal(mcpResponse{JsonRpc: "2.0", Id: id, Error: &mcpError{Code: -32000, Message: err.Error()}})
			answer = string(data)
		}
		if len(id) > 0 && answer != "" {
			write(answer)
		}
	}
	for scanner.Scan() {
		var req mcpRequest
		if json.Unmarshal(scanner.Bytes(), &req) != nil {
			continue
		}
		message := scanner.Text()
		if len(req.Id) == 0 || req.Method == "initialize" {
			send(message, req.Id)
			continue
		}
		waiting.Add(1)
		go func() {
			defer waiting.Done()
			send(message, req.Id)
		}()
	}
	waiting.Wait()
	return scanner.Err()
}

func sendOfficeHook(event string, text string) (string, error) {
	return wshclient.OfficeHookCommand(RpcClient, wshrpc.CommandOfficeHookData{
		BlockId: os.Getenv("NYXTERM_BLOCKID"), Event: event, Text: text,
	}, &wshrpc.RpcOpts{Timeout: officeRpcTimeoutMs})
}

// readFailureText gets the error that Claude Code showed from the JSON it sends to its StopFailure hook.
func readFailureText() string {
	var data struct {
		LastAssistantMessage string `json:"last_assistant_message"`
		ErrorDetails         string `json:"error_details"`
		Error                string `json:"error"`
	}
	json.NewDecoder(os.Stdin).Decode(&data)
	for _, text := range []string{data.LastAssistantMessage, data.ErrorDetails, data.Error} {
		if text != "" {
			return text
		}
	}
	return ""
}

type claudeRateLimit struct {
	UsedPercentage float64 `json:"used_percentage"`
	ResetsAt       int64   `json:"resets_at"`
}

type claudeStatus struct {
	SessionId      string `json:"session_id"`
	TranscriptPath string `json:"transcript_path"`
	Model          struct {
		DisplayName string `json:"display_name"`
	} `json:"model"`
	Cost struct {
		TotalCostUsd float64 `json:"total_cost_usd"`
	} `json:"cost"`
	RateLimits struct {
		FiveHour *claudeRateLimit `json:"five_hour"`
		SevenDay *claudeRateLimit `json:"seven_day"`
	} `json:"rate_limits"`
}

func makeOfficeStatusLine(status *claudeStatus) *wshrpc.OfficeStatusLine {
	rtn := &wshrpc.OfficeStatusLine{SessionId: status.SessionId, Transcript: status.TranscriptPath, CostUsd: status.Cost.TotalCostUsd}
	addLimit := func(window string, limit *claudeRateLimit) {
		if limit == nil {
			return
		}
		rtn.Limits = append(rtn.Limits, &wshrpc.OfficePlanLimit{
			Engine: wshrpc.OfficeEngine_Claude, Window: window, UsedPct: limit.UsedPercentage, ResetsTs: limit.ResetsAt * 1000,
		})
	}
	addLimit("5h", status.RateLimits.FiveHour)
	addLimit("7d", status.RateLimits.SevenDay)
	return rtn
}

func officeStatusLineRun(cmd *cobra.Command, args []string) error {
	var status claudeStatus
	if err := json.NewDecoder(os.Stdin).Decode(&status); err != nil {
		return fmt.Errorf("reading the status: %w", err)
	}
	fmt.Printf("NyxTerm Office · %s\n", status.Model.DisplayName)
	data, err := json.Marshal(makeOfficeStatusLine(&status))
	if err != nil {
		return err
	}
	_, err = wshclient.OfficeHookCommand(RpcClient, wshrpc.CommandOfficeHookData{
		BlockId: os.Getenv("NYXTERM_BLOCKID"), Event: "usage", Text: string(data),
	}, &wshrpc.RpcOpts{Timeout: officeStatusTimeoutMs})
	return err
}

// makeHookOutput turns the office's answer into what Claude Code expects from a hook.
func makeHookOutput(event string, reply string) map[string]any {
	if reply == "" {
		return nil
	}
	switch event {
	case "tooluse":
		return map[string]any{"hookSpecificOutput": map[string]any{"hookEventName": "PostToolUse", "additionalContext": reply}}
	case "permission":
		if reply != "allow" && reply != "allowall" && reply != "deny" {
			return nil
		}
		decision := map[string]any{"behavior": "allow"}
		if reply == "deny" {
			decision = map[string]any{"behavior": "deny", "message": "The user didn't allow this. Go on without it, and don't look for another way to do the same."}
		}
		return map[string]any{"hookSpecificOutput": map[string]any{"hookEventName": "PermissionRequest", "decision": decision}}
	case "helperask":
		return map[string]any{"hookSpecificOutput": map[string]any{
			"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reply,
		}}
	}
	return nil
}

func makeHookText(event string, data hookInput) string {
	switch event {
	case "permission", "tooluse":
		input := string(data.ToolInput)
		text, _ := json.Marshal(map[string]any{"tool": data.ToolName, "input": cutHookInput(input), "cut": len(input) > officeMaxHookInput})
		return string(text)
	case "asks":
		return data.Message
	case "permissionwait":
		return data.Id
	}
	return data.AgentId
}

// a change of a file can be very long, and its beginning is enough to know what it is about
func cutHookInput(input string) string {
	if len(input) <= officeMaxHookInput {
		return input
	}
	return strings.ToValidUTF8(input[:officeMaxHookInput], "")
}

// waitForUser asks the office for the answer to a question. Meanwhile the user can also answer in the terminal, and
// then the program ends this one.
func waitForUser(reply string) string {
	switch reply {
	case "", "allow", "allowall", "deny":
		return reply
	}
	for {
		time.Sleep(officePermissionPoll)
		answer, err := sendOfficeHook("permissionwait", reply)
		if err != nil {
			return ""
		}
		if answer != "wait" {
			return answer
		}
	}
}

func officeHookRun(cmd *cobra.Command, args []string) error {
	var text string
	switch args[0] {
	case "failed":
		text = readFailureText()
	case "helperstart", "helperstop", "permission", "tooluse", "asks", "permissionwait":
		var data hookInput
		json.NewDecoder(os.Stdin).Decode(&data)
		text = makeHookText(args[0], data)
	}
	reply, err := sendOfficeHook(args[0], text)
	if err != nil {
		return fmt.Errorf("reporting to the office: %w", err)
	}
	if officeFlagPlain {
		fmt.Printf("%s\n", reply)
		return nil
	}
	if args[0] == "permission" {
		reply = waitForUser(reply)
	}
	if output := makeHookOutput(args[0], reply); output != nil {
		return json.NewEncoder(os.Stdout).Encode(output)
	}
	return nil
}
