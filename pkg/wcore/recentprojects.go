// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wstore"
)

const (
	RecentProjectsFile = "recentprojects.json"
	MaxRecentProjects  = 40
	ConnLocal          = "local"
)

type RecentProject struct {
	Dir        string `json:"dir"`
	Connection string `json:"connection"`
	LastUsed   int64  `json:"lastused"`
	UseCount   int    `json:"usecount"`
}

var recentProjectsLock = &sync.Mutex{}
var remoteHomeDirRe = regexp.MustCompile(`^(/root|/home/[^/]+|/Users/[^/]+)$`)

func normalizeRecentConn(conn string) string {
	if isLocalConnName(conn) {
		return ConnLocal
	}
	return conn
}

func recentProjectsPath() string {
	return filepath.Join(wavebase.GetWaveDataDir(), RecentProjectsFile)
}

func readRecentProjectsFile(path string) []RecentProject {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var rtn []RecentProject
	if err := json.Unmarshal(data, &rtn); err != nil {
		log.Printf("error parsing %s: %v\n", path, err)
		return nil
	}
	return rtn
}

func writeRecentProjectsFile(path string, projects []RecentProject) error {
	data, err := json.MarshalIndent(projects, "", "  ")
	if err != nil {
		return err
	}
	tmpPath := path + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0644); err != nil {
		return err
	}
	return os.Rename(tmpPath, path)
}

func findGitRoot(dir string) string {
	cur := filepath.Clean(dir)
	for {
		if _, err := os.Stat(filepath.Join(cur, ".git")); err == nil {
			return cur
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return ""
		}
		cur = parent
	}
}

// ResolveRecentProjectDir decides which folder a cwd counts as. Terminals cd everywhere, so for local
// terminals only git repositories count (the repo root, not the subfolder), while folders opened
// explicitly in the explorer always count. Remote shells can't be checked for git cheaply, so there
// we keep the folder itself and only skip the home and root folders.
func ResolveRecentProjectDir(conn string, dir string, explicit bool) string {
	dir = strings.TrimSpace(dir)
	if dir == "" || dir == "~" || dir == "/" {
		return ""
	}
	if normalizeRecentConn(conn) != ConnLocal {
		trimmed := strings.TrimRight(dir, "/")
		if trimmed == "" || strings.HasPrefix(trimmed, "~") && len(strings.Trim(trimmed, "~/")) == 0 {
			return ""
		}
		if !explicit && remoteHomeDirRe.MatchString(trimmed) {
			return ""
		}
		return trimmed
	}
	dir = wavebase.ExpandHomeDirSafe(dir)
	if !filepath.IsAbs(dir) {
		return ""
	}
	dir = filepath.Clean(dir)
	if root := findGitRoot(dir); root != "" && root != wavebase.GetHomeDir() {
		return root
	}
	if !explicit || dir == wavebase.GetHomeDir() {
		return ""
	}
	return dir
}

func upsertRecentProject(projects []RecentProject, conn string, dir string, now int64) []RecentProject {
	for i := range projects {
		if projects[i].Dir == dir && projects[i].Connection == conn {
			projects[i].LastUsed = now
			projects[i].UseCount++
			return sortAndCapRecentProjects(projects)
		}
	}
	projects = append(projects, RecentProject{Dir: dir, Connection: conn, LastUsed: now, UseCount: 1})
	return sortAndCapRecentProjects(projects)
}

func sortAndCapRecentProjects(projects []RecentProject) []RecentProject {
	sort.SliceStable(projects, func(i, j int) bool {
		return projects[i].LastUsed > projects[j].LastUsed
	})
	if len(projects) > MaxRecentProjects {
		projects = projects[:MaxRecentProjects]
	}
	return projects
}

func recordRecentProjectInFile(conn string, dir string) error {
	recentProjectsLock.Lock()
	defer recentProjectsLock.Unlock()
	path := recentProjectsPath()
	projects := readRecentProjectsFile(path)
	now := time.Now().UnixMilli()
	// repeated cds inside the same repo would otherwise rewrite the file on every prompt
	if len(projects) > 0 && projects[0].Dir == dir && projects[0].Connection == conn && now-projects[0].LastUsed < 60_000 {
		return nil
	}
	projects = upsertRecentProject(projects, conn, dir, now)
	return writeRecentProjectsFile(path, projects)
}

func RecordRecentProject(conn string, dir string, explicit bool) error {
	conn = normalizeRecentConn(conn)
	resolved := ResolveRecentProjectDir(conn, dir, explicit)
	if resolved == "" {
		return nil
	}
	if err := recordRecentProjectInFile(conn, resolved); err != nil {
		return fmt.Errorf("error writing recent projects: %w", err)
	}
	return nil
}

// RecordRecentProjectFromBlockMeta is called after any block meta change; it only acts on
// terminal cwd changes and on explorer root changes.
func RecordRecentProjectFromBlockMeta(ctx context.Context, blockId string, meta waveobj.MetaMapType) error {
	cwd, hasCwd := meta[waveobj.MetaKey_CmdCwd].(string)
	file, hasFile := meta[waveobj.MetaKey_File].(string)
	if !hasCwd && !hasFile {
		return nil
	}
	block, err := wstore.DBGet[*waveobj.Block](ctx, blockId)
	if err != nil || block == nil {
		return err
	}
	conn := block.Meta.GetString(waveobj.MetaKey_Connection, "")
	view := block.Meta.GetString(waveobj.MetaKey_View, "")
	if hasCwd && view == "term" {
		return RecordRecentProject(conn, cwd, false)
	}
	if hasFile && view == "projectexplorer" {
		return RecordRecentProject(conn, file, true)
	}
	return nil
}

func ListRecentProjects() []RecentProject {
	recentProjectsLock.Lock()
	defer recentProjectsLock.Unlock()
	projects := readRecentProjectsFile(recentProjectsPath())
	if projects == nil {
		return []RecentProject{}
	}
	return projects
}

func RemoveRecentProject(conn string, dir string) error {
	return removeRecentProjectFromFile(normalizeRecentConn(conn), dir)
}

func removeRecentProjectFromFile(conn string, dir string) error {
	recentProjectsLock.Lock()
	defer recentProjectsLock.Unlock()
	path := recentProjectsPath()
	projects := readRecentProjectsFile(path)
	kept := make([]RecentProject, 0, len(projects))
	for _, p := range projects {
		if p.Dir == dir && p.Connection == conn {
			continue
		}
		kept = append(kept, p)
	}
	return writeRecentProjectsFile(path, kept)
}
