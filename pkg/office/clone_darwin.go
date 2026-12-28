// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import "golang.org/x/sys/unix"

func cloneFile(from string, to string) error {
	return unix.Clonefile(from, to, unix.CLONE_NOFOLLOW)
}
