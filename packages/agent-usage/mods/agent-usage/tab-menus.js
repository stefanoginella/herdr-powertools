// Two menus of the tab bar, opened as popups by `tabs-names`:
//   props { role: "tab", id, space, terminal, codex }   a right-click on an agent's tab: Herdr's items,
//     Copy session id and, for Codex, the account its chat runs on
//   props { role: "new-tab", keys }   the + menu, with the saved Codex accounts under Codex.
//     Modified from Herdr's `new-menu` mod (version 0.1.21, Apache-2.0): see NOTICE at the repository root.
// A menu's own work ends when it closes, so `tabs-names` runs what askCodex() asks for.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, closeOverlay, openOverlay, theme, terminals, spaces, panes, knownAgents, shared, setShared, notify, checking } from "herdr";
import { runLocalScript } from "./local-run.js";
import { codexAccounts, askCodex, CODEX_LABEL } from "./codex-accounts.js";
import { codexBusy, CODEX_WAIT } from "./subscriptions.js";
import * as C from "./controls.js";

const chrome = name => `mods/workspace-chrome/${name}.svg`;
const icon = (t, path) => svg(path).size(14).flex_none().text_color(t.muted);

// The menu can be open while a change starts elsewhere, so a choice looks again.
const whenFree = act => cx => codexBusy(shared) ? notify({ title: "Codex account", body: CODEX_WAIT, level: "warning" }) : act(cx);

// An item: { id, label, icon, detail, hint, on, off, line, heading, inset, act }. `off` is dimmed and does nothing.
class Menu {
  init(p, cx) {
    this.menu = p;
    this.selected = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(item, cx) {
    if (!item?.act || item.off) return;
    if (!item.stays) closeOverlay(this.menu.overlay);
    item.act(cx);
  }

  // A choice, and the account in use, is a control: a screen reader hears it. The menu keeps the keyboard,
  // so no row is a tab stop, or Enter would run the row Tab went to and not the marked one.
  line(t, item) {
    const name = [item.label, item.detail, item.on && "current", item.warning].filter(Boolean).join(", ");
    const el = item.act || item.on
      ? C.control(t, `menu-${item.id}`, item.act && (cx => this.choose(item, cx)), { name, role: "menu_item", off: item.off, hover: s => s.bg(t.hover) }).tab_stop(false).justify_start()
      : h_flex().id(`menu-${item.id}`).opacity(item.off ? 0.4 : 1);
    return el.w_full().h(31).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
      .when(item.id === this.selected, el => el.bg(t.selected))
      .when(!item.act, el => el.cursor_default());
  }

  row(t, item) {
    return v_flex().flex_none()
      .when(Boolean(item.line), el => el.child(div().mx(7).my(4).h(1).bg(t.border)))
      .when(Boolean(item.heading), el => el.child(div().px(8).pt(3).pb(4).text_size(11).text_color(item.warning ? t.foreground : t.dim).child(item.heading ?? "")))
      .child(this.line(t, item)
        .child(item.icon ?? div().size(14).flex_none())
        .child(div().flex_none().max_w(160).truncate().child(item.label))
        .when(Boolean(item.on), el => el.child(div().flex_none().text_color(t.muted).child("(current)")))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(item.detail ?? ""))
        .when(Boolean(item.hint), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(item.hint ?? "")))
        .when(Boolean(item.on), el => el.child(svg(chrome("check")).size(12).flex_none().text_color(t.accent))));
  }

  render() {
    const t = theme(), list = this.items(t);
    // Installed agents and accounts can arrive while a different row is selected.
    if (this.selected === null) this.selected = list[0]?.id;
    return v_flex().id("tab-menu").track_focus(this.handle).w_full().min_h(0).max_h(500).overflow_y_scrollbar().p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        const at = list.findIndex(item => item.id === this.selected);
        const step = e.key === "down" ? 1 : e.key === "up" ? list.length - 1 : 0;
        if (step) {
          let i = at < 0 && e.key === "up" ? 0 : at;
          for (let n = 0; n < list.length; n++) {
            i = (i + step) % list.length;
            if (list[i].act && !list[i].off) { this.selected = list[i].id; break; }
          }
        }
        else if (e.key === "enter") this.choose(list[at], cx);
        else if (e.key === "escape") closeOverlay(this.menu.overlay);
        else if (!this.key?.(e, list, cx)) return;
        cx.notify();
      })
      .children(list.map(item => this.row(t, item)));
  }
}

export class TabMenu extends Menu {
  init(p, cx) {
    super.init(p, cx);
    this.found = null; // { id, text, acct } of agent-session.mjs
    if (!p.terminal || checking()) return;
    cx.spawn(async cx => {
      await cx.sleep(0);
      try { this.found = JSON.parse((await runLocalScript("agent-session.mjs", [p.terminal], 15_000)).stdout || "{}"); }
      catch { this.found = {}; }
      if (this.waiting) this.copy(cx);
      cx.notify();
    });
  }

  copy(cx) {
    if (!this.found) { this.waiting = true; return; }
    const { text } = this.found;
    if (text) cx.write_to_clipboard(text);
    closeOverlay(this.menu.overlay);
    if (text) notify({ title: "Session copied", body: text.split(" · ").slice(0, 2).join(" · "), level: "success" });
    else notify({ title: "No session to copy", body: "This tab’s chat wasn’t found. Send a message first, then try again.", level: "warning" });
  }

