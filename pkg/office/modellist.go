// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

const (
	modelsFileName   = "models.json"
	modelListTimeout = 25 * time.Second
	maxModelListLine = 10 * 1024 * 1024
)

// modelSource asks a program for its models over the protocol that editors use to embed it. No prompt is sent, so
// it uses no tokens.
type modelSource struct {
	args     []string
	requests []string
	// parse returns nil for lines that aren't the answer
	parse func(line []byte) (*wshrpc.OfficeEngineModels, error)
	// for a program that prints a plain list and ends, in place of requests and parse
	parseAll func(output []byte) *wshrpc.OfficeEngineModels
}

var modelSources = map[string]modelSource{
	wshrpc.OfficeEngine_Claude: {
		args: []string{"claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--strict-mcp-config",
			"--no-session-persistence", "--settings", `{"disableAllHooks":true}`},
		requests: []string{`{"type":"control_request","request_id":"models","request":{"subtype":"initialize"}}`},
		parse:    parseClaudeModels,
	},
	wshrpc.OfficeEngine_Codex: {
		args: []string{"codex", "app-server"},
		requests: []string{
			`{"id":1,"method":"initialize","params":{"clientInfo":{"name":"nyxterm","version":"1"}}}`,
			`{"method":"initialized"}`,
			`{"id":2,"method":"model/list","params":{}}`,
		},
		parse: parseCodexModels,
	},
	wshrpc.OfficeEngine_OpenCode: {args: []string{"opencode", "models", "--verbose"}, parseAll: parseOpencodeModels},
}

var modelsLock sync.Mutex

func parseClaudeModels(line []byte) (*wshrpc.OfficeEngineModels, error) {
	var msg struct {
		Type     string `json:"type"`
		Response struct {
			Error    string `json:"error"`
			Response struct {
				Version string `json:"claude_code_version"`
				Models  []struct {
					Value         string   `json:"value"`
					ResolvedModel string   `json:"resolvedModel"`
					DisplayName   string   `json:"displayName"`
					Description   string   `json:"description"`
					Efforts       []string `json:"supportedEffortLevels"`
				} `json:"models"`
			} `json:"response"`
		} `json:"response"`
	}
	if json.Unmarshal(line, &msg) != nil || msg.Type != "control_response" {
		return nil, nil
	}
	if msg.Response.Error != "" {
		return nil, fmt.Errorf("%s", msg.Response.Error)
	}
	rtn := &wshrpc.OfficeEngineModels{Version: msg.Response.Response.Version}
	for _, model := range msg.Response.Response.Models {
		if model.Value == "default" {
			rtn.DefaultModel = model.ResolvedModel
			continue
		}
		label, description, found := strings.Cut(model.Description, " · ")
		if !found {
			label, description = model.DisplayName, model.Description
		}
		rtn.Models = append(rtn.Models, &wshrpc.OfficeModel{Id: model.Value, ResolvedId: model.ResolvedModel, Label: label, Description: description, Efforts: model.Efforts})
	}
	return rtn, nil
}

func parseCodexModels(line []byte) (*wshrpc.OfficeEngineModels, error) {
	var msg struct {
		Id    int `json:"id"`
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
		Result struct {
			Data []struct {
				Model       string `json:"model"`
				DisplayName string `json:"displayName"`
				Description string `json:"description"`
				Hidden      bool   `json:"hidden"`
				IsDefault   bool   `json:"isDefault"`
				Efforts     []struct {
					Effort string `json:"reasoningEffort"`
				} `json:"supportedReasoningEfforts"`
			} `json:"data"`
		} `json:"result"`
	}
	if json.Unmarshal(line, &msg) != nil || msg.Id == 0 {
		return nil, nil
	}
	if msg.Error != nil {
		return nil, fmt.Errorf("%s", msg.Error.Message)
	}
	if msg.Id != 2 {
		return nil, nil
	}
	rtn := &wshrpc.OfficeEngineModels{}
	for _, model := range msg.Result.Data {
		if model.Hidden {
			continue
		}
		if model.IsDefault {
			rtn.DefaultModel = model.Model
		}
		item := &wshrpc.OfficeModel{Id: model.Model, Label: model.DisplayName, Description: model.Description}
		for _, effort := range model.Efforts {
			item.Efforts = append(item.Efforts, effort.Effort)
		}
		rtn.Models = append(rtn.Models, item)
	}
	return rtn, nil
}

