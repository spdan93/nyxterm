// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"regexp"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The models that the office chooses by itself. The ones that cost several times more, such as Fable and Astra, are only
// for users who pick them. A model is always named, because a program's own default can be one of those: it is Astra in
// Codex 0.180.
const (
	claudeTopModel   = "opus"
	claudeSmallModel = "sonnet"
	codexTopModel    = "gpt-6.2-sol"
	codexSmallModel  = "gpt-6.1-terra"
)

var topChoice = wshrpc.OfficeModelChoice{Model: claudeTopModel, Effort: "medium"}
var smallChoice = wshrpc.OfficeModelChoice{Model: claudeSmallModel, Effort: "medium"}

var effortOrder = []string{"minimal", "low", "medium", "high", "xhigh", "max", "ultra"}

var smallModelRe = regexp.MustCompile(`sonnet|haiku|terra|luna|mini`)
var effortRe = regexp.MustCompile(`^[a-z]{1,20}$`)
var claudeModelRe = regexp.MustCompile(`^(?:claude[\s_-]*)?(fable|opus|sonnet|haiku)(?:[\s_-]*(\d{1,2})(?:[\s._-]+(\d{1,2}))?)?(\[1m\])?$`)
var codexModelRe = regexp.MustCompile(`^gpt[\s_-]*(\d.*)$`)
var modelSpaceRe = regexp.MustCompile(`[\s_]+`)

// resolveModel turns a model name the way people write it ("Opus 5.6") into the id the program accepts
// ("claude-opus-5-6"). Names it doesn't know are passed on as they are.
func resolveModel(engine string, model string) string {
	model = strings.TrimSpace(model)
	lower := strings.ToLower(model)
	if engine == wshrpc.OfficeEngine_Codex {
		if m := codexModelRe.FindStringSubmatch(lower); m != nil {
			return "gpt-" + modelSpaceRe.ReplaceAllString(m[1], "-")
		}
		return model
	}
	m := claudeModelRe.FindStringSubmatch(lower)
	if m == nil {
		return model
	}
	family, major, minor, suffix := m[1], m[2], m[3], m[4]
	if major == "" {
		return family + suffix
	}
	rtn := "claude-" + family + "-" + major
	if minor != "" {
		rtn += "-" + minor
	}
	return rtn + suffix
}

// equivalentModel returns what does the same work in another program. It never goes up to a more expensive kind of model.
func equivalentModel(choice wshrpc.OfficeModelChoice, engine string) wshrpc.OfficeModelChoice {
	isSmall := smallModelRe.MatchString(strings.ToLower(choice.Model))
	rtn := wshrpc.OfficeModelChoice{Effort: choice.Effort}
	switch choice.Effort {
	case "low", "medium", "high":
	case "xhigh", "max", "ultra":
		rtn.Effort = "high"
	default:
		rtn.Effort = "medium"
	}
	switch {
	case engine == wshrpc.OfficeEngine_Claude && isSmall:
		rtn.Model = claudeSmallModel
	case engine == wshrpc.OfficeEngine_Claude:
		rtn.Model = claudeTopModel
	case engine == wshrpc.OfficeEngine_Codex && isSmall:
		rtn.Model = codexSmallModel
	case engine == wshrpc.OfficeEngine_Codex:
		rtn.Model = codexTopModel
	default:
		// the models of OpenCode depend on the accounts that the user connected in it
		return wshrpc.OfficeModelChoice{}
	}
	return rtn
}

func suggestModel(role string, engine string) wshrpc.OfficeModelChoice {
	choice, home := smallChoice, wshrpc.OfficeEngine_Claude
	if item := getProfile(role); item != nil {
		choice, home = item.choice, defaultAgent(item).Engine
	}
	if engine == home {
		return choice
	}
	return equivalentModel(choice, engine)
}

func suggestModels(role string) map[string]*wshrpc.OfficeModelChoice {
	rtn := make(map[string]*wshrpc.OfficeModelChoice)
	for _, engine := range officeEngines {
		choice := suggestModel(role, engine)
		rtn[engine] = &choice
	}
	return rtn
}

// fillModel gives an agent the suggestion for its role where the user didn't choose anything.
func fillModel(agent *wshrpc.OfficeAgent) {
	choice := suggestModel(agent.Role, agent.Engine)
	if agent.Model == "" {
		agent.Model = choice.Model
	}
	if !effortRe.MatchString(agent.Effort) {
		agent.Effort = choice.Effort
	}
}