  items(t) {
    const { id, space, terminal, codex } = this.menu, term = terminals().find(x => x.address === terminal);
    const busy = codexBusy(shared) || ["working", "blocked"].includes(term?.status);
    // Until it is looked up, or when that failed, the tab's label.
    const on = this.found?.acct !== undefined ? this.found.acct : term?.labels?.[CODEX_LABEL];
    // An account hidden in the settings stays out, unless this chat runs on it.
    const accounts = codex ? codexAccounts().filter(a => !a.hidden || a.acct === on) : [];
    if (this.pending) {
      const account = accounts.find(a => a.acct === this.pending);
      const warning = "Reopening clears any unsent text";
      return [
        { id: "cancel", label: "Cancel", heading: warning, warning, act: () => {} },
        { id: "confirm", label: "Reopen chat", warning, detail: account?.name, off: !account || busy || !term || account.acct === on,
          act: whenFree(() => askCodex({ acct: account.acct, terminal })) },
      ];
    }
    return [
      { id: "rename", label: "Rename…", icon: icon(t, chrome("square-pen")), act: () => run("tab.rename", { id }) },
      { id: "new", label: "New tab", icon: icon(t, chrome("plus")), act: () => run("tab.new", { space }) },
      { id: "session", label: "Copy session ID", icon: icon(t, "mods/agent-usage/copy.svg"), stays: true,
        detail: this.found ? this.found.id?.slice(0, 8) ?? "Not found" : "Looking…", act: cx => this.copy(cx) },
      ...accounts.map((a, i) => ({
        id: `account-${a.acct}`, label: a.name, detail: a.email, on: a.acct === on, off: busy && a.acct !== on, line: i === 0,
        heading: i ? null : busy ? "Codex account · wait until Codex finishes" : "Reopen this chat with account",
        stays: true,
        act: a.acct === on ? null : whenFree(cx => {
          this.pending = a.acct;
          this.selected = "cancel";
          cx.notify();
        }),
      })),
      { id: "close", label: "Close", icon: icon(t, chrome("x")), line: true, act: () => run("tab.close", { id }) },
    ];
  }
}

// The last agents each machine reported, shown at once while knownAgents() checks again.
const KNOWN = "agent-usage.newTabAgents";

export class NewTabMenu extends Menu {
  init(p, cx) {
    super.init(p, cx);
    const machine = spaces().find(s => s.active)?.machine, where = machine ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    cx.spawn(async cx => {
      await cx.sleep(0);
      try {
        this.agents = await knownAgents({ on: machine });
        setShared(KNOWN, { ...shared(KNOWN), [where]: this.agents });
      } catch { this.failed = true; }
      cx.notify();
    });
  }

  // 1 to 9 start an agent, as in the original.
  key(e, list, cx) {
    if (e.modifiers?.control || e.modifiers?.platform || e.modifiers?.alt || !/^[1-9]$/.test(e.key)) return false;
    this.choose(list.find(item => item.number === Number(e.key)), cx);
    return true;
  }

  items(t) {
    const space = spaces().find(s => s.active), start = argv => run("tab.new", { space: space?.id, argv });
    const installed = this.agents.filter(a => a.installed);
    const choices = this.failed ? installed : [...installed, ...this.agents.filter(a => !a.installed).slice(0, 2)];
    // Only Codex on this computer can start on another saved account.
    const accounts = space?.machine ? [] : codexAccounts().filter(a => !a.hidden);
    const busy = codexBusy(shared);
    const agents = choices.flatMap((a, i) => [
      { id: `agent-${a.key}`, label: a.name, icon: a.tint ? svg(a.icon).size(14).flex_none().text_color(t.foreground) : image(a.icon).size(14).flex_none(),
        hint: a.installed ? (i < 9 ? String(i + 1) : "") : "not installed", number: i + 1, off: !a.installed, act: () => start(a.run) },
      ...(a.key === "codex" && a.installed && accounts.some(x => !x.signedIn) ? accounts.map(account => ({
        id: `account-${account.acct}`, label: account.name, detail: account.email, on: account.signedIn, off: busy,
        // The signed-in account needs no switch: its tab opens like any other.
        act: whenFree(() => account.signedIn ? start(a.run) : askCodex({ acct: account.acct, space: space?.id, argv: a.run })),
      })) : []),
    ]);
    if (this.failed || !this.agents.length) agents.push({ id: "none", label: this.failed ? "Couldn’t check installed agents" : "Checking installed agents…", off: true });
    agents[0].heading = "Start an agent";
    const worktree = action => () => openOverlay({ mod: "worktree", kind: "dialog", width: action === "new" ? 460 : 560, height: action === "new" ? 280 : 480,
      props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action } });
    return [
      { id: "terminal", label: "Terminal", icon: svg("icons/shell.svg").size(14).flex_none(), hint: this.menu.keys?.tab, act: () => run("tab.new", { space: space?.id }) },
      ...agents,
      { id: "space", label: "New space", icon: icon(t, chrome("plus")), hint: this.menu.keys?.space, line: true, act: () => run("space.new") },
      { id: "worktree", label: "New worktree…", icon: icon(t, chrome("branch")), off: !space, act: worktree("new") },
      { id: "worktree-open", label: "Open worktree…", icon: icon(t, chrome("branch")), off: !space, act: worktree("open") },
    ];
  }
}
