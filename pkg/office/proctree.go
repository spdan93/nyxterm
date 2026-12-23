// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"github.com/shirou/gopsutil/v4/process"
)

// procTable lists the children of every process on this computer.
type procTable map[int32][]int32

func makeProcTable() procTable {
	rtn := make(procTable)
	procs, err := process.Processes()
	if err != nil {
		return rtn
	}
	for _, proc := range procs {
		if ppid, err := proc.Ppid(); err == nil {
			rtn[ppid] = append(rtn[ppid], proc.Pid)
		}
	}
	return rtn
}

// tree returns a process and everything below it, with their start times: pids are reused, so the pid alone isn't
// enough to kill something later.
func (pt procTable) tree(root int) map[int32]int64 {
	rtn := make(map[int32]int64)
	if root <= 0 {
		return rtn
	}
	pending := []int32{int32(root)}
	for len(pending) > 0 {
		pid := pending[0]
		pending = pending[1:]
		if _, seen := rtn[pid]; seen {
			continue
		}
		proc := &process.Process{Pid: pid}
		startTs, err := proc.CreateTime()
		if err != nil {
			continue
		}
		rtn[pid] = startTs
		pending = append(pending, pt[pid]...)
	}
	return rtn
}

func getMemory(procs map[int32]int64) int64 {
	var total int64
	for pid := range procs {
		proc := &process.Process{Pid: pid}
		if mem, err := proc.MemoryInfo(); err == nil && mem != nil {
			total += int64(mem.RSS)
		}
	}
	return total
}

func isAlive(pid int32, startTs int64) bool {
	proc := &process.Process{Pid: pid}
	curTs, err := proc.CreateTime()
	return err == nil && curTs == startTs
}

func killProcs(procs map[int32]int64) {
	for pid, startTs := range procs {
		if isAlive(pid, startTs) {
			proc := &process.Process{Pid: pid}
			proc.Kill()
		}
	}
}
