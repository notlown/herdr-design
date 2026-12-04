# AGENTS.md: replicate this Herdr design

Goal: make this machine's Herdr desktop app look exactly like the team's. Do not touch API keys, tokens or sign-ins. Do not print secrets.

1. Run `curl -fsSL https://raw.githubusercontent.com/notlown/herdr-design/main/install.py | python3 -`
2. If it prints `ERROR`, fix exactly what it names (install/update Herdr.app, `herdr update`, open the app once), then run step 1 again.
3. Verify:
   - `python3 -c "import tomllib,os;d=tomllib.load(open(os.path.expanduser('~/.config/herdr/config-gpui.local.toml'),'rb'));print(d['agents_placement'],d['layout'],d['status_bar'])"` prints `nested compact {'usage': 'detailed'}`.
   - `herdr integration status` shows `current` for claude (and kimi/devin if installed).
   - `herdr plugin list` contains Captain's Deck.
4. Tell the user to quit Herdr with Cmd+Q, reopen it, and restart running agent sessions.
5. If Firstmate is not installed, say so: workers only appear as branches under Firstmate once Firstmate (https://github.com/kunchenguid/firstmate) runs them. Ask before installing it.
6. If the sidebar still looks different, collect `defaults read /Applications/Herdr.app/Contents/Info CFBundleShortVersionString` (or `~/Applications/...`), `herdr --version`, and a screenshot, and hand them to the user.
