// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/spdan93/nyxterm/pkg/util/fileutil"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// What helps to find out why a goal went wrong, in a file that stays on this computer until the user sends it. The
// goal, the plan, the code and what the agents wrote are left out: they are the user's business.

type diagnosticAgent struct {
	Role    string              `json:"role"`
	Engine  string              `json:"engine"`
	Model   string              `json:"model"`
	Effort  string              `json:"effort"`
	Status  string              `json:"status"`
	Usage   *wshrpc.OfficeUsage `json:"usage,omitempty"`
	Changed string              `json:"switchedfrom,omitempty"`
}

type diagnosticEntry struct {
	Time string `json:"time"`
	Kind string `json:"kind,omitempty"`
	Text string `json:"text"`
}

type diagnostics struct {
	Created     string                           `json:"created"`
	App         string                           `json:"app"`
	System      string                           `json:"system"`
	Programs    map[string]*wshrpc.OfficeProgram `json:"programs"`
	Format      int                              `json:"format"`
	Stage       string                           `json:"stage"`
	Interrupted string                           `json:"interrupted,omitempty"`
	Blocked     string                           `json:"blocked,omitempty"`
	Attempt     int                              `json:"attempt"`
	Retests     int                              `json:"retests"`
	ActiveMs    int64                            `json:"activems"`
	Autonomous  bool                             `json:"autonomous"`
	AutoPlan    bool                             `json:"autoplan"`
	AutoChange  bool                             `json:"autochange"`
	OldFailures string                           `json:"oldfailures,omitempty"`
	Path        string                           `json:"path,omitempty"`
	Tests       []string                         `json:"tests,omitempty"`
	Turns       []*wshrpc.OfficeTurn             `json:"turns,omitempty"`
	Team        []*diagnosticAgent               `json:"team"`
	Log         []*diagnosticEntry               `json:"log"`
}

// hidePrivate takes out what looks like a password or a key, and the name of the user in paths.
func hidePrivate(text string) string {
	text = secretRe.ReplaceAllString(text, "[hidden]")
	return hideHome(text, wavebase.GetHomeDir())
}

func hideHome(text string, home string) string {
	if len(home) < 3 {
		return text
	}
	return strings.ReplaceAll(text, home, "~")
}

func makeDiagnostics(run *wshrpc.OfficeRun, programs map[string]*wshrpc.OfficeProgram) *diagnostics {
	rtn := &diagnostics{
		Created: time.Now().Format(time.RFC3339), App: wavebase.WaveVersion, System: runtime.GOOS + "/" + runtime.GOARCH, Programs: programs,
		Format: run.Version, Stage: run.Stage, Interrupted: hidePrivate(firstLine(run.Interrupted, 300)), Blocked: hidePrivate(firstLine(run.Blocked, 300)),
		Attempt: run.Attempt, Retests: run.Retests, ActiveMs: run.ActiveMs, Autonomous: run.Autonomous, AutoPlan: run.AutoPlan, AutoChange: run.AutoChange, OldFailures: run.OldFailures, Path: run.Path,
	}
	for _, turn := range run.Turns {
		item := *turn
		item.Problem = hidePrivate(firstLine(item.Problem, 300))
		item.Reason = ""
		rtn.Turns = append(rtn.Turns, &item)
	}
	for _, test := range run.Tests {
		rtn.Tests = append(rtn.Tests, fmt.Sprintf("round %d: passed=%v in %d s", test.Attempt, test.Passed, test.DurationMs/1000))
	}
	for _, agent := range run.Team {
		rtn.Team = append(rtn.Team, &diagnosticAgent{Role: agent.Role, Engine: agent.Engine, Model: agent.Model, Effort: agent.Effort,
			Status: agent.Status, Usage: agent.Usage, Changed: agent.SwitchedFrom})
	}
	for _, entry := range run.Log {
		if entry.From == fromOffice {
			rtn.Log = append(rtn.Log, &diagnosticEntry{Time: time.UnixMilli(entry.Ts).Format(time.RFC3339), Kind: entry.Kind, Text: hidePrivate(firstLine(entry.Text, 300))})
		}
	}
	return rtn
}

// SaveDiagnostics returns the path of the file.
func SaveDiagnostics(ctx context.Context, runId string) (string, error) {
	rs := mgr.getRun(runId)
	if rs == nil {
		return "", fmt.Errorf("run not found")
	}
	data, err := json.MarshalIndent(makeDiagnostics(rs.snapshot(), GetPrograms(ctx)), "", "  ")
	if err != nil {
		return "", err
	}
	dir := filepath.Join(getOfficeDir(), "diagnostics")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	path := filepath.Join(dir, fmt.Sprintf("office-%s.json", time.Now().Format("20060102-150405")))
	if err := fileutil.AtomicWriteFile(path, data, 0600); err != nil {
		return "", err
	}
	return path, nil
}
