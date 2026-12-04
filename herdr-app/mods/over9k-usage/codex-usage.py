"""Only emit account limit counters from recent Codex token-count events."""
import json
import os
from pathlib import Path

root = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "sessions"
days = sorted(root.glob("[0-9]*/[0-9]*/[0-9]*"), reverse=True)[:2]
files = sorted((f for day in days for f in day.glob("*.jsonl")), key=lambda f: f.stat().st_mtime, reverse=True)
for path in files[:12]:
    with path.open("rb") as stream:
        stream.seek(max(0, path.stat().st_size - 4 * 1024 * 1024))
        for line in reversed(stream.read().splitlines()):
            if b'"rate_limits"' not in line: continue
            try: event = json.loads(line)
            except ValueError: continue
            payload = event.get("payload")
            if not isinstance(payload, dict) or payload.get("type") != "token_count": continue
            limits = payload.get("rate_limits") or {}
            if limits.get("limit_id") not in (None, "codex"): continue
            if limits.get("primary") or limits.get("secondary"):
                print(json.dumps(dict(plan=limits.get("plan_type"), primary=limits.get("primary"), secondary=limits.get("secondary"))))
                raise SystemExit
