// A folder's project: its repo name and favicon, found the way the Spaces list finds them.
import { Buffer } from "buffer";
import * as fs from "fs/promises";
import { appHome, exec, readTextFile } from "herdr";

const base = (path) => path.replace(/\/+$/, "").split("/").pop();
const cache = new Map(); // cwd -> { at, value }
let reader;

// Same palette as the Spaces avatars.
export const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
export function hue(name) {
  let n = 0;
  for (const c of name) n = (n * 31 + c.codePointAt(0)) >>> 0;
  return Object.values(MARK)[n % 6];
}

export async function projectOf(cwd) {
  const hit = cache.get(cwd);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  let root = cwd, name = base(cwd), icon = null;
  try {
    const r = await exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"], { cwd, timeout: 5000 });
    const [top, common] = r.stdout.trimEnd().split("\n");
    if (r.code === 0 && top && common) {
      root = top;
      // A worktree is named after its repo, not its own folder.
      name = common.endsWith("/.git") ? base(common.slice(0, -5)) : base(common).replace(/\.git$/, "");
    }
  } catch { /* Not a repo, or git is missing: the folder itself is the project. */ }
  try {
    reader ??= readTextFile(appHome() + "/mods/project-spaces/favicon.py");
    const result = await exec("python3", ["-c", await reader, root], { timeout: 5000 });
    const found = result.code === 0 ? JSON.parse(result.stdout) : null;
    if (found && /^[a-f0-9]{64}\.(svg|png|ico|webp)$/.test(found[0])) {
      const relative = "mods/project-agents/icons/" + found[0];
      const path = appHome() + "/" + relative;
      if (!await fs.exists(path)) {
        await fs.mkdir(appHome() + "/mods/project-agents/icons", { recursive: true });
        await fs.writeFile(path, Buffer.from(found[1], "base64"));
      }
      icon = relative;
    }
  } catch { /* No picture: the row shows the letter tile. */ }
  const value = { name, icon };
  cache.set(cwd, { at: Date.now(), value });
  return value;
}
