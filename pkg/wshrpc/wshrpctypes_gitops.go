// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// git write operations used by the explorer's Changes tab (stage, commit, push, branches)
package wshrpc

import "context"

const (
	GitSyncPush  = "push"
	GitSyncPull  = "pull"
	GitSyncFetch = "fetch"
)

type WshRpcRemoteGitOpsInterface interface {
	RemoteGitStageCommand(ctx context.Context, data CommandRemoteGitStageData) error
	RemoteGitCommitCommand(ctx context.Context, data CommandRemoteGitCommitData) (*GitOpRtnData, error)
	RemoteGitSyncCommand(ctx context.Context, data CommandRemoteGitSyncData) (*GitOpRtnData, error)
	RemoteGitBranchesCommand(ctx context.Context, data CommandRemoteGitBranchesData) (*GitBranchesRtnData, error)
	RemoteGitCheckoutCommand(ctx context.Context, data CommandRemoteGitCheckoutData) (*GitOpRtnData, error)
}

type CommandRemoteGitStageData struct {
	Root string `json:"root"`
	// empty Paths with All set stages (or unstages) everything
	Paths   []string `json:"paths,omitempty"`
	All     bool     `json:"all,omitempty"`
	Unstage bool     `json:"unstage,omitempty"`
}

type CommandRemoteGitCommitData struct {
	Root    string `json:"root"`
	Message string `json:"message"`
	Amend   bool   `json:"amend,omitempty"`
}

type CommandRemoteGitSyncData struct {
	Root string `json:"root"`
	Op   string `json:"op"`
}

type GitOpRtnData struct {
	Output string `json:"output,omitempty"`
}

type CommandRemoteGitBranchesData struct {
	Root string `json:"root"`
}

type GitBranchInfo struct {
	Name     string `json:"name"`
	Remote   bool   `json:"remote,omitempty"`
	Current  bool   `json:"current,omitempty"`
	Upstream string `json:"upstream,omitempty"`
	// unix seconds of the branch tip commit
	CommitTs int64  `json:"committs,omitempty"`
	Subject  string `json:"subject,omitempty"`
}

type GitBranchesRtnData struct {
	Branches []GitBranchInfo `json:"branches"`
}

type CommandRemoteGitCheckoutData struct {
	Root   string `json:"root"`
	Branch string `json:"branch"`
	// Create makes a new local branch from the current HEAD
	Create bool `json:"create,omitempty"`
}
