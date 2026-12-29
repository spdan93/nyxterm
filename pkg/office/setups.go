// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The user can keep several offices, each one for a kind of work. The one for software comes with the app and its agents.
// In all of them one agent is the main one, who coordinates and answers to the user. Everything else, such as producing
// and checking, belongs to whoever has that duty, and falls back to the main agent or to the user when nobody has.

const (
	setupsFileName = "offices.json"
	oldTeamFile    = "team.json" // from when there was only the software office
	softwareId     = "software"
	maxSetups      = 20
	maxAboutLen    = 2000
)

var setupIdRe = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)
var newAgentChoices = []string{wshrpc.OfficeNewAgents_Free, wshrpc.OfficeNewAgents_Ask, wshrpc.OfficeNewAgents_Never}

var setupsLock sync.Mutex

func defaultSetup() *wshrpc.OfficeSetup {
	return &wshrpc.OfficeSetup{Id: softwareId, Name: "Software", Kind: wshrpc.OfficeKind_Software, CoreId: wshrpc.OfficeRole_Planner,
		NewAgents: wshrpc.OfficeNewAgents_Free, Team: defaultRoster()}
}

func cleanSetup(setup *wshrpc.OfficeSetup) (*wshrpc.OfficeSetup, error) {
	if setup == nil || !setupIdRe.MatchString(setup.Id) {
		return nil, fmt.Errorf("invalid office")
	}
	rtn := &wshrpc.OfficeSetup{Id: setup.Id, Name: firstLine(setup.Name, 40), Kind: wshrpc.OfficeKind_Own, About: strings.TrimSpace(setup.About),
		CoreId: setup.CoreId, NewAgents: setup.NewAgents}
	if rtn.Name == "" {
		return nil, fmt.Errorf("the office needs a name")
	}
	if len(rtn.About) > maxAboutLen {
		return nil, fmt.Errorf("the description of the office is too long")
	}
	if !slices.Contains(newAgentChoices, rtn.NewAgents) {
		rtn.NewAgents = wshrpc.OfficeNewAgents_Free
	}
	var err error
	// somebody else's software team comes with the same agents
	if rtn.Id == softwareId || setup.Kind == wshrpc.OfficeKind_Software {
		rtn.Kind = wshrpc.OfficeKind_Software
		rtn.Team, err = cleanRoster(setup.Team)
	} else {
		rtn.Team, err = cleanOwnAgents(setup.Team)
	}
	if err != nil {
		return nil, err
	}
	core := findAgent(rtn.Team, rtn.CoreId)
	if core == nil && rtn.Kind == wshrpc.OfficeKind_Software {
		rtn.CoreId = wshrpc.OfficeRole_Planner
		core = findAgent(rtn.Team, rtn.CoreId)
	}
	if core == nil || (core.Role != wshrpc.OfficeRole_Planner && core.Role != wshrpc.OfficeRole_Custom) {
		return nil, fmt.Errorf("the office needs a main agent, who answers to you")
	}
	core.Presence = wshrpc.OfficePresence_Always
	for _, agent := range rtn.Team {
		if agent.Role == wshrpc.OfficeRole_Planner && agent != core {
			agent.Presence = wshrpc.OfficePresence_Never
		}
		if agent.Role == wshrpc.OfficeRole_Custom && agent != core && len(agent.Moments) == 0 && len(agent.Duties) == 0 {
			return nil, fmt.Errorf("choose when %s takes part", agent.Name)
		}
	}
	return rtn, nil
}

func findAgent(agents []*wshrpc.OfficeAgent, agentId string) *wshrpc.OfficeAgent {
	idx := slices.IndexFunc(agents, func(agent *wshrpc.OfficeAgent) bool { return agent.Id == agentId })
	if idx < 0 {
		return nil
	}
	return agents[idx]
}

