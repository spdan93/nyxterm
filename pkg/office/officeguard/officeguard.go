// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// Package officeguard looks at the commands of the agents before they run. It reads the text of a command, so it
// catches what an agent does out of habit and not what somebody hides on purpose: the sandboxes are for that.
package officeguard

import (
	"path"
	"regexp"
	"strings"
)

const (
	EnvReason     = "Files such as .env have the user's passwords, so agents can't open them. The example file, such as .env.example, has the names. To run something that needs them, use run_command of the office: it runs with them and you get the output."
	PublishReason = "The office does the commit, and only the user pushes and publishes. Leave it out and go on."
)

// EnvNames are blocked even where the project doesn't have them yet.
var EnvNames = []string{".env", ".env.local", ".env.development", ".env.dev", ".env.test", ".env.staging", ".env.production", ".env.prod",
	".env.development.local", ".env.test.local", ".env.staging.local", ".env.production.local", ".envrc", ".dev.vars"}

var envFileRe = regexp.MustCompile(`(?i)^(\.env(\.[a-z0-9_.-]+)?|[a-z0-9_-]+\.env|\.envrc|\.dev\.vars)$`)
var exampleRe = regexp.MustCompile(`(?i)(^|[._-])(example|sample|template|dist|defaults?|schema)([._-]|$)`)

// what can stand next to a file name in a command
const nameEnds = " \t\r\n'\"`=/\\()<>|:;&,@*?[]{}"

var pushRe = regexp.MustCompile(`(?i)\bgit(?:\.exe)?\b([^|;&\n]*?)\s(push|send-pack)\b`)
var publishRe = regexp.MustCompile(`(?i)\b(?:npm|pnpm|yarn|bun|cargo)\s+publish\b|\bgh\s+(?:pr\s+(?:create|merge)|release\s+(?:create|delete|upload)|repo\s+(?:create|delete))\b`)

// IsEnvFile says if a file is one with values, and not the example that comes with the project.
func IsEnvFile(name string) bool {
	base := path.Base(strings.ReplaceAll(name, `\`, "/"))
	return envFileRe.MatchString(base) && !exampleRe.MatchString(base)
}

func publishes(command string) bool {
	for _, match := range pushRe.FindAllStringSubmatch(command, -1) {
		words := strings.Fields(match[1])
		if len(words) == 0 || !(words[len(words)-1] == "stash" || strings.HasPrefix(words[0], "log") || strings.HasPrefix(words[0], "grep")) {
			return true
		}
	}
	return publishRe.MatchString(command)
}

// CheckPublish returns why a command may not run, or an empty string.
func CheckPublish(command string) string {
	if publishes(command) {
		return PublishReason
	}
	return ""
}

// what a tool of an MCP server is called when it does what only the user does. Reading and commenting stay possible.
var publishToolRe = regexp.MustCompile(`(?i)(^|_)(push(_files|_branch|_to_remote)?|git_push|create_or_update_file|delete_file|create_commit|merge_(pull_request|merge_request|branch)|` +
	`create_(release|repository|pull_request|merge_request)|(publish|deploy)(_[a-z_]+)?|delete_(repository|branch))$`)
var camelRe = regexp.MustCompile(`([a-z0-9])([A-Z])`)

// CheckTool returns why an agent may not use a tool of an MCP server, or an empty string. The input is its JSON.
func CheckTool(tool string, input string) string {
	parts := strings.Split(tool, "__")
	name := camelRe.ReplaceAllString(strings.ReplaceAll(parts[len(parts)-1], "-", "_"), "${1}_${2}")
	if publishToolRe.MatchString(name) {
		return PublishReason
	}
	for _, word := range strings.FieldsFunc(input, func(r rune) bool { return strings.ContainsRune(nameEnds, r) }) {
		if strings.HasPrefix(word, ".") && IsEnvFile(strings.TrimRight(word, ".")) {
			return EnvReason
		}
	}
	return ""
}

// CheckCommand returns why an agent may not run a command itself, or an empty string.
func CheckCommand(command string) string {
	for _, word := range strings.FieldsFunc(command, func(r rune) bool { return strings.ContainsRune(nameEnds, r) }) {
		// without the dot it is usually code, such as process.env
		if strings.HasPrefix(word, ".") && IsEnvFile(strings.TrimRight(word, ".")) {
			return EnvReason
		}
	}
	return CheckPublish(command)
}
