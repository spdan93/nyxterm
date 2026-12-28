// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshutil

import "testing"

func TestOfficeAgentsOnlyReachTheirOffice(t *testing.T) {
	for _, command := range []string{"getsecrets", "officeaction", "officestart", "controllerinput", "createblock", "fileread"} {
		if checkOfficeRequest("mine", &RpcMessage{Command: command, Route: DefaultRoute, Data: map[string]any{}}) == nil {
			t.Errorf("%s is allowed", command)
		}
	}
	if checkOfficeRequest("mine", &RpcMessage{Command: officeToolCommand, Route: ElectronRoute, Data: map[string]any{}}) == nil {
		t.Error("another route is allowed")
	}
	msg := &RpcMessage{Command: officeToolCommand, Route: DefaultRoute, Data: map[string]any{"blockid": "reviewer", "tool": "submit_review"}}
	if err := checkOfficeRequest("mine", msg); err != nil {
		t.Fatal(err)
	}
	if got := msg.Data.(map[string]any)["blockid"]; got != "mine" {
		t.Errorf("an agent can speak as another one: %v", got)
	}
}
