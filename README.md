# herdr-design

Our team's Herdr app look, 1:1: Firstmate leads with their workers as branches, project spaces with favicons, the Over9k usage rows (5-hour + weekly), model/effort labels on every agent row.

## Install 🚀

Quit Herdr (Cmd+Q) first, then:

```bash
git clone --depth 1 https://github.com/notlown/herdr-design /tmp/herdr-design && sh /tmp/herdr-design/install.sh
```

Open Herdr again and restart running Claude Code sessions.

AI agent doing this for you? Point it at [AGENTS.md](AGENTS.md).

## What it installs

The Herdr app (`Herdr.app`) draws its UI from `~/.config/herdr-app/layouts/` and `mods/`. This repo ships the custom ones:

| Path | What it does |
|---|---|
| `herdr-app/mods/project-agents/` | Agents list: Firstmate leads with their workers nested as branches, role icons, model labels |
| `herdr-app/mods/project-spaces/` | Spaces list per project, with each project's favicon (`favicon.py`) |
| `herdr-app/mods/over9k-usage/` | Usage rows: Claude 5-hour and weekly limits, Codex, API spend (MIT, Over9k authors) |
| `herdr-app/layouts/main-projects.json` (+ `.state/`) | The layout that puts them together, with our sidebar sizes |
| `claude/herdr-model-label.py` | Claude Code status-line hook: model/effort label per agent and the plan limits for the usage rows |
| `herdr-app/programs.json` | Maps Firstmate's `firstmate-opencode` and `firstmate-agy` to their icons (installed only if you have none) |
| `claude/herdr-resume.py` | Reports each chat's resume command to herdr-core (OSC 7577), so chats reopen after a reboot; check with `--selftest` |
| `opencode/herdr-resume.js` | OpenCode plugin that calls it |
| `antigravity/agy-statusline.py` | Antigravity status line that calls it; not installed by `install.sh`, set it as `statusLine` in `~/.gemini/antigravity-cli/settings.json` |

Usage rows: Claude, Antigravity, OpenCode Go. Codex is hidden; set `usageCodex: true` in the shared `sidebar.options` to show it.

`install.sh` then:
- sets `"layout": "main-projects"` and `"agents.sort": "grouped"` in `~/.config/herdr-app/shared.json`, keeping every other key;
- wraps your existing Claude Code status line in `~/.claude/herdr-statusline-wrap.sh`, so yours keeps running.

## Safe by design

- Backup of everything it replaces in `~/.config/herdr-app/backup-herdr-design-<timestamp>/` (incl. `~/.claude/settings.json`).
- API keys stay where they are: the usage mod reads e.g. `EXPLABS_API_KEY` from your own environment. Nothing in this repo contains a key.
- Refuses to run while Herdr is open (it would overwrite the layout choice) or before the app was opened once.

## Requirements

- macOS, Herdr app (built on 0.1.19, colleague runs 0.1.20), Python 3, `jq` only for Over9k's optional extras.
- Firstmate ([kunchenguid/firstmate](https://github.com/kunchenguid/firstmate)) for workers to exist.

## Undo

Copy the files from the backup folder back into `~/.config/herdr-app/` and `claude-settings.json` to `~/.claude/settings.json`.

## Update this repo from our machine

```bash
for m in over9k-usage project-agents project-spaces; do rsync -a --delete --exclude gpui-kit.d.ts --exclude icons --exclude '*.bak*' ~/.config/herdr-app/mods/$m herdr-app/mods/; done
cp ~/.config/herdr-app/layouts/main-projects.json herdr-app/layouts/
cp ~/.config/herdr-app/layouts/.state/main-projects.json herdr-app/layouts/.state/
cp ~/.claude/herdr-model-label.py ~/.claude/herdr-resume.py claude/
cp ~/.config/opencode/plugins/herdr-resume.js opencode/
cp ~/.gemini/antigravity-cli/agy-statusline.py antigravity/
cp ~/.config/herdr-app/programs.json herdr-app/
```
