// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

type moveBook struct {
	lock  sync.Mutex
	wrong map[string]bool
}

func (mb *moveBook) add(text string) {
	mb.lock.Lock()
	defer mb.lock.Unlock()
	mb.wrong[text] = true
}

// runWithMoves fails when any of the tests took a goal through stages that don't follow each other.
func runWithMoves(m *testing.M) int {
	book := &moveBook{wrong: make(map[string]bool)}
	checkMove = func(run *wshrpc.OfficeRun, to string) {
		if !canMove(run.Stage, to) {
			book.add(describeMove(run.Stage, to) + "\n" + string(debug.Stack()))
		}
	}
	code := m.Run()
	for text := range book.wrong {
		fmt.Println(text)
		code = 1
	}
	return code
}

func TestEveryStageCanBeReached(t *testing.T) {
	reached := []string{""}
	for idx := 0; idx < len(reached); idx++ {
		for _, next := range stageMoves[reached[idx]] {
			if !slices.Contains(reached, next) {
				reached = append(reached, next)
			}
		}
	}
	for stage, next := range stageMoves {
		if !slices.Contains(reached, stage) {
			t.Errorf("nothing leads to %s", stage)
		}
		if len(next) == 0 {
			t.Errorf("%s has no way out", stage)
		}
	}
	if !slices.Contains(reached, wshrpc.OfficeStage_Done) || canMove(wshrpc.OfficeStage_Done, wshrpc.OfficeStage_Cancelled) {
		t.Error("the end is wrong")
	}
}

// what can take long: Git and other programs
var slowCalls = []string{"runGit", "runGitWith", "gitLine", "runTool", "listGitFiles", "exec.Command", "exec.CommandContext"}

type callList map[string]token.Pos

func callName(call *ast.CallExpr) string {
	switch fn := call.Fun.(type) {
	case *ast.Ident:
		return fn.Name
	case *ast.SelectorExpr:
		if pkg, ok := fn.X.(*ast.Ident); ok && pkg.Name == "exec" {
			return "exec." + fn.Sel.Name
		}
		return fn.Sel.Name
	}
	return ""
}

func returnsEffect(fn *ast.FuncDecl) bool {
	return fn.Type.Results != nil && slices.ContainsFunc(fn.Type.Results.List, func(field *ast.Field) bool {
		name, ok := field.Type.(*ast.Ident)
		return ok && name.Name == "effect"
	})
}

// The screen, the hooks and the tools of all agents of a goal wait for its lock, so a program must not run while it is
// held. This follows the names of the functions, from everything that runs with the lock to whatever starts a program.
func TestNothingSlowRunsWithTheLock(t *testing.T) {
	fset := token.NewFileSet()
	all, locked := make(map[string]callList), make(map[string]callList)
	var walk func(node ast.Node, owner string, into callList)
	walk = func(node ast.Node, owner string, into callList) {
		ast.Inspect(node, func(node ast.Node) bool {
			switch item := node.(type) {
			case *ast.GoStmt:
				return false
			case *ast.ReturnStmt:
				// a function that is returned is an effect, which runs later without the lock
				for _, result := range item.Results {
					if _, isLater := result.(*ast.FuncLit); !isLater {
						walk(result, owner, into)
					}
				}
				return false
			case *ast.FuncLit:
				isEffect := slices.ContainsFunc(item.Type.Params.List, func(field *ast.Field) bool {
					return slices.ContainsFunc(field.Names, func(name *ast.Ident) bool { return name.Name == "epoch" })
				})
				return !isEffect
			case *ast.CallExpr:
				name := callName(item)
				if name != "update" && name != "lockedUpdate" {
					into[name] = item.Pos()
					return true
				}
				for _, arg := range item.Args {
					if fn, ok := arg.(*ast.FuncLit); ok {
						inside := make(callList)
						locked[fmt.Sprintf("%s in %s", fset.Position(fn.Pos()), owner)] = inside
						walk(fn.Body, owner, inside)
					}
				}
				return false
			}
			return true
		})
	}
	files, _ := filepath.Glob("*.go")
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			calls := make(callList)
			walk(fn.Body, fn.Name.Name, calls)
			all[fn.Name.Name] = calls
			if returnsEffect(fn) || strings.HasSuffix(fn.Name.Name, "_nolock") {
				locked[fn.Name.Name] = calls
			}
		}
	}
	if len(locked) < 100 {
		t.Fatalf("only found %d places", len(locked))
	}
	var findSlow func(name string, seen map[string]bool) string
	findSlow = func(name string, seen map[string]bool) string {
		if slices.Contains(slowCalls, name) {
			return name
		}
		if seen[name] {
			return ""
		}
		seen[name] = true
		for next := range all[name] {
			if found := findSlow(next, seen); found != "" {
				return name + " > " + found
			}
		}
		return ""
	}
	for place, calls := range locked {
		for name, pos := range calls {
			if found := findSlow(name, make(map[string]bool)); found != "" {
				t.Errorf("%s: %s: %s", place, fset.Position(pos), found)
			}
		}
	}
}
