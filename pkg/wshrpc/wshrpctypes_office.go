// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

// types and methods for the Office: a small team of coding agents driven through a fixed workflow
package wshrpc

import "context"

const (
	OfficeStage_Queued       = "queued" // waits for a free place in its project
	OfficeStage_Preparing    = "preparing"
	OfficeStage_Baseline     = "baseline"     // the tests failed before any work, and the user decides what to do
	OfficeStage_Choosing     = "choosing"     // the main agent looks at who the goal needs
	OfficeStage_TeamApproval = "teamapproval" // the user decides about the team that was suggested
	OfficeStage_Planning     = "planning"
	OfficeStage_Advising     = "advising" // a specialist is on turn; the run's moment says what for
	OfficeStage_PlanApproval = "planapproval"
	OfficeStage_Hiring       = "hiring" // the user decides about a developer that wasn't in the plan
	OfficeStage_Building     = "building"
	OfficeStage_Merging      = "merging" // the parts that were made side by side are joined
	OfficeStage_Testing      = "testing"
	OfficeStage_Reviewing    = "reviewing"
	OfficeStage_Reporting    = "reporting" // the main agent writes the report for the user
	OfficeStage_Delivery     = "delivery"
	OfficeStage_Blocked      = "blocked"
	OfficeStage_Done         = "done"
	OfficeStage_Cancelled    = "cancelled"
)

const (
	OfficeRole_Planner   = "planner"   // the main agent, and the only one who speaks with the user
	OfficeRole_Builder   = "builder"   // the tech lead
	OfficeRole_Developer = "developer" // comes when a goal has parts that can go side by side
	OfficeRole_ThirdDev  = "thirddev"  // comes when two developers aren't enough
	OfficeRole_Reviewer  = "reviewer"
	OfficeRole_Manager   = "manager"
	OfficeRole_Architect = "architect"
	OfficeRole_Designer  = "designer"
	OfficeRole_Cto       = "cto"
	OfficeRole_Cpo       = "cpo" // only in goals from before its work went to the main agent
	OfficeRole_Cmo       = "cmo"
	OfficeRole_Coo       = "coo"
	OfficeRole_Custom    = "custom" // made by the user
)

// What an agent does for a goal. Coordinating isn't here, because it belongs to the main agent of the office.
const (
	OfficeDuty_Make  = "make"
	OfficeDuty_Check = "check"
)

const (
	OfficePresence_Always = "always"
	OfficePresence_Needed = "needed" // the main agent decides
	OfficePresence_Never  = "never"
)

const (
	OfficeKind_Software = "software" // has the agents that come with the app
	OfficeKind_Own      = "own"      // only has agents of the user
)

// If the main agent may create others during a goal.
const (
	OfficeNewAgents_Free  = "free"
	OfficeNewAgents_Ask   = "ask"
	OfficeNewAgents_Never = "never"
)

const (
	OfficeToolKind_Command = "command" // an MCP server that runs on this computer
	OfficeToolKind_Http    = "http"
)

// when a specialist is called
const (
	OfficeMoment_BeforePlan = "beforeplan"
	OfficeMoment_Decision   = "decision" // the plan needs a choice that is expensive to undo
	OfficeMoment_AfterPlan  = "afterplan"
	OfficeMoment_Review     = "review"
	OfficeMoment_Delivery   = "delivery"
	OfficeMoment_Ruling     = "ruling" // two agents disagreed twice
	OfficeMoment_Stuck      = "stuck"
	OfficeMoment_Direction  = "direction" // the leader looks at the work before the last correction round
)

const (
	OfficeVerdict_Ok      = "ok"
	OfficeVerdict_Block   = "block"
	OfficeVerdict_Nothing = "nothing" // the goal doesn't touch this specialist's subject

	OfficeFinding_Secret      = "secret"
	OfficeFinding_TestDeleted = "testdeleted"
	OfficeFinding_TestSkipped = "testskipped"
	OfficeFinding_Automation  = "automation"
	OfficeFinding_Dependency  = "dependency"
	OfficeFinding_BigFile     = "bigfile"
	OfficeFinding_Document    = "document" // the project's map says that only the user changes it

	OfficeRework_Tests    = "tests"
	OfficeRework_Checks   = "checks"
	OfficeRework_Review   = "review"
	OfficeRework_Advice   = "advice" // of a specialist
	OfficeRework_Hook     = "hook"   // of the project, on the commit
	OfficeRework_Secret   = "secret"
	OfficeRework_Empty    = "empty" // nothing was changed
	OfficeRework_User     = "user"
	OfficeRework_Plan     = "plan"     // the user wanted another plan, which isn't a round of work
	OfficeRework_Server   = "server"   // the checks of the pull request
	OfficeRework_Conflict = "conflict" // with newer work of the user
)

const (
	OfficeCheck_Met    = "met"
	OfficeCheck_NotMet = "notmet"
	OfficeCheck_Unsure = "unsure" // couldn't be checked, so the user is told
)

// what an agent on turn is there for
const (
	OfficeTask_Stage = ""     // the work of the current stage
	OfficeTask_Lead  = "lead" // the leader was called by something that happened, while the stage goes on
	OfficeTask_Chat  = "chat" // the leader answers the user
)

// what a question to the user is about. The main agent brings every one of them to the user.
const (
	OfficeAsk_Question   = ""           // an agent asks something in words
	OfficeAsk_Block      = "block"      // a hook or a rule of the user's own environment holds the agent back
	OfficeAsk_Permission = "permission" // the agent's program asks if it may use a tool
)

// what held an agent back
const (
	OfficeBlock_Tool       = "tool"       // something it wanted to do
	OfficeBlock_End        = "end"        // a check that runs when it wants to finish
	OfficeBlock_Prompt     = "prompt"     // the message that it got
	OfficeBlock_Commit     = "commit"     // the project's Git hooks
	OfficeBlock_Permission = "permission" // the user said no
)

const (
	OfficePart_Asked    = "asked"
	OfficePart_Accepted = "accepted"
	OfficePart_Declined = "declined"
	OfficePart_Merged   = "merged"
)

const (
	OfficeEngine_Claude   = "claude"
	OfficeEngine_Codex    = "codex"
	OfficeEngine_OpenCode = "opencode"
)

// what happens when a program can't do the work, besides the name of a program to go on with
const (
	OfficeFallback_Auto = ""    // an equivalent model in another program
	OfficeFallback_Ask  = "ask" // stop and ask the user
)

// how much of the team a goal goes through
const (
	OfficePath_Auto  = ""      // the main agent chooses
	OfficePath_Short = "short" // one agent plans, does and reports, and another one reviews
	OfficePath_Full  = "full"
)

// what to do about tests that failed before the work
const (
	OfficeOldFailures_Ask     = ""
	OfficeOldFailures_Fix     = "fix"     // passing tests are part of the goal
	OfficeOldFailures_Compare = "compare" // the reviewer only looks for new failures
)

const (
	OfficeAgentStatus_Offline  = "offline"
	OfficeAgentStatus_Starting = "starting"
	OfficeAgentStatus_Working  = "working"
	OfficeAgentStatus_Idle     = "idle"
	OfficeAgentStatus_NeedsYou = "needsyou"
)

