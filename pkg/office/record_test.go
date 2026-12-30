// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func getTestStep(t *testing.T, run *wshrpc.OfficeRun, stage string, round int) *wshrpc.OfficeStep {
	t.Helper()
	for _, step := range run.Steps {
		if step.Stage == stage && step.Round == round {
			return step
		}
	}
	t.Fatalf("no step for %s in round %d", stage, round)
	return nil
}

func TestEveryStageGetsWhatItUsed(t *testing.T) {
	os.Remove(filepath.Join(getOfficeDir(), recordsFileName))
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	rs.run.Dir = t.TempDir()
	builder := getAgentByRole(rs.run, wshrpc.OfficeRole_Builder)
	spend := func(ms int64, tokens int64, cost float64) {
		rs.run.ActiveMs += ms
		if builder.Usage == nil {
			builder.Usage = &wshrpc.OfficeUsage{}
		}
		builder.Usage.OutputTokens += tokens
		builder.Usage.CostUsd += cost
	}
	move := func(fn func(run *wshrpc.OfficeRun)) {
		t.Helper()
		if err := rs.update(-1, func(run *wshrpc.OfficeRun) (effect, error) {
			fn(run)
			return nil, nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	spend(1000, 100, 1)
	move(func(run *wshrpc.OfficeRun) { rs.setStage(run, wshrpc.OfficeStage_Testing) })
	spend(500, 0, 0)
	move(func(run *wshrpc.OfficeRun) {
		rs.enterCorrection(run, wshrpc.OfficeRework_Empty, "Nothing was changed", "")
	})
	spend(3000, 50, 2)
	move(func(run *wshrpc.OfficeRun) {})
	spend(3000, 50, 2)
	move(func(run *wshrpc.OfficeRun) { rs.setStage(run, wshrpc.OfficeStage_Testing) })
	first, second := getTestStep(t, rs.run, wshrpc.OfficeStage_Building, 1), getTestStep(t, rs.run, wshrpc.OfficeStage_Building, 2)
	if first.Ms != 1000 || first.OutputTokens != 100 || second.Ms != 6000 || second.OutputTokens != 100 || second.CostUsd != 4 {
		t.Fatalf("%+v %+v", first, second)
	}
	if step := getTestStep(t, rs.run, wshrpc.OfficeStage_Testing, 1); step.Ms != 500 || step.OutputTokens != 0 {
		t.Fatalf("%+v", step)
	}

	if records, _ := ListRecords(rs.run.Dir); len(records) != 0 {
		t.Fatal("the goal is still open")
	}
	move(func(run *wshrpc.OfficeRun) { rs.setStage(run, wshrpc.OfficeStage_Cancelled) })
	spend(0, 10, 0)
	move(func(run *wshrpc.OfficeRun) {})
	records, err := ListRecords(rs.run.Dir)
	if err != nil || len(records) != 1 {
		t.Fatalf("%v %v", records, err)
	}
	record := records[0]
	if record.Rounds != 2 || record.Delivered || record.OutputTokens != 210 || record.Ms != 7500 || len(record.Agents) != 1 || record.Reworks[0].Text != "Nothing was changed" ||
		record.Reworks[0].Stage != wshrpc.OfficeStage_Testing {
		t.Fatalf("%+v", record)
	}
	if other, _ := ListRecords(t.TempDir()); len(other) != 0 {
		t.Fatal("another project got these numbers")
	}
	if err := DeleteRecords(rs.run.Dir); err != nil {
		t.Fatal(err)
	}
	if records, _ := ListRecords(rs.run.Dir); len(records) != 0 {
		t.Fatal("not deleted")
	}
}

func TestNumbersThatCantBeReadStay(t *testing.T) {
	file := filepath.Join(getOfficeDir(), recordsFileName)
	defer os.Remove(file)
	os.MkdirAll(getOfficeDir(), 0700)
	const text = `{"version":99}`
	if err := os.WriteFile(file, []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
	if DeleteRecords("/project") == nil {
		t.Fatal("no error")
	}
	if data, _ := os.ReadFile(file); string(data) != text {
		t.Fatal(string(data))
	}
}
