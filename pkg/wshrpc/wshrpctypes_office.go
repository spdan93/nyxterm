// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// types and methods for the Office: a small team of coding agents driven through a fixed workflow
package wshrpc

import "context"

const (
	OfficeStage_Preparing    = "preparing"
	OfficeStage_Planning     = "planning"
	OfficeStage_PlanApproval = "planapproval"
	OfficeStage_Building     = "building"
	OfficeStage_Testing      = "testing"
	OfficeStage_Reviewing    = "reviewing"
	OfficeStage_Delivery     = "delivery"
	OfficeStage_Blocked      = "blocked"
	OfficeStage_Done         = "done"
	OfficeStage_Cancelled    = "cancelled"
)

const (
	OfficeRole_Planner  = "planner"
	OfficeRole_Builder  = "builder"
	OfficeRole_Reviewer = "reviewer"
)

const (
	OfficeEngine_Claude = "claude"
	OfficeEngine_Codex  = "codex"
)

const (
	OfficeAgentStatus_Offline  = "offline"
	OfficeAgentStatus_Starting = "starting"
	OfficeAgentStatus_Working  = "working"
	OfficeAgentStatus_Idle     = "idle"
	OfficeAgentStatus_NeedsYou = "needsyou"
)

const (
	OfficeAction_Approve  = "approve"
	OfficeAction_Reject   = "reject"
	OfficeAction_Answer   = "answer"
	OfficeAction_Continue = "continue"
	OfficeAction_Resume   = "resume"
	OfficeAction_Cancel   = "cancel"
	OfficeAction_Stop     = "stop"     // closes every agent now and keeps the goal where it is
	OfficeAction_Lobby    = "lobby"    // stops, and puts the goal away so that the office is free
	OfficeAction_SetLimit = "setlimit" // only changes the cost limit
)

const (
	OfficeStopped_User  = "user"
	OfficeStopped_Limit = "limit"
)

type WshRpcOfficeInterface interface {
	OfficeGetRunCommand(ctx context.Context, blockId string) (*OfficeRun, error)
	OfficeProjectInfoCommand(ctx context.Context, data CommandOfficeProjectInfoData) (*OfficeProjectInfo, error)
	OfficeModelsCommand(ctx context.Context, refresh bool) (*OfficeModels, error)
	OfficeStartCommand(ctx context.Context, data CommandOfficeStartData) (*OfficeRun, error)
	OfficeActionCommand(ctx context.Context, data CommandOfficeActionData) (*OfficeRun, error)
	OfficeGoalsCommand(ctx context.Context, blockId string) ([]*OfficeGoal, error)
	OfficeOpenGoalCommand(ctx context.Context, data CommandOfficeOpenGoalData) (*OfficeRun, error)
	OfficeDiffCommand(ctx context.Context, runId string) (string, error)
	OfficeToolCommand(ctx context.Context, data CommandOfficeToolData) (string, error)
	OfficeHookCommand(ctx context.Context, data CommandOfficeHookData) error
}

type CommandOfficeProjectInfoData struct {
	Dir string `json:"dir"`
}

type OfficeProjectInfo struct {
	IsRepo   bool            `json:"isrepo"`
	Root     string          `json:"root,omitempty"`
	Branch   string          `json:"branch,omitempty"`
	Dirty    bool            `json:"dirty,omitempty"`
	TestCmd  string          `json:"testcmd,omitempty"`
	SetupCmd string          `json:"setupcmd,omitempty"`
	Engines  map[string]bool `json:"engines,omitempty"`
	Team     []*OfficeAgent  `json:"team"`
	// the user's last choice
	Autonomous bool    `json:"autonomous,omitempty"`
	CostLimit  float64 `json:"costlimit"`
	Error      string  `json:"error,omitempty"`
}