const (
	OfficeAction_Approve   = "approve"
	OfficeAction_Reject    = "reject"
	OfficeAction_Answer    = "answer"
	OfficeAction_Continue  = "continue"
	OfficeAction_Accept    = "accept" // takes the work as it is, although an agent still objects
	OfficeAction_Chat      = "chat"   // a message to the team that decides nothing by itself
	OfficeAction_Resume    = "resume"
	OfficeAction_StartNow  = "startnow" // a goal in the queue, next to the ones that are at work
	OfficeAction_Cancel    = "cancel"
	OfficeAction_Stop      = "stop"  // closes every agent now and keeps the goal where it is
	OfficeAction_Wait      = "wait"  // gives an agent that takes long more time
	OfficeAction_Allow     = "allow" // an agent's request to run a command or to change a file with passwords
	OfficeAction_Deny      = "deny"
	OfficeAction_Retry     = "retry"     // the user took care of what held an agent back
	OfficeAction_Bring     = "bring"     // puts the delivery into the user's folder
	OfficeAction_CatchUp   = "catchup"   // puts the work on top of what the user changed since the start
	OfficeAction_OpenPr    = "openpr"    // pushes the branch and opens a pull request
	OfficeAction_FixChecks = "fixchecks" // the team looks at the checks of the pull request that failed
	OfficeAction_Lobby     = "lobby"     // takes the goal off the screen, and the work goes on
	OfficeAction_Dismiss   = "dismiss"   // sends away an agent that the main one created
	OfficeAction_Keep      = "keep"      // puts such an agent into the office for the next goals
	OfficeAction_Decide    = "decide"    // about something that the main agent proposes for the project's rules or documents
	OfficeAction_Path      = "path"      // takes the other path with the plan as it is
	OfficeAction_SetLimit  = "setlimit"  // only changes the cost limit or how many agents work at once
)

// What the office may do with a document of the project.
const (
	OfficeAccess_Update  = "update"
	OfficeAccess_Propose = "propose" // only the user decides about changes
	OfficeAccess_Leave   = "leave"
)

const (
	OfficeProposal_Rule = "rule"
	OfficeProposal_Doc  = "doc" // a document that is missing, or that the office may not change
)

// What the user decided about a proposal.
const (
	OfficeChoice_Project = "project" // a rule for everyone who works on the project
	OfficeChoice_Mine    = "mine"    // a rule that stays on this computer
	OfficeChoice_Write   = "write"   // the team writes the document
	OfficeChoice_Drop    = "drop"
)

const (
	OfficeRules_New     = "new"     // the user never accepted the rules that the project came with
	OfficeRules_Changed = "changed" // since the user accepted them
)

// Why the user can't choose here if Git keeps the .office folder.
const (
	OfficeKept_Tracked = "tracked" // its files already are in Git
	OfficeKept_Ignored = "ignored" // the project's own .gitignore names it
)

// what Git knows about the folder that the user picked
const (
	OfficeProject_NoGit    = "nogit"
	OfficeProject_NoCommit = "nocommit"
	OfficeProject_Changed  = "changed" // there are changes without a commit
	OfficeProject_Clean    = "clean"
	OfficeProject_Group    = "group" // no repository itself, and with some inside
)

const (
	OfficeStorage_Branch   = "branch"
	OfficeStorage_Copy     = "copy"
	OfficeStorage_Mirror   = "mirror" // of a project on a server
	OfficeStorage_Versions = "versions"
	OfficeStorage_Folder   = "folder" // what the office keeps of a folder with several repositories
)

const (
	OfficeBring_Busy     = "busy"
	OfficeBring_Done     = "done"
	OfficeBring_Conflict = "conflict" // nothing was written
	OfficeBring_Failed   = "failed"
)

const (
	OfficePr_Busy   = "busy"
	OfficePr_Open   = "open"
	OfficePr_Link   = "link" // the branch is on the server, and the user opens the pull request on the site
	OfficePr_Merged = "merged"
	OfficePr_Closed = "closed"
	OfficePr_Failed = "failed"
)

const (
	OfficeChecks_Pending = "pending"
	OfficeChecks_Passed  = "passed"
	OfficeChecks_Failed  = "failed"
)

const (
	OfficeStopped_User  = "user"
	OfficeStopped_Limit = "limit"
	OfficeStopped_Plan  = "plan" // the plan of the account got to the percentage that the user set
)

type WshRpcOfficeInterface interface {
	OfficeGetRunCommand(ctx context.Context, blockId string) (*OfficeRun, error)
	OfficeProjectInfoCommand(ctx context.Context, data CommandOfficeProjectInfoData) (*OfficeProjectInfo, error)
	OfficeSaveMemoryCommand(ctx context.Context, data CommandOfficeSaveMemoryData) (*OfficeMemory, error)
	OfficeOtherProjectsCommand(ctx context.Context, dir string) ([]*OfficeOtherProject, error)
	OfficeBringMemoryCommand(ctx context.Context, data CommandOfficeBringMemoryData) (*OfficeMemory, error)
	OfficeModelsCommand(ctx context.Context, refresh bool) (*OfficeModels, error)
	OfficeSaveSetupCommand(ctx context.Context, data CommandOfficeSaveSetupData) (*OfficeSetup, error)
	OfficePlanLimitsCommand(ctx context.Context) ([]*OfficePlanLimit, error)
	OfficeListRecordsCommand(ctx context.Context, dir string) ([]*OfficeRecord, error)
	OfficeDeleteRecordsCommand(ctx context.Context, dir string) error
	OfficeExportTeamCommand(ctx context.Context, officeId string) (string, error)
	OfficeReadTeamCommand(ctx context.Context, text string) (*OfficeSharedTeam, error)
	OfficeTakeTeamCommand(ctx context.Context, data CommandOfficeTakeTeamData) (*OfficeTakenTeam, error)
	OfficeDeleteSetupCommand(ctx context.Context, officeId string) error
	OfficeSaveExtraToolCommand(ctx context.Context, data CommandOfficeSaveExtraToolData) ([]*OfficeExtraTool, error)
	OfficeDeleteExtraToolCommand(ctx context.Context, toolId string) ([]*OfficeExtraTool, error)
	OfficeExtraToolCommand(ctx context.Context, data CommandOfficeExtraToolData) (string, error)
	OfficeStartCommand(ctx context.Context, data CommandOfficeStartData) (*OfficeRun, error)
	OfficeActionCommand(ctx context.Context, data CommandOfficeActionData) (*OfficeRun, error)
	OfficeGoalsCommand(ctx context.Context) ([]*OfficeGoal, error)
	OfficeIssuesCommand(ctx context.Context, data CommandOfficeIssuesData) ([]*OfficeIssue, error)
	OfficeOpenGoalCommand(ctx context.Context, data CommandOfficeOpenGoalData) (*OfficeRun, error)
	OfficeStorageCommand(ctx context.Context) (*OfficeStorage, error)
	OfficeCleanCommand(ctx context.Context, data CommandOfficeCleanData) (*OfficeStorage, error)
	OfficeDiagnosticsCommand(ctx context.Context, runId string) (string, error)
	OfficeDiffCommand(ctx context.Context, runId string) (string, error)
	OfficeToolCommand(ctx context.Context, data CommandOfficeToolData) (string, error)
	OfficeHookCommand(ctx context.Context, data CommandOfficeHookData) (string, error)
}

type CommandOfficeProjectInfoData struct {
	Dir string `json:"dir"`
}

// OfficeDoc is a document of the project, as its map in .office describes it.
type OfficeDoc struct {
	Path   string `json:"path"` // from the main folder. A folder ends with a slash
	About  string `json:"about,omitempty"`
	For    string `json:"for,omitempty"` // OfficeDuty_*, "coordinate" or "all"
	Access string `json:"access"`
	InMap  bool   `json:"inmap,omitempty"`
	Gone   bool   `json:"gone,omitempty"` // in the map, but not on the disk
}

