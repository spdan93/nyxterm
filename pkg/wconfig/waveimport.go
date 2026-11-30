// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wconfig

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
)

const WaveConfigDirName = ".config/waveterm"

var waveImportFiles = []string{
	"settings.json",
	"connections.json",
	"widgets.json",
	"presets.json",
	"bookmarks.json",
	"backgrounds.json",
	"termthemes.json",
}

// features that only exist in Wave (AI, telemetry, the Wave update feed) would be dead or misleading settings here
var waveDroppedSettingPrefixes = []string{"ai:", "waveai:", "telemetry:", "autoupdate:", "cloud:"}
var waveDroppedPresetPrefixes = []string{"ai@"}
var waveDroppedWidgetViews = map[string]bool{"waveai": true, "tsunami": true, "builder": true}

type WaveImportResult struct {
	SrcDir    string   `json:"srcdir"`
	Imported  []string `json:"imported"`
	Unchanged []string `json:"unchanged,omitempty"`
	Backups   []string `json:"backups,omitempty"`
	Dropped   []string `json:"dropped,omitempty"`
}

func GetWaveTermConfigDir() string {
	return filepath.Join(wavebase.GetHomeDir(), filepath.FromSlash(WaveConfigDirName))
}

func hasAnyPrefix(s string, prefixes []string) bool {
	for _, p := range prefixes {
		if strings.HasPrefix(s, p) {
			return true
		}
	}
	return false
}

func widgetView(widget any) string {
	w, ok := widget.(map[string]any)
	if !ok {
		return ""
	}
	blockDef, ok := w["blockdef"].(map[string]any)
	if !ok {
		return ""
	}
	meta, ok := blockDef["meta"].(map[string]any)
	if !ok {
		return ""
	}
	view, _ := meta["view"].(string)
	return view
}

// FilterWaveConfig removes the keys that refer to Wave-only features; relName is the file path relative to the config dir.
func FilterWaveConfig(relName string, data map[string]any) (map[string]any, []string) {
	var dropped []string
	rtn := make(map[string]any, len(data))
	isPresets := relName == "presets.json" || strings.HasPrefix(relName, "presets/")
	for key, val := range data {
		drop := false
		switch {
		case relName == "settings.json":
			drop = hasAnyPrefix(key, waveDroppedSettingPrefixes)
		case isPresets:
			drop = hasAnyPrefix(key, waveDroppedPresetPrefixes)
		case relName == "widgets.json":
			drop = waveDroppedWidgetViews[widgetView(val)]
		}
		if drop {
			dropped = append(dropped, relName+": "+key)
			continue
		}
		rtn[key] = val
	}
	sort.Strings(dropped)
	return rtn, dropped
}

// MergeWaveConfig returns the imported keys overlaid by the existing NyxTerm keys, so nothing already set in NyxTerm is overwritten.
func MergeWaveConfig(imported map[string]any, existing map[string]any) map[string]any {
	rtn := make(map[string]any, len(imported)+len(existing))
	for k, v := range imported {
		rtn[k] = v
	}
	for k, v := range existing {
		rtn[k] = v
	}
	return rtn
}

func readJsonObjectFile(fileName string) (map[string]any, error) {
	barr, err := os.ReadFile(fileName)
	if err != nil {
		return nil, err
	}
	if len(strings.TrimSpace(string(barr))) == 0 {
		return map[string]any{}, nil
	}
	var rtn map[string]any
	if err := json.Unmarshal(barr, &rtn); err != nil {
		return nil, fmt.Errorf("parsing %s: %w", fileName, err)
	}
	if rtn == nil {
		rtn = map[string]any{}
	}
	return rtn, nil
}

func listWaveImportFiles(srcDir string) []string {
	files := append([]string{}, waveImportFiles...)
	ents, err := os.ReadDir(filepath.Join(srcDir, "presets"))
	if err != nil {
		return files
	}
	for _, ent := range ents {
		if ent.IsDir() || filepath.Ext(ent.Name()) != ".json" {
			continue
		}
		files = append(files, "presets/"+ent.Name())
	}
	return files
}

func importWaveConfigFile(srcDir string, dstDir string, relName string, stamp string, result *WaveImportResult) error {
	srcFile := filepath.Join(srcDir, filepath.FromSlash(relName))
	if _, err := os.Stat(srcFile); err != nil {
		return nil
	}
	srcData, err := readJsonObjectFile(srcFile)
	if err != nil {
		return err
	}
	filtered, dropped := FilterWaveConfig(relName, srcData)
	result.Dropped = append(result.Dropped, dropped...)
	if len(filtered) == 0 {
		return nil
	}
	dstFile := filepath.Join(dstDir, filepath.FromSlash(relName))
	existing := map[string]any{}
	existingBytes, readErr := os.ReadFile(dstFile)
	if readErr == nil {
		existing, err = readJsonObjectFile(dstFile)
		if err != nil {
			return err
		}
	}
	merged := MergeWaveConfig(filtered, existing)
	if readErr == nil && len(merged) == len(existing) {
		result.Unchanged = append(result.Unchanged, relName)
		return nil
	}
	out, err := json.MarshalIndent(merged, "", "    ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(dstFile), 0755); err != nil {
		return err
	}
	if readErr == nil {
		backupFile := dstFile + ".bak-" + stamp
		if err := os.WriteFile(backupFile, existingBytes, 0644); err != nil {
			return err
		}
		result.Backups = append(result.Backups, backupFile)
	}
	if err := os.WriteFile(dstFile, append(out, '\n'), 0644); err != nil {
		return err
	}
	result.Imported = append(result.Imported, relName)
	return nil
}

// ImportWaveConfig copies a Wave Terminal config dir into a NyxTerm config dir. It never overwrites a key
// that already exists in NyxTerm, and backs up every NyxTerm file it changes.
func ImportWaveConfig(srcDir string, dstDir string) (*WaveImportResult, error) {
	info, err := os.Stat(srcDir)
	if err != nil || !info.IsDir() {
		return nil, fmt.Errorf("no Wave Terminal configuration found at %s", srcDir)
	}
	result := &WaveImportResult{SrcDir: srcDir}
	stamp := time.Now().Format("20060102-150405")
	for _, relName := range listWaveImportFiles(srcDir) {
		if err := importWaveConfigFile(srcDir, dstDir, relName, stamp, result); err != nil {
			return result, fmt.Errorf("importing %s: %w", relName, err)
		}
	}
	return result, nil
}
