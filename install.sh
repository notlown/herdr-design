#!/bin/sh
# Install the team's Herdr app look: custom mods, the main-projects layout, and the
# Claude Code status-line hook that feeds model labels and usage rows.
# Backs up everything it replaces. Never touches API keys or sign-ins.
set -eu

src=$(cd "$(dirname "$0")" && pwd)
app="$HOME/.config/herdr-app"
backup="$app/backup-herdr-design-$(date +%Y%m%d-%H%M%S)"

[ -d "$app/mods" ] || { echo "ERROR: $app/mods missing. Install the Herdr app, open it once, quit it, run this again." >&2; exit 1; }
if pgrep -xq Herdr; then
  echo "ERROR: Herdr is running and would overwrite the layout choice. Quit it (Cmd+Q), then run this again." >&2; exit 1
fi
command -v python3 >/dev/null || { echo "ERROR: python3 missing." >&2; exit 1; }

# 1. Backup what gets replaced
mkdir -p "$backup/mods" "$backup/layouts/.state"
for m in over9k-usage project-agents project-spaces; do
  [ -d "$app/mods/$m" ] && cp -R "$app/mods/$m" "$backup/mods/"
done
for f in layouts/main-projects.json layouts/.state/main-projects.json shared.json; do
  [ -f "$app/$f" ] && cp "$app/$f" "$backup/$f"
done
[ -f "$HOME/.claude/settings.json" ] && cp "$HOME/.claude/settings.json" "$backup/claude-settings.json"
echo "Backup: $backup"

# 2. Mods and layout (generated favicon caches are rebuilt by the app)
mkdir -p "$app/layouts/.state"
for m in over9k-usage project-agents project-spaces; do
  rm -rf "$app/mods/$m"
  cp -R "$src/herdr-app/mods/$m" "$app/mods/$m"
done
cp "$src/herdr-app/layouts/main-projects.json" "$app/layouts/"
cp "$src/herdr-app/layouts/.state/main-projects.json" "$app/layouts/.state/"

# 3. Select the layout and grouped agents; every other key (your usage setup, projects) stays
python3 - "$app/shared.json" <<'EOF'
import json, os, sys
p = sys.argv[1]
d = json.load(open(p)) if os.path.exists(p) else {}
d.update({"layout": "main-projects", "agents.sort": "grouped"})
json.dump(d, open(p, "w"))
EOF

# 4. Claude Code status line: model/effort labels on agent rows and plan usage rows.
#    Wraps your existing status line instead of replacing it.
mkdir -p "$HOME/.claude"
cp "$src/claude/herdr-model-label.py" "$src/claude/herdr-resume.py" "$HOME/.claude/"
mkdir -p "$HOME/.config/opencode/plugins"
cp "$src/opencode/herdr-resume.js" "$HOME/.config/opencode/plugins/"
[ -f "$app/programs.json" ] && cp "$app/programs.json" "$backup/" || cp "$src/herdr-app/programs.json" "$app/"
python3 - "$HOME/.claude/settings.json" "$HOME/.claude/herdr-statusline-wrap.sh" <<'EOF'
import json, os, sys
settings, wrap = sys.argv[1], sys.argv[2]
d = json.load(open(settings)) if os.path.exists(settings) else {}
prev = (d.get("statusLine") or {}).get("command", "")
if "herdr-model-label" in prev or "herdr-statusline-wrap" in prev:
    print("Status line: already wired")
    sys.exit(0)
lines = ["#!/bin/sh", "in=$(cat)", "export HERDR_AGENT_PARENT=$PPID",
         "printf '%s' \"$in\" | python3 \"$HOME/.claude/herdr-model-label.py\" >/dev/null 2>&1 &"]
lines.append(f"printf '%s' \"$in\" | {prev}" if prev else "true")
open(wrap, "w").write("\n".join(lines) + "\n")
d["statusLine"] = {**(d.get("statusLine") or {}), "type": "command", "command": f"sh {wrap}"}
json.dump(d, open(settings, "w"), indent=2)
print("Status line: wired" + (f" (your previous one still runs: {prev})" if prev else ""))
EOF

echo "Done. Open Herdr. Restart running Claude Code sessions so the status line loads."
echo "Undo: copy the files from $backup back into $app (and claude-settings.json to ~/.claude/settings.json)."