type OfficeMemoryFile struct {
	Path   string `json:"path"`
	Title  string `json:"title,omitempty"`
	Exists bool   `json:"exists,omitempty"` // in the project that it would be copied to
}

// OfficeMemory is what the .office folder of a project has.
type OfficeMemory struct {
	Rules      string              `json:"rules,omitempty"`
	RulesHash  string              `json:"ruleshash,omitempty"`  // to say which rules the user read
	RulesState string              `json:"rulesstate,omitempty"` // OfficeRules_*, empty when the user knows them
	Local      bool                `json:"local,omitempty"`      // Git doesn't keep the folder
	Kept       string              `json:"kept,omitempty"`       // OfficeKept_*
	Files      []*OfficeMemoryFile `json:"files,omitempty"`      // what teams wrote down, without the deliveries
	Deliveries int                 `json:"deliveries,omitempty"`
	Docs       []*OfficeDoc        `json:"docs,omitempty"`
	Catalog    *OfficeCatalog      `json:"catalog,omitempty"`
	Team       *OfficeSharedTeam   `json:"team,omitempty"` // that the project suggests
}

const (
	OfficeCatalog_Skill  = "skill" // also the commands of Claude Code, which work the same way
	OfficeCatalog_Server = "server"
	OfficeCatalog_Hook   = "hook"

	OfficeScope_Account = "account"
	OfficeScope_Project = "project"
	OfficeScope_Plugin  = "plugin"
	OfficeScope_Company = "company"

	OfficeCatalogState_Ask     = "ask"     // a server of the project that the user didn't allow yet
	OfficeCatalogState_Allowed = "allowed" // the user allowed it here
	OfficeCatalogState_Manual  = "manual"  // a skill that only a person can call
)

// OfficeCatalog is what the user's programs and the project bring along.
type OfficeCatalog struct {
	Items        []*OfficeCatalogItem `json:"items"`
	HooksOff     bool                 `json:"hooksoff,omitempty"`     // the settings of Claude Code don't let hooks run, or only those of the company
	HasOwnConfig bool                 `json:"hasownconfig,omitempty"` // the project has settings for OpenCode
	OwnConfig    bool                 `json:"ownconfig,omitempty"`    // and the user allowed them
}

type OfficeCatalogItem struct {
	Kind    string   `json:"kind"`
	Name    string   `json:"name"`
	About   string   `json:"about,omitempty"`
	Scope   string   `json:"scope"`
	Engines []string `json:"engines"` // the programs that know it
	State   string   `json:"state,omitempty"`
}

type CommandOfficeSaveMemoryData struct {
	Dir   string       `json:"dir"`
	Rules *string      `json:"rules,omitempty"`
	Docs  []*OfficeDoc `json:"docs,omitempty"` // the ones to change in the map
	Local *bool        `json:"local,omitempty"`
	// of a folder with several repositories, the ones that stay out of the goals
	SkipRepos *[]string `json:"skiprepos,omitempty"`
	ShareTeam *string   `json:"shareteam,omitempty"` // the office to suggest to everybody in the project, or empty for none
	TeamSeen  string    `json:"teamseen,omitempty"`  // the hash of a suggested team that the user doesn't want to hear about
	// what the project itself brings, and that runs commands on this computer
	Servers   map[string]bool `json:"servers,omitempty"`
	OwnConfig *bool           `json:"ownconfig,omitempty"`
}

// OfficeOtherProject has files in its .office folder that can be useful somewhere else.
type OfficeOtherProject struct {
	Root   string              `json:"root"`
	Remote string              `json:"remote,omitempty"`
	Rules  string              `json:"rules,omitempty"`
	Files  []*OfficeMemoryFile `json:"files,omitempty"`
}

type CommandOfficeBringMemoryData struct {
	Dir   string   `json:"dir"`
	From  string   `json:"from"`
	Rules bool     `json:"rules,omitempty"`
	Files []string `json:"files,omitempty"`
}

// OfficeProposal is something for the project's rules or documents that only the user can decide.
type OfficeProposal struct {
	Id     string `json:"id"`
	Kind   string `json:"kind"`
	Path   string `json:"path,omitempty"` // of a document
	Text   string `json:"text"`
	Choice string `json:"choice,omitempty"` // OfficeChoice_*
}

// OfficeSetup is a team that the user keeps for one kind of work. A goal carries it without the team, which it has on
// its own.
type OfficeSetup struct {
	Id        string         `json:"id"`
	Name      string         `json:"name"`
	Kind      string         `json:"kind"`
	About     string         `json:"about,omitempty"` // what it is for, which every agent reads
	CoreId    string         `json:"coreid"`          // the main agent
	NewAgents string         `json:"newagents"`
	Team      []*OfficeAgent `json:"team,omitempty"` // everyone, also who never takes part
}

// OfficeSharedTeam is an office that comes from somebody else, before the user takes it.
type OfficeSharedTeam struct {
	Office   *OfficeSetup       `json:"office,omitempty"`
	Tools    []*OfficeExtraTool `json:"tools,omitempty"`
	Hash     string             `json:"hash"`
	State    string             `json:"state,omitempty"`    // OfficeRules_*, empty when the user knows this version
	OfficeId string             `json:"officeid,omitempty"` // that it gets when the user takes it
	Error    string             `json:"error,omitempty"`
}

type CommandOfficeTakeTeamData struct {
	Root  string   `json:"root,omitempty"` // of the project that suggests it
	Text  string   `json:"text,omitempty"` // of a file
	Hash  string   `json:"hash"`
	Tools []string `json:"tools,omitempty"` // the ones that the user wants to add, because they run something
}

type OfficeTakenTeam struct {
	Office *OfficeSetup       `json:"office"`
	Tools  []*OfficeExtraTool `json:"tools,omitempty"`
}

type CommandOfficeSaveSetupData struct {
	Office *OfficeSetup `json:"office"`
}

// OfficeExtraTool is an MCP server that the user gives to some agents. Its passwords stay in the secret store, and only
// their names are here.
type OfficeExtraTool struct {
	Id      string   `json:"id"`
	Name    string   `json:"name"`
	Kind    string   `json:"kind"`
	Command string   `json:"command,omitempty"` // one line, for a server on this computer
	Url     string   `json:"url,omitempty"`
	Secrets []string `json:"secrets,omitempty"` // environment variables of the command, or headers of the address
	Missing []string `json:"missing,omitempty"` // the ones without a value yet
}

type CommandOfficeSaveExtraToolData struct {
	Tool *OfficeExtraTool `json:"tool"`
	// what the user typed. The ones that aren't here keep the value that they have.
	Values map[string]string `json:"values,omitempty"`
}

type CommandOfficeExtraToolData struct {
	BlockId string `json:"blockid"`
	ToolId  string `json:"toolid"`
	Message string `json:"message"` // JSON-RPC, as the agent's program sent it
}

