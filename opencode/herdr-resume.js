// Tells herdr which session this OpenCode shows, so it comes back after a reboot.
// The work happens in ~/.claude/herdr-resume.py; child (subagent) sessions are skipped.
import { execFile } from "node:child_process";
import { homedir } from "node:os";

const children = new Set();
function handle(event) {
  const type = event?.type || event?.name || "";
  const p = event?.properties || event?.data || {};
  const info = p.info || p.session || {};
  const id = p.sessionID || p.sessionId || info.id;
  if (!id || !type.startsWith("session.")) return;
  if (p.parentID || info.parentID) children.add(id);
  if (children.has(id) || type !== "session.execution.started") return;
  report(id);
}
const report = (id) =>
  execFile("python3", [`${homedir()}/.claude/herdr-resume.py`, "opencode", id], { timeout: 5000 }, () => {});
report("-"); // Just resumed by herdr: say so again before the first prompt.

async function setup(ctx) {
  if (!ctx?.event?.subscribe) return;
  void (async () => {
    try { for await (const event of await ctx.event.subscribe({ onActivity() {} })) handle(event); } catch { /* OpenCode is closing. */ }
  })();
}

export default { id: "herdr.resume", server: async () => ({ event: async ({ event }) => handle(event) }), setup };
