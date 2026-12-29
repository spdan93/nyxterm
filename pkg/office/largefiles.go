// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/google/uuid"
	"github.com/spdan93/nyxterm/pkg/office/officeguard"
	"github.com/spdan93/nyxterm/pkg/wavebase"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
)

// Git keeps every version of a file forever, which is too much for videos and the like. Their versions are in a folder
// of the office instead, where the same content is there only once, and the goal notes which one belongs to it.

const (
	maxGitFileSize = 10 * 1024 * 1024
	versionsDir    = "versions"
)

func getVersionsDir() string {
	return filepath.Join(wavebase.GetHomeDir(), worktreeRootName, versionsDir)
}

func versionPath(hash string) string {
	return filepath.Join(getVersionsDir(), hash[:2], hash)
}

type fileStamp struct {
	size  int64
	mtime int64
}

type hashCacheType struct {
	lock   sync.Mutex
	stamps map[string]fileStamp
	hashes map[string]string
}

// reading a video takes long, and it rarely changed since the last time
var hashCache = &hashCacheType{stamps: make(map[string]fileStamp), hashes: make(map[string]string)}

func (hc *hashCacheType) get(path string, stamp fileStamp) string {
	hc.lock.Lock()
	defer hc.lock.Unlock()
	if hc.stamps[path] != stamp {
		return ""
	}
	return hc.hashes[path]
}

func (hc *hashCacheType) set(path string, stamp fileStamp, hash string) {
	hc.lock.Lock()
	defer hc.lock.Unlock()
	hc.stamps[path] = stamp
	hc.hashes[path] = hash
}

// hashFile returns an empty hash for a file that isn't there.
func hashFile(path string) (string, int64, error) {
	finfo, err := os.Lstat(path)
	if os.IsNotExist(err) {
		return "", 0, nil
	}
	if err != nil {
		return "", 0, err
	}
	if !finfo.Mode().IsRegular() {
		return "", 0, fmt.Errorf("%s isn't a regular file", path)
	}
	stamp := fileStamp{size: finfo.Size(), mtime: finfo.ModTime().UnixNano()}
	if hash := hashCache.get(path, stamp); hash != "" {
		return hash, stamp.size, nil
	}
	file, err := os.Open(path)
	if err != nil {
		return "", 0, err
	}
	defer file.Close()
	sum := sha256.New()
	if _, err := io.Copy(sum, file); err != nil {
		return "", 0, err
	}
	hash := hex.EncodeToString(sum.Sum(nil))
	hashCache.set(path, stamp, hash)
	return hash, stamp.size, nil
}

// placeCopy never leaves half a file at the target. Where the disk can do it, the copy takes no space of its own.
func placeCopy(from string, to string, perm os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(to), 0755); err != nil {
		return err
	}
	temp := filepath.Join(filepath.Dir(to), "."+uuid.NewString()+".tmp")
	defer os.Remove(temp)
	if err := cloneFile(from, temp); err != nil {
		os.Remove(temp)
		if err := copyFile(from, temp, perm); err != nil {
			return err
		}
	}
	if err := os.Chmod(temp, perm); err != nil {
		return err
	}
	return os.Rename(temp, to)
}

func storeVersion(path string) (string, int64, error) {
	hash, size, err := hashFile(path)
	if err != nil || hash == "" || fileExists(versionPath(hash)) {
		return hash, size, err
	}
	return hash, size, placeCopy(path, versionPath(hash), 0600)
}

func storeBaseFiles(root string, names []string) ([]*wshrpc.OfficeLargeFile, error) {
	var rtn []*wshrpc.OfficeLargeFile
	for _, name := range names {
		hash, size, err := storeVersion(filepath.Join(root, filepath.FromSlash(name)))
		if err != nil {
			return nil, err
		}
		if hash != "" {
			rtn = append(rtn, &wshrpc.OfficeLargeFile{Path: name, Base: hash, Hash: hash, Size: size})
		}
	}
	return rtn, nil
}

func getLarge(files []*wshrpc.OfficeLargeFile, name string) *wshrpc.OfficeLargeFile {
	for _, file := range files {
		if file.Path == name {
			return file
		}
	}
	return nil
}

func largePaths(run *wshrpc.OfficeRun) []string {
	var rtn []string
	for _, file := range run.Large {
		rtn = append(rtn, file.Path)
	}
	return rtn
}

// findLarge lists the files of the work that Git doesn't take: the known ones, and new ones that are too big.
func findLarge(ctx context.Context, run *wshrpc.OfficeRun) ([]string, error) {
	rtn := largePaths(run)
	names, err := listGitFiles(ctx, run.Worktree, "ls-files", "-z", "--others", "--exclude-standard", "--full-name", ":/")
	if err != nil {
		return nil, err
	}
	for _, name := range names {
		if slices.Contains(rtn, name) || isGenerated(run, name) {
			continue
		}
		if finfo, err := os.Lstat(filepath.Join(run.Worktree, filepath.FromSlash(name))); err == nil && finfo.Mode().IsRegular() && finfo.Size() > maxGitFileSize {
			rtn = append(rtn, name)
		}
	}
	return rtn, nil
}