type OfficeProjectInfo struct {
	State    string                    `json:"state,omitempty"` // OfficeProject_*
	Root     string                    `json:"root,omitempty"`
	Remote   string                    `json:"remote,omitempty"` // ssh://connection/path, and then Root is the copy on this computer
	Branch   string                    `json:"branch,omitempty"`
	TestCmd  string                    `json:"testcmd,omitempty"`
	SetupCmd string                    `json:"setupcmd,omitempty"`
	Checks   []string                  `json:"checks,omitempty"`      // the ones that run, besides the tests
	Found    []*OfficeFoundCheck       `json:"foundchecks,omitempty"` // the ones that the project defines
	Rules    string                    `json:"rules,omitempty"`       // of the user for this project, only on this computer
	MyRules  string                    `json:"myrules,omitempty"`     // of the user for every project
	Memory   *OfficeMemory             `json:"memory,omitempty"`
	Engines  map[string]bool           `json:"engines,omitempty"`
	Programs map[string]*OfficeProgram `json:"programs,omitempty"` // the installed ones
	Offices  []*OfficeSetup            `json:"offices"`
	OfficeId string                    `json:"officeid"` // the last one that worked on this project
	Tools    []*OfficeExtraTool        `json:"tools,omitempty"`
	Profiles []*OfficeProfile          `json:"profiles"`
	// what to suggest for the user's own agents, by program
	CustomModels map[string]*OfficeModelChoice `json:"custommodels,omitempty"`
	// the user's last choice. What the agents may do without asking isn't here on purpose: it is chosen again for each goal.
	CostLimit   float64 `json:"costlimit"`
	PlanLimit   float64 `json:"planlimit,omitempty"`
	PlanResume  bool    `json:"planresume,omitempty"`
	MaxActive   int     `json:"maxactive"` // 0 for automatic
	Fallback    string  `json:"fallback,omitempty"`
	OldFailures string  `json:"oldfailures,omitempty"`
	AutoActive  int     `json:"autoactive"` // what automatic means on this computer
	Error       string  `json:"error,omitempty"`
	// what the user should know about the folder. Each list is cut when it is long.
	Repos      []*OfficeRepoInfo `json:"repos,omitempty"`      // of a folder that isn't a repository itself
	Nested     []string          `json:"nested,omitempty"`     // repositories inside this one, which the team doesn't get
	Submodules []string          `json:"submodules,omitempty"` // the team can read them, and their changes aren't delivered
	Ignored    []string          `json:"ignored,omitempty"`    // in .gitignore, so the team doesn't get them
	Guides     []string          `json:"guides,omitempty"`     // ignored too, but the team gets them: instructions and skills for agents
	Skills     int               `json:"skills,omitempty"`     // of the project itself
	LeftOut    []string          `json:"leftout,omitempty"`    // packages and passwords that no .gitignore mentions
	Large      []string          `json:"large,omitempty"`      // too big for Git, so the office keeps their versions
}

// OfficeRepoInfo is a repository inside of the folder that the user picked.
type OfficeRepoInfo struct {
	Path    string `json:"path"`
	Branch  string `json:"branch,omitempty"`
	State   string `json:"state,omitempty"`   // OfficeProject_*
	Skipped bool   `json:"skipped,omitempty"` // the user keeps it out of the goals
	Error   string `json:"error,omitempty"`
}

// OfficeRepo is where a goal is in one of the repositories of its folder.
type OfficeRepo struct {
	Path        string    `json:"path"`
	BaseCommit  string    `json:"basecommit,omitempty"`
	BaseHead    string    `json:"basehead,omitempty"`
	BaseBranch  string    `json:"basebranch,omitempty"`
	MergeParent string    `json:"mergeparent,omitempty"`
	Commit      string    `json:"commit,omitempty"` // the delivery, empty when the goal didn't touch it
	Pr          *OfficePr `json:"pr,omitempty"`
	NewCommits  int       `json:"newcommits,omitempty"`
	Merged      bool      `json:"merged,omitempty"`
}

// OfficeLargeFile is a file whose versions the office keeps outside of Git.
type OfficeLargeFile struct {
	Path string `json:"path"`
	Base string `json:"base,omitempty"` // the content when the goal started, empty for a new file
	Hash string `json:"hash,omitempty"` // the content now, empty for a deleted file
	Size int64  `json:"size"`
	// the content that the user already has in their folder from this goal
	Brought string `json:"brought,omitempty"`
}

// OfficeBring is how the delivery got into the user's folder.
type OfficeBring struct {
	State  string   `json:"state"`
	Files  []string `json:"files,omitempty"` // that both sides changed
	Error  string   `json:"error,omitempty"`
	Commit string   `json:"commit,omitempty"` // the last delivery that is in the folder
}

// OfficeStorageItem is something the office keeps on this computer that the user can delete.
type OfficeStorageItem struct {
	Id      string `json:"id"`
	Kind    string `json:"kind"`
	Name    string `json:"name,omitempty"`
	Detail  string `json:"detail,omitempty"`
	Dir     string `json:"dir,omitempty"`
	Size    int64  `json:"size,omitempty"`
	Ts      int64  `json:"ts,omitempty"`
	HasWork bool   `json:"haswork,omitempty"` // that the user has nowhere else
	InUse   bool   `json:"inuse,omitempty"`
}

type OfficeStorage struct {
	Items []*OfficeStorageItem `json:"items"`
	Error string               `json:"error,omitempty"`
}

type OfficePrCheck struct {
	Name string `json:"name"`
	Url  string `json:"url,omitempty"`
}

type OfficePr struct {
	State     string           `json:"state"`
	Url       string           `json:"url,omitempty"`
	Number    int              `json:"number,omitempty"`
	Remote    string           `json:"remote,omitempty"`
	Base      string           `json:"base,omitempty"`   // the branch it goes to, empty for the main one
	Pushed    string           `json:"pushed,omitempty"` // the commit that is on the server
	Ts        int64            `json:"ts,omitempty"`     // of the last push
	Checks    string           `json:"checks,omitempty"` // OfficeChecks_*, empty when there are none yet
	Failed    []*OfficePrCheck `json:"failed,omitempty"`
	Conflicts bool             `json:"conflicts,omitempty"`
	Error     string           `json:"error,omitempty"`
	AutoFixes int              `json:"autofixes,omitempty"`
}

type OfficeModelChoice struct {
	Model  string `json:"model"`
	Effort string `json:"effort"`
}

// OfficeIssue is an issue on GitHub that a goal comes from.
type OfficeIssue struct {
	Number int      `json:"number"`
	Title  string   `json:"title"`
	Url    string   `json:"url"`
	Body   string   `json:"body,omitempty"` // not kept in the goal, which has it as its text
	Labels []string `json:"labels,omitempty"`
	Repo   string   `json:"repo,omitempty"` // in a folder with several
}

type CommandOfficeIssuesData struct {
	Dir    string `json:"dir"`
	Search string `json:"search,omitempty"`
}

// OfficeGoal is what a list shows about a goal.
type OfficeGoal struct {
	Remote      string  `json:"remote,omitempty"`
	RunId       string  `json:"runid"`
	BlockId     string  `json:"blockid,omitempty"`
	TabId       string  `json:"tabid,omitempty"`
	HasOffice   bool    `json:"hasoffice,omitempty"` // the office where it is still exists
	OfficeName  string  `json:"officename,omitempty"`
	Goal        string  `json:"goal"`
	Dir         string  `json:"dir"`
	Stage       string  `json:"stage"`
	About       string  `json:"about,omitempty"` // what is being done, for goals that say little
	Need        string  `json:"need,omitempty"`  // the kind of thing that waits for the user
	Interrupted string  `json:"interrupted,omitempty"`
	Working     int     `json:"working,omitempty"` // agents at work right now
	After       string  `json:"after,omitempty"`   // the goal that has to be in the user's folder before this one starts
	CostUsd     float64 `json:"costusd"`
	UpdatedTs   int64   `json:"updatedts"`
	Error       string  `json:"error,omitempty"` // why it can't be opened
}

