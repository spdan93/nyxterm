// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package blockcontroller

import (
	"context"
	"io/fs"
	"os"
	"path/filepath"
	"testing"

	"github.com/spdan93/nyxterm/pkg/filestore"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/waveobj"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wstore"
)

func TestClearShellTermHistoryOnStartup(t *testing.T) {
	dataDir := t.TempDir()
	os.MkdirAll(filepath.Join(dataDir, wavebase.WaveDBDir), 0700)
	wavebase.DataHome_VarCache = dataDir
	if err := filestore.InitFilestore(); err != nil {
		t.Fatalf("init filestore: %v", err)
	}
	if err := wstore.InitWStore(); err != nil {
		t.Fatalf("init wstore: %v", err)
	}
	ctx := context.Background()
	makeBlock := func(oid string, meta waveobj.MetaMapType) {
		if err := wstore.DBInsert(ctx, &waveobj.Block{OID: oid, Meta: meta}); err != nil {
			t.Fatalf("insert block: %v", err)
		}
		for _, name := range []string{wavebase.BlockFile_Term, wavebase.BlockFile_Cache} {
			filestore.WFS.MakeFile(ctx, oid, name, nil, wshrpc.FileOpts{})
			if err := filestore.WFS.WriteFile(ctx, oid, name, []byte("old prompt $ claude banner")); err != nil {
				t.Fatalf("write %s: %v", name, err)
			}
		}
	}
	makeBlock("shell-local", waveobj.MetaMapType{"view": "term", "controller": "shell", "cmd:cwd": "/tmp/proj"})
	bigOutput := make([]byte, 12*1024*1024)
	for i := range bigOutput {
		bigOutput[i] = byte('a' + i%26)
	}
	if err := filestore.WFS.WriteFile(ctx, "shell-local", wavebase.BlockFile_Term, bigOutput); err != nil {
		t.Fatalf("write big term: %v", err)
	}
	makeBlock("cmd-block", waveobj.MetaMapType{"view": "term", "controller": "cmd", "cmd": "npm run dev"})

	dbPath := filestore.GetDBName()
	dbSize := func() int64 {
		var total int64
		for _, suffix := range []string{"", "-wal"} {
			if info, err := os.Stat(dbPath + suffix); err == nil {
				total += info.Size()
			}
		}
		return total
	}
	before := dbSize()
	ClearShellTermHistoryOnStartup(ctx)
	after := dbSize()
	if after >= before/2 {
		t.Errorf("filestore db should shrink after vacuum: before=%d after=%d", before, after)
	}
	t.Logf("filestore db: %dKB -> %dKB", before/1024, after/1024)

	for _, name := range []string{wavebase.BlockFile_Term, wavebase.BlockFile_Cache} {
		if _, err := filestore.WFS.Stat(ctx, "shell-local", name); err != fs.ErrNotExist {
			t.Errorf("shell block %s should be gone, got err=%v", name, err)
		}
		if _, err := filestore.WFS.Stat(ctx, "cmd-block", name); err != nil {
			t.Errorf("cmd block %s should be kept, got err=%v", name, err)
		}
	}
	block, _ := wstore.DBMustGet[*waveobj.Block](ctx, "shell-local")
	if block.Meta.GetString("cmd:cwd", "") != "/tmp/proj" {
		t.Errorf("cwd should be preserved")
	}
}
