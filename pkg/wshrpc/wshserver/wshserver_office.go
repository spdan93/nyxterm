// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshserver

import (
	"context"

	"github.com/spdan93/nyxterm/pkg/office"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func (ws *WshServer) OfficeGetRunCommand(ctx context.Context, blockId string) (*wshrpc.OfficeRun, error) {
	return office.GetRunForBlock(blockId), nil
}

func (ws *WshServer) OfficeProjectInfoCommand(ctx context.Context, data wshrpc.CommandOfficeProjectInfoData) (*wshrpc.OfficeProjectInfo, error) {
	return office.GetProjectInfo(ctx, data.Dir), nil
}

func (ws *WshServer) OfficeSaveMemoryCommand(ctx context.Context, data wshrpc.CommandOfficeSaveMemoryData) (*wshrpc.OfficeMemory, error) {
	return office.SaveMemory(ctx, data)
}

func (ws *WshServer) OfficeOtherProjectsCommand(ctx context.Context, dir string) ([]*wshrpc.OfficeOtherProject, error) {
	return office.ListOtherProjects(ctx, dir)
}

func (ws *WshServer) OfficeBringMemoryCommand(ctx context.Context, data wshrpc.CommandOfficeBringMemoryData) (*wshrpc.OfficeMemory, error) {
	return office.BringMemory(ctx, data)
}

func (ws *WshServer) OfficeModelsCommand(ctx context.Context, refresh bool) (*wshrpc.OfficeModels, error) {
	return office.GetModels(ctx, refresh)
}

func (ws *WshServer) OfficeSaveSetupCommand(ctx context.Context, data wshrpc.CommandOfficeSaveSetupData) (*wshrpc.OfficeSetup, error) {
	return office.SaveSetup(data.Office)
}

func (ws *WshServer) OfficePlanLimitsCommand(ctx context.Context) ([]*wshrpc.OfficePlanLimit, error) {
	return office.ListPlanLimits(), nil
}

func (ws *WshServer) OfficeListRecordsCommand(ctx context.Context, dir string) ([]*wshrpc.OfficeRecord, error) {
	return office.ListRecords(dir)
}

func (ws *WshServer) OfficeDeleteRecordsCommand(ctx context.Context, dir string) error {
	return office.DeleteRecords(dir)
}

func (ws *WshServer) OfficeExportTeamCommand(ctx context.Context, officeId string) (string, error) {
	return office.ExportTeam(officeId)
}

func (ws *WshServer) OfficeReadTeamCommand(ctx context.Context, text string) (*wshrpc.OfficeSharedTeam, error) {
	return office.ReadTeam(text)
}

func (ws *WshServer) OfficeTakeTeamCommand(ctx context.Context, data wshrpc.CommandOfficeTakeTeamData) (*wshrpc.OfficeTakenTeam, error) {
	return office.TakeTeam(data)
}

func (ws *WshServer) OfficeDeleteSetupCommand(ctx context.Context, officeId string) error {
	return office.DeleteSetup(officeId)
}

func (ws *WshServer) OfficeSaveExtraToolCommand(ctx context.Context, data wshrpc.CommandOfficeSaveExtraToolData) ([]*wshrpc.OfficeExtraTool, error) {
	return office.SaveExtraTool(data)
}

func (ws *WshServer) OfficeDeleteExtraToolCommand(ctx context.Context, toolId string) ([]*wshrpc.OfficeExtraTool, error) {
	return office.DeleteExtraTool(toolId), nil
}

func (ws *WshServer) OfficeExtraToolCommand(ctx context.Context, data wshrpc.CommandOfficeExtraToolData) (string, error) {
	return office.CallExtraTool(ctx, data)
}

func (ws *WshServer) OfficeIssuesCommand(ctx context.Context, data wshrpc.CommandOfficeIssuesData) ([]*wshrpc.OfficeIssue, error) {
	return office.ListIssues(ctx, data)
}

func (ws *WshServer) OfficeStartCommand(ctx context.Context, data wshrpc.CommandOfficeStartData) (*wshrpc.OfficeRun, error) {
	return office.Start(ctx, data)
}

func (ws *WshServer) OfficeActionCommand(ctx context.Context, data wshrpc.CommandOfficeActionData) (*wshrpc.OfficeRun, error) {
	return office.Act(data)
}

func (ws *WshServer) OfficeGoalsCommand(ctx context.Context) ([]*wshrpc.OfficeGoal, error) {
	return office.ListGoals(), nil
}

func (ws *WshServer) OfficeOpenGoalCommand(ctx context.Context, data wshrpc.CommandOfficeOpenGoalData) (*wshrpc.OfficeRun, error) {
	return office.OpenGoal(data)
}

func (ws *WshServer) OfficeDiagnosticsCommand(ctx context.Context, runId string) (string, error) {
	return office.SaveDiagnostics(ctx, runId)
}

func (ws *WshServer) OfficeDiffCommand(ctx context.Context, runId string) (string, error) {
	return office.GetDiff(ctx, runId)
}

func (ws *WshServer) OfficeToolCommand(ctx context.Context, data wshrpc.CommandOfficeToolData) (string, error) {
	return office.CallTool(data)
}

func (ws *WshServer) OfficeHookCommand(ctx context.Context, data wshrpc.CommandOfficeHookData) (string, error) {
	return office.HandleHook(data)
}

func (ws *WshServer) OfficeStorageCommand(ctx context.Context) (*wshrpc.OfficeStorage, error) {
	return office.GetStorage(ctx), nil
}

func (ws *WshServer) OfficeCleanCommand(ctx context.Context, data wshrpc.CommandOfficeCleanData) (*wshrpc.OfficeStorage, error) {
	return office.CleanStorage(ctx, data)
}