type CommandOfficeOpenGoalData struct {
	RunId   string `json:"runid"`
	BlockId string `json:"blockid"`
	TabId   string `json:"tabid"`
}

type OfficeModel struct {
	Id          string   `json:"id"`                   // what the program accepts
	ResolvedId  string   `json:"resolvedid,omitempty"` // set when id is an alias
	Label       string   `json:"label"`
	Description string   `json:"description,omitempty"`
	Efforts     []string `json:"efforts,omitempty"`
}

type OfficeEngineModels struct {
	Version      string         `json:"version,omitempty"`
	DefaultModel string         `json:"defaultmodel,omitempty"`
	Models       []*OfficeModel `json:"models,omitempty"`
	Error        string         `json:"error,omitempty"`
}

// OfficeProgram is one of the command line programs that the agents run in.
type OfficeProgram struct {
	Version string `json:"version,omitempty"`
	Tested  string `json:"tested"`          // the last version that the office was tested with
	Newer   bool   `json:"newer,omitempty"` // than the tested one
}

type OfficeModels struct {
	UpdatedTs int64                          `json:"updatedts,omitempty"`
	Engines   map[string]*OfficeEngineModels `json:"engines"`
}

type CommandOfficeStartData struct {
	BlockId  string   `json:"blockid"`
	TabId    string   `json:"tabid"`
	Dir      string   `json:"dir"`
	Goal     string   `json:"goal"`
	TestCmd  string   `json:"testcmd,omitempty"`
	Checks   []string `json:"checks,omitempty"`
	SetupCmd string   `json:"setupcmd,omitempty"`
	Rules    *string  `json:"rules,omitempty"`   // of the user for this project, when they changed them
	MyRules  *string  `json:"myrules,omitempty"` // of the user for every project, when they changed them
	// the ruleshash of the project's rules that the user accepted
	Accepted string       `json:"accepted,omitempty"`
	Office   *OfficeSetup `json:"office"`
	Issue    *OfficeIssue `json:"issue,omitempty"`
	// waits until nobody else works on the project
	Queue bool `json:"queue,omitempty"`
	// with queue: also waits until the goal before it is in the user's folder, to start from there
	AfterLast bool `json:"afterlast,omitempty"`
	// lets the agents run commands without asking for permission
	Autonomous bool `json:"autonomous,omitempty"`
	// starts without the user's ok on the team and the plan
	AutoPlan bool `json:"autoplan,omitempty"`
	// lets the agents change the approved plan without the user's ok
	AutoChange bool    `json:"autochange,omitempty"`
	CostLimit  float64 `json:"costlimit,omitempty"` // in US dollars, 0 for none
	PlanLimit  float64 `json:"planlimit,omitempty"`
	PlanResume bool    `json:"planresume,omitempty"`
	MaxActive  int     `json:"maxactive,omitempty"` // agents working at once, 0 for automatic
	Fallback   string  `json:"fallback,omitempty"`  // a program or OfficeFallback_*
	// OfficeOldFailures_*
	OldFailures string `json:"oldfailures,omitempty"`
	Path        string `json:"path,omitempty"` // OfficePath_*
}

type CommandOfficeActionData struct {
	RunId    string `json:"runid"`
	Action   string `json:"action"`
	Text     string `json:"text,omitempty"`
	Remember bool   `json:"remember,omitempty"` // keep the text as a rule of the project
	AgentId  string `json:"agentid,omitempty"`  // whose question is being answered
	// who joins, out of the team that was suggested
	Agents []string `json:"agents,omitempty"`
	AskId  string   `json:"askid,omitempty"` // of the OfficeEnvAsk or the OfficeProposal being answered
	// the repository that a pull request is about, in a folder with several
	Repo string `json:"repo,omitempty"`
	// of the OfficeQuestion being answered, because one agent can have several
	QuestionId string `json:"questionid,omitempty"`
	// the values that the user typed for it. They go into the file and are kept nowhere else.
	Env map[string]string `json:"env,omitempty"`
	// a new model for the agent that stopped, used when resuming
	Model *string `json:"model,omitempty"`
	// another program for everyone who uses the one that stopped, used when resuming
	Engine     string   `json:"engine,omitempty"`
	CostLimit  *float64 `json:"costlimit,omitempty"`
	MaxActive  *int     `json:"maxactive,omitempty"`
	PlanLimit  *float64 `json:"planlimit,omitempty"`
	PlanResume *bool    `json:"planresume,omitempty"`
	// the plan's commands as the user approved them
	TestCmd  *string `json:"testcmd,omitempty"`
	SetupCmd *string `json:"setupcmd,omitempty"`
}

