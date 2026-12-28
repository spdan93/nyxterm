// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Agents can't read the files with passwords, but the program that they build needs them. So the office runs it for
// them, as the user would, and hands over what it prints.

const (
	// shorter than what the agents' programs wait for a tool
	commandWait       = 20 * time.Second
	projectCmdTimeout = time.Hour
	maxCommandLen     = 1000
	maxAllowed        = 50
)

// projectCommand is what an agent has running through the office. Each agent has one at most.
type projectCommand struct {
	text    string
	output  *tailBuffer
	cancel  context.CancelFunc
	done    chan struct{}
	result  *wshrpc.OfficeTestResult // set before done is closed
	secrets []string
}

// The commands that a project itself defines. Nothing in here lets an agent put other commands next to it.
var projectScriptRe = regexp.MustCompile(`^(?:(?:npm|pnpm|yarn|bun) (?:run [\w:.-]+|test|start|build|dev|lint)|make [\w.-]+|(?:cargo|go|dotnet) (?:run|test|build|vet)|` +
	`(?:mvn|\./mvnw|gradle|\./gradlew) [\w:.-]+|php artisan [\w:.-]+|python3? manage\.py [\w.-]+|(?:bin/)?rails [\w:.-]+|mix [\w:.-]+|composer run [\w:.-]+)(?: [\w./:=@,-]+)*$`)

func isOwnCommand(run *wshrpc.OfficeRun, command string) bool {
	return command == run.TestCmd || command == run.SetupCmd || (run.Plan != nil && run.TestCmd != "" && command == run.Plan.SetupCmd) || slices.Contains(run.Commands, command)
}

func (rs *runState) getCommand(agentId string) *projectCommand {
	rs.commandLock.Lock()
	defer rs.commandLock.Unlock()
	return rs.commands[agentId]
}

func (rs *runState) setCommand(agentId string, command *projectCommand) {
	rs.commandLock.Lock()
	defer rs.commandLock.Unlock()
	if old := rs.commands[agentId]; old != nil {
		old.cancel()
	}
	if command == nil {
		delete(rs.commands, agentId)
		return
	}
	rs.commands[agentId] = command
}

func (pc *projectCommand) isDone() bool {
	select {
	case <-pc.done:
		return true
	default:
		return false
	}
}

// report describes the command to the agent.
func (pc *projectCommand) report() string {
	if !pc.isDone() {
		return fmt.Sprintf("`%s` is still running. Call check_command to see more, and stop_command when you don't need it anymore. Output so far:\n\n%s", pc.text, hideValues(pc.output.text(), pc.secrets))
	}
	state := "failed"
	if pc.result.Passed {
		state = "ended without errors"
	}
	return fmt.Sprintf("`%s` %s after %d s. End of its output:\n\n%s", pc.text, state, pc.result.DurationMs/1000, pc.result.Output)
}

func (pc *projectCommand) wait() {
	select {
	case <-pc.done:
	case <-time.After(commandWait):
	}
}

func (rs *runState) startCommand(agentId string, text string) *projectCommand {
	run := rs.snapshot()
	if part := getPart(run, agentId); part != nil && hasOpenCopy(run, agentId) {
		run = partCopy(run, part)
	}
	ctx, cancelFn := context.WithCancel(rs.getStageCtx())
	command := &projectCommand{text: text, output: &tailBuffer{}, cancel: cancelFn, done: make(chan struct{}), secrets: envSecrets(run.Dir)}
	rs.setCommand(agentId, command)
	go func() {
		defer func() {
			panichandler.PanicHandler("office:startCommand", recover())
		}()
		defer cancelFn()
		result := runInProjectTo(ctx, run, text, projectCmdTimeout, command.output)
		command.result = result
		close(command.done)
	}()
	return command
}

