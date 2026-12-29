# Changelog

Each `## [version]` section becomes the notes of the GitHub release for that tag.

## [Unreleased]

- Office: a new lobby with three tabs, Home, Team and Project, and a living office. A whole day goes by in 30 minutes, with clouds, sun, moon and stars, or in real time if you choose it in Settings, and each office has its own furniture and plants.
- Office: 24 more avatars, and a builder to put one together by its parts, for people, robots, cats, foxes and aliens. In the room, each agent looks like the avatar. Creating or changing an agent only takes effect when you save it.
- Office: offices for any kind of work, from a ready-made model or from scratch. Every office has a main agent, who can create others when the goal needs them, within your limits. You can also ask to confirm each one.
- Office: start in any folder, even an empty one or one without commits. At the end, bring the work to your folder, open a pull request or keep the branch. Nothing is sent before you click.
- Office: you approve the plan, any change of the plan along the way and the delivery. For each goal you can let the team run commands, start without your ok on the plan or change direction by itself, each on its own.
- Office: your own environment works inside the office. The skills, hooks, rules and MCP servers of your account and of the project count for every agent, also the ones that Git ignores. You can turn the skills off or take a server away for one agent, and a tool that you haven't allowed yet still asks.
- Office: when one of your rules or hooks stops the team, the agent first does what it asks for. If that doesn't work, the main agent explains it to you and you decide, also when the team works on its own. Nobody turns a hook off or goes around it, and your answer reaches the agent in your exact words.
- Office: work only counts as done after your own end-of-turn checks passed, and the Git hooks of the project run before the tests and on the final commit. The report of each goal shows which hooks ran, how long they took and how often they objected.
- Office: the lobby shows the skills, hooks and MCP servers that your programs and the project bring to the team, and suggests skills for each agent. A server that comes with the project only runs after your ok.
- Office: besides the tests, the office runs the other checks of the project, such as lint, types and build, and a command for each criterion of the plan that can have one. It finds the commands of projects in JavaScript, Python, Go, Rust, .NET, Flutter, Java, PHP, Ruby, Elixir and Swift by itself.
- Office: a short path for small requests, where one agent plans, does and reports, and another one reviews. The main agent chooses the path by the size of the goal, and you can choose it yourself or change it when the plan arrives.
- Office: a folder with several repositories works as one project. One goal can change more than one of them, with one plan and one round of tests, and each repository that changed gets a commit with its own hooks, a branch and a pull request. You choose the repositories that take part.
- Office: share a team. Suggest it inside the project, so that whoever opens it can use the same agents, instructions and tools, or save it as a file and open it on another computer. Passwords never go along, everybody gets a copy of their own, and nobody has to use it.
- Office: the numbers of each goal, by step and by round: time, tokens, cost and why the work went back. The Project tab sums them up, to compare teams and models, and saves them as a spreadsheet. They stay on your computer.
- Office: the lobby warns when the plan of Claude Code or Codex is almost used up, and a goal can pause at the percentage that you choose. It goes on by itself when the plan renews, or waits for you. What you use outside of the Office counts too, as far as the programs tell.
- Office: several goals at once in the same project, a queue, and goals that come from GitHub issues.
- Office: projects on a server over SSH. The agents work on this computer, and the project's commands run on the server.
- Office: agents can't read `.env` files or push. The project's commands use the passwords, and the agents see the output without them. Only the main agent can ask for a change in a `.env`, and you type the values.
- Office: rules, notes and a map of the project's documents stay in a `.office` folder of the project. The team keeps the documents up to date, and only you approve new rules.
- Office: extra tools for each agent, such as Figma and a browser, and other tools that you add.
- Office: tests that already failed before the goal no longer block the delivery, stopped agents and login screens reach you, and "Free up space" in the lobby removes copies that you don't need anymore.
- Office: ClaudIA (CEO - Product Owner - Planner) runs the office and is the only one who speaks with you. She suggests who else each goal needs, and you confirm or change it. Each card says who is always there, who comes if needed and who she decides about, and you can block anyone you don't want called.
- Office: the tech lead can have up to two more developers and the frontend designer building at the same time, each on a separate copy of the project. The plan shows who does what. The project manager only joins when three or more build at once.
- Office: every goal ends with a complete report: what was done, how to try it, the decisions the team made and what was left out, next to the tests, cost and time. ClaudIA stays to answer your questions.
- Office: only the main agent and the tech lead can use subagents, and agents write to each other in short English to save tokens.
- Office: the reviewer answers each acceptance criterion with its evidence, and can't approve while one isn't met. You see the list before approving the delivery, with what couldn't be checked.
- Office: before you approve, the office itself points out possible passwords, deleted or skipped tests, files that run on their own, changed dependencies and large files. This uses no tokens.
- Office: every profile has clearer working rules, such as reproducing a bug before fixing it and confirming a problem before reporting it.
- Office: write rules for a project once and every team reads them. When you ask for a correction, you can keep it as a rule. The office also remembers the test and setup commands you chose.
- Office: a system notification tells you when the team needs you and you aren't looking at it. It follows the `term:notify` setting.
- Office: ready-made starting points for your own agents: security, performance, database, privacy and documentation.

