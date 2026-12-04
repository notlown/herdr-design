# herdr-design

Our team's herdr GUI look in one command: compact sidebar, agents nested as a tree under their workspace, and matching font sizes.

## Install 🚀

```bash
curl -fsSL https://raw.githubusercontent.com/notlown/herdr-design/main/install.py | python3 -
```

The GUI reloads the config automatically. Nothing else to do.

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

- herdr GUI with `agents_placement` support. Check: `grep agents_placement ~/.config/herdr/config-gpui.toml`. No output means update herdr first.
- Python 3 (3.11+ also validates the TOML before writing).

## Undo

```bash
cp ~/.config/herdr/config-gpui.local.toml.bak-<timestamp> ~/.config/herdr/config-gpui.local.toml
```

## Stack / structure

- `install.py`: standard-library Python, no dependencies.
