// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// A team can go along with a project, or in a file, so that others can start with the same agents. It is only a
// suggestion: nobody has to use it, whoever takes it gets a copy of their own, and nothing runs because it is there.

const (
	teamPath         = dotDir + "/team.json"
	sharedVersion    = 1
	maxSharedTeamLen = 200000
	projectTeamStart = "project-"
)

type sharedFile struct {
	Version int                       `json:"version"`
	Office  *wshrpc.OfficeSetup       `json:"office"`
	Tools   []*wshrpc.OfficeExtraTool `json:"tools,omitempty"`
}

// projectTeamId stays the same, so that a newer version of the project's team can take the place of the one before.
func projectTeamId(root string) string {
	return projectTeamStart + shortHash(root)
}

// ExportTeam leaves out what is about this computer or this person: the servers that they took away from an agent, and
// the values of the passwords, which aren't in a tool.
func ExportTeam(officeId string) (string, error) {
	setup := findSetup(loadSetups(), officeId)
	if setup == nil {
		return "", errors.New("this office was deleted")
	}
	shared := trimSetup(setup)
	shared.Id = ""
	file := &sharedFile{Version: sharedVersion, Office: shared}
	var used []string
	for _, agent := range shared.Team {
		agent.NoServers, agent.Status = nil, ""
		used = append(used, agent.Tools...)
	}
	for _, tool := range readExtraTools() {
		if slices.Contains(used, tool.Id) {
			tool.Missing = nil
			file.Tools = append(file.Tools, tool)
		}
	}
	data, err := json.MarshalIndent(file, "", "  ")
	if err != nil {
		return "", err
	}
	if isSecretText(strings.ReplaceAll(string(data), `\n`, "\n")) {
		return "", errors.New("there is a password or a key in the texts of this team. Take it out, because everybody who gets the team can read it")
	}
	return string(data) + "\n", nil
}

func hashTeam(text string) string {
	if strings.TrimSpace(text) == "" {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte(text)))
}

// ReadTeam checks a team that comes from somebody else.
func ReadTeam(text string) (*wshrpc.OfficeSharedTeam, error) {
	if len(text) > maxSharedTeamLen {
		return nil, errors.New("this file is too large for a team")
	}
	var file sharedFile
	if err := json.Unmarshal([]byte(strings.TrimPrefix(text, "\ufeff")), &file); err != nil || file.Office == nil {
		return nil, errors.New("this file doesn't have a team of the office")
	}
	if file.Version > sharedVersion {
		return nil, errors.New("this team comes from a newer version of NyxTerm. Update to use it")
	}
	file.Office.Id = "shared"
	setup, err := cleanSetup(file.Office)
	if err != nil {
		return nil, err
	}
	rtn := &wshrpc.OfficeSharedTeam{Office: setup, Hash: hashTeam(text)}
	for _, item := range file.Tools {
		tool, err := cleanExtraTool(item)
		if err != nil {
			return nil, err
		}
		rtn.Tools = append(rtn.Tools, tool)
	}
	return rtn, nil
}

// readProjectTeam also says if the user saw this version already.
func readProjectTeam(root string, saved projectMemory) *wshrpc.OfficeSharedTeam {
	text := readDot(root, teamPath)
	if strings.TrimSpace(text) == "" {
		return nil
	}
	rtn, err := ReadTeam(text)
	if err != nil {
		return &wshrpc.OfficeSharedTeam{Hash: hashTeam(text), Error: err.Error()}
	}
	rtn.OfficeId = projectTeamId(root)
	switch saved.TeamHash {
	case rtn.Hash:
	case "":
		rtn.State = wshrpc.OfficeRules_New
	default:
		rtn.State = wshrpc.OfficeRules_Changed
	}
	return rtn
}

func rememberTeam(root string, hash string) error {
	_, err := updateProject(root, func(project *projectMemory) error {
		project.TeamHash = hash
		return nil
	})
	return err
}

// shareTeam saves an office as the suggestion of a project, or takes the suggestion away.
func shareTeam(root string, officeId string) error {
	if officeId == "" {
		if err := removeDot(root, teamPath); err != nil {
			return err
		}
		return rememberTeam(root, "")
	}
	text, err := ExportTeam(officeId)
	if err != nil {
		return err
	}
	if err := writeDot(root, teamPath, []byte(text)); err != nil {
		return err
	}
	return rememberTeam(root, hashTeam(text))
}

// takeTools adds the ones that the user agreed to. A tool that is here already stays, because it can have the same name
// and run something else.
func takeTools(shared *wshrpc.OfficeSharedTeam, wanted []string) error {
	for _, tool := range shared.Tools {
		if !slices.Contains(wanted, tool.Id) || findExtraTool(tool.Id) != nil {
			continue
		}
		if err := writeExtraTool(tool, nil); err != nil {
			return err
		}
	}
	return nil
}

// dropOtherTools keeps an agent from getting a tool that only has the same id as the one of the shared team.
func dropOtherTools(shared *wshrpc.OfficeSharedTeam, setup *wshrpc.OfficeSetup) {
	isSame := func(id string) bool {
		own := findExtraTool(id)
		return own != nil && slices.ContainsFunc(shared.Tools, func(tool *wshrpc.OfficeExtraTool) bool {
			return tool.Id == id && tool.Command == own.Command && tool.Url == own.Url
		})
	}
	for _, agent := range setup.Team {
		agent.Tools = slices.DeleteFunc(agent.Tools, func(id string) bool { return !isSame(id) })
	}
}

// pickTeamName tells offices with the same name apart, such as the software one of the user and the one of a project.
func pickTeamName(setup *wshrpc.OfficeSetup, root string) string {
	isTaken := func(name string) bool {
		return slices.ContainsFunc(loadSetups(), func(item *wshrpc.OfficeSetup) bool { return item.Id != setup.Id && item.Name == name })
	}
	if !isTaken(setup.Name) {
		return setup.Name
	}
	if root != "" {
		// cleanSetup cuts at 40 characters
		if name := firstLine(fmt.Sprintf("%s (%s)", setup.Name, filepath.Base(root)), 40); !isTaken(name) {
			return name
		}
	}
	base := firstLine(setup.Name, 36)
	for num := 2; ; num++ {
		if name := fmt.Sprintf("%s %d", base, num); !isTaken(name) {
			return name
		}
	}
}

// TakeTeam gives the user an office like the shared one, from the project or from the text of a file.
func TakeTeam(data wshrpc.CommandOfficeTakeTeamData) (*wshrpc.OfficeTakenTeam, error) {
	text, officeId := data.Text, uuid.NewString()
	if data.Root != "" {
		text, officeId = readDot(data.Root, teamPath), projectTeamId(data.Root)
	}
	shared, err := ReadTeam(text)
	if err != nil {
		return nil, err
	}
	if shared.Hash != data.Hash {
		return nil, errors.New("this team changed since you looked at it. Look at it again")
	}
	if err := takeTools(shared, data.Tools); err != nil {
		return nil, err
	}
	setup := shared.Office
	setup.Id = officeId
	setup.Name = pickTeamName(setup, data.Root)
	dropOtherTools(shared, setup)
	if setup, err = SaveSetup(setup); err != nil {
		return nil, err
	}
	if data.Root != "" {
		if err := rememberTeam(data.Root, shared.Hash); err != nil {
			return nil, err
		}
	}
	return &wshrpc.OfficeTakenTeam{Office: setup, Tools: listExtraTools()}, nil
}
