// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

// git-related types and methods for wsh rpc calls (used by the project explorer)
package wshrpc

import "context"

const (
	GitRevHead  = "HEAD"
	GitRevIndex = "index"
)

type WshRpcRemoteGitInterface interface {
	RemoteGitStatusCommand(ctx context.Context, data CommandRemoteGitStatusData) (*GitStatusRtnData, error)
	RemoteGitShowCommand(ctx context.Context, data CommandRemoteGitShowData) (*GitShowRtnData, error)
	RemoteGitFindReposCommand(ctx context.Context, data CommandRemoteGitFindReposData) (*GitFindReposRtnData, error)
}

type CommandRemoteGitStatusData struct {
	Path string `json:"path"`
}

type GitFileStatus struct {
	Path     string `json:"path"`
	OrigPath string `json:"origpath,omitempty"`
	// porcelain v2 XY codes: X is the index (staged) status, Y the worktree (unstaged) status, "." means unchanged
	Index    string `json:"index"`
	Worktree string `json:"worktree"`
	Conflict bool   `json:"conflict,omitempty"`
	// worktree file modification time (unix ms), 0 when the file is gone; lets the UI spot files an agent is editing right now
	MTime int64 `json:"mtime,omitempty"`
}

type GitStatusRtnData struct {
	IsRepo    bool            `json:"isrepo"`
	Root      string          `json:"root,omitempty"`
	Branch    string          `json:"branch,omitempty"`
	Detached  bool            `json:"detached,omitempty"`
	Upstream  string          `json:"upstream,omitempty"`
	Ahead     int             `json:"ahead,omitempty"`
	Behind    int             `json:"behind,omitempty"`
	Files     []GitFileStatus `json:"files,omitempty"`
	Truncated bool            `json:"truncated,omitempty"`
}

type CommandRemoteGitShowData struct {
	Root string `json:"root"`
	Path string `json:"path"`
	Rev  string `json:"rev"`
}

type GitShowRtnData struct {
	Data64   string `json:"data64,omitempty"`
	NotFound bool   `json:"notfound,omitempty"`
	Binary   bool   `json:"binary,omitempty"`
}

// finds the git repositories below a folder that is not itself inside one (a folder holding several projects)
type CommandRemoteGitFindReposData struct {
	Path     string `json:"path"`
	MaxDepth int    `json:"maxdepth,omitempty"`
}

type GitRepoRef struct {
	// same "~/..." form RemoteGitStatusCommand returns as Root
	Root string `json:"root"`
	// path relative to the searched folder, e.g. "backend" or "apps/site"
	Name string `json:"name"`
}

type GitFindReposRtnData struct {
	Repos     []GitRepoRef `json:"repos,omitempty"`
	Truncated bool         `json:"truncated,omitempty"`
}