## [1.1.0] - 2026-12-24

- Office: a team of coding agents that works on a goal inside NyxTerm. You write the goal, approve the plan and approve the delivery. The agents plan, write the code, run the project's tests and review the change on a separate copy of the project, and the result is a commit on its own branch. Nothing is merged or pushed.
- The team has at least a planner, a developer and a reviewer. Project Manager, CTO, CMO, COO, CPO, Architect and UI/UX designer can join, and you can edit every profile or create your own agents. Up to 8 agents work at the same time.
- A second developer can join when part of the work is independent, on another copy of the project. The office puts both parts together before the tests.
- Chat with the team during the work and after the delivery, and read the notes that agents leave for each other.
- Stop everything, resume later with the same conversations, and go back to earlier goals from the lobby.
- A meter shows tokens, time, memory, plan usage and the equivalent API cost, with an optional cost limit for each goal.
- Agents run in Claude Code, Codex or OpenCode, always the official program with your own login. "Find models" lists the models of each one.
- Autonomous mode is chosen for each goal. Claude Code reviews each command itself and Codex stays in its sandbox.
- Language in Settings: English, Portuguese or Spanish. The Office is translated; the rest of the app follows in a later version.

## [1.0.0] - 2026-12-17

- First stable release.
- Security: built with Go 1.26.12 and golang.org/x/net v0.64.0, which fix vulnerabilities in net/http and mime/multipart.

## [0.2.4] - 2026-12-16

- Windows: closing a web block before its page finished loading no longer shows "The WebView must be attached to the DOM" errors.

## [0.2.3] - 2026-12-08

- Agents panel: an agent that exits (normally or with Ctrl+C) leaves the panel right away instead of staying listed as done. An agent that exits with an error stays as an error until the next command in that terminal.

## [0.2.2] - 2026-12-07

- Open with NyxTerm: right-clicking a folder or file in Finder, Explorer or the Linux file managers shows "Open with NyxTerm" ("Abrir com NyxTerm" in Portuguese). A folder opens as a project in a new tab; a file opens its folder with the file in the editor. `nyxterm <folder>` and dropping a folder on the Dock icon work the same way. Turn it off with `"app:contextmenu": false` or from the command palette.
- "Update now" closes Settings and any other window in front before it starts the update, so the terminal running it (and its confirmation prompt) is visible right away.

## [0.2.1] - 2026-12-07

- What's new after an update: the first time NyxTerm opens after an update, a window lists what changed in every version since the one you used last. It works offline, and "What's New in NyxTerm" in the app menu opens it again.

## [0.2.0] - 2026-12-04

- Workspace templates: a `.nyxterm/workspace.json` in a repository sets how the project opens: explorer, terminals with their commands and folders, open files, the agent and environment variables. Anyone who clones the repository and opens it in NyxTerm gets the same setup.
- Before anything in a workspace template runs, NyxTerm shows the commands and asks whether you trust the repository. The answer is remembered per folder and asked again when the commands change. The agent never starts by itself: its terminal shows a "Start" button.
- Environment variables that change which program runs or what a shell or tool loads (`PATH`, prompts, pagers and editors, `DYLD_*`, `LD_*`, `XDG_*`, `GIT_*`, `LUA_*`, `NODE_OPTIONS`, `PYTHON*`, `VIMINIT`, proxies and similar) are ignored in workspace templates, as are values with `$(...)` or backticks. The trust dialog shows each variable with its value. The template's agent is reduced to a known agent's name.
- "Full autonomy" checkbox next to Start, "Continue last session" and "Pick a session" for agents: it starts the agent without permission prompts (`--dangerously-skip-permissions` for Claude Code, `--dangerously-bypass-approvals-and-sandbox` for Codex, `--yolo` for Gemini and Qwen, and the equivalent for aider, amp and cursor-agent). It is unchecked every time.
- Paths in a workspace template (files and terminal folders) must stay inside the project, also after following symlinks; anything else is ignored.
- "Export Layout as Workspace Template" (explorer menu and command palette) saves the current tab as `.nyxterm/workspace.json` and opens it for review. It saves the agent's name only (never permission flags), leaves out inline `VAR=value` prefixes and agents running in side terminals, keeps the env of an existing file and never copies env from your terminals. The exported file asks for trust on the next open like any other change.

