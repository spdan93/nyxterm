// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func TestNeedsTheUser(t *testing.T) {
	question := []*wshrpc.OfficeQuestion{{AgentId: "planner", Text: "Which one?"}}
	cases := []struct {
		name string
		run  *wshrpc.OfficeRun
		want string
	}{
		{"working", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Building}, ""},
		{"plan", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_PlanApproval}, notify_Plan},
		{"delivery", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Delivery}, notify_Delivery},
		{"question", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Planning, Questions: question}, notify_Question},
		{"broken", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Testing, Interrupted: "git failed"}, notify_Stopped},
		{"stopped by the user", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Building, Interrupted: "x", Stopped: wshrpc.OfficeStopped_User}, ""},
		{"put away", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Delivery, Parked: true}, notify_Delivery},
		{"done", &wshrpc.OfficeRun{Stage: wshrpc.OfficeStage_Done}, ""},
	}
	for _, tc := range cases {
		if got, _ := getNeed(tc.run); got != tc.want {
			t.Errorf("%s: got %q, want %q", tc.name, got, tc.want)
		}
	}
	for lang, texts := range notifyTexts {
		for kind := range notifyTexts["en"] {
			if texts[kind] == "" {
				t.Errorf("%s has no text for %s", lang, kind)
			}
		}
	}
	if got := makeNotification(notify_Plan, "", "tab", "Do it").Body; got != "The plan is ready for you to approve: Do it" {
		t.Errorf("without a language: %q", got)
	}
}
