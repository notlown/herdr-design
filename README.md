# herdr-design

Our team's herdr GUI look in one command: compact sidebar, agents nested as a tree under their workspace, and matching font sizes.

## Install 🚀

```bash
curl -fsSL https://raw.githubusercontent.com/notlown/herdr-design/main/install.py | python3 -
```

The app reloads the config automatically. If the sidebar does not change, quit Herdr (Cmd+Q) and reopen it.

## What it changes

Only these keys in `~/.config/herdr/config-gpui.local.toml`:

```toml
agents_placement = "nested"   # agents as branches under their workspace
layout = "compact"

[sidebar]
size = 10

[terminal]
size = 12
fallback = ["Apple Symbols", "Apple Color Emoji"]   # macOS only

[ui]
size = 10
```

Everything else stays: `[usage]`, `[status_bar]`, API keys, your own settings. A timestamped backup (`config-gpui.local.toml.bak-*`) is written first. Keys that were misplaced under another table are moved to the right place.

## Requirements

- The Herdr **desktop app** (Herdr.app, we run 0.1.19), opened at least once. The terminal-only `herdr` has no GUI sidebar and ignores these files. The installer stops with a clear error if the app is missing or too old.
- Honors `$XDG_CONFIG_HOME` (default `~/.config`).
- Python 3 (3.11+ also validates the TOML before writing).

## Undo

```bash
cp ~/.config/herdr/config-gpui.local.toml.bak-<timestamp> ~/.config/herdr/config-gpui.local.toml
```

## Stack / structure

- `install.py`: standard-library Python, no dependencies.
