// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"bytes"
	"encoding/json"
	"errors"
)

// readSaved reads a file of the office that an older version may have written.
// It isn't an UnmarshalJSON of the agent, because the structs that embed an agent would inherit it and lose their own fields.
func readSaved(data []byte, into any) error {
	err := json.Unmarshal(data, into)
	var typeErr *json.UnmarshalTypeError
	if !errors.As(err, &typeErr) {
		return err
	}
	var saved any
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	if decoder.Decode(&saved) != nil || !dropOldSkills(saved) {
		return err
	}
	fixed, marshalErr := json.Marshal(saved)
	if marshalErr != nil {
		return err
	}
	return json.Unmarshal(fixed, into)
}

// dropOldSkills removes the yes or no that skills once was. Now it is a list, and agents may use skills unless told otherwise.
func dropOldSkills(value any) bool {
	dropped := false
	switch value := value.(type) {
	case []any:
		for _, item := range value {
			dropped = dropOldSkills(item) || dropped
		}
	case map[string]any:
		if _, isOld := value["skills"].(bool); isOld {
			delete(value, "skills")
			dropped = true
		}
		for _, item := range value {
			dropped = dropOldSkills(item) || dropped
		}
	}
	return dropped
}
