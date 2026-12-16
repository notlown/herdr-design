#!/usr/bin/env python3
"""Tell herdr-core how to bring an agent's chat back after a reboot (OSC 7577).

herdr-core gives every terminal a token and, after a loss, reruns the command its
program reported. Claude Code, OpenCode and Antigravity don't report one themselves,
so their status lines and plugin call this with the session they are in:

  herdr-resume.py <claude|opencode|agy> <session-id> [--pid <agent pid>]

A session of "-" means the one in the agent's own arguments, after a resume.

Protocol: https://www.superlogical.com/rex/docs/build/program-resume
"""
import base64, ctypes, hashlib, json, os, re, shutil, signal, struct, subprocess, sys, time

# How each program opens a session, and the launch flags to repeat: flag -> takes a value.
AGENTS = {
    "claude": (["claude"], "--resume", {
        "--dangerously-skip-permissions": False, "--permission-mode": True, "--model": True,
        "--effort": True, "--add-dir": True, "--settings": True, "--mcp-config": True,
        "--strict-mcp-config": False, "--append-system-prompt": True}),
    "opencode": (["opencode"], "--session", {"--standalone": False, "--auto": False}),
    "agy": (["antigravity", "agy"], "--conversation", {
        "--dangerously-skip-permissions": False, "--model": True, "--effort": True,
        "--mode": True, "--project": True}),
}
# Set per launch by Firstmate; a login shell would not have them.
KEEP_ENV = ("FM_HOME", "FM_TASK_ID", "FM_TASK_INBOX", "OPENCODE_CONFIG_CONTENT",
            "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_SEND_FEEDBACK", "CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION")
MAX_BYTES = 2048
REPEAT_S = 600  # a report sent while the core was down is lost, so repeat it now and then


def process(pid):
    """Exact argv and environment of a process (macOS KERN_PROCARGS2; ps loses the quoting)."""
    libc = ctypes.CDLL(None, use_errno=True)
    mib = (ctypes.c_int * 3)(1, 49, pid)
    size = ctypes.c_size_t(1 << 20)
    buf = ctypes.create_string_buffer(size.value)
    if libc.sysctl(mib, 3, buf, ctypes.byref(size), None, 0) != 0:
        return [], {}
    raw = buf.raw[:size.value]
    argc = struct.unpack("i", raw[:4])[0]
    _exe, rest = raw[4:].split(b"\0", 1)
    parts = [p.decode("utf-8", "replace") for p in rest.lstrip(b"\0").split(b"\0")]
    return parts[:argc], dict(p.split("=", 1) for p in parts[argc:] if "=" in p)


def ps(pid, field):
    return subprocess.run(["ps", "-o", field + "=", "-p", str(pid)], capture_output=True, text=True).stdout.strip()


def find_agent(names):
    """The nearest ancestor that is the agent itself and sits on a terminal."""
    # A status line may outlive its shell, so its wrapper passes the parent on.
    pid = int(os.environ.get("HERDR_AGENT_PARENT") or os.getppid())
    while pid > 1:
        argv, _ = process(pid)
        if argv and os.path.basename(argv[0]) in names and ps(pid, "tty").startswith("ttys"):
            return pid
        pid = int(ps(pid, "ppid") or 0)
    return None


def kept_flags(argv, flags):
    out, i = [], 1
    while i < len(argv):
        name, eq, _ = argv[i].partition("=")
        if name in flags:
            out.append(argv[i])
            if flags[name] and not eq and i + 1 < len(argv):
                i += 1
                out.append(argv[i])
        i += 1
    return out


def sequence(pid, token, command, cwd, now):
    b64 = lambda s: base64.b64encode(s.encode()).decode()
    body = f"pid={pid}:time={now}:argv={','.join(map(b64, command))}:cwd={b64(cwd)}"
    mac = hashlib.sha256(f"{body}:{token}".encode()).hexdigest()
    return f"\x1b]7577;{body}:mac={mac}\x1b\\"


def build(agent, session, argv, env, flags=None):
    names, flag, all_flags = AGENTS[agent]
    flags = flags or all_flags
    program = shutil.which(names[-1]) or os.path.expanduser(f"~/.opencode/bin/{names[-1]}")
    extra = [f"{k}={env[k]}" for k in KEEP_ENV if env.get(k)]
    return (["/usr/bin/env", *extra] if extra else []) + [program, flag, session, *kept_flags(argv, flags)]


def main(args):
    agent, session = args[0], args[1]
    pid = int(args[3]) if args[2:3] == ["--pid"] else find_agent(AGENTS[agent][0])
    if not pid:
        return
    argv, env = process(pid)
    if session == "-" and AGENTS[agent][1] in argv[:-1]:  # the one it was started with
        session = argv[argv.index(AGENTS[agent][1]) + 1]
    if not re.fullmatch(r"[\w-]{8,80}", session):
        return
    token, tty = env.get("OSC7577_TOKEN"), ps(pid, "tty")
    if not token or not tty.startswith("ttys"):
        return
    cwd = subprocess.run(["lsof", "-a", "-p", str(pid), "-d", "cwd", "-Fn"], capture_output=True, text=True).stdout
    cwd = next((l[1:] for l in cwd.splitlines() if l.startswith("n/")), "")
    if not cwd and os.path.isdir(env.get("PWD", "")):  # unreadable after its volume was remounted
        cwd = env["PWD"]
    command = build(agent, session, argv, env)
    now = int(time.time())
    text = sequence(pid, token, command, cwd, now)
    if len(text) > MAX_BYTES:  # Long task names: the extra folders go first, the chat matters more.
        flags = {k: v for k, v in AGENTS[agent][2].items() if k != "--add-dir"}
        command = build(agent, session, argv, env, flags)
        text = sequence(pid, token, command, cwd, now)
    if not cwd or len(text) > MAX_BYTES or re.search(r"[\x00-\x1f\x7f]", "".join(command) + cwd):
        print(f"herdr-resume: not reported, {len(text)} bytes", file=sys.stderr)
        return
    cache = os.path.expanduser("~/.cache/herdr-resume")
    os.makedirs(cache, mode=0o700, exist_ok=True)
    mark = f"{cache}/{pid}"
    key = hashlib.sha256(json.dumps([command, cwd, token]).encode()).hexdigest()
    try:
        if open(mark).read() == key and now - os.path.getmtime(mark) < REPEAT_S:
            return
    except OSError:
        pass
    # One blocking write: a terminal takes only about 1 KB at once from a non-blocking one.
    signal.alarm(3)  # a terminal that isn't read must not hang the status line
    fd = os.open("/dev/" + tty, os.O_WRONLY | os.O_NOCTTY)
    try:
        os.write(fd, text.encode())
    finally:
        os.close(fd)
    with open(mark, "w") as f:
        f.write(key)


def selftest():
    argv = ["claude", "--model", "opus", "--add-dir", "/a b", "--settings={}", "--resume", "old", "do the task"]
    assert kept_flags(argv, AGENTS["claude"][2]) == ["--model", "opus", "--add-dir", "/a b", "--settings={}"]
    got = build("claude", "new-session", argv, {"FM_HOME": "/x", "SECRET": "no"})
    assert got[:2] == ["/usr/bin/env", "FM_HOME=/x"] and got[3:5] == ["--resume", "new-session"], got
    assert "old" not in got and "do the task" not in got and "SECRET=no" not in got
    me, env = process(os.getpid())
    assert me[-1] == "--selftest" and env.get("HOME") == os.environ["HOME"]
    print("ok")


if __name__ == "__main__":
    selftest() if sys.argv[1:] == ["--selftest"] else main(sys.argv[1:])
