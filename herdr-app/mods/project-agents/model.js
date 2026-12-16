// Read the CLI's own status line, where each terminal reports its active settings.
const footer = /^\s*([\w][\w./:-]*)\s+(none|minimal|low|medium|high|xhigh|max|ultra)\s+[·•]\s+(?:~|\/|[A-Z]:\\)/i;
const titlePart = /^([\w][\w./:-]*)\s+(none|minimal|low|medium|high|xhigh|max|ultra)$/i;
// pi: "0.0%/650k (auto)   model" with " • level" only when the model can think.
const piFooter = /[\d.]+%\/[\d.]+[kM]?(?:\s+\(auto\))?\s+(?:\([\w.-]+\)\s+)?([\w][\w./:-]*)(?:\s+[•·]\s+([\w-]+))?\s*$/;
// Antigravity CLI footer: "... Gemini 4 Neon · high" or "Claude Opus 5.5 · high"
const agyFooter = /(?:Gemini|Claude)\s+([\w][\w. -]*?)\s+[·•]\s+(none|minimal|low|medium|high|xhigh|max|ultra)\s*$/i;
// OpenCode prompt box: "┃  Build · DeepSeek V4.1 Flash 1214 OpenCode Go · high"; brand and build number are dropped, so the effort fits the row.
const opencodeFooter = /[·•]\s+([^·•]+?)\s+OpenCode(?:\s+(?:Go|Zen))?(?:\s+[·•]\s+(none|minimal|low|medium|high|xhigh|max|ultra))?\s*$/i;
export function modelDetail(title, screen) {
  for (const line of (screen || "").trimEnd().split("\n").slice(-5).reverse()) {
    const match = footer.exec(line);
    if (match) return match[1] + " · " + match[2];
    const agy = agyFooter.exec(line);
    if (agy) return agy[1].trim() + " · " + agy[2].toLowerCase();
    const oc = opencodeFooter.exec(line);
    if (oc) return oc[1].replace(/^DeepSeek\s+/i, "").replace(/\s\d{4}(?=\s|$)/, "") + (oc[2] ? " · " + oc[2].toLowerCase() : "");
    const pi = piFooter.exec(line);
    if (pi) return pi[1] + (pi[2] ? " · " + pi[2] : "");
  }
  for (const part of (title || "").split(" | ").slice(1)) {
    const match = titlePart.exec(part);
    if (match) return match[1] + " · " + match[2];
  }
  return "";
}
