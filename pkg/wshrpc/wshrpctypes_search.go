// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshrpc

import "context"

type WshRpcRemoteSearchInterface interface {
	RemoteListFilesCommand(ctx context.Context, data CommandRemoteListFilesData) (*ListFilesRtnData, error)
}

type CommandRemoteListFilesData struct {
	Path  string `json:"path"`
	Limit int    `json:"limit,omitempty"`
}

type ListFilesRtnData struct {
	// Root is the directory the paths in Files are relative to (the git root when inside a repo)
	Root      string   `json:"root"`
	IsRepo    bool     `json:"isrepo,omitempty"`
	Files     []string `json:"files"`
	Truncated bool     `json:"truncated,omitempty"`
}
