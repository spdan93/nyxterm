// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// What the programs write about themselves in the file of the conversation. The hooks of the office can't tell when the
// user's own hooks end, because all of them run at the same time, and a company can turn the office's hooks off.

const (
	event_Activity = "activity" // the model or a tool answered
	event_Denied   = "denied"   // a hook or a rule didn't let a tool run, or objected to what it did
	event_Held     = "held"     // a hook wants more before the turn ends
	event_Ended    = "ended"    // the turn is over, and every hook with it
	event_Prompt   = "prompt"   // a hook refused the message to the agent

	maxBlockText = 1200
)

type programEvent struct {
	ts    int64 // ms
	kind  string
	text  string
	hook  string
	tool  string
	hooks []*wshrpc.OfficeHook // that ran at the end of the turn
}

// "PreToolUse:Bash hook error: [/path/check.sh]: the reason", where the command is missing when the hook answered in JSON
var hookErrorRe = regexp.MustCompile(`(?s)^(?:PreToolUse|PostToolUse|PermissionRequest):(\S+) hook (?:blocking )?error: (?:\[(.+?)\]: )?(.*)$`)
var heldByRe = regexp.MustCompile(`(?s)^\[(.+?)\]: (.*)$`)
var codexHookRe = regexp.MustCompile(`(?s)(?:Command|Tool call|Tool) blocked by \w+ hook: (.*)$`)

// how Claude Code says that nobody but the user decided
var userDenialRe = regexp.MustCompile(`(?i)the user doesn't want to proceed|user rejected|interrupted by user|denied by the user`)

func isOwnReason(text string) bool {
	return strings.Contains(text, "office") && (strings.Contains(text, "agents can't open them") || strings.Contains(text, "subagents")) ||
		strings.Contains(text, "The office does the commit")
}

func (ur *usageReader) addEvent(event programEvent) {
	event.text = strings.TrimSpace(event.text)
	if len(event.text) > maxBlockText {
		event.text = strings.ToValidUTF8(event.text[:maxBlockText], "") + "…"
	}
	ur.events = append(ur.events, event)
}

func (ur *usageReader) takeEvents() []programEvent {
	rtn := ur.events
	ur.events = nil
	return rtn
}

type claudeEntry struct {
	Type      string    `json:"type"`
	Subtype   string    `json:"subtype"`
	Timestamp time.Time `json:"timestamp"`
	Sidechain bool      `json:"isSidechain"`
	Message   struct {
		Id      string          `json:"id"`
		Usage   *claudeUsage    `json:"usage"`
		Content json.RawMessage `json:"content"`
	} `json:"message"`
	Attachment struct {
		Type          string `json:"type"`
		HookEvent     string `json:"hookEvent"`
		HookName      string `json:"hookName"`
		BlockingError struct {
			BlockingError string `json:"blockingError"`
			Command       string `json:"command"`
		} `json:"blockingError"`
	} `json:"attachment"`
	HookErrors []string `json:"hookErrors"`
	HookInfos  []struct {
		Command    string `json:"command"`
		DurationMs int64  `json:"durationMs"`
	} `json:"hookInfos"`
	PreventedContinuation bool `json:"preventedContinuation"`
	PromptSubmitEnding    struct {
		Ending struct {
			Kind   string `json:"kind"`
			Reason string `json:"reason"`
		} `json:"ending"`
	} `json:"promptSubmitEnding"`
	ToolDenialKind string `json:"toolDenialKind"`
}

func (entry *claudeEntry) readHooks() []*wshrpc.OfficeHook {
	var rtn []*wshrpc.OfficeHook
	for _, info := range entry.HookInfos {
		if !isOfficeHook(info.Command) {
			rtn = append(rtn, &wshrpc.OfficeHook{Command: info.Command, Runs: 1, Ms: info.DurationMs})
		}
	}
	return rtn
}

func isOfficeHook(command string) bool {
	return strings.Contains(command, "office hook ") || strings.Contains(command, "office guard")
}

// readToolErrors returns the text of the results that are errors.
func readToolErrors(content json.RawMessage) []string {
	var items []struct {
		Type    string          `json:"type"`
		IsError bool            `json:"is_error"`
		Content json.RawMessage `json:"content"`
	}
	if json.Unmarshal(content, &items) != nil {
		return nil
	}
	var rtn []string
	for _, item := range items {
		if item.Type != "tool_result" || !item.IsError {
			continue
		}
		var text string
		if json.Unmarshal(item.Content, &text) != nil {
			var parts []struct {
				Text string `json:"text"`
			}
			json.Unmarshal(item.Content, &parts)
			for _, part := range parts {
				text += part.Text
			}
		}
		rtn = append(rtn, text)
	}
	return rtn
}

// makeDenial returns nil for what the office itself or the user didn't allow.
func makeDenial(ts int64, text string) *programEvent {
	event := &programEvent{ts: ts, kind: event_Denied, text: text}
	if match := hookErrorRe.FindStringSubmatch(text); match != nil {
		event.tool, event.hook, event.text = match[1], match[2], match[3]
	}
	if isOfficeHook(event.hook) || isOwnReason(event.text) || userDenialRe.MatchString(event.text) || strings.TrimSpace(event.text) == "" {
		return nil
	}
	return event
}

