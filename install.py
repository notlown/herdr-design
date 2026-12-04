#!/usr/bin/env python3
"""Apply the team's herdr GUI sidebar look to ~/.config/herdr/config-gpui.local.toml.

Only touches the keys below. [usage], [status_bar], API keys and everything else stay as they are.
Usage: python3 install.py [path-to-config-gpui.local.toml]
"""
import os, re, shutil, sys, time

TOP = {"agents_placement": '"nested"', "layout": '"compact"'}
TABLES = {"sidebar": {"size": "10"}, "terminal": {"size": "12"}, "ui": {"size": "10"}}
if sys.platform == "darwin":  # macOS fonts for the task-list glyphs
    TABLES["terminal"]["fallback"] = '["Apple Symbols", "Apple Color Emoji"]'

path = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/.config/herdr/config-gpui.local.toml")
lines = open(path).read().splitlines() if os.path.exists(path) else []
if lines:
    backup = f"{path}.bak-{time.strftime('%Y%m%d-%H%M%S')}"
    shutil.copy2(path, backup)
    print("Backup:", backup)

key_re = re.compile(r"^\s*([A-Za-z0-9_-]+)\s*=")
table_re = re.compile(r"^\s*\[([^\]]+)\]\s*$")
out, table, seen = [], None, set()
for line in lines:
    m = table_re.match(line)
    if m:
        table = m.group(1).strip()
    k = key_re.match(line)
    if k:
        key = k.group(1)
        # Top-level keys: drop wherever they are (also when misplaced under a table); re-added at the top.
        if key == "agents_placement" or (key == "layout" and table != "ui"):
            continue
        want = TABLES.get(table, {})
        if key in want:
            line = f"{key} = {want[key]}"
            seen.add((table, key))
    out.append(line)

# Add missing table keys right after their header, or append the table.
for t, keys in TABLES.items():
    missing = [f"{k} = {v}" for k, v in keys.items() if (t, k) not in seen]
    if not missing:
        continue
    hdr = next((i for i, l in enumerate(out) if (m := table_re.match(l)) and m.group(1).strip() == t), None)
    if hdr is None:
        out += ["", f"[{t}]", *missing]
    else:
        out[hdr + 1:hdr + 1] = missing

text = "\n".join([f"{k} = {v}" for k, v in TOP.items()] + ([""] if out else []) + out) + "\n"

try:
    import tomllib  # Python 3.11+
    data = tomllib.loads(text)
    assert data["agents_placement"] == "nested" and data["layout"] == "compact"
except ModuleNotFoundError:
    print("Note: Python < 3.11, TOML check skipped (herdr reports errors itself).")

open(path, "w").write(text)
print("Done:", path, "- the GUI reloads it automatically.")
