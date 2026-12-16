#!/usr/bin/env python3
"""Statusline-Hook: haelt das Herdr-Modell-/Effort-Label live aktuell (liest die Statusline-JSON)."""
import json, os, subprocess, sys
raw = sys.stdin.read()
try:
    d = json.loads(raw)
except Exception:
    sys.exit(0)
m = d.get('model') or {}
name = (m.get('display_name') or m.get('id') or '').replace('Claude ', '').strip()
eff = ''
for k in ('effort', 'reasoning_effort', 'effort_level'):
    v = d.get(k)
    if isinstance(v, dict): v = v.get('level') or v.get('name')
    if isinstance(v, str) and v: eff = v; break

def report(key, label, cmd):
    cache = os.path.expanduser('~/.claude/.herdr-label-' + key.replace(':', '_').replace('/', '_'))
    try:
        old = open(cache).read()
    except Exception:
        old = ''
    if label != old:
        subprocess.run(cmd, capture_output=True, timeout=5)
        open(cache, 'w').write(label)

# Herdr app: the agents mod reads the terminal's "model" label.
term = os.environ.get('HC_TERMINAL_ID')
if term and name:
    label = name + (' · ' + eff if eff else '')
    # Compare with the live label, not a cache: other tools (agy) may have overwritten it.
    try:
        cur = (json.loads(subprocess.run(['hc', 'get', term], capture_output=True, text=True, timeout=3).stdout).get('labels') or {}).get('model')
    except Exception:
        cur = None
    if cur != label:
        subprocess.run(['hc', 'label', term, 'model=' + label], capture_output=True, timeout=5)
# Let herdr reopen this chat after a reboot.
if term and d.get('session_id'):
    subprocess.run([sys.executable, os.path.expanduser('~/.claude/herdr-resume.py'), 'claude', d['session_id']], capture_output=True, timeout=5)
# Old herdr CLI panes.
pane = os.environ.get('HERDR_PANE_ID')
if pane:
    label = ('claude · ' + name + (' ' + eff if eff else '')).strip()
    report(pane, label, ['herdr', 'pane', 'report-metadata', pane, '--source', 'herdr:model-label', '--display-agent', label])
# Plan limits for Herdr's usage rows (same file Over9k's own status line would write).
rl = d.get('rate_limits')
if rl:
    import time
    u = os.path.expanduser('~/.cache/over9k/usage')
    os.makedirs(u, exist_ok=True)
    with open(u + '/claude.json.tmp', 'w') as f:
        json.dump({'at': int(time.time()), 'five_hour': rl.get('five_hour'), 'seven_day': rl.get('seven_day')}, f)
    os.replace(u + '/claude.json.tmp', u + '/claude.json')
try:
    open(os.path.expanduser('~/.claude/.statusline-sample.json'), 'w').write(raw[:4000])
except Exception:
    pass
