// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"regexp"
	"strings"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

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
