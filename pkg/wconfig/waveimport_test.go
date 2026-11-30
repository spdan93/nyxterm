// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wconfig

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func writeTestJson(t *testing.T, fileName string, data any) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(fileName), 0755); err != nil {
		t.Fatal(err)
	}
	barr, _ := json.Marshal(data)
	if err := os.WriteFile(fileName, barr, 0644); err != nil {
		t.Fatal(err)
	}
}

func readTestJson(t *testing.T, fileName string) map[string]any {
	t.Helper()
	data, err := readJsonObjectFile(fileName)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestFilterWaveConfig(t *testing.T) {
	settings, dropped := FilterWaveConfig("settings.json", map[string]any{
		"term:fontsize":      13,
		"ai:model":           "x",
		"waveai:showcloud":   true,
		"telemetry:enabled":  true,
		"autoupdate:enabled": true,
	})
	if len(settings) != 1 || settings["term:fontsize"] == nil {
		t.Errorf("settings = %v", settings)
	}
	if len(dropped) != 4 {
		t.Errorf("dropped = %v", dropped)
	}
	presets, _ := FilterWaveConfig("presets/ai.json", map[string]any{"ai@claude": map[string]any{}, "bg@blue": map[string]any{}})
	if len(presets) != 1 || presets["bg@blue"] == nil {
		t.Errorf("presets = %v", presets)
	}
	widgets, _ := FilterWaveConfig("widgets.json", map[string]any{
		"defwidget@ai":  map[string]any{"blockdef": map[string]any{"meta": map[string]any{"view": "waveai"}}},
		"defwidget@web": map[string]any{"blockdef": map[string]any{"meta": map[string]any{"view": "web"}}},
	})
	if len(widgets) != 1 || widgets["defwidget@web"] == nil {
		t.Errorf("widgets = %v", widgets)
	}
}

func TestImportWaveConfig(t *testing.T) {
	src := t.TempDir()
	dst := t.TempDir()
	writeTestJson(t, filepath.Join(src, "settings.json"), map[string]any{"term:fontsize": 15, "app:theme": "light", "ai:model": "x"})
	writeTestJson(t, filepath.Join(src, "connections.json"), map[string]any{"me@server": map[string]any{"conn:wshenabled": true}})
	writeTestJson(t, filepath.Join(src, "presets", "bg.json"), map[string]any{"bg@blue": map[string]any{}})
	writeTestJson(t, filepath.Join(dst, "settings.json"), map[string]any{"app:theme": "dark"})

	result, err := ImportWaveConfig(src, dst)
	if err != nil {
		t.Fatal(err)
	}
	settings := readTestJson(t, filepath.Join(dst, "settings.json"))
	if settings["app:theme"] != "dark" {
		t.Errorf("existing NyxTerm value was overwritten: %v", settings["app:theme"])
	}
	if settings["term:fontsize"] != float64(15) || settings["ai:model"] != nil {
		t.Errorf("settings = %v", settings)
	}
	if readTestJson(t, filepath.Join(dst, "connections.json"))["me@server"] == nil {
		t.Errorf("connections not imported")
	}
	if readTestJson(t, filepath.Join(dst, "presets", "bg.json"))["bg@blue"] == nil {
		t.Errorf("presets/bg.json not imported")
	}
	if len(result.Imported) != 3 || len(result.Backups) != 1 {
		t.Errorf("result = %+v", result)
	}

	again, err := ImportWaveConfig(src, dst)
	if err != nil {
		t.Fatal(err)
	}
	if len(again.Imported) != 0 || len(again.Unchanged) != 3 {
		t.Errorf("second import should change nothing: %+v", again)
	}
}

func TestImportWaveConfigMissingSource(t *testing.T) {
	if _, err := ImportWaveConfig(filepath.Join(t.TempDir(), "nope"), t.TempDir()); err == nil {
		t.Errorf("expected an error for a missing Wave config dir")
	}
}
