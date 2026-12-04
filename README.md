# herdr-design

1:1 copy of our team's Herdr desktop look: Firstmate workers as branches under their lead, compact sidebar, usage bar (5-hour + weekly), working/idle/blocked agent icons, repo avatars, fonts.

## Install 🚀

```bash
curl -fsSL https://raw.githubusercontent.com/notlown/herdr-design/main/install.py | python3 -
```

Then quit Herdr (Cmd+Q), reopen it, and restart running agent sessions.

AI agent doing this for you? Point it at [AGENTS.md](AGENTS.md).

## What it does

1. **Checks versions.** Icons, repo avatars and tree lines ship with the app, so you need at least what we run: Herdr.app `0.1.19`, herdr CLI `0.9.1`. It stops with a clear error otherwise.
2. **Writes the config** into `~/.config/herdr/config-gpui.local.toml` (honors `$XDG_CONFIG_HOME`), after a timestamped backup:
   - `agents_placement = "nested"`: agents hang as branches under the workspace they run in. Firstmate workers run as tabs in the Firstmate workspace, so they appear under Firstmate.
   - `layout = "compact"`, font sizes 10/12/10, Apple symbol fallback fonts (macOS)
   - `[usage]` Claude only, `[status_bar] usage = "detailed"` (5-hour and weekly window)
   - Your other keys stay. Ours win where both set the same key.
3. **Installs status hooks** (`herdr integration install`) for Claude Code, Kimi Code and Devin, each only if that CLI is installed. These drive the working/idle/blocked icons.
4. **Installs the Captain's Deck plugin** (`deimantasnork/captains-deck`), the Firstmate kanban.

## What it does not touch

- API keys and sign-ins. Herdr never reads them from config files; usage numbers come from your own Claude login.
- Your workspaces, tabs and their names (machine-specific session state).
- Firstmate itself. Without it there are no workers to nest. Install it from [kunchenguid/firstmate](https://github.com/kunchenguid/firstmate).

## Undo

```bash
cp ~/.config/herdr/config-gpui.local.toml.bak-<timestamp> ~/.config/herdr/config-gpui.local.toml
```

## Stack / structure

- `install.py`: standard-library Python 3, no dependencies. The design lives in its `DESIGN` string.
- `AGENTS.md`: step-by-step for an AI agent, with verification.