type CommandOfficeCleanData struct {
	Ids      []string `json:"ids"`
	WithWork []string `json:"withwork,omitempty"` // the ones that the user deletes although the work is nowhere else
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

// OfficeStep is what a goal took in one stage of one round.
type OfficeStep struct {
	OfficeUsage
	Stage string `json:"stage"`
	Round int    `json:"round"` // starting at 1
	Ms    int64  `json:"ms"`
}

// OfficeCounted is what already is in the steps.
type OfficeCounted struct {
	OfficeUsage
	Ms int64 `json:"ms"`
}

type OfficeRework struct {
	Kind  string `json:"kind"`  // OfficeRework_*
	Stage string `json:"stage"` // where it was found
	Text  string `json:"text,omitempty"`
}

type OfficeRecordAgent struct {
	OfficeUsage
	Name   string `json:"name"`
	Engine string `json:"engine"`
	Model  string `json:"model,omitempty"`
}

// OfficeRecord is what a goal took. It stays when the goal is deleted.
type OfficeRecord struct {
	OfficeUsage
	RunId       string               `json:"runid"`
	Dir         string               `json:"dir"`
	Remote      string               `json:"remote,omitempty"`
	Goal        string               `json:"goal"`
	OfficeName  string               `json:"officename"`
	Path        string               `json:"path,omitempty"`
	Delivered   bool                 `json:"delivered,omitempty"` // or else cancelled
	CreatedTs   int64                `json:"createdts"`
	EndedTs     int64                `json:"endedts"`
	Ms          int64                `json:"ms"` // of work, without waiting for the user
	Rounds      int                  `json:"rounds"`
	Steps       []*OfficeStep        `json:"steps,omitempty"`
	Reworks     []*OfficeRework      `json:"reworks,omitempty"`
	Blocks      int                  `json:"blocks,omitempty"` // by hooks and rules of the user
	Agents      []*OfficeRecordAgent `json:"agents,omitempty"`
	Criteria    int                  `json:"criteria,omitempty"`
	CriteriaMet int                  `json:"criteriamet,omitempty"`
}

type OfficePlanLimit struct {
	Engine   string  `json:"engine"`
	Window   string  `json:"window"` // "5h", "7d"
	UsedPct  float64 `json:"usedpct"`
	ResetsTs int64   `json:"resetsts,omitempty"`
}

// OfficeProfile is a role that comes with the office. Only the name and the personality can be changed.
type OfficeProfile struct {
	Role    string `json:"role"`
	Title   string `json:"title"`
	Name    string `json:"name"`
	Core    bool   `json:"core,omitempty"`   // always in the team
	OnCall  bool   `json:"oncall,omitempty"` // only comes when the plan gives them a part
	Motto   string `json:"motto"`
	When    string `json:"when"`
	Does    string `json:"does"`
	Gives   string `json:"gives"`
	Never   string `json:"never"`
	Persona string `json:"persona"`
	Turns   int    `json:"turns"` // in a goal without corrections, at most
	// what this role starts with. The user can choose something else.
	Engine string                        `json:"engine"`
	Models map[string]*OfficeModelChoice `json:"models,omitempty"` // by program
}

type OfficeAgent struct {
	Id      string   `json:"id"`
	Name    string   `json:"name"`
	Role    string   `json:"role"`
	Title   string   `json:"title,omitempty"`
	Look    string   `json:"look,omitempty"`    // the character of an agent made by the user
	Moments []string `json:"moments,omitempty"` // when an agent made by the user is called
	Duties  []string `json:"duties,omitempty"`  // OfficeDuty_*, of an agent made by the user or of the main one
	// OfficePresence_*, in the office. In a goal it only says how the agent got there.
	Presence string   `json:"presence,omitempty"`
	Tools    []string `json:"tools,omitempty"` // ids of the extra tools that it can use
	// brought by the main agent for this goal only
	Temporary bool   `json:"temporary,omitempty"`
	Why       string `json:"why,omitempty"`
	Asked     bool   `json:"asked,omitempty"` // waits for the user, who wants to be asked first
	Dismissed bool   `json:"dismissed,omitempty"`
	Engine    string `json:"engine"`
	Model     string `json:"model,omitempty"`
	Effort    string `json:"effort,omitempty"`
	Persona   string `json:"persona,omitempty"`
	// What the user has in their programs works for every agent. These are the exceptions that the user made.
	NoSkills  bool     `json:"noskills,omitempty"`
	NoServers []string `json:"noservers,omitempty"` // names of MCP servers
	Skills    []string `json:"skills,omitempty"`    // the ones to think of first
	BlockId   string   `json:"blockid,omitempty"`
	Status    string   `json:"status,omitempty"`
	Says      string   `json:"says,omitempty"`
	Helpers   int      `json:"helpers,omitempty"` // subagents at work right now
	// the program it had when the goal started, when it now uses another one
	SwitchedFrom string `json:"switchedfrom,omitempty"`
	// the office already moved it to another program by itself, so the next failure is for the user
	FellBack bool `json:"fellback,omitempty"`
	// the program's own id for the conversation, and the file it keeps it in
	SessionId    string       `json:"sessionid,omitempty"`
	Transcript   string       `json:"transcript,omitempty"`
	Usage        *OfficeUsage `json:"usage,omitempty"`
	PastUsage    *OfficeUsage `json:"pastusage,omitempty"` // conversations before the current one
	SessionUsage *OfficeUsage `json:"sessionusage,omitempty"`
	MemoryBytes  int64        `json:"memorybytes,omitempty"`
}

const (
	OfficeCheckKind_Types = "types"
	OfficeCheckKind_Lint  = "lint"
	OfficeCheckKind_Build = "build"
)

// OfficeFoundCheck is a command that the project itself defines, besides the tests.
type OfficeFoundCheck struct {
	Kind    string `json:"kind"`
	Command string `json:"command"`
	On      bool   `json:"on,omitempty"` // it runs unless the user takes it out
}

// OfficeProof is a command that shows if a criterion of the plan is met.
type OfficeProof struct {
	Criterion int    `json:"criterion"` // number in the plan, starting at 1
	Command   string `json:"command"`
}

type OfficePlan struct {
	Summary  string         `json:"summary"`
	Tasks    []string       `json:"tasks"`
	Criteria []string       `json:"criteria"`
	Skip     []string       `json:"skip,omitempty"`     // ids of the teammates with nothing to do in this goal
	Decision string         `json:"decision,omitempty"` // a question for the CTO
	Proofs   []*OfficeProof `json:"proofs,omitempty"`
	// for a project that has no commands yet. They only count once the user approves the plan.
	TestCmd     string `json:"testcmd,omitempty"`
	SetupCmd    string `json:"setupcmd,omitempty"`
	Coordinator string `json:"coordinator,omitempty"` // who joins to follow the work, when many parts go at the same time
}

// OfficeTurn is an agent with something to do now. Several can be on turn at the same time.
type OfficeTurn struct {
	AgentId string `json:"agentid"`
	Task    string `json:"task,omitempty"`
	Waiting bool   `json:"waiting,omitempty"` // for a free place, because too many are working
	Problem string `json:"problem,omitempty"` // why this agent stopped, empty while it works
	Reason  string `json:"reason,omitempty"`  // what the leader was called for
	SinceMs int64  `json:"sincems,omitempty"` // activems when it started, or when its work last moved
	Waits   int    `json:"waits,omitempty"`   // how often the user gave it more time
	// reported, and waiting for the program to end its turn, because the user's own checks run at that moment
	Handed *OfficeHanded `json:"handed,omitempty"`
}

// OfficeHanded is work that an agent reported.
type OfficeHanded struct {
	Summary string   `json:"summary"`
	Keep    []string `json:"keep,omitempty"`
	Ignored []string `json:"ignored,omitempty"` // the ones to keep that Git ignores
}

// OfficeBlock is something from the user's own environment that didn't let an agent go on: a hook, a rule or Git.
type OfficeBlock struct {
	Id      string `json:"id"`
	AgentId string `json:"agentid,omitempty"`
	Kind    string `json:"kind"`           // OfficeBlock_*
	Hook    string `json:"hook,omitempty"` // the command of the hook, when it is known
	Tool    string `json:"tool,omitempty"`
	Text    string `json:"text"` // the reason, as it came
	Count   int    `json:"count"`
	Ts      int64  `json:"ts"`
	LastTs  int64  `json:"lastts"`
	Stage   string `json:"stage"`
	Attempt int    `json:"attempt"`
	Asked   bool   `json:"asked,omitempty"` // the user had to decide
}

// OfficeHook adds up what a hook of the user took, to show the slow ones.
type OfficeHook struct {
	Command string `json:"command"`
	Runs    int    `json:"runs"`
	Ms      int64  `json:"ms"`
	Blocks  int    `json:"blocks,omitempty"`
}

// OfficeSuggestion is the team that the main agent thinks the goal needs, besides the ones who are always there.
type OfficeSuggestion struct {
	Agents []string `json:"agents"`
	Reason string   `json:"reason"`
}

// OfficePart is some of the plan's tasks in the hands of someone who works at the same time as the tech lead, on
// another copy of the project.
type OfficePart struct {
	AgentId   string   `json:"agentid"`
	AskedBy   string   `json:"askedby"`
	Reason    string   `json:"reason,omitempty"`
	Tasks     []int    `json:"tasks"` // numbers of the plan's tasks, starting at 1
	State     string   `json:"state"`
	Worktree  string   `json:"worktree,omitempty"`
	Branch    string   `json:"branch,omitempty"`
	Summary   string   `json:"summary,omitempty"`
	Conflicts []string `json:"conflicts,omitempty"` // files where both copies changed the same lines
	Solved    bool     `json:"solved,omitempty"`    // the tech lead put the conflicts together
}

// OfficeHire is how goals from before 1.2 kept the only part that they could have.
type OfficeHire struct {
	AskedBy   string   `json:"askedby"`
	Reason    string   `json:"reason"`
	Tasks     []int    `json:"tasks"`
	State     string   `json:"state"`
	AgentId   string   `json:"agentid,omitempty"`
	Worktree  string   `json:"worktree,omitempty"`
	Branch    string   `json:"branch,omitempty"`
	Summary   string   `json:"summary,omitempty"`
	Conflicts []string `json:"conflicts,omitempty"`
}

// OfficeReport is what the main agent tells the user at the end, in the user's language.
type OfficeReport struct {
	Summary   string   `json:"summary"`
	Done      []string `json:"done"`
	Try       []string `json:"try,omitempty"` // how to see it working
	Decisions []string `json:"decisions,omitempty"`
	Open      []string `json:"open,omitempty"` // what was left out or needs attention
}

// OfficeNote is a short message between two agents.
type OfficeNote struct {
	Ts      int64  `json:"ts"`
	From    string `json:"from"`
	To      string `json:"to"`
	Text    string `json:"text"`
	Attempt int    `json:"attempt"`
	Read    bool   `json:"read,omitempty"`
}

// OfficeMessage is something the user wrote in the chat and that wasn't answered yet.
type OfficeMessage struct {
	Text string `json:"text"`
	Seen bool   `json:"seen,omitempty"`
}

// OfficeOpinion is what a specialist hands in.
type OfficeOpinion struct {
	AgentId   string   `json:"agentid"`
	Moment    string   `json:"moment"`
	Attempt   int      `json:"attempt"`
	Ts        int64    `json:"ts,omitempty"`
	Verdict   string   `json:"verdict"`
	Summary   string   `json:"summary"`         // for the user
	Notes     []string `json:"notes,omitempty"` // for the other agents
	Issues    []string `json:"issues,omitempty"`
	Document  string   `json:"document,omitempty"` // something the user keeps, such as texts or deploy steps
	Overruled bool     `json:"overruled,omitempty"`
}

type OfficeTestResult struct {
	Attempt    int    `json:"attempt"` // 0 is the baseline, before any change
	Passed     bool   `json:"passed"`
	Output     string `json:"output,omitempty"`
	DurationMs int64  `json:"durationms"`
	// the server of the project couldn't be reached, so nothing ran
	Unreachable bool `json:"unreachable,omitempty"`
}

// OfficeCheckResult is about a command besides the tests.
type OfficeCheckResult struct {
	OfficeTestResult
	Command   string `json:"command"`
	Criterion int    `json:"criterion,omitempty"` // the one of the plan that it is about
	Old       bool   `json:"old,omitempty"`       // it already failed before the work
}

// OfficeCheck is what the reviewer found out about one acceptance criterion.
type OfficeCheck struct {
	Criterion int    `json:"criterion"` // number in the plan, starting at 1
	Result    string `json:"result"`
	Evidence  string `json:"evidence"`
}

// OfficeFinding is something in the change that deserves a look, found by the office without a model.
type OfficeFinding struct {
	Kind  string   `json:"kind"`
	Files []string `json:"files"`
	More  int      `json:"more,omitempty"` // files that aren't in the list
}

type OfficeReview struct {
	Attempt   int            `json:"attempt"`
	Approved  bool           `json:"approved"`
	Summary   string         `json:"summary"`
	Checks    []*OfficeCheck `json:"checks,omitempty"` // one for each acceptance criterion, in order
	Issues    []string       `json:"issues,omitempty"`
	Notes     []string       `json:"notes,omitempty"` // confirmed, but too small to send the work back
	Overruled bool           `json:"overruled,omitempty"`
}

type OfficeQuestion struct {
	AgentId string   `json:"agentid"`
	Text    string   `json:"text"`
	Command string   `json:"command,omitempty"` // what the agent wants to run. The text is the reason
	Change  string   `json:"change,omitempty"`  // what the agent wants to do differently from the plan. The text is the reason
	Id      string   `json:"id,omitempty"`
	Kind    string   `json:"kind,omitempty"`  // OfficeAsk_*
	Block   string   `json:"block,omitempty"` // OfficeBlock_*, for the kind block
	Hook    string   `json:"hook,omitempty"`
	Tool    string   `json:"tool,omitempty"`
	Input   string   `json:"input,omitempty"` // of the tool
	Cut     bool     `json:"cut,omitempty"`   // the input is longer than what is here, so the user has to see it in the terminal
	Told    string   `json:"told,omitempty"`  // the same in the main agent's words
	Also    []string `json:"also,omitempty"`  // other agents that wait for the same answer
}

// OfficePlanChange is something that the team does differently from the plan that the user approved.
type OfficePlanChange struct {
	AgentId string `json:"agentid"`
	Change  string `json:"change"`
	Reason  string `json:"reason"`
	ByUser  bool   `json:"byuser,omitempty"` // the user approved it. Otherwise they let the team decide
	Ts      int64  `json:"ts"`
}

type OfficeEnvVar struct {
	Name   string `json:"name"`
	Value  string `json:"value,omitempty"`  // what the agent suggests, empty when only the user knows it
	About  string `json:"about,omitempty"`  // what it is for and where to get it
	Exists bool   `json:"exists,omitempty"` // it is in the file already
}

// OfficeEnvAsk is a change in a file with passwords that the main agent asks for.
type OfficeEnvAsk struct {
	Id     string          `json:"id"`
	File   string          `json:"file"` // from the main folder of the project
	Reason string          `json:"reason"`
	Set    []*OfficeEnvVar `json:"set,omitempty"`
	Remove []string        `json:"remove,omitempty"`
}

// OfficeConcern is something the user should look at while the work goes on.
type OfficeConcern struct {
	AgentId string `json:"agentid"`
	Text    string `json:"text"`
}

type OfficeLogEntry struct {
	Ts   int64  `json:"ts"`
	From string `json:"from"` // agent id, "office" or "user"
	Text string `json:"text"`
	Kind string `json:"kind,omitempty"` // "", "good" or "bad"
	// what the user asked for in the chat, when it takes a decision or a new goal
	Request string `json:"request,omitempty"`
	// between the agents, so the user only sees it when they want to
	Internal bool `json:"internal,omitempty"`
	// the repository that this is about, in a folder with several
	Repo string `json:"repo,omitempty"`
}

type OfficeRun struct {
	Version       int                  `json:"version,omitempty"` // of this format
	RunId         string               `json:"runid"`
	BlockId       string               `json:"blockid"`
	TabId         string               `json:"tabid"`
	Dir           string               `json:"dir"`
	Remote        string               `json:"remote,omitempty"` // as in OfficeProjectInfo
	SubDir        string               `json:"subdir,omitempty"`
	Goal          string               `json:"goal"`
	Issue         *OfficeIssue         `json:"issue,omitempty"`
	AfterId       string               `json:"afterid,omitempty"` // the goal that has to be in the user's folder before this one starts
	Rules         string               `json:"rules,omitempty"`   // of the user for this project
	MyRules       string               `json:"myrules,omitempty"`
	ProjectRules  string               `json:"projectrules,omitempty"` // from .office, as the user accepted them
	Local         bool                 `json:"local,omitempty"`        // Git doesn't keep the .office folder
	DocsOpen      bool                 `json:"docsopen,omitempty"`     // the main agent is bringing the documents up to date
	DocsCheck     bool                 `json:"docscheck,omitempty"`    // the review is about the documents
	DocTries      int                  `json:"doctries,omitempty"`
	DocsWanted    []string             `json:"docswanted,omitempty"` // that the user asked for
	DocChanges    []string             `json:"docchanges,omitempty"`
	DocsLooked    bool                 `json:"docslooked,omitempty"`    // the reviewer already saw the documents of this report
	DocsObjection string               `json:"docsobjection,omitempty"` // of the reviewer, when the documents stayed as they are
	Proposals     []*OfficeProposal    `json:"proposals,omitempty"`
	TestCmd       string               `json:"testcmd,omitempty"`
	SetupCmd      string               `json:"setupcmd,omitempty"`
	Stage         string               `json:"stage"`
	Interrupted   string               `json:"interrupted,omitempty"` // why the current stage stopped, empty while it runs
	Blocked       string               `json:"blocked,omitempty"`
	CanAccept     bool                 `json:"canaccept,omitempty"` // blocked by an opinion and not by the tests
	Path          string               `json:"path,omitempty"`      // OfficePath_*
	Moment        string               `json:"moment,omitempty"`
	Opinions      []*OfficeOpinion     `json:"opinions,omitempty"`
	CycleStart    int                  `json:"cyclestart,omitempty"` // the first opinion about the current version of the request
	StuckReason   string               `json:"stuckreason,omitempty"`
	Attempt       int                  `json:"attempt"`
	MaxAttempts   int                  `json:"maxattempts"`
	Worktree      string               `json:"worktree,omitempty"`
	Branch        string               `json:"branch,omitempty"`
	Repos         []*OfficeRepo        `json:"repos,omitempty"` // when the folder has several, and then the commits below are of the office's own storage
	BaseBranch    string               `json:"basebranch,omitempty"`
	BaseCommit    string               `json:"basecommit,omitempty"` // what the team started from
	BaseHead      string               `json:"basehead,omitempty"`   // the user's last commit at that time. Different when there were changes without a commit
	Large         []*OfficeLargeFile   `json:"large,omitempty"`
	TestedTree    string               `json:"testedtree,omitempty"`
	PassedTree    string               `json:"passedtree,omitempty"` // the last version that passed the tests, which the user can take when the cost limit stops the team
	Team          []*OfficeAgent       `json:"team"`
	Autonomous    bool                 `json:"autonomous,omitempty"`
	AutoPlan      bool                 `json:"autoplan,omitempty"`
	AutoChange    bool                 `json:"autochange,omitempty"`
	Turns         []*OfficeTurn        `json:"turns,omitempty"`
	MaxActive     int                  `json:"maxactive"` // agents working at once
	Fallback      string               `json:"fallback,omitempty"`
	Engines       map[string]bool      `json:"engines,omitempty"` // the programs that were installed when it started
	Bench         []*OfficeAgent       `json:"bench,omitempty"`   // who can still be called
	Office        *OfficeSetup         `json:"office,omitempty"`  // missing in goals from before there was more than one
	LeadId        string               `json:"leadid,omitempty"`  // who produces and answers for the result, once the plan is approved
	Suggestion    *OfficeSuggestion    `json:"suggestion,omitempty"`
	Parts         []*OfficePart        `json:"parts,omitempty"`
	Hire          *OfficeHire          `json:"hire,omitempty"` // old goals only
	Report        *OfficeReport        `json:"report,omitempty"`
	Notes         []*OfficeNote        `json:"notes,omitempty"`
	Messages      []*OfficeMessage     `json:"messages,omitempty"` // of the user, waiting for an answer
	LeadCalls     int                  `json:"leadcalls,omitempty"`
	TellCalls     int                  `json:"tellcalls,omitempty"` // of the main agent, to bring something to the user
	Blocks        []*OfficeBlock       `json:"blocks,omitempty"`
	AllowedTools  []string             `json:"allowedtools,omitempty"` // of MCP servers, that the user allowed in this goal
	Hooks         []*OfficeHook        `json:"hooks,omitempty"`
	Servers       []string             `json:"servers,omitempty"`    // of the project, that the user allowed
	OwnConfig     bool                 `json:"ownconfig,omitempty"`  // OpenCode may use the project's own settings, which run code
	CommitRule    string               `json:"commitrule,omitempty"` // what a hook had against the message
	CommitText    string               `json:"committext,omitempty"` // the message, when the project's hooks refuse the usual one
	CommitTries   int                  `json:"committries,omitempty"`
	StageMs       int64                `json:"stagems,omitempty"` // activems when the stage started
	Checked       bool                 `json:"checked,omitempty"` // the leader already looked at this round for taking long
	Feedback      string               `json:"feedback,omitempty"`
	Plan          *OfficePlan          `json:"plan,omitempty"`
	PlanChanges   []*OfficePlanChange  `json:"planchanges,omitempty"` // since the user approved the plan
	WorkSummary   string               `json:"worksummary,omitempty"`
	Tests         []*OfficeTestResult  `json:"tests,omitempty"`
	Checks        []string             `json:"checks,omitempty"` // commands besides the tests that also have to pass
	CheckResults  []*OfficeCheckResult `json:"checkresults,omitempty"`
	Reviews       []*OfficeReview      `json:"reviews,omitempty"`
	Questions     []*OfficeQuestion    `json:"questions,omitempty"`
	EnvAsks       []*OfficeEnvAsk      `json:"envasks,omitempty"`
	Commands      []string             `json:"commands,omitempty"` // that the user allowed the agents to run
	Concern       *OfficeConcern       `json:"concern,omitempty"`
	Submodules    []string             `json:"submodules,omitempty"` // repositories of their own, whose files aren't delivered
	Cleaned       bool                 `json:"cleaned,omitempty"`    // the user deleted the branch
	Generated     []string             `json:"generated,omitempty"`  // left out of the work, because a command created them
	OldFailures   string               `json:"oldfailures,omitempty"`
	Retests       int                  `json:"retests,omitempty"` // in a row, because files changed after the tests
	AsItIs        bool                 `json:"asitis,omitempty"`  // the user accepted it although something was wrong
	Findings      []*OfficeFinding     `json:"findings,omitempty"`
	DiffStat      string               `json:"diffstat,omitempty"`
	Commit        string               `json:"commit,omitempty"`
	MergeParent   string               `json:"mergeparent,omitempty"` // the next commit also joins this one
	Unsolved      []string             `json:"unsolved,omitempty"`    // files with conflict marks from the user's changes
	Bring         *OfficeBring         `json:"bring,omitempty"`
	Pr            *OfficePr            `json:"pr,omitempty"`
	NewCommits    int                  `json:"newcommits,omitempty"` // of the user's branch since the start
	Merged        bool                 `json:"merged,omitempty"`     // the work is in the user's branch
	Log           []*OfficeLogEntry    `json:"log,omitempty"`
	Stopped       string               `json:"stopped,omitempty"` // set when the office was stopped on purpose
	Parked        bool                 `json:"parked,omitempty"`  // not on the screen of its office, which shows the lobby
	WipCommit     string               `json:"wipcommit,omitempty"`
	CostLimit     float64              `json:"costlimit,omitempty"`
	ActiveMs      int64                `json:"activems,omitempty"`
	Limits        []*OfficePlanLimit   `json:"limits,omitempty"`
	PlanLimit     float64              `json:"planlimit,omitempty"`   // percentage of a plan where the goal pauses, 0 for never
	PlanResume    bool                 `json:"planresume,omitempty"`  // goes on by itself when the plan renews
	PlanReached   *OfficePlanLimit     `json:"planreached,omitempty"` // why it is paused
	PlanAllowed   []*OfficePlanLimit   `json:"planallowed,omitempty"` // the user went on in spite of these
	ResumeTs      int64                `json:"resumets,omitempty"`
	Steps         []*OfficeStep        `json:"steps,omitempty"`
	Counted       *OfficeCounted       `json:"counted,omitempty"`
	Reworks       []*OfficeRework      `json:"reworks,omitempty"`
	CreatedTs     int64                `json:"createdts"`
	OpenedTs      int64                `json:"openedts"`
	UpdatedTs     int64                `json:"updatedts"`
}