// allowCommand says if an agent may run a command now. If not, the reply is for the agent.
func (rs *runState) allowCommand(run *wshrpc.OfficeRun, agentId string, args toolArgs) (reply string, eff effect, err error) {
	turn := getTurn(run, agentId)
	if turn == nil || turn.Waiting || (run.Interrupted != "" && turn.Task != wshrpc.OfficeTask_Chat) {
		return "", nil, fmt.Errorf("it isn't your turn, so nothing was run. Call get_task to see if there is work for you")
	}
	if getQuestion(run, agentId) != nil {
		return "", nil, fmt.Errorf("you are waiting for the user's answer, so nothing was run. End your turn")
	}
	command := strings.TrimSpace(args.Command)
	switch {
	case command == "" || strings.ContainsAny(command, "\r\n"):
		return "", nil, fmt.Errorf("command must be one line")
	case len(command) > maxCommandLen:
		return "", nil, fmt.Errorf("the command is too long")
	}
	if reason := officeguard.CheckPublish(command); reason != "" {
		return "", nil, fmt.Errorf("%s", reason)
	}
	if isOwnCommand(run, command) || (run.Autonomous && projectScriptRe.MatchString(command)) {
		return "", nil, nil
	}
	if run.Autonomous {
		return "", nil, fmt.Errorf("the user isn't here to allow this one. Use a script of the project, such as \"npm run dev\" or \"make test\", without other commands around it")
	}
	if turn.Task != wshrpc.OfficeTask_Stage {
		return "", nil, fmt.Errorf("the user didn't allow this command, and you can only ask for it during your part of the work")
	}
	run.Questions = append(run.Questions, &wshrpc.OfficeQuestion{AgentId: agentId, Command: command, Text: firstLine(args.Reason, 300)})
	getAgent(run, agentId).Status = wshrpc.OfficeAgentStatus_NeedsYou
	addLog(run, fromOffice, "", fmt.Sprintf("%s asks to run a command: %s", getAgent(run, agentId).Name, command))
	return "The user has to allow this command first. End your turn now; the answer arrives here as a new message.", rs.settle(run), nil
}

func (rs *runState) callCommandTool(agentId string, tool string, args toolArgs) (string, error) {
	current := rs.getCommand(agentId)
	switch {
	case tool != Tool_RunCommand && current == nil:
		return "", fmt.Errorf("nothing is running")
	case tool == Tool_CheckCommand:
		current.wait()
		return current.report(), nil
	case tool == Tool_StopCommand:
		current.cancel()
		current.wait()
		text := current.report()
		rs.setCommand(agentId, nil)
		return text, nil
	case current != nil && !current.isDone():
		return "", fmt.Errorf("`%s` is still running. Call check_command to see its output, or stop_command first", current.text)
	}
	var reply string
	err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
		rs.agentSeen(run, agentId)
		rs.agentRecovered(run, agentId)
		var eff effect
		var err error
		reply, eff, err = rs.allowCommand(run, agentId, args)
		return eff, err
	})
	if err != nil || reply != "" {
		return reply, err
	}
	command := rs.startCommand(agentId, strings.TrimSpace(args.Command))
	command.wait()
	return command.report(), nil
}

// answerCommand is the user's click. What was allowed once stays allowed until the goal ends.
func (rs *runState) answerCommand(run *wshrpc.OfficeRun, agentId string, allowed bool) (effect, error) {
	question := getQuestion(run, agentId)
	if question == nil || question.Command == "" {
		return nil, fmt.Errorf("this question was already answered")
	}
	run.Questions = slices.DeleteFunc(run.Questions, func(item *wshrpc.OfficeQuestion) bool { return item == question })
	text := fmt.Sprintf("The user didn't allow `%s`. Go on without it, and say what you couldn't check.", question.Command)
	if allowed {
		run.Commands = append(run.Commands[max(len(run.Commands)-maxAllowed+1, 0):], question.Command)
		text = fmt.Sprintf("The user allowed `%s`. Call run_command with it again.", question.Command)
		addLog(run, fromUser, logGood, fmt.Sprintf("Allowed: %s", question.Command))
	} else {
		addLog(run, fromUser, logBad, fmt.Sprintf("Not allowed: %s", question.Command))
	}
	run.Feedback = strings.TrimSpace(run.Feedback + "\n\n" + text)
	return rs.wakeAgent(run, agentId), nil
}