func queryModels(ctx context.Context, source modelSource) (*wshrpc.OfficeEngineModels, error) {
	ctx, cancelFn := context.WithTimeout(ctx, modelListTimeout)
	defer cancelFn()
	cmd, err := makeProgramCmd(ctx, source.args)
	if err != nil {
		return nil, err
	}
	cmd.Dir = getOfficeDir()
	cmd.WaitDelay = time.Second
	setupProcessGroup(cmd)
	if source.parseAll != nil {
		output, err := cmd.Output()
		if err != nil {
			return nil, err
		}
		rtn := source.parseAll(output)
		if len(rtn.Models) == 0 {
			return nil, fmt.Errorf("no account is connected. Run opencode auth login")
		}
		return rtn, nil
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	defer func() {
		cancelFn()
		cmd.Wait()
	}()
	// stdin stays open until the answer arrives, because the programs quit when it closes
	if _, err := fmt.Fprintf(stdin, "%s\n", strings.Join(source.requests, "\n")); err != nil {
		return nil, err
	}
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 64*1024), maxModelListLine)
	for scanner.Scan() {
		rtn, err := source.parse(scanner.Bytes())
		if err != nil {
			return nil, err
		}
		if rtn != nil && len(rtn.Models) == 0 {
			return nil, fmt.Errorf("it returned no models")
		}
		if rtn != nil {
			return rtn, nil
		}
	}
	if ctx.Err() != nil {
		return nil, fmt.Errorf("it didn't answer in time")
	}
	return nil, fmt.Errorf("it closed without answering")
}

func loadModels() *wshrpc.OfficeModels {
	rtn := &wshrpc.OfficeModels{}
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), modelsFileName))
	if err == nil {
		json.Unmarshal(data, rtn)
	}
	if rtn.Engines == nil {
		rtn.Engines = make(map[string]*wshrpc.OfficeEngineModels)
	}
	if !hasEfforts(rtn) {
		// the list was saved before we kept the efforts, so it has to be read again
		rtn.UpdatedTs = 0
	}
	return rtn
}

func hasEfforts(models *wshrpc.OfficeModels) bool {
	for _, engine := range models.Engines {
		for _, model := range engine.Models {
			if len(model.Efforts) > 0 {
				return true
			}
		}
	}
	return false
}

func findModel(models *wshrpc.OfficeModels, engine string, model string) *wshrpc.OfficeModel {
	engineModels := models.Engines[engine]
	if engineModels == nil || model == "" {
		return nil
	}
	for _, item := range engineModels.Models {
		if item.Id == model || item.ResolvedId == model {
			return item
		}
	}
	return nil
}

// pickEffort returns the closest effort that a model supports, looking down first, or an empty string when it has none.
func pickEffort(model *wshrpc.OfficeModel, effort string) string {
	if slices.Contains(model.Efforts, effort) {
		return effort
	}
	wanted := slices.Index(effortOrder, effort)
	if wanted < 0 {
		return ""
	}
	for idx := wanted - 1; idx >= 0; idx-- {
		if slices.Contains(model.Efforts, effortOrder[idx]) {
			return effortOrder[idx]
		}
	}
	for _, higher := range effortOrder[wanted:] {
		if slices.Contains(model.Efforts, higher) {
			return higher
		}
	}
	return ""
}

func agentEffort(agent *wshrpc.OfficeAgent) string {
	model := findModel(loadModels(), agent.Engine, resolveModel(agent.Engine, agent.Model))
	if model != nil {
		return pickEffort(model, agent.Effort)
	}
	if agent.Engine == wshrpc.OfficeEngine_OpenCode {
		// the efforts depend on the company of the model
		return ""
	}
	return agent.Effort
}

// GetModels returns the saved list. With refresh it asks every installed program again; a program that fails keeps
// the models it had, along with the error.
func GetModels(ctx context.Context, refresh bool) (*wshrpc.OfficeModels, error) {
	modelsLock.Lock()
	defer modelsLock.Unlock()
	rtn := loadModels()
	if !refresh {
		return rtn, nil
	}
	if err := os.MkdirAll(getOfficeDir(), 0700); err != nil {
		return nil, err
	}
	installed := findEngines(ctx)
	type answer struct {
		engine string
		models *wshrpc.OfficeEngineModels
		err    error
	}
	answers := make(chan answer, len(modelSources))
	for engine, source := range modelSources {
		go func() {
			if !installed[engine] {
				answers <- answer{engine: engine, err: fmt.Errorf("it isn't installed on this computer")}
				return
			}
			models, err := queryModels(ctx, source)
			answers <- answer{engine: engine, models: models, err: err}
		}()
	}
	for range modelSources {
		ans := <-answers
		if ans.err == nil {
			rtn.Engines[ans.engine] = ans.models
			continue
		}
		log.Printf("[office] error listing models of %s: %v\n", ans.engine, ans.err)
		if rtn.Engines[ans.engine] == nil {
			rtn.Engines[ans.engine] = &wshrpc.OfficeEngineModels{}
		}
		rtn.Engines[ans.engine].Error = ans.err.Error()
	}
	rtn.UpdatedTs = time.Now().UnixMilli()
	saveOfficeFile(modelsFileName, rtn)
	return rtn, nil
}
