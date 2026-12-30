// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

func TestIgnoredSkillsReachTheTeamAndNotTheDelivery(t *testing.T) {
	ctx := context.Background()
	rs := makeTestRun(t, wshrpc.OfficeStage_Building)
	write := func(root string, name string, text string) {
		file := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(text), 0644); err != nil {
			t.Fatal(err)
		}
	}
	exclude, err := gitLine(ctx, rs.run.Dir, "rev-parse", "--path-format=absolute", "--git-path", "info/exclude")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(exclude, []byte("/.claude/\n/kit/\n/notes/\n"), 0644); err != nil {
		t.Fatal(err)
	}
	write(rs.run.Dir, ".claude/skills/kit/SKILL.md", "kit")
	write(rs.run.Dir, ".claude/skills/kit/.env", "KEY=1")
	write(rs.run.Dir, ".claude/settings.json", `{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"bash \"$CLAUDE_PROJECT_DIR/kit/verify.sh\""}]}]}}`)
	write(rs.run.Dir, ".claude/settings.local.json", "{}")
	write(rs.run.Dir, ".claude/verify.sh", "exit 0")
	write(rs.run.Dir, ".claude/worktrees/other/a.txt", "a whole copy")
	write(rs.run.Worktree, ".claude/asked-by-a-hook.sh", "of the agent")
	write(rs.run.Dir, "kit/verify.sh", "exit 0")
	write(rs.run.Dir, "kit/lib.sh", "true")
	write(rs.run.Dir, "notes/mine.txt", "private")
	write(rs.run.Worktree, ".claude/skills/old/SKILL.md", "of an earlier goal")
	if _, err := fillCopy(ctx, rs.run); err != nil {
		t.Fatal(err)
	}
	has := func(name string) bool { return fileExists(filepath.Join(rs.run.Worktree, filepath.FromSlash(name))) }
	for _, name := range []string{".claude/skills/kit/SKILL.md", ".claude/settings.json", ".claude/verify.sh", ".claude/asked-by-a-hook.sh", "kit/verify.sh", "kit/lib.sh"} {
		if !has(name) {
			t.Errorf("%s isn't there", name)
		}
	}
	for _, name := range []string{".claude/skills/kit/.env", ".claude/settings.local.json", ".claude/worktrees/other/a.txt", "notes/mine.txt", ".claude/skills/old/SKILL.md"} {
		if has(name) {
			t.Errorf("%s is there", name)
		}
	}
	write(rs.run.Worktree, "a.txt", "work\n")
	commit, err := commitWork(ctx, rs.run, "done", true)
	if err != nil {
		t.Fatal(err)
	}
	if files, _ := gitLine(ctx, rs.run.Worktree, "show", "--name-only", "--format=", commit); strings.Contains(files, ".claude") || strings.Contains(files, "kit") {
		t.Errorf("delivered %q", files)
	}
	if count := countSkills(rs.run.Dir); count != 1 {
		t.Errorf("skills=%d", count)
	}
	info := &wshrpc.OfficeProjectInfo{}
	if err := describeProject(ctx, &projectFolder{root: rs.run.Dir, isRepo: true}, info); err != nil {
		t.Fatal(err)
	}
	if strings.Join(info.Guides, " ") != ".claude/settings.json .claude/skills .claude/verify.sh" || strings.Join(info.Ignored, " ") != "kit/ notes/" {
		t.Errorf("guides=%v ignored=%v", info.Guides, info.Ignored)
	}
}
