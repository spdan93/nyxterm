// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// The office reads what these programs print and write, which a new version may change. Raise a version here only
// after a whole goal ran with it, with testdriver/office/run.mjs or for real.
var testedVersions = map[string]string{
	wshrpc.OfficeEngine_Claude:   "2.1.358",
	wshrpc.OfficeEngine_Codex:    "0.180.0",
	wshrpc.OfficeEngine_OpenCode: "",
}

const programsTTL = 10 * time.Minute

var versionRe = regexp.MustCompile(`\d+\.\d+\.\d+`)

type programCacheType struct {
	lock     sync.Mutex
	ts       time.Time
	programs map[string]*wshrpc.OfficeProgram
}

var programCache = &programCacheType{}

func isNewer(version string, than string) bool {
	if version == "" || than == "" {
		return false
	}
	a, b := strings.Split(version, "."), strings.Split(than, ".")
	for i := range min(len(a), len(b)) {
		x, _ := strconv.Atoi(a[i])
		y, _ := strconv.Atoi(b[i])
		if x != y {
			return x > y
		}
	}
	return false
}

func readVersion(ctx context.Context, engine string) string {
	cmd, err := makeProgramCmd(ctx, []string{engine, "--version"})
	if err != nil {
		return ""
	}
	setupProcessGroup(cmd)
	cmd.WaitDelay = time.Second
	output, err := cmd.Output()
	if err != nil {
		return ""
	}
	// a login shell can print more before it
	versions := versionRe.FindAllString(string(output), -1)
	if len(versions) == 0 {
		return ""
	}
	return versions[len(versions)-1]
}

func GetPrograms(ctx context.Context) map[string]*wshrpc.OfficeProgram {
	programCache.lock.Lock()
	defer programCache.lock.Unlock()
	if programCache.programs != nil && time.Since(programCache.ts) < programsTTL {
		return programCache.programs
	}
	ctx, cancelFn := context.WithTimeout(ctx, 15*time.Second)
	defer cancelFn()
	rtn := make(map[string]*wshrpc.OfficeProgram)
	for engine, isInstalled := range findEngines(ctx) {
		if !isInstalled {
			continue
		}
		version := readVersion(ctx, engine)
		rtn[engine] = &wshrpc.OfficeProgram{Version: version, Tested: testedVersions[engine], Newer: isNewer(version, testedVersions[engine])}
	}
	if ctx.Err() == nil {
		programCache.programs = rtn
		programCache.ts = time.Now()
	}
	return rtn
}
