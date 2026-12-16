// Agents in grouped or priority views; parents take their most urgent sub-agent's place.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { modelDetail } from "./model.js";
import { firstmateRoles, roleOf } from "./roles.js";
import { projectOf, MARK } from "./project.js";
import { exec, hc, agents, terminals, panes, focused, spaces, run, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
const kidStatus = (k, listed) => {
  const s = listed.get(k.address) ?? k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

// Remove runtime title suffixes and path-shaped words from the single visible label.
function shortName(...values) {
  for (const value of values) {
    const label = String(value || "").split("|")[0].trim()
      .split(/\s+/).filter(word => !/[/\\]/.test(word)).join(" ");
    const name = clean(label);
    if (name && !/^\d+$/.test(name)) return name;
  }
  return "Agent";
}

function branch(last, t) {
  return div().relative().w(10).h(25).flex_none()
    .child(div().absolute().left(0).top(0).w(1).h(last ? 13 : 25).bg(t.dim))
    .child(div().absolute().left(0).top(12).w(8).h(1).bg(t.dim));
}

function runtimeIcon(program, size, color) {
  if (!program?.icon || program.key === "agent" || program.key === "program" || program.shell) return null;
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(color)
    : image(program.icon).size(size).flex_none();
}

export default class Agents extends View {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    this.folded = new Set();
    this.models = new Map();
    this.roles = new Map();
    this.homeTags = new Map();
    const folderTags = new Map();
    cx.spawn(async cx => {
      for (;;) {
        const current = terminals().filter(t => t.state === "live" && (t.program?.agent || t.app));
        this.roles = await firstmateRoles(current, panes());
        cx.notify();
        const paneList = panes();
        const folders = new Map(paneList.map(p => [p.terminal, p.cwd]));
        // The hc backend derives firstmate.home from the physical launch directory.
        // Match that tag to the supervisor even when its workers have a separate space.
        const homes = new Map();
        for (const agent of current) {
          if (this.roles.get(agent.address) !== "firstmate") continue;
          const cwd = folders.get(agent.address) || agent.foreground?.cwd || agent.cwd;
          if (!cwd?.startsWith("/")) continue;
          if (!folderTags.has(cwd)) {
            try {
              const r = await exec("python3", ["-c",
                "import hashlib, os; print('firstmate-' + hashlib.sha256(os.fsencode(os.getcwd())).hexdigest()[:8])"],
                { cwd, timeout: 2000 });
              if (r.code === 0) folderTags.set(cwd, r.stdout.trim());
            } catch { /* Workers can still be grouped by their own space. */ }
          }
          if (folderTags.has(cwd)) homes.set(agent.address, folderTags.get(cwd));
        }
        this.homeTags = homes;
        // Match the Spaces panel: the first terminal folder in the space, else its launch folder.
        const spaceIcons = new Map();
        for (const space of spaces()) {
          if (space.machine) continue;
          const tabs = new Set(space.tabs.map(tab => tab.id));
          const cwd = paneList.find(p => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
          if (cwd?.startsWith("/")) spaceIcons.set(space.id, (await projectOf(cwd)).icon);
        }
        this.spaceIcons = spaceIcons;
        cx.notify();
        const next = new Map();
        // Workers whose program is not detected still carry a "model" label from their status line.
        const withModels = [...current, ...terminals().filter(t => t.state === "live" && t.labels?.model && !current.includes(t))];
        for (const agent of withModels) {
          let screen = "";
          try {
            const result = await hc(["read", agent.address, "--json"]);
            screen = JSON.parse(result.stdout).text;
          } catch { /* A terminal can close during a refresh. */ }
          // Codex hides its footer while idle; Claude Code reports through its status line into the "model" label.
          const value = modelDetail(agent.title, screen) || agent.labels?.model || this.models.get(agent.address);
          if (value) next.set(agent.address, value.replace(/^[\w-]+\//, "")); // "opencode-go/glm-5.3" is "glm-5.3"
        }
        this.models = next;
        cx.notify();
        await cx.sleep(5000);
      }
    });
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    try { this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]"); } catch { this.pendingPins = []; }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem("pins");
    this.migratingPins = new Set();
    cx.timer.every(30000, (cx) => cx.notify());
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  // Keep offline pins until their terminal returns, and keep each pending until
  // core echoes the label so a failed write doesn't erase the old pin.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Sort agents"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared("agents.sort", s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(all, addr, lead = []) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  spaceIcon(group, t) {
    const icon = this.spaceIcons?.get(group.space);
    if (icon) return image(icon).size(16).flex_none();
    const color = (shared("space.colors") ?? {})[group.space] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    return h_flex().size(16).flex_none().rounded(5).bg(fill).items_center().justify_center()
      .text_size(10).font_bold().text_color("#ffffff").child([...group.label][0]?.toUpperCase() ?? "?");
  }

  model(address, t) {
    const model = this.models.get(address);
    if (!model) return null;
    const value = model.replace(/^gpt-/i, "").replace(/\s*·\s*/g, " ");
    return div().min_w(0).max_w(98).truncate().text_size(10.5).text_color(t.muted).child(value);
  }

  subRow(t, s, shown) {
    const k = s.t;
    const name = shortName(k.labels?.["firstmate.task"]?.replace(/^fm-/, ""), k.name, k.template, k.program?.name, k.address);
    const model = this.model(k.address, t);
    const pic = runtimeIcon(k.program, 14, t.foreground);
    return h_flex().id(`sub-${k.address}`).pl(24).pr(8).h(25).rounded(5)
      .flex_none().gap(4).items_center().text_size(12.5)
      .when(k.address === shown, el => el.bg(t.raised))
      .hover(el => el.bg(t.hover))
      .on_click(() => this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : this.peek(k.address))
      .children(s.lines.map(l => l === "└" || l === "├" ? branch(l === "└", t)
        : div().w(10).h(25).flex_none().when(l === "│", el => el.border_l(1).border_color(t.dim))))
      .child(this.status(t, { status: kidStatus(k, this.listed) }, true))
      .when(Boolean(pic), el => el.child(pic))
      .child(div().flex_1().min_w(0).truncate().tooltip(name).child(name))
      .when(Boolean(model), el => el.child(model));
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false) {
    const color = t[a.status] ?? t.dim;
    if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    // Idle: a ring; done: a dot.
    if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
  }

  render(cx) {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    const collapsed = narrow();
    const sort = sortOf();
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const all = terminals();
    this.migratePins(all);
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);
    // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
    // it, it gets no row of its own, unless it's pinned.
    const nested = new Set(collapsed ? [] : list.flatMap((a) => this.tree(all, a.address).map((s) => s.t.address)));
    list = list.filter((a) => !nested.has(a.address) || (sort.id === "priority" && a.pinned));
    const tabCounts = new Map();
    for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const byPriority = sort.id === "priority";
    const terminalByAddress = new Map(all.map(a => [a.address, a]));
    const urgency = new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...this.tree(all, a.address).map((s) => RANK[kidStatus(s.t, this.listed)] ?? 0))]));
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];

    const withKids = (a, i, groupEnd = null) => {
      const subs = collapsed ? [] : this.tree(all, a.address);
      const r = row(a, i, subs, groupEnd);
      if (this.folded.has(a.address)) return [r];
      return [r, ...subs.map((s) => this.subRow(t, s, shown))];
    };

    // The fold chevron; folded, the count too, colored by the most urgent one.
    const fold = (a, subs) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const open = !this.folded.has(a.address);
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(11)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open ? this.folded.add(a.address) : this.folded.delete(a.address);
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
        .when(!open, (el) => el.child(String(subs.length)));
    };

    // A row reads "space \u00b7 detail": the detail is a tab someone named or the
    // agent's own title, never an automatic tab number unless two rows would
    // otherwise read the same.
    // Read the pane snapshot once: every host read copies the whole list into JS.
    const leads = leadPanes(panes());
    const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
    const labels = new Map(list.map(a => {
      const tab = tabs.get(a.tab);
      const many = tabCounts.get(a.tab) > 1;
      return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (a.title || a.program?.name || "")];
    }));
    const row = (a, i, subs, groupEnd) => {
      const terminal = terminalByAddress.get(a.address);
      const task = terminal?.labels?.["firstmate.task"]?.replace(/^fm-/, "");
      const name = shortName(task, a.pane_name, labels.get(a.address), a.program?.name, a.address);
      const model = this.model(a.address, t);
      const pic = runtimeIcon(a.program, 16, t.foreground);
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .px(8)
          .flex_none()
          .items_center()
          .gap(4)
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center().child(this.status(t, a, true)));
      }
      const idle = a.status === "idle" && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !isPinned });
          // The row moves away from under the pointer, and no hover-out comes.
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      return h_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .h(25)
        .flex_none()
        .rounded(8)
        .items_center()
        .gap(5)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .when(groupEnd !== null, el => el.child(branch(groupEnd, t)))
        .child(this.status(t, a, true))
        .when(Boolean(pic), el => el.child(div().id(`agent-fold-${a.address}`)
          .when(subs.length > 0, el => el.on_click((_e, cx) => {
            cx.stop_propagation();
            this.folded.has(a.address) ? this.folded.delete(a.address) : this.folded.add(a.address);
            cx.notify();
          })).child(pic)))
        .child(div().flex_1().min_w(0).truncate().tooltip(name).text_color(idle ? t.muted : t.foreground).child(name))
        .when(Boolean(model), el => el.child(model))
        .when(subs.length > 0, el => el.child(fold(a, subs)))
        .when(this.hovered === a.address, el => el.child(pin));
    };

    const groups = new Map();
    const leaders = new Map();
    const role = a => roleOf(terminalByAddress.get(a.address) ?? a) || this.roles.get(a.address);
    const home = a => terminalByAddress.get(a.address)?.labels?.["firstmate.home"] || this.homeTags.get(a.address);
    for (const a of list) {
      if (role(a) === "firstmate" && home(a)) leaders.set(home(a), a);
    }
    for (const a of list) {
      const r = rankOf(a) || RANK.idle;
      const leader = !byPriority && !a.address.includes("/") && leaders.get(home(a));
      const id = byPriority ? (a.pinned ? "pinned" : `sec-${r}`) : `sp-${leader?.space ?? a.space}`;
      if (!groups.has(id)) groups.set(id, {
        id, space: leader?.space ?? a.space, label: byPriority ? (a.pinned ? "Pinned" : SECTION[r]) : (leader?.space_name || a.space_name),
        status: byPriority && !a.pinned ? SECTION_STATUS[r] : null, members: []
      });
      groups.get(id).members.push(a);
    }
    if (!byPriority) for (const group of groups.values()) {
      group.members.sort((a, b) => Number(role(b) === "firstmate") - Number(role(a) === "firstmate"));
    }
    const ordered = [...groups.values()];
    // Two real spaces may have the same display name. Use Herdr's own space number.
    if (!byPriority) {
      const spaceNumbers = new Map(spaces().map(space => [`sp-${space.id}`, space.index]));
      const counts = new Map();
      for (const g of ordered) counts.set(g.label, (counts.get(g.label) || 0) + 1);
      for (const g of ordered) {
        if (counts.get(g.label) > 1) g.label += ` · Space ${spaceNumbers.get(g.id)}`;
      }
    }
    setAgentOrder((collapsed ? list : ordered.flatMap(g => g.members)).map(a => a.address));

    // A group's header; it folds the group. Folded, it says how many and the most urgent state.
    const header = (g) => {
      const open = !this.folded.has(g.id);
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      return h_flex()
        .id(g.id)
        .px(8)
        .pt(4)
        .h(24)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(11)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          open ? this.folded.add(g.id) : this.folded.delete(g.id);
          cx.notify();
        })
        .when(!byPriority, el => el.child(this.spaceIcon(g, t)))
        .child(div().truncate().text_color(t[g.status] ?? t.muted).child(g.label))
        .when(byPriority || !open, (el) => el.child(div().text_color(t.dim).child(String(g.members.length))))
        .child(div().flex_1())
        .when(!open, (el) => el
          .when(!byPriority && top && top !== "idle", (el) => el.child(this.status(t, { status: top }, true)))
          .child(svg("mods/workspace-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));
    };
    const rows = collapsed
      ? list.flatMap((a, i) => withKids(a, i))
      : ordered.flatMap(g => [header(g), ...(this.folded.has(g.id) ? [] :
        g.members.flatMap((a, i) => withKids(a, i, byPriority || role(a) === "firstmate" ? null : i === g.members.length - 1)))]);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .px(16)
            .h(41)
            .pt(14)
            .pb(5)
            .flex_none()
            .items_center()
            .justify_between()
            .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
            .child(
              div()
                .id("ag-sort")
                .text_size(11)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => openOverlay({ mod: "project-agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
                .tooltip(`Sort agents: ${sort.label}`)
                .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14)),
            ),
        ),
      )
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")),
      )
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").children(rows))
      .when(collapsed, (el) =>
        el.child(
          h_flex()
            .h(28)
            .items_center()
            .justify_center()
            .child(
              div()
                .id("collapse")
                .text_size(13)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }
}