// OfficeGoal is a goal that was put away and can be opened again.
type OfficeGoal struct {
	RunId       string  `json:"runid"`
	Goal        string  `json:"goal"`
	Dir         string  `json:"dir"`
	Stage       string  `json:"stage"`
	HasQuestion bool    `json:"hasquestion,omitempty"`
	CostUsd     float64 `json:"costusd"`
	UpdatedTs   int64   `json:"updatedts"`
}

type CommandOfficeOpenGoalData struct {
	RunId   string `json:"runid"`
	BlockId string `json:"blockid"`
	TabId   string `json:"tabid"`
}

type OfficeModel struct {
	Id          string `json:"id"`                   // what the program accepts
	ResolvedId  string `json:"resolvedid,omitempty"` // set when id is an alias
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
}

type OfficeEngineModels struct {
	Version      string         `json:"version,omitempty"`
	DefaultModel string         `json:"defaultmodel,omitempty"`
	Models       []*OfficeModel `json:"models,omitempty"`
	Error        string         `json:"error,omitempty"`
}

type OfficeModels struct {
	UpdatedTs int64                          `json:"updatedts,omitempty"`
	Engines   map[string]*OfficeEngineModels `json:"engines"`
}

type CommandOfficeStartData struct {
	BlockId  string         `json:"blockid"`
	TabId    string         `json:"tabid"`
	Dir      string         `json:"dir"`
	Goal     string         `json:"goal"`
	TestCmd  string         `json:"testcmd,omitempty"`
	SetupCmd string         `json:"setupcmd,omitempty"`
	Team     []*OfficeAgent `json:"team"`
	// lets the agents run anything without asking for permission
	Autonomous bool    `json:"autonomous,omitempty"`
	CostLimit  float64 `json:"costlimit,omitempty"` // in US dollars, 0 for none
}

type CommandOfficeActionData struct {
	RunId  string `json:"runid"`
	Action string `json:"action"`
	Text   string `json:"text,omitempty"`
	// a new model for the agent on turn, used when resuming
	Model     *string  `json:"model,omitempty"`
	CostLimit *float64 `json:"costlimit,omitempty"`
}

type CommandOfficeToolData struct {
	BlockId string `json:"blockid"`
	Tool    string `json:"tool"`
	Args    string `json:"args,omitempty"` // JSON object, as the agent sent it
}

type CommandOfficeHookData struct {
	BlockId string `json:"blockid"`
	Event   string `json:"event"`
	Text    string `json:"text,omitempty"`
}

// OfficeStatusLine is what Claude Code tells its status line command, reduced to what the meter needs.
type OfficeStatusLine struct {
	SessionId  string             `json:"sessionid"`
	Transcript string             `json:"transcript"`
	CostUsd    float64            `json:"costusd"`
	Limits     []*OfficePlanLimit `json:"limits,omitempty"`
}

type OfficeUsage struct {
	InputTokens  int64   `json:"inputtokens"` // without the ones read from the cache
	CachedTokens int64   `json:"cachedtokens"`
	OutputTokens int64   `json:"outputtokens"`
	CostUsd      float64 `json:"costusd"`           // what the API would charge, also for accounts with a plan
	NoPrice      bool    `json:"noprice,omitempty"` // some tokens are missing from the cost
}

type OfficePlanLimit struct {
	Engine   string  `json:"engine"`
	Window   string  `json:"window"` // "5h", "7d"
	UsedPct  float64 `json:"usedpct"`
	ResetsTs int64   `json:"resetsts,omitempty"`
}

type OfficeAgent struct {
	Id      string `json:"id"`
	Name    string `json:"name"`
	Role    string `json:"role"`
	Engine  string `json:"engine"`
	Model   string `json:"model,omitempty"`
	Persona string `json:"persona,omitempty"`
	BlockId string `json:"blockid,omitempty"`
	Status  string `json:"status,omitempty"`
	Says    string `json:"says,omitempty"`
	// the program's own id for the conversation, and the file it keeps it in
	SessionId    string       `json:"sessionid,omitempty"`
	Transcript   string       `json:"transcript,omitempty"`
	Usage        *OfficeUsage `json:"usage,omitempty"`
	PastUsage    *OfficeUsage `json:"pastusage,omitempty"` // conversations before the current one
	SessionUsage *OfficeUsage `json:"sessionusage,omitempty"`
	MemoryBytes  int64        `json:"memorybytes,omitempty"`
}

