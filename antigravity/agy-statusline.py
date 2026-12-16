#!/usr/bin/env python3
"""AGY statusLine hook: syncs quota to Over9k usage cache and Herdr model label."""
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

raw = sys.stdin.read()
try:
    d = json.loads(raw)
except Exception:
    sys.exit(0)

# 1. Update Herdr terminal model label if running inside Herdr
m = d.get("model") or {}
raw_name = (m.get("display_name") or m.get("id") or "").strip()
eff = (m.get("effort") or "").strip().lower()
m_paren = re.search(r"\s*\((none|minimal|low|medium|high|xhigh|max|ultra)\)\s*$", raw_name, re.I)
if m_paren:
    if not eff:
        eff = m_paren.group(1).lower()
    raw_name = raw_name[:m_paren.start()].strip()
name = re.sub(r"^(Gemini|Claude)\s+", "", raw_name, flags=re.I).strip()

term = os.environ.get("HC_TERMINAL_ID")
if term and name:
    label = f"{name} · {eff}" if eff else name
    # HC_TERMINAL_ID can be inherited from a Claude lead (agy started from its shell): never label a Claude terminal.
    try:
        info = json.loads(subprocess.run(["hc", "get", term], capture_output=True, text=True, timeout=3).stdout)
    except Exception:
        info = {}
    fg = os.path.basename(((info.get("foreground") or {}).get("argv") or [""])[0])
    if info and fg != "claude" and (info.get("labels") or {}).get("model") != label:
        try:
            subprocess.run(["hc", "label", term, "model=" + label], capture_output=True, timeout=3)
        except Exception:
            pass

# Let herdr reopen this chat after a reboot.
session = d.get("conversation_id") or d.get("conversationId") or d.get("session_id")
if term and session:
    try:
        subprocess.run([sys.executable, os.path.expanduser("~/.claude/herdr-resume.py"), "agy", session], capture_output=True, timeout=5)
    except Exception:
        pass

# 2. Save quota to ~/.cache/over9k/usage/antigravity.json
quota = d.get("quota")
if isinstance(quota, dict) and quota:
    now = int(time.time())
    clean_quota = {}
    for k, v in quota.items():
        if not isinstance(v, dict):
            continue
        entry = {}
        if "remaining_fraction" in v and v["remaining_fraction"] is not None:
            entry["remaining_fraction"] = v["remaining_fraction"]
        reset_time = v.get("reset_time")
        reset_in = v.get("reset_in_seconds")
        if reset_time and not str(reset_time).startswith("1970-01-01"):
            entry["reset_time"] = reset_time
            if reset_in is not None and reset_in > 0:
                entry["reset_in_seconds"] = reset_in
            else:
                try:
                    dt = datetime.fromisoformat(str(reset_time).replace("Z", "+00:00"))
                    secs = int(dt.timestamp()) - now
                    if secs > 0:
                        entry["reset_in_seconds"] = secs
                except Exception:
                    pass
        elif reset_in is not None and reset_in > 0:
            entry["reset_in_seconds"] = reset_in
        clean_quota[k] = entry

    if clean_quota:
        out_dir = Path.home() / ".cache/over9k/usage"
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / "antigravity.json"
        plan = d.get("plan_tier")
        if not plan and out_file.exists():
            try:
                plan = json.loads(out_file.read_text()).get("plan")
            except Exception:
                plan = None
        payload = {"at": now, "plan": plan, "quota": clean_quota}
        tmp = out_dir / f"antigravity.json.{os.getpid()}.tmp"
        try:
            tmp.write_text(json.dumps(payload))
            os.replace(tmp, out_file)
        finally:
            tmp.unlink(missing_ok=True)