func (ur *usageReader) readClaudeEvent(entry *claudeEntry) {
	ts := entry.Timestamp.UnixMilli()
	switch {
	case entry.Sidechain:
		return
	case entry.Type == "assistant":
		ur.addEvent(programEvent{ts: ts, kind: event_Activity})
	case entry.Type == "user":
		texts := readToolErrors(entry.Message.Content)
		for _, text := range texts {
			if entry.ToolDenialKind == "" && !hookErrorRe.MatchString(text) {
				continue
			}
			if event := makeDenial(ts, text); event != nil {
				ur.addEvent(*event)
			}
		}
	case entry.Type == "attachment" && entry.Attachment.Type == "hook_blocking_error" && entry.Attachment.HookEvent == "PostToolUse":
		_, tool, _ := strings.Cut(entry.Attachment.HookName, ":")
		text := strings.TrimPrefix(entry.Attachment.BlockingError.BlockingError, "["+entry.Attachment.BlockingError.Command+"]: ")
		ur.addEvent(programEvent{ts: ts, kind: event_Denied, text: text, hook: entry.Attachment.BlockingError.Command, tool: tool})
	case entry.Type == "attachment" && entry.Attachment.Type == "hook_blocking_error" && entry.Attachment.HookEvent == "Stop":
		ur.heldBy = entry.Attachment.BlockingError.Command
	case entry.Type == "system" && entry.Subtype == "stop_hook_summary":
		event := programEvent{ts: ts, kind: event_Ended, hooks: entry.readHooks()}
		if len(entry.HookErrors) > 0 && !entry.PreventedContinuation {
			event.kind, event.text, event.hook = event_Held, strings.Join(entry.HookErrors, "\n"), ur.heldBy
			if match := heldByRe.FindStringSubmatch(event.text); match != nil {
				event.hook, event.text = match[1], match[2]
			}
		}
		ur.heldBy = ""
		ur.addEvent(event)
	case entry.Type == "system" && entry.Subtype == "turn_duration":
		ur.addEvent(programEvent{ts: ts, kind: event_Ended})
	case entry.Type == "system" && entry.PromptSubmitEnding.Ending.Kind == "blocked_by_hook":
		ur.addEvent(programEvent{ts: ts, kind: event_Prompt, text: entry.PromptSubmitEnding.Ending.Reason})
	}
}

type codexEntry struct {
	Type      string    `json:"type"`
	Timestamp time.Time `json:"timestamp"`
	Payload   struct {
		Type   string          `json:"type"`
		Role   string          `json:"role"`
		Name   string          `json:"name"`
		Space  string          `json:"namespace"` // the server of a tool
		Args   string          `json:"arguments"`
		CallId string          `json:"call_id"`
		Output json.RawMessage `json:"output"`
		Item   struct {
			Type      string `json:"type"`
			Fragments []struct {
				Text      string `json:"text"`
				HookRunId string `json:"hookRunId"`
			} `json:"fragments"`
		} `json:"item"`
	} `json:"payload"`
}

func (ur *usageReader) readCodexEvent(line []byte) {
	var entry codexEntry
	if json.Unmarshal(line, &entry) != nil {
		return
	}
	ts := entry.Timestamp.UnixMilli()
	switch {
	case entry.Payload.Type == "function_call":
		name := entry.Payload.Name
		if entry.Payload.Space != "" {
			name = entry.Payload.Space + "__" + name
		}
		ur.lastCall, ur.lastCallId = name+" "+entry.Payload.Args, entry.Payload.CallId
		ur.addEvent(programEvent{ts: ts, kind: event_Activity})
	case entry.Payload.Type == "function_call_output":
		if entry.Payload.CallId == ur.lastCallId {
			ur.lastCallId = ""
		}
		var text string
		json.Unmarshal(entry.Payload.Output, &text)
		if match := codexHookRe.FindStringSubmatch(text); match != nil {
			ur.addEvent(programEvent{ts: ts, kind: event_Denied, text: match[1]})
		}
	case entry.Payload.Type == "item_completed" && entry.Payload.Item.Type == "HookPrompt":
		event := programEvent{ts: ts, kind: event_Held}
		for _, part := range entry.Payload.Item.Fragments {
			event.text += part.Text + "\n"
		}
		ur.addEvent(event)
	case entry.Payload.Type == "task_started":
		ur.gotPrompt = false
	case entry.Payload.Type == "item_completed" && entry.Payload.Item.Type == "UserMessage":
		ur.gotPrompt = true
	case entry.Payload.Type == "task_complete":
		if !ur.gotPrompt && ur.failure == nil {
			// the reason is only in the terminal
			ur.addEvent(programEvent{ts: ts, kind: event_Prompt})
			return
		}
		ur.addEvent(programEvent{ts: ts, kind: event_Ended})
	}
}

// Codex only prints why it refused a message.
var codexPromptBlockRe = regexp.MustCompile(`(?s)Blocked by hook\s*└\s*(.+?)\s*(?:Worked for|$)`)

func findCodexPromptBlock(output string) string {
	text := escapeRe.ReplaceAllString(cursorMoveRe.ReplaceAllString(output, "\n"), " ")
	match := codexPromptBlockRe.FindStringSubmatch(text)
	if match == nil {
		return ""
	}
	return firstLine(match[1], maxBlockText)
}

func claudeHome() string {
	if dir := os.Getenv("CLAUDE_CONFIG_DIR"); dir != "" {
		return dir
	}
	return filepath.Join(wavebase.GetHomeDir(), ".claude")
}

// findClaudeSession returns the file of a conversation whose id the office chose, or an empty string.
func findClaudeSession(sessionId string) string {
	if !sessionIdRe.MatchString(sessionId) {
		return ""
	}
	files, _ := filepath.Glob(filepath.Join(claudeHome(), "projects", "*", sessionId+".jsonl"))
	if len(files) == 0 {
		return ""
	}
	return files[0]
}