// readOldTeam takes over the only team that older versions had.
func readOldTeam() *wshrpc.OfficeSetup {
	rtn := defaultSetup()
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), oldTeamFile))
	if err != nil {
		return rtn
	}
	var saved []*struct {
		wshrpc.OfficeAgent
		Out     bool `json:"out"`
		Blocked bool `json:"blocked"`
	}
	if json.Unmarshal(data, &saved) != nil {
		return rtn
	}
	ownTeam := loadPrefs().OwnTeam
	var team []*wshrpc.OfficeAgent
	for _, agent := range saved {
		if agent == nil {
			continue
		}
		item := agent.OfficeAgent
		switch {
		case item.Role == wshrpc.OfficeRole_Planner || item.Role == wshrpc.OfficeRole_Builder || item.Role == wshrpc.OfficeRole_Reviewer:
			item.Presence = wshrpc.OfficePresence_Always
		case (ownTeam && agent.Out) || (!ownTeam && agent.Blocked):
			item.Presence = wshrpc.OfficePresence_Never
		case ownTeam:
			item.Presence = wshrpc.OfficePresence_Always
		default:
			item.Presence = wshrpc.OfficePresence_Needed
		}
		team = append(team, &item)
	}
	if rtn.Team, err = cleanRoster(team); err != nil {
		return defaultSetup()
	}
	return rtn
}

func readSetups_nolock() []*wshrpc.OfficeSetup {
	data, err := os.ReadFile(filepath.Join(getOfficeDir(), setupsFileName))
	if err != nil {
		return []*wshrpc.OfficeSetup{readOldTeam()}
	}
	var saved, rtn []*wshrpc.OfficeSetup
	if err := json.Unmarshal(data, &saved); err != nil {
		log.Printf("[office] error reading %s: %v\n", setupsFileName, err)
	}
	for _, item := range saved {
		setup, err := cleanSetup(item)
		if err != nil {
			log.Printf("[office] left out an office: %v\n", err)
			continue
		}
		rtn = append(rtn, setup)
	}
	if !slices.ContainsFunc(rtn, func(item *wshrpc.OfficeSetup) bool { return item.Id == softwareId }) {
		rtn = slices.Insert(rtn, 0, defaultSetup())
	}
	return rtn
}

func loadSetups() []*wshrpc.OfficeSetup {
	setupsLock.Lock()
	defer setupsLock.Unlock()
	return readSetups_nolock()
}

func findSetup(setups []*wshrpc.OfficeSetup, officeId string) *wshrpc.OfficeSetup {
	for _, item := range setups {
		if item.Id == officeId {
			return item
		}
	}
	return nil
}

// trimSetup leaves out the personalities, models and efforts that weren't changed, so that they follow the ones of the app.
func trimSetup(setup *wshrpc.OfficeSetup) *wshrpc.OfficeSetup {
	rtn := *setup
	rtn.Team = nil
	for _, agent := range setup.Team {
		item := *agent
		if known := getProfile(agent.Role); known != nil && known.info.Persona == agent.Persona {
			item.Persona = ""
		}
		if choice := suggestModel(agent.Role, agent.Engine); choice.Model == agent.Model && choice.Effort == agent.Effort {
			item.Model, item.Effort = "", ""
		}
		rtn.Team = append(rtn.Team, &item)
	}
	return &rtn
}

func writeSetups_nolock(setups []*wshrpc.OfficeSetup) {
	var saved []*wshrpc.OfficeSetup
	for _, setup := range setups {
		saved = append(saved, trimSetup(setup))
	}
	saveOfficeFile(setupsFileName, saved)
}

// updateSetup changes one office as it is saved now, because several goals can keep agents in the same one.
func updateSetup(officeId string, fn func(setup *wshrpc.OfficeSetup) error) error {
	setupsLock.Lock()
	defer setupsLock.Unlock()
	setups := readSetups_nolock()
	setup := findSetup(setups, officeId)
	if setup == nil {
		return fmt.Errorf("this office was deleted")
	}
	if err := fn(setup); err != nil {
		return err
	}
	cleaned, err := cleanSetup(setup)
	if err != nil {
		return err
	}
	*setup = *cleaned
	writeSetups_nolock(setups)
	return nil
}

func SaveSetup(setup *wshrpc.OfficeSetup) (*wshrpc.OfficeSetup, error) {
	cleaned, err := cleanSetup(setup)
	if err != nil {
		return nil, err
	}
	setupsLock.Lock()
	defer setupsLock.Unlock()
	setups := readSetups_nolock()
	if old := findSetup(setups, cleaned.Id); old != nil {
		*old = *cleaned
	} else if len(setups) >= maxSetups {
		return nil, fmt.Errorf("you can have up to %d offices", maxSetups)
	} else {
		setups = append(setups, cleaned)
	}
	writeSetups_nolock(setups)
	return cleaned, nil
}

