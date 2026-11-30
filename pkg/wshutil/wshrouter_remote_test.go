// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package wshutil

import "testing"

func TestIsRemoteBindableRouteId(t *testing.T) {
	const conn = "dev@server"
	cases := map[string]bool{
		"conn:dev@server": true,
		"proc:abc":        true,
		"job:abc":         true,
		DefaultRoute:      false,
		ElectronRoute:     false,
		"conn:local":      false,
		"conn:other":      false,
		"tab:123":         false,
		"feblock:123":     false,
		"controller:123":  false,
	}
	for routeId, want := range cases {
		if got := isRemoteBindableRouteId(routeId, conn); got != want {
			t.Errorf("isRemoteBindableRouteId(%q) = %v, want %v", routeId, got, want)
		}
	}
}
