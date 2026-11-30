// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// per-file git history and blame for the code editor
package wshrpc

import "context"

type WshRpcRemoteGitHistoryInterface interface {
	RemoteGitFileLogCommand(ctx context.Context, data CommandRemoteGitFileLogData) (*GitFileLogRtnData, error)
	RemoteGitBlameCommand(ctx context.Context, data CommandRemoteGitBlameData) (*GitBlameRtnData, error)
}

type GitCommitInfo struct {
	Hash    string `json:"hash"`
	Author  string `json:"author,omitempty"`
	Ts      int64  `json:"ts,omitempty"`
	Subject string `json:"subject,omitempty"`
	// Path is the file's repo-relative path in this commit (differs from the current one across renames)
	Path string `json:"path,omitempty"`
}

type CommandRemoteGitFileLogData struct {
	// Path is the absolute path of the file
	Path     string `json:"path"`
	MaxCount int    `json:"maxcount,omitempty"`
}

type GitFileLogRtnData struct {
	IsRepo  bool            `json:"isrepo"`
	Root    string          `json:"root,omitempty"`
	RelPath string          `json:"relpath,omitempty"`
	Commits []GitCommitInfo `json:"commits"`
}

type CommandRemoteGitBlameData struct {
	Path string `json:"path"`
}

type GitBlameRtnData struct {
	IsRepo  bool            `json:"isrepo"`
	Root    string          `json:"root,omitempty"`
	Commits []GitCommitInfo `json:"commits"`
	// LineCommits[i] is the index into Commits for line i+1, or -1 for lines that aren't committed yet
	LineCommits []int `json:"linecommits"`
}
