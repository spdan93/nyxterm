# Project Explorer

File tree view for a project directory, registered as the `projectexplorer` block view.

The root comes from the block's `file` meta key (defaults to `~`) and `connection` selects local, SSH or WSL.

## Opening it

Click the "explorer" icon in the sidebar. In a tab without an explorer it builds the project layout around
the focused terminal (or the tab's first terminal): explorer on the top left, a small auxiliary terminal
below it, and that terminal on the right as the main (agent) terminal. The project directory is that
terminal's current directory, falling back to the tab directory. If the tab already has an explorer, it is focused.

From a terminal inside the project:

```sh
wsh createblock projectexplorer file="$PWD"
```

Or add a sidebar widget in `~/.config/waveterm/widgets.json`:

```json
{
  "project-explorer": {
    "icon": "folder-tree",
    "label": "explorer",
    "blockdef": {
      "meta": {
        "view": "projectexplorer",
        "file": "~/projects/my-app"
      }
    }
  }
}
```

## Behavior

- Directories load lazily on expand; very large directories are capped at 2000 entries.
- Double-click a file to open it in an editor block; later opens reuse that block. In the project layout the
  editor sits above the main terminal (`projectexplorer:target` meta), otherwise beside the explorer.
- The "Changes" tab lists Git changes (staged, unstaged, untracked, conflicts); clicking one opens its diff in
  the same editor block. The same `git status` poll drives the badges in the file tree.
- Right-click for "Open in New Block", copy relative/absolute path and "Open Terminal Here".
