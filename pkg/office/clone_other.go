// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

//go:build !linux && !darwin

package office

import "errors"

func cloneFile(from string, to string) error {
	return errors.ErrUnsupported
}
