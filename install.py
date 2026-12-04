#!/usr/bin/env python3
"""Replicate our team's Herdr desktop look 1:1: sidebar tree, usage bar, agent status icons.

Usage: curl -fsSL https://raw.githubusercontent.com/notlown/herdr-design/main/install.py | python3 -
       python3 install.py [path-to-config-gpui.local.toml]   # path only for testing

Never touches API keys or sign-ins: Herdr does not read those from config files.
Your other keys in config-gpui.local.toml stay; ours win where both set the same key.
"""
import os, plistlib, re, shutil, subprocess, sys, time

MIN_APP, MIN_CLI = (0, 1, 19), (0, 9, 1)  # versions this design was taken from

# 1:1 copy of our ~/.config/herdr/config-gpui.local.toml (comments dropped).
DESIGN = """
agents_placement = "nested"
layout = "compact"

[sidebar]
size = 10

[terminal]
size = 12
fallback = ["Apple Symbols", "Apple Color Emoji"]

[ui]
size = 10

[usage]
show = true
show_providers = ["claude"]
hide_providers = ["codex", "openai", "kimi", "moonshot"]

[status_bar]
usage = "detailed"
"""
# Agent CLIs whose hooks drive the working/idle/blocked icons; installed when the CLI exists.
INTEGRATIONS = {"claude": "claude", "kimi": "kimi", "devin": "devin"}
PLUGIN = "deimantasnork/captains-deck"  # Firstmate kanban (Captain's Deck)

key_re = re.compile(r"^\s*([A-Za-z0-9_-]+)\s*=\s*(.*?)\s*$")
table_re = re.compile(r"^\s*\[([^\]]+)\]\s*$")
NESTED_OK = {"ui": {"layout"}}  # [ui] layout is a different, legit key


def ver(s):
    return tuple(int(x) for x in re.findall(r"\d+", s)[:3])


def parse(text):
    top, tables, t = {}, {}, None
    for line in text.splitlines():
        if m := table_re.match(line):
            t = m.group(1).strip()
            tables.setdefault(t, {})
        elif (k := key_re.match(line)) and not line.lstrip().startswith("#"):
            (tables[t] if t else top)[k.group(1)] = k.group(2)
    return top, tables


def merge(lines, top, tables):
    out, table, seen = [], None, set()
    for line in lines:
        if m := table_re.match(line):
            table = m.group(1).strip()
        k = key_re.match(line)
        if k and not line.lstrip().startswith("#"):
            key = k.group(1)
            # Top-level keys: drop at top level and where earlier attempts misplaced them; re-added first.
            if key in top and (table is None or key not in NESTED_OK.get(table, ())):
                continue
            if key in tables.get(table, {}):
                line = f"{key} = {tables[table][key]}"
                seen.add((table, key))
        out.append(line)
    for t, keys in tables.items():
        missing = [f"{k} = {v}" for k, v in keys.items() if (t, k) not in seen]
        if not missing:
            continue
        hdr = next((i for i, l in enumerate(out) if (m := table_re.match(l)) and m.group(1).strip() == t), None)
        if hdr is None:
            out += ["", f"[{t}]", *missing]
        else:
            out[hdr + 1:hdr + 1] = missing
    return "\n".join([f"{k} = {v}" for k, v in top.items()] + ([""] if out else []) + out) + "\n"


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    print(f"  {' '.join(cmd)} -> {'ok' if r.returncode == 0 else 'FAILED: ' + (r.stderr or r.stdout).strip()[:200]}")


def main():
    testing = len(sys.argv) > 1
    cfg_dir = os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "herdr")
    path = sys.argv[1] if testing else os.path.join(cfg_dir, "config-gpui.local.toml")
    errors = []

    if not testing:
        # 1. Versions: the managed defaults (icons, favicons, tree lines) ship with the app.
        if sys.platform == "darwin":
            apps = [p for p in ("/Applications/Herdr.app", os.path.expanduser("~/Applications/Herdr.app")) if os.path.exists(p)]
            if not apps:
                errors.append("Herdr desktop app (Herdr.app) not found. Install it and open it once.")
            else:
                v = plistlib.load(open(f"{apps[0]}/Contents/Info.plist", "rb")).get("CFBundleShortVersionString", "0")
                print(f"Herdr.app {v} ({apps[0]})")
                if ver(v) < MIN_APP:
                    errors.append(f"Herdr.app {v} is older than {'.'.join(map(str, MIN_APP))}. Update the app, open it once.")
        if not shutil.which("herdr"):
            errors.append("herdr CLI not found on PATH.")
        else:
            v = subprocess.run(["herdr", "--version"], capture_output=True, text=True).stdout
            print("CLI", v.strip())
            if ver(v) < MIN_CLI:
                errors.append(f"herdr CLI older than {'.'.join(map(str, MIN_CLI))}. Run: herdr update")
        base = os.path.join(cfg_dir, "config-gpui.toml")
        if not os.path.exists(base):
            errors.append(f"{base} missing: open the Herdr desktop app once (the terminal-only herdr has no GUI sidebar).")
        if errors:
            sys.exit("ERROR:\n- " + "\n- ".join(errors))

    # 2. Config
    lines = open(path).read().splitlines() if os.path.exists(path) else []
    if lines:
        backup = f"{path}.bak-{time.strftime('%Y%m%d-%H%M%S')}"
        shutil.copy2(path, backup)
        print("Backup:", backup)
    top, tables = parse(DESIGN)
    if sys.platform != "darwin":
        tables["terminal"].pop("fallback")  # Apple fonts only exist on macOS
    text = merge(lines, top, tables)
    try:
        import tomllib  # Python 3.11+
        tomllib.loads(text)
    except ModuleNotFoundError:
        pass
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    open(path, "w").write(text)
    print("Config written:", path)
    if testing:
        return

    # 3. Status icons (working/idle/blocked) come from these hooks.
    print("Integrations:")
    for target, cli in INTEGRATIONS.items():
        if shutil.which(cli) or os.path.exists(os.path.expanduser(f"~/.{cli}-code/bin/{cli}")):
            run(["herdr", "integration", "install", target])
        else:
            print(f"  {target}: CLI not installed, skipped")

    # 4. Captain's Deck plugin (Firstmate kanban)
    print("Plugin:")
    run(["herdr", "plugin", "install", PLUGIN])

    print("\nDone. Quit Herdr (Cmd+Q) and reopen it. Restart running agent sessions so the new hooks load.")


if __name__ == "__main__":
    main()
