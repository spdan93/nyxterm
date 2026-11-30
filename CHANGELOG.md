# Changelog

Each `## [version]` section becomes the notes of the GitHub release for that tag.

## [0.1.0] - 2026-11-30

First NyxTerm release, based on Wave Terminal v0.14.5.

### Projects and Git

- Project Explorer with a file tree, project-wide text search and saved projects that open as a ready-made tab.
- Changes tab: live status and diffs, stage/unstage, commit (with amend), pull, push, fetch and a branch picker.
- Inline blame and per-file history in the editor, with commit diffs.
- Dashboard tab with CPU and memory, processes and recent projects.

### Terminal

- Command palette (Cmd/Ctrl+P) for files, tabs, projects and commands, and a help window with every shortcut per platform.
- Cmd/Ctrl+click on `file:line` in terminal output opens the file at that line.
- Notifications when an AI agent in a terminal finishes or needs input, and an offer to resume the agent after reopening the app.
- Tabs are named after the terminal's directory until renamed.
- Nodyx dark and light themes (or follow the system), JetBrains Mono with ligatures.
- Faster with large terminal output and when opening several tabs in a row.

### Product

- New name, icon and data folders (`~/.config/nyxterm`): NyxTerm can live side by side with Wave Terminal.
- "Import settings from Wave Terminal" in the command palette.
- The app tells you when a new version is published, with the command to update.
- Wave AI, telemetry and Wave's update servers removed.
- Installers for macOS (Homebrew), Windows (scoop) and Linux (deb, rpm, AppImage, `install.sh`). See INSTALL.md.
