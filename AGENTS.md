# AGENTS.md: replicate this Herdr design

Goal: this machine's Herdr app looks exactly like the team's. Do not touch API keys, tokens or sign-ins. Do not print secrets.

1. Ask the user to quit Herdr (Cmd+Q). Do not kill it yourself.
2. `git clone --depth 1 https://github.com/notlown/herdr-design /tmp/herdr-design && sh /tmp/herdr-design/install.sh`
3. On `ERROR`, fix what it names, then rerun step 2. Never delete the backup folder it prints.
4. Verify:
   - `ls ~/.config/herdr-app/mods` lists `over9k-usage`, `project-agents`, `project-spaces`.
   - `python3 -c "import json,os;d=json.load(open(os.path.expanduser('~/.config/herdr-app/shared.json')));print(d['layout'],d['agents.sort'])"` prints `main-projects grouped`.
   - `grep statusLine -A3 ~/.claude/settings.json` points to `herdr-statusline-wrap.sh`.
5. Ask the user to open Herdr and restart running Claude Code sessions. If the sidebar does not show the new look, check View/layout menu for `main-projects` and select it.
6. Workers only appear nested once Firstmate (https://github.com/kunchenguid/firstmate) runs them. Ask before installing it.
7. If something still differs, collect the Herdr app version (Herdr > About), a screenshot, and any mod error the app shows, and hand them to the user.
