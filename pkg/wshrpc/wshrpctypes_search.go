// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshrpc

import "context"

type WshRpcRemoteSearchInterface interface {
	RemoteListFilesCommand(ctx context.Context, data CommandRemoteListFilesData) (*ListFilesRtnData, error)
	RemoteSearchTextCommand(ctx context.Context, data CommandRemoteSearchTextData) (*SearchTextRtnData, error)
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

type CommandRemoteSearchTextData struct {
	Path          string `json:"path"`
	Query         string `json:"query"`
	CaseSensitive bool   `json:"casesensitive,omitempty"`
	Regex         bool   `json:"regex,omitempty"`
	MaxResults    int    `json:"maxresults,omitempty"`
}

type SearchTextMatch struct {
	Path string `json:"path"`
	Line int    `json:"line"`
	// Col and Len are in runes so the frontend can highlight the match inside Text
	Col  int    `json:"col"`
	Len  int    `json:"len"`
	Text string `json:"text"`
}

type SearchTextRtnData struct {
	Root         string            `json:"root"`
	Matches      []SearchTextMatch `json:"matches"`
	FilesScanned int               `json:"filesscanned"`
	Truncated    bool              `json:"truncated,omitempty"`
}
