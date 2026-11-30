// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"unicode/utf8"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

const (
	SearchTextDefaultMax   = 500
	SearchTextMaxResults   = 5000
	SearchTextMaxFileBytes = 2 * 1024 * 1024
	SearchTextMaxLineRunes = 300
	SearchTextWorkers      = 8
	SearchTextSniffBytes   = 8000
)

type textMatcher func(line string) (int, int, bool)

func makeTextMatcher(query string, caseSensitive bool, isRegex bool) (textMatcher, error) {
	if query == "" {
		return nil, fmt.Errorf("empty query")
	}
	if !isRegex {
		query = regexp.QuoteMeta(query)
	}
	if !caseSensitive {
		query = "(?i)" + query
	}
	re, err := regexp.Compile(query)
	if err != nil {
		return nil, fmt.Errorf("invalid regex: %w", err)
	}
	return func(line string) (int, int, bool) {
		loc := re.FindStringIndex(line)
		if loc == nil || loc[1] == loc[0] {
			return 0, 0, false
		}
		return loc[0], loc[1], true
	}, nil
}

// makeSearchTextMatch trims very long lines (minified files) around the match so results stay readable.
func makeSearchTextMatch(path string, lineNum int, line string, start int, end int) wshrpc.SearchTextMatch {
	prefix := line[:start]
	matched := line[start:end]
	suffix := line[end:]
	col := utf8.RuneCountInString(prefix)
	matchLen := utf8.RuneCountInString(matched)
	const contextRunes = 60
	if col > contextRunes {
		runes := []rune(prefix)
		prefix = "…" + string(runes[len(runes)-contextRunes:])
		col = contextRunes + 1
	}
	text := prefix + matched + suffix
	if utf8.RuneCountInString(text) > SearchTextMaxLineRunes {
		text = string([]rune(text)[:SearchTextMaxLineRunes]) + "…"
	}
	return wshrpc.SearchTextMatch{Path: path, Line: lineNum, Col: col, Len: matchLen, Text: strings.TrimRight(text, "\r")}
}

func searchFile(absPath string, relPath string, match textMatcher, limit int) []wshrpc.SearchTextMatch {
	info, err := os.Stat(absPath)
	if err != nil || !info.Mode().IsRegular() || info.Size() > SearchTextMaxFileBytes {
		return nil
	}
	data, err := os.ReadFile(absPath)
	if err != nil {
		return nil
	}
	if bytes.IndexByte(data[:min(len(data), SearchTextSniffBytes)], 0) >= 0 {
		return nil
	}
	var rtn []wshrpc.SearchTextMatch
	scanner := bufio.NewScanner(bytes.NewReader(data))
	scanner.Buffer(make([]byte, 64*1024), SearchTextMaxFileBytes)
	lineNum := 0
	for scanner.Scan() {
		lineNum++
		line := scanner.Text()
		start, end, ok := match(line)
		if !ok {
			continue
		}
		rtn = append(rtn, makeSearchTextMatch(relPath, lineNum, line, start, end))
		if len(rtn) >= limit {
			break
		}
	}
	return rtn
}

type searchCollector struct {
	lock      sync.Mutex
	matches   []wshrpc.SearchTextMatch
	limit     int
	truncated bool
}

func (c *searchCollector) add(matches []wshrpc.SearchTextMatch) bool {
	c.lock.Lock()
	defer c.lock.Unlock()
	if len(matches) == 0 {
		return len(c.matches) < c.limit
	}
	room := c.limit - len(c.matches)
	if len(matches) > room {
		matches = matches[:max(room, 0)]
		c.truncated = true
	}
	c.matches = append(c.matches, matches...)
	return len(c.matches) < c.limit
}

func (c *searchCollector) isFull() bool {
	c.lock.Lock()
	defer c.lock.Unlock()
	return len(c.matches) >= c.limit
}

func (impl *ServerImpl) RemoteSearchTextCommand(ctx context.Context, data wshrpc.CommandRemoteSearchTextData) (*wshrpc.SearchTextRtnData, error) {
	match, err := makeTextMatcher(data.Query, data.CaseSensitive, data.Regex)
	if err != nil {
		return nil, err
	}
	limit := data.MaxResults
	if limit <= 0 {
		limit = SearchTextDefaultMax
	}
	limit = min(limit, SearchTextMaxResults)
	absRoot, listing, err := listProjectFilesAbs(ctx, filepath.Clean(wavebase.ExpandHomeDirSafe(data.Path)), ListFilesDefaultLimit)
	if err != nil {
		return nil, err
	}
	collector := &searchCollector{limit: limit}
	jobs := make(chan string)
	var wg sync.WaitGroup
	for i := 0; i < SearchTextWorkers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for relPath := range jobs {
				if ctx.Err() != nil || collector.isFull() {
					continue
				}
				found := searchFile(filepath.Join(absRoot, filepath.FromSlash(relPath)), relPath, match, limit)
				collector.add(found)
			}
		}()
	}
	scanned := 0
	for _, relPath := range listing.Files {
		if ctx.Err() != nil || collector.isFull() {
			break
		}
		jobs <- relPath
		scanned++
	}
	close(jobs)
	wg.Wait()
	sort.SliceStable(collector.matches, func(i, j int) bool {
		if collector.matches[i].Path != collector.matches[j].Path {
			return collector.matches[i].Path < collector.matches[j].Path
		}
		return collector.matches[i].Line < collector.matches[j].Line
	})
	return &wshrpc.SearchTextRtnData{
		Root:         listing.Root,
		Matches:      collector.matches,
		FilesScanned: scanned,
		Truncated:    collector.truncated || collector.isFull() || listing.Truncated || ctx.Err() != nil,
	}, nil
}