type OfficePlan struct {
	Summary  string   `json:"summary"`
	Tasks    []string `json:"tasks"`
	Criteria []string `json:"criteria"`
}

type OfficeTestResult struct {
	Attempt    int    `json:"attempt"` // 0 is the baseline, before any change
	Passed     bool   `json:"passed"`
	Output     string `json:"output,omitempty"`
	DurationMs int64  `json:"durationms"`
}

type OfficeReview struct {
	Attempt  int      `json:"attempt"`
	Approved bool     `json:"approved"`
	Summary  string   `json:"summary"`
	Issues   []string `json:"issues,omitempty"`
}

type OfficeQuestion struct {
	AgentId string `json:"agentid"`
	Text    string `json:"text"`
}

type OfficeLogEntry struct {
	Ts   int64  `json:"ts"`
	From string `json:"from"` // agent id, "office" or "user"
	Text string `json:"text"`
	Kind string `json:"kind,omitempty"` // "", "good" or "bad"
}

type OfficeRun struct {
	RunId       string              `json:"runid"`
	BlockId     string              `json:"blockid"`
	TabId       string              `json:"tabid"`
	Dir         string              `json:"dir"`
	SubDir      string              `json:"subdir,omitempty"`
	Goal        string              `json:"goal"`
	TestCmd     string              `json:"testcmd,omitempty"`
	SetupCmd    string              `json:"setupcmd,omitempty"`
	Stage       string              `json:"stage"`
	Interrupted string              `json:"interrupted,omitempty"` // why the current stage stopped, empty while it runs
	Blocked     string              `json:"blocked,omitempty"`
	Attempt     int                 `json:"attempt"`
	MaxAttempts int                 `json:"maxattempts"`
	Worktree    string              `json:"worktree,omitempty"`
	Branch      string              `json:"branch,omitempty"`
	BaseBranch  string              `json:"basebranch,omitempty"`
	BaseCommit  string              `json:"basecommit,omitempty"`
	TestedTree  string              `json:"testedtree,omitempty"`
	Team        []*OfficeAgent      `json:"team"`
	Autonomous  bool                `json:"autonomous,omitempty"`
	TurnAgentId string              `json:"turnagentid,omitempty"`
	Feedback    string              `json:"feedback,omitempty"`
	Plan        *OfficePlan         `json:"plan,omitempty"`
	WorkSummary string              `json:"worksummary,omitempty"`
	Tests       []*OfficeTestResult `json:"tests,omitempty"`
	Reviews     []*OfficeReview     `json:"reviews,omitempty"`
	Question    *OfficeQuestion     `json:"question,omitempty"`
	DiffStat    string              `json:"diffstat,omitempty"`
	Commit      string              `json:"commit,omitempty"`
	Log         []*OfficeLogEntry   `json:"log,omitempty"`
	Stopped     string              `json:"stopped,omitempty"` // set when the office was stopped on purpose
	Parked      bool                `json:"parked,omitempty"`  // put away, so its office shows the lobby
	WipCommit   string              `json:"wipcommit,omitempty"`
	CostLimit   float64             `json:"costlimit,omitempty"`
	ActiveMs    int64               `json:"activems,omitempty"`
	Limits      []*OfficePlanLimit  `json:"limits,omitempty"`
	CreatedTs   int64               `json:"createdts"`
	OpenedTs    int64               `json:"openedts"`
	UpdatedTs   int64               `json:"updatedts"`
}