// readLarge stores what the large files are now, and returns the list with it.
func readLarge(ctx context.Context, run *wshrpc.OfficeRun) ([]*wshrpc.OfficeLargeFile, error) {
	names, err := findLarge(ctx, run)
	if err != nil {
		return nil, err
	}
	var rtn []*wshrpc.OfficeLargeFile
	for _, name := range names {
		item := &wshrpc.OfficeLargeFile{Path: name}
		if known := getLarge(run.Large, name); known != nil {
			item.Base, item.Brought = known.Base, known.Brought
		}
		if item.Hash, item.Size, err = storeVersion(filepath.Join(run.Worktree, filepath.FromSlash(name))); err != nil {
			return nil, err
		}
		if item.Hash != "" || item.Base != "" {
			rtn = append(rtn, item)
		}
	}
	return rtn, nil
}

func changedLarge(run *wshrpc.OfficeRun) []*wshrpc.OfficeLargeFile {
	return slices.DeleteFunc(slices.Clone(run.Large), func(item *wshrpc.OfficeLargeFile) bool { return item.Hash == item.Base })
}

func setLargeFile(root string, file *wshrpc.OfficeLargeFile, hash string) error {
	path := filepath.Join(root, filepath.FromSlash(file.Path))
	current, _, err := hashFile(path)
	if err != nil || current == hash {
		return err
	}
	if hash == "" {
		return os.Remove(path)
	}
	if !fileExists(versionPath(hash)) {
		return fmt.Errorf("the stored version of %s is gone", file.Path)
	}
	return placeCopy(versionPath(hash), path, 0644)
}

// placeLarge puts the large files of a goal into its copy.
func placeLarge(run *wshrpc.OfficeRun) error {
	var errs []error
	for _, file := range run.Large {
		errs = append(errs, setLargeFile(run.Worktree, file, file.Hash))
	}
	return errors.Join(errs...)
}

// takeLargeAway makes room in the copy for another goal. Every version is stored already.
func takeLargeAway(run *wshrpc.OfficeRun) {
	for _, file := range run.Large {
		path := filepath.Join(run.Worktree, filepath.FromSlash(file.Path))
		if hash, _, err := hashFile(path); err == nil && hash != "" && fileExists(versionPath(hash)) {
			os.Remove(path)
		}
	}
}

// joinLarge brings the large files of another copy into the main one. When both changed the same file, the second version
// is put next to the first.
func joinLarge(ctx context.Context, run *wshrpc.OfficeRun, copyRun *wshrpc.OfficeRun, agentId string) (added []*wshrpc.OfficeLargeFile, twice []string, err error) {
	mine, err := readLarge(ctx, run)
	if err != nil {
		return nil, nil, err
	}
	theirs, err := readLarge(ctx, copyRun)
	if err != nil {
		return nil, nil, err
	}
	for _, file := range theirs {
		if file.Hash == file.Base {
			continue
		}
		own := getLarge(mine, file.Path)
		target := &wshrpc.OfficeLargeFile{Path: file.Path, Base: file.Base, Hash: file.Hash, Size: file.Size}
		if own != nil && own.Hash != own.Base && own.Hash != file.Hash {
			if file.Hash == "" {
				continue
			}
			ext := filepath.Ext(file.Path)
			target = &wshrpc.OfficeLargeFile{Path: strings.TrimSuffix(file.Path, ext) + "." + agentId + ext, Hash: file.Hash, Size: file.Size}
			twice = append(twice, target.Path)
		}
		if err := setLargeFile(run.Worktree, target, target.Hash); err != nil {
			return nil, nil, err
		}
		added = append(added, target)
	}
	return added, twice, nil
}

func makeLargeSection(run *wshrpc.OfficeRun) []string {
	var items []string
	for _, file := range run.Large {
		state := "from the user"
		switch {
		case file.Hash == "":
			state = "deleted by the team"
		case file.Base == "":
			state = "made by the team"
		case file.Hash != file.Base:
			state = "changed by the team"
		}
		items = append(items, fmt.Sprintf("%s (%d MB), %s", file.Path, file.Size/(1024*1024), state))
	}
	if len(items) == 0 {
		return nil
	}
	return []string{"# Large files\nThe office keeps these outside of Git, so git diff doesn't show them. They are part of the delivery like any other file:\n" + bulletList(items)}
}

// listIgnored finds the results for the delivery that are in a place that the project keeps out of Git, such as a rendered
// video. A file with passwords is never one of them.
func listIgnored(ctx context.Context, dir string, names []string) []string {
	var specs []string
	for _, name := range cleanList(names) {
		name = strings.TrimSuffix(strings.TrimPrefix(filepath.ToSlash(name), "./"), "/")
		if filepath.IsLocal(filepath.FromSlash(name)) {
			specs = append(specs, ":(top,literal)"+name)
		}
	}
	if len(specs) == 0 {
		return nil
	}
	args := append([]string{"ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--full-name", "--"}, specs...)
	files, err := listGitFiles(ctx, dir, args...)
	if err != nil {
		return nil
	}
	var rtn []string
	known := &wshrpc.OfficeRun{Generated: allPatterns()}
	for _, name := range files {
		finfo, err := os.Lstat(filepath.Join(dir, filepath.FromSlash(name)))
		if err != nil || !finfo.Mode().IsRegular() || isGenerated(known, name) || officeguard.IsEnvFile(filepath.Base(name)) {
			continue
		}
		rtn = append(rtn, name)
	}
	return rtn
}

func keepIgnored(run *wshrpc.OfficeRun, files []string) {
	for _, name := range files {
		if getLarge(run.Large, name) == nil {
			run.Large = append(run.Large, &wshrpc.OfficeLargeFile{Path: name})
		}
	}
}
