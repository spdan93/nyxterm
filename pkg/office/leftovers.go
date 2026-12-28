// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"encoding/json"
	"log"
	"maps"
	"os"
	"path/filepath"
	"sync"

	"github.com/spdan93/nyxterm/pkg/util/fileutil"
)

// When the app is killed, what the agents and the test commands started can live on: a server that keeps its port, or
// a program that still writes to the project's copy. The office notes every process it is responsible for, and ends
// what is left of them the next time it starts.

const procsFileName = "procs.json"

type procBookType struct {
	lock    sync.Mutex
	byOwner map[string]map[int32]int64
	saved   map[int32]int64
}

var procBook = &procBookType{byOwner: make(map[string]map[int32]int64)}

// setOwned replaces the processes of an owner: a terminal, or a command of the office itself. None forgets the owner.
func (pb *procBookType) setOwned(owner string, procs map[int32]int64) {
	pb.lock.Lock()
	defer pb.lock.Unlock()
	if len(procs) == 0 {
		delete(pb.byOwner, owner)
	} else {
		pb.byOwner[owner] = maps.Clone(procs)
	}
	all := make(map[int32]int64)
	for _, item := range pb.byOwner {
		maps.Copy(all, item)
	}
	if maps.Equal(all, pb.saved) {
		return
	}
	data, err := json.Marshal(all)
	if err == nil {
		err = os.MkdirAll(getOfficeDir(), 0700)
	}
	if err == nil {
		err = fileutil.AtomicWriteFile(filepath.Join(getOfficeDir(), procsFileName), data, 0600)
	}
	if err != nil {
		log.Printf("[office] error saving the list of processes: %v\n", err)
		return
	}
	pb.saved = all
}

// endLeftovers must run before anything new starts. A pid that now belongs to another program has another start time,
// and is left alone.
func endLeftovers() {
	fileName := filepath.Join(getOfficeDir(), procsFileName)
	data, err := os.ReadFile(fileName)
	if err != nil {
		return
	}
	var procs map[int32]int64
	if json.Unmarshal(data, &procs) == nil {
		table := makeProcTable()
		all := make(map[int32]int64)
		for pid, startTs := range procs {
			if isAlive(pid, startTs) {
				maps.Copy(all, table.tree(int(pid)))
			}
		}
		if len(all) > 0 {
			log.Printf("[office] ending %d processes left from before\n", len(all))
			killProcs(all)
		}
	}
	os.Remove(fileName)
}
