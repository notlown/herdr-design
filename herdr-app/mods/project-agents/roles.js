import { readTextFile } from "herdr";

// Worker identity wins even when its launch folder is a firstmate home.
export function roleOf(terminal) {
  if (terminal.address?.includes("/")) return null;
  if (terminal.labels?.["firstmate.task"]) return "worker";
  if (terminal.labels?.["firstmate.role"] === "firstmate") return "firstmate";
  return null;
}

export async function firstmateRoles(all, paneList, inspect = readTextFile) {
  const folders = new Map(paneList.map(p => [p.terminal, p.cwd]));
  const checked = new Map();
  const roles = new Map();
  for (const terminal of all) {
    const explicit = roleOf(terminal);
    if (explicit) { roles.set(terminal.address, explicit); continue; }
    if (terminal.address?.includes("/")) continue;
    const app = terminal.app || terminal.report?.app || terminal.program?.key;
    if (!["claude", "claude-code", "codex", "pi"].includes(app)) continue;
    const cwd = folders.get(terminal.address) || terminal.foreground?.cwd || terminal.cwd;
    if (!cwd?.startsWith("/")) continue;
    if (!checked.has(cwd)) {
      try { checked.set(cwd, typeof (await inspect(`${cwd}/bin/fm-spawn.sh`)) === "string"); }
      catch { checked.set(cwd, false); }
    }
    if (checked.get(cwd)) roles.set(terminal.address, "firstmate");
  }
  return roles;
}