## [0.1.8] - 2026-12-03

- Processes block: refresh interval is now 5 seconds by default, with 1, 2, 5, 7 and 10 second options. The interval you pick is saved and used by every processes block, also after restarting NyxTerm.

## [0.1.7] - 2026-12-03

- "Update now" button in the update notice: on macOS (Homebrew) and Linux the update runs in a NyxTerm terminal, then NyxTerm offers "Restart now". On Windows (scoop) "Quit and update" closes NyxTerm, updates it in a PowerShell window and opens it again. Other installs still show the command to copy.

## [0.1.6] - 2026-12-03

- Agents started through a shell alias now show up in the agents panel (for example `cy` for `claude --dangerously-skip-permissions` or `cx` for `codex`), in zsh and bash. Any alias works, not a fixed list.
- After Homebrew or apt installs a new version while NyxTerm is open, NyxTerm offers "Restart now" and warns if an agent is still working or waiting for you.
- The update check no longer fails with "GitHub returned 403": it reads the latest version from the releases page instead of the rate-limited GitHub API, and shows a clear message if it cannot check.
- README describes every NyxTerm feature.

## [0.1.5] - 2026-12-03

- Agents panel on the Dashboard: lists the AI agents running in your terminals across all workspaces, with their status (working, needs you, done or error), so you can see at a glance which one is waiting for an answer.
- Changes with several repositories: when the Explorer folder is not a Git repository but holds several (for example a folder with a frontend, a backend and a site), the Changes tab lists each repository with its branch, change count, Pull/Push/Fetch, commit box and staged/unstaged files. The Changes count and the file colors in the tree cover all of them. Repositories without changes start folded and are checked less often, to keep CPU low.

## [0.1.4] - 2026-12-02

Stability release.

- A tab whose page crashes reloads by itself, with its terminals still running. If the same tab crashes again and again, NyxTerm asks whether to reload or close it.
- A tab that stops responding shows "This tab is not responding" with Wait or Reload Tab, and the message goes away by itself if the tab recovers.
- If the NyxTerm backend stops, the window no longer disappears: a message explains what happened and offers Relaunch NyxTerm, Show Logs or Quit.
- An internal error in the app no longer closes it; NyxTerm keeps running and offers to relaunch.
- Crash reports are kept only on your computer, in the `crashdumps` folder next to the log (at most 10 crash dumps and about 2 MB of backend crash logs). "Show Logs and Crash Reports" in the app menu opens that folder.
- INSTALL.md explains what to do if the app freezes or closes, including the settings that turn off GPU acceleration.
- Homebrew cask uses `postflight_steps`, so `brew` no longer warns that the cask uses a deprecated `postflight` block.

## [0.1.3] - 2026-12-02

- Editor window with tabs: the "editor" button in the sidebar opens one editor above the agent terminal, and files opened from the Explorer (double click) or Changes open as tabs in it. Tabs show unsaved changes and can be closed, reordered and closed with Cmd/Ctrl+W.
- Several terminals in one window: the "+" in a terminal's header adds a terminal to the same window, with a list on the right named after what runs in each one (agent, command or shell). Drag a terminal out of the list or use "Move to Separate Window" to give it its own window.
- Explorer: one click on a folder name expands or collapses it.
- Update check: "Check for Updates" in Settings, and an automatic check when the app starts. When a new version exists, a screen shows the command to update it with a Copy button.
- Dialogs use the NyxTerm blue and have proper spacing.
- Terminals start clean after restarting the app: old shell output is no longer replayed above the new prompt, and the stored terminal history is cleared and compacted at startup.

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
