// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wcore

import (
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wavebase"
)

func TestTabNameFromDir(t *testing.T) {
	home := wavebase.GetHomeDir()
	cases := []struct {
		dir     string
		isLocal bool
		want    string
	}{
		{"/Users/daniel/Developer/youcraft", true, "youcraft"},
		{"/Users/daniel/Developer/youcraft/", true, "youcraft"},
		{home, true, "~"},
		{"~", true, "~"},
		{"/", true, "/"},
		{"", true, ""},
		{"/home/ubuntu/app", false, "app"},
		{`C:\Users\daniel\proj`, true, "proj"},
		{`C:\`, true, "C:"},
	}
	for _, c := range cases {
		got := TabNameFromDir(c.dir, c.isLocal)
		if got != c.want {
			t.Errorf("TabNameFromDir(%q, %v) = %q, want %q", c.dir, c.isLocal, got, c.want)
		}
	}
}
