# Changelog

Each `## [version]` section becomes the notes of the GitHub release for that tag.

## [0.1.2] - 2026-12-01

Performance release.

- Opening several tabs quickly no longer freezes the window: new tabs show up right away while they finish loading in the background, and the spare tab pool refills faster.
- Each tab loads about 5 MB of JavaScript at startup instead of about 19 MB; the code editor and diagrams load only when used.
- Much lower idle CPU: the Dashboard's processes, CPU/memory and status widgets pause while their tab is in the background, Git status polls less when the app is unfocused and only re-renders on change, and the Projects list updates on events instead of polling.
- Tabs unused for 30 minutes (with no terminal output in the last 10) are unloaded to free memory and reload when opened.

## [0.1.1] - 2026-11-30

Security release.

- Sites opened in the Web widget no longer get the app's local access key, and the local server rejects connections from other origins.
- SSH connections are confined to their own blocks and files: a remote server can no longer run commands, read or write local files, read local terminals or change local blocks.
- Sites in the Web widget must ask before using the camera, microphone, location or notifications.
- Terminal links that are not web or mail links ask for confirmation before opening.
- OSC 52 clipboard writes now require the terminal to be focused by default.
- Hardened Electron (fuses, CSP, webview settings), Git reads, and updated Electron, Go and dependencies with known vulnerabilities.
- Releases now include build provenance; install.sh requires a valid checksum.

## [0.1.0] - 2026-11-30

First NyxTerm release.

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

- Own data folders (`~/.config/nyxterm`).
- The app tells you when a new version is published, with the command to update.
- No telemetry, no built-in AI and no cloud services: the only automatic connection is the new-version check on GitHub.
- Installers for macOS (Homebrew), Windows (scoop) and Linux (deb, rpm, AppImage, `install.sh`). See INSTALL.md.
