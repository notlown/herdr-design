#!/usr/bin/env python3
"""Fetch Antigravity quota via `agy usage --json` and write Over9k cache."""
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

agy_bin = shutil.which("agy")
if not agy_bin:
    for cand in ("/opt/homebrew/bin/agy", "/usr/local/bin/agy", str(Path.home() / ".local/bin/agy")):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            agy_bin = cand
            break
if not agy_bin:
    sys.exit(0)

try:
    res = subprocess.run([agy_bin, "usage", "--json"], capture_output=True, text=True, timeout=45)
except Exception:
    sys.exit(0)

if res.returncode != 0 or not res.stdout.strip():
    sys.exit(0)

try:
    data = json.loads(res.stdout)
except Exception:
    sys.exit(0)

groups = ((data.get("command") or {}).get("data") or {}).get("groups") or []
now = int(time.time())
quota = {}
for g in groups:
    for b in g.get("buckets") or []:
        bid = b.get("id")
        if not bid:
            continue
        entry = {"remaining_fraction": b.get("remaining_fraction", 1.0)}
        rt = b.get("reset_time")
        if rt and not str(rt).startswith("1970-01-01"):
            entry["reset_time"] = rt
            try:
                dt = datetime.fromisoformat(str(rt).replace("Z", "+00:00"))
                secs = int(dt.timestamp()) - now
                if secs > 0:
                    entry["reset_in_seconds"] = secs
            except Exception:
                pass
        quota[bid] = entry

if not quota:
    sys.exit(0)

out_dir = Path.home() / ".cache/over9k/usage"
out_dir.mkdir(parents=True, exist_ok=True)
out_file = out_dir / "antigravity.json"
plan = None
if out_file.exists():
    try:
        plan = json.loads(out_file.read_text()).get("plan")
    except Exception:
        plan = None

payload = {"at": now, "plan": plan, "quota": quota}
tmp = out_dir / "antigravity.json.tmp"
tmp.write_text(json.dumps(payload))
os.replace(tmp, out_file)
print(json.dumps(payload))