func DeleteSetup(officeId string) error {
	if officeId == softwareId {
		return fmt.Errorf("the software office comes with the app and can't be deleted")
	}
	setupsLock.Lock()
	defer setupsLock.Unlock()
	setups := readSetups_nolock()
	writeSetups_nolock(slices.DeleteFunc(setups, func(item *wshrpc.OfficeSetup) bool { return item.Id == officeId }))
	return nil
}

func saveAgentModel(run *wshrpc.OfficeRun, agentId string, engine string, model string) {
	updateSetup(getSetup(run).Id, func(setup *wshrpc.OfficeSetup) error {
		// in this goal it may be using another program than the one that the user chose for it
		if agent := findAgent(setup.Team, agentId); agent != nil && agent.Engine == engine {
			agent.Model = model
		}
		return nil
	})
}

// getSetup returns the office of a goal, which is the software one for those from before there were others.
func getSetup(run *wshrpc.OfficeRun) *wshrpc.OfficeSetup {
	if run.Office != nil {
		return run.Office
	}
	return &wshrpc.OfficeSetup{Id: softwareId, Name: "Software", Kind: wshrpc.OfficeKind_Software, CoreId: wshrpc.OfficeRole_Planner, NewAgents: wshrpc.OfficeNewAgents_Free}
}

func isSoftware(run *wshrpc.OfficeRun) bool {
	return getSetup(run).Kind == wshrpc.OfficeKind_Software
}

func hasDuty(agent *wshrpc.OfficeAgent, duty string) bool {
	switch agent.Role {
	case wshrpc.OfficeRole_Builder, wshrpc.OfficeRole_Developer, wshrpc.OfficeRole_ThirdDev, wshrpc.OfficeRole_Designer:
		return duty == wshrpc.OfficeDuty_Make
	case wshrpc.OfficeRole_Reviewer:
		return duty == wshrpc.OfficeDuty_Check
	}
	return slices.Contains(agent.Duties, duty)
}

// getMain is the agent who answers to the user: suggests the team, writes the plan and the report, and stays for
// questions. Nobody else speaks with the user.
func getMain(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	return getAgent(run, getSetup(run).CoreId)
}

func isMain(run *wshrpc.OfficeRun, agentId string) bool {
	agent := getMain(run)
	return agent != nil && agent.Id == agentId
}

// getTechLead is who produces the work and answers for all of it. The others only take parts. Without anyone for it, the
// main agent produces too.
func getTechLead(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	if lead := getAgent(run, run.LeadId); lead != nil && !lead.Dismissed {
		return lead
	}
	if builder := getAgentByRole(run, wshrpc.OfficeRole_Builder); builder != nil {
		return builder
	}
	main := getMain(run)
	if main != nil && hasDuty(main, wshrpc.OfficeDuty_Make) {
		return main
	}
	for _, agent := range run.Team {
		if agent.Role == wshrpc.OfficeRole_Custom && !agent.Dismissed && agent != main && hasDuty(agent, wshrpc.OfficeDuty_Make) {
			return agent
		}
	}
	for _, agent := range run.Bench {
		// comes with the plan, once the user approves it
		if agent.Temporary && !agent.Asked && hasDuty(agent, wshrpc.OfficeDuty_Make) {
			return agent
		}
	}
	return main
}

func isTechLead(run *wshrpc.OfficeRun, agentId string) bool {
	lead := getTechLead(run)
	return lead != nil && lead.Id == agentId
}

// canUseHelpers is for the ones who answer for the whole work. For the others, subagents only cost more.
func canUseHelpers(run *wshrpc.OfficeRun, agentId string) bool {
	return isTechLead(run, agentId) || isMain(run, agentId)
}

// getReviewer returns nobody when the user is the only one who checks.
func getReviewer(run *wshrpc.OfficeRun) *wshrpc.OfficeAgent {
	if reviewer := getAgentByRole(run, wshrpc.OfficeRole_Reviewer); reviewer != nil {
		return reviewer
	}
	canCheck := func(agent *wshrpc.OfficeAgent) bool {
		// nobody approves their own work
		return !agent.Dismissed && hasDuty(agent, wshrpc.OfficeDuty_Check) && !isTechLead(run, agent.Id) && getPart(run, agent.Id) == nil
	}
	for _, agent := range run.Team {
		if canCheck(agent) && !isMain(run, agent.Id) {
			return agent
		}
	}
	if main := getMain(run); main != nil && canCheck(main) {
		return main
	}
	return nil
}

func isReviewer(run *wshrpc.OfficeRun, agentId string) bool {
	agent := getReviewer(run)
	return agent != nil && agent.Id == agentId
}
