// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Only the main agent can ask for a change in the files with passwords, and only the user makes it happen. The values
// that the user types go straight into the file: they aren't in the goal, in the log or in what the agents get.

const (
	maxEnvVars     = 20
	maxEnvAsks     = 5
	maxEnvValueLen = 8000
)

func getEnvAsk(run *wshrpc.OfficeRun, id string) *wshrpc.OfficeEnvAsk {
	for _, ask := range run.EnvAsks {
		if ask.Id == id {
			return ask
		}
	}
	return nil
}

func (rs *runState) askEnv(run *wshrpc.OfficeRun, agentId string, args toolArgs) (string, effect, error) {
	if !isMain(run, agentId) {
		return "", nil, fmt.Errorf("only %s can ask the user for this. Tell them with send_note which names are needed and what for", getMain(run).Name)
	}
	name, err := resolveEnvPath(run.Dir, args.File)
	if err != nil {
		return "", nil, err
	}
	reason := strings.TrimSpace(args.Reason)
	remove := cleanList(args.Remove)
	switch {
	case reason == "":
		return "", nil, fmt.Errorf("reason is required: the user decides by it")
	case len(args.Set)+len(remove) == 0:
		return "", nil, fmt.Errorf("say what to set or to remove")
	case len(args.Set)+len(remove) > maxEnvVars:
		return "", nil, fmt.Errorf("at most %d names at a time", maxEnvVars)
	case len(run.EnvAsks) >= maxEnvAsks:
		return "", nil, fmt.Errorf("the user still has to answer %d of these. Wait for them", len(run.EnvAsks))
	}
	ask := &wshrpc.OfficeEnvAsk{Id: uuid.NewString(), File: name, Reason: reason, Remove: remove}
	var names []string
	current := readEnvFile(filepath.Join(run.Dir, filepath.FromSlash(name)))
	for _, item := range args.Set {
		if item == nil || !envNameRe.MatchString(item.Name) || slices.Contains(names, item.Name) {
			return "", nil, fmt.Errorf("each name needs letters, digits and _, and may be there only once")
		}
		if len(item.Value) > maxEnvValueLen {
			return "", nil, fmt.Errorf("the value of %s is too long", item.Name)
		}
		names = append(names, item.Name)
		ask.Set = append(ask.Set, &wshrpc.OfficeEnvVar{Name: item.Name, Value: strings.TrimSpace(item.Value), About: firstLine(item.About, 200), Exists: slices.ContainsFunc(current, func(old envVar) bool { return old.name == item.Name })})
	}
	for _, item := range remove {
		if !envNameRe.MatchString(item) || slices.Contains(names, item) {
			return "", nil, fmt.Errorf("%s can't be removed like this", item)
		}
	}
	run.EnvAsks = append(run.EnvAsks, ask)
	addLog(run, fromOffice, "", fmt.Sprintf("%s asks to change %s: %s", getAgent(run, agentId).Name, name, strings.Join(append(names, remove...), ", ")))
	return "The user sees your request. Go on with what doesn't depend on it. You'll get a note with the answer, and never the values that the user typed.", nil, nil
}

// answerEnv writes the file when the user allows it. Everyone who is working gets to know, without the values.
func (rs *runState) answerEnv(run *wshrpc.OfficeRun, data wshrpc.CommandOfficeActionData) error {
	ask := getEnvAsk(run, data.AskId)
	if ask == nil {
		return fmt.Errorf("this question was already answered")
	}
	var set []envVar
	names := slices.Clone(ask.Remove)
	for _, item := range ask.Set {
		value, typed := data.Env[item.Name]
		if !typed {
			value = item.Value
		}
		if len(value) > maxEnvValueLen || strings.ContainsRune(value, 0) {
			return fmt.Errorf("the value of %s can't be used", item.Name)
		}
		if strings.TrimSpace(value) == "" && data.Action == wshrpc.OfficeAction_Allow {
			return fmt.Errorf("fill in %s first", item.Name)
		}
		set = append(set, envVar{name: item.Name, value: value})
		names = append(names, item.Name)
	}
	text := fmt.Sprintf("The user didn't allow the change of %s (%s). Go on without it.", ask.File, strings.Join(names, ", "))
	if data.Action == wshrpc.OfficeAction_Allow {
		if err := writeEnvFile(run.Dir, ask.File, set, ask.Remove); err != nil {
			return err
		}
		text = fmt.Sprintf("The user changed %s: %s. Commands of run_command use it from now on.", ask.File, strings.Join(names, ", "))
		addLog(run, fromUser, logGood, fmt.Sprintf("Allowed the change of %s: %s", ask.File, strings.Join(names, ", ")))
	} else {
		addLog(run, fromUser, logBad, fmt.Sprintf("Didn't allow the change of %s: %s", ask.File, strings.Join(names, ", ")))
	}
	run.EnvAsks = slices.DeleteFunc(run.EnvAsks, func(item *wshrpc.OfficeEnvAsk) bool { return item == ask })
	readers := []string{getMain(run).Id}
	for _, turn := range run.Turns {
		if !slices.Contains(readers, turn.AgentId) {
			readers = append(readers, turn.AgentId)
		}
	}
	for _, id := range readers {
		run.Notes = append(run.Notes, &wshrpc.OfficeNote{Ts: time.Now().UnixMilli(), From: fromOffice, To: id, Text: text, Attempt: run.Attempt})
	}
	return nil
}
