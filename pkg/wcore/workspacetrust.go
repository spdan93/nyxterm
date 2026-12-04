// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/wavebase"
)

const TrustedWorkspacesFile = "trustedworkspaces.json"

// TrustedWorkspace remembers that the user allowed a folder's .nyxterm/workspace.json to run its
// commands. The hash covers only the parts that run something (agent, env, terminal commands), so a
// pull that changes those asks again while layout-only edits don't.
type TrustedWorkspace struct {
	Dir        string `json:"dir"`
	Connection string `json:"connection"`
	Hash       string `json:"hash"`
	TrustedTs  int64  `json:"trustedts"`
}

var trustedWorkspacesLock = &sync.Mutex{}

func trustedWorkspacesPath() string {
	return filepath.Join(wavebase.GetWaveDataDir(), TrustedWorkspacesFile)
}

func normalizeTrustDir(conn string, dir string) string {
	dir = strings.TrimSpace(dir)
	if normalizeRecentConn(conn) != ConnLocal {
		if trimmed := strings.TrimRight(dir, "/"); trimmed != "" {
			return trimmed
		}
		return dir
	}
	return filepath.Clean(wavebase.ExpandHomeDirSafe(dir))
}

func readTrustedWorkspaces() ([]TrustedWorkspace, error) {
	data, err := os.ReadFile(trustedWorkspacesPath())
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("error reading %s: %w", TrustedWorkspacesFile, err)
	}
	var rtn []TrustedWorkspace
	if err := json.Unmarshal(data, &rtn); err != nil {
		// keep the unreadable file aside rather than letting the next write drop every other trusted folder
		backupPath := trustedWorkspacesPath() + ".corrupt"
		log.Printf("error parsing %s, moving it to %s: %v\n", TrustedWorkspacesFile, backupPath, err)
		if renameErr := os.Rename(trustedWorkspacesPath(), backupPath); renameErr != nil {
			log.Printf("error moving %s aside: %v\n", TrustedWorkspacesFile, renameErr)
		}
		return nil, nil
	}
	return rtn, nil
}

func writeTrustedWorkspaces(entries []TrustedWorkspace) error {
	data, err := json.MarshalIndent(entries, "", "  ")
	if err != nil {
		return err
	}
	path := trustedWorkspacesPath()
	tmpPath := path + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0600); err != nil {
		return err
	}
	return os.Rename(tmpPath, path)
}

// GetWorkspaceTrust returns the hash the user trusted for this folder, or "" if never trusted.
func GetWorkspaceTrust(conn string, dir string) string {
	trustedWorkspacesLock.Lock()
	defer trustedWorkspacesLock.Unlock()
	conn = normalizeRecentConn(conn)
	dir = normalizeTrustDir(conn, dir)
	entries, err := readTrustedWorkspaces()
	if err != nil {
		log.Printf("%v\n", err)
		return ""
	}
	for _, entry := range entries {
		if entry.Dir == dir && entry.Connection == conn {
			return entry.Hash
		}
	}
	return ""
}

// SetWorkspaceTrust stores the trusted hash for the folder; an empty hash forgets the folder.
func SetWorkspaceTrust(conn string, dir string, hash string) error {
	trustedWorkspacesLock.Lock()
	defer trustedWorkspacesLock.Unlock()
	conn = normalizeRecentConn(conn)
	dir = normalizeTrustDir(conn, dir)
	// a read error must not turn into a rewrite that forgets every other trusted folder
	entries, err := readTrustedWorkspaces()
	if err != nil {
		return err
	}
	kept := make([]TrustedWorkspace, 0, len(entries)+1)
	for _, entry := range entries {
		if entry.Dir == dir && entry.Connection == conn {
			continue
		}
		kept = append(kept, entry)
	}
	if hash != "" {
		kept = append(kept, TrustedWorkspace{Dir: dir, Connection: conn, Hash: hash, TrustedTs: time.Now().UnixMilli()})
	}
	return writeTrustedWorkspaces(kept)
}

// FilterProjectPaths keeps the relative paths whose real location (symlinks resolved) is inside dir, so a
// symlink committed in a repository can't make a template open files elsewhere. Remote folders can't be
// resolved from here and are returned unchanged.
func FilterProjectPaths(conn string, dir string, relPaths []string) []string {
	if normalizeRecentConn(conn) != ConnLocal {
		return relPaths
	}
	root, err := filepath.EvalSymlinks(normalizeTrustDir(conn, dir))
	if err != nil {
		return []string{}
	}
	rtn := make([]string, 0, len(relPaths))
	for _, rel := range relPaths {
		full := filepath.Join(root, filepath.FromSlash(rel))
		real, err := filepath.EvalSymlinks(full)
		if errors.Is(err, fs.ErrNotExist) {
			// a file that doesn't exist yet can't point anywhere; its parent decides
			parent, perr := filepath.EvalSymlinks(filepath.Dir(full))
			if perr != nil {
				continue
			}
			real = filepath.Join(parent, filepath.Base(full))
		} else if err != nil {
			continue
		}
		if real == root || strings.HasPrefix(real, root+string(filepath.Separator)) {
			rtn = append(rtn, rel)
		}
	}
	return rtn
}
