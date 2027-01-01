import { rootPage, fill, listItems } from "./tree.js";
import { randomUUID } from "crypto";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, ScrollHandle } from "gpui-base";
import {
  checking,
  props,
  focused,
  home,
  layout,
  nextCommand,
  openOverlay,
  panes,
  pickFiles,
  run,
  shared,
  setShared,
  spaces,
  theme,
} from "herdr";
import { cancel, discover, request } from "./client.js";
import * as C from "./controls.js";
import * as fieldKeys from "./fieldkeys.js";
import { List } from "./list.js";
import { ENGINE, connection, describe, panelPath, secretOf, shownTable, spaceFolders, unclaimed } from "./model.js";
import { Confirm, Launch, Menu, menuHeight } from "./overlays.js";
import { CHROME, ICON, button, empty, field, finder, heading, icon, segmented, working } from "./ui.js";
import { alias, privateConnection } from "./privacy.js";
import { Viewer } from "./viewer.js";

const MOD = "database-explorer";
// A press of each of these moves the keyboard.
const BUTTONS = ["left", "right", "middle"];
// The pane's name: a mod pane's own title is its folder's name.
const TITLE = "Databases";
// A row of the list, as the Git panel's.
const ROW = 26;
// A press moves the keyboard at once, and the panel is drawn a moment later (List.end()).
const PRESSED_MS = 500;
// A table's row in the list, by the names the database gave it.
const tableId = ([schema, name]) => JSON.stringify([schema ?? "", name]);
// The server form: its fields, each under its name, and the engines as they are called.
const FIELDS = ["Database", "User", "Port", "Password"];
// These are keyring entry IDs only. Older versions used "Secret" for the ID
// and timestamped new saves. Their age cannot establish completion.
const NOTES = "keyring:new";
function cleanupNotes() {
  return JSON.parse(localStorage.getItem(NOTES) || "[]").map((n) => ({
    space: n.space,
    entry: n.entry ?? n.Secret,
    pending: n.pending === true || n.at != null,
  }));
}
const ENGINES = ["mysql", "mariadb", "postgres"].map((e) => [e, ENGINE[e]]);

// A connection in a few words, for its menu and the question before forgetting it.
function label(c) {
  const d = describe(c);
  return [d.name, d.engine, d.where].filter(Boolean).join(" · ");
}

// As the Issues panel's button, when it is turned off.
const openFeatures = () =>
  openOverlay({ mod: "powertools-settings", kind: "dialog", width: 880, props: { section: "features" } });

export default class Explorer extends View {
  init(_props, cx) {
    // Opened by itself: a connection's menu (a popup), the question before forgetting (a
    // dialog), or by the command palette's Databases entry, to show the panel and go.
    const p = props();
    const Other = p?.menu ? Menu : p?.confirm ? Confirm : p?.overlay && !p.tab ? Launch : null;
    if (Other) return void (this.other = new Other(p, cx));
    if (p?.tab) this.viewer = new Viewer(p, cx);
    // The keyboard of the panel's list, where Tab starts and ends (draw()).
    this.handle = cx.focus_handle();
    this.list = new List(this.handle, ScrollHandle.new());
    this.draws = 0;
    // A layout may say outright that the panel has no frame of its own (draw()).
    this.bare = p?.bare === true;
    // Keyring entries of `keyring:new` being deleted (sweep()), and those deleted, whose
    // notes the next render drops: after an await, localStorage may answer for another copy.
    this.deleting = new Set();
    this.cleared = new Set();
    this.settled = new Set();
    this.search = InputState.new({ placeholder: "Filter tables and views" });
    this.search.on("change", (_, cx) => this.refilter(cx));
    this.fields = FIELDS.map((name) => InputState.new({ placeholder: name === "Password" ? "Optional" : "" }));
    this.fields[3].set_masked(true);
    // Enter in a field of the server form is its Connect or Save button.
    for (const f of this.fields)
      f.on("submit", (_, cx) => {
        if (this.form) this.submit(this.form, this.editing, cx);
        cx.notify();
      });
    if (checking()) return;
    // The Run key in the SQL's own text (keys.json, `mod:database-explorer > Input`): the
    // text takes Cmd+Enter for a new line and passes nothing on, so the key is bound as deep
    // as the text (fieldkeys.js) and comes back as a command.
    if (this.viewer) fieldKeys.bind(MOD, cx);
    cx.spawn(async (cx) => {
      for (;;) this.command(await nextCommand(), cx);
    });
  }

  // `run` is the Run key, for the pane. `focus` is Herdr's: `pane.go` came to this copy, or a
  // popup over it closed since. `focus-pane` is the panel's, for the pane (leave()).
  command(name, cx) {
    if (name === "run") return this.viewer?.run(cx);
    if (this.viewer && (name === "focus" || name === "focus-pane")) this.viewer.focus();
    else if (name === "focus") {
      this.handle.focus();
      this.came = true;
    } else return;
    cx.notify();
  }

  // Whether the keyboard is in one of the panel's fields.
  inField() {
    return [this.search, ...this.fields].some((state) => C.hasKeyboard(state));
  }

  // A key that nothing in the panel took. The arrows and Enter are the list's while it has the
  // keyboard (list.js). Escape closes the server form, as its Cancel does, else it gives the keyboard
  // back. A field keeps its own. One still held down since it closed a menu, a question or the form
  // does nothing more.
  key(e, cx) {
    const m = e.modifiers ?? {};
    if (m.platform || m.control || m.alt || m.shift) return;
    if (this.listed && this.handle.is_focused() && this.list.key(e, cx)) {
      cx.stop_propagation();
      return cx.notify();
    }
    if (e.key !== "escape" || this.inField()) return;
    cx.stop_propagation();
    if (e.is_held) return;
    if (!this.formUp) return this.leave();
    if (this.submitting) return;
    this.closeForm();
    this.handle.focus();
    cx.notify();
  }

  // A key is let go: Enter in the list does its work now (list.js).
  keyUp(e, cx) {
    if (!this.listed || !this.handle.is_focused() || !this.list.keyUp(e, cx)) return;
    cx.stop_propagation();
    cx.notify();
  }

  // Any press in the window, before it moves the keyboard: `came` ends once the keyboard is
  // elsewhere, such as in a terminal that was clicked.
  pressed() {
    this.pressedAt = Date.now();
    if (!C.viewHasKeyboard(this)) this.came = false;
  }

  // A press on what takes no keys, such as a row. After `pane.go` (`came`) Herdr gives the
  // keyboard to no pane then, and nobody would have it. So the press ends here, and the keyboard
  // stays in the panel. A press in a field does not come here (own()).
  press(cx) {
    if (!this.came) return;
    cx.stop_propagation();
    if (this.inField()) this.handle.focus();
  }

  // A field of the panel: a press in it ends there, since it takes the keyboard by itself.
  own(field) {
    for (const button of BUTTONS) field.on_mouse_down(button, (_e, cx) => cx.stop_propagation());
    return field;
  }

  // Gives the keyboard back to the pane it came from. With `pane.focus` alone a mod pane gets no
  // keys: the editor, Git Diff and this mod's own pane take the keyboard on a command.
  leave() {
    this.came = false;
    const f = focused();
    if (f?.pane) {
      run("pane.focus", { pane: f.pane });
      const mod = panes().find((p) => p.pane === f.pane)?.mod;
      if (mod === "file-editor" || mod === "git-diff") run(mod + ".focus");
      if (mod === MOD) run(MOD + ".focus-pane");
    } else if (f?.terminal) run("pane.focus", { terminal: f.terminal });
  }

  // The pane is going, or the app: what is open is written for the next time. A write goes
  // to the disk in the background. A closed pane's lands. A quitting app's does not, flush()
  // or not (0.1.21, seen in a sandbox): that is why the tabs are written as they change.
  close() {
    this.stop();
    if (!this.viewer) return;
    this.viewer.save();
    this.viewer.unshow();
    return localStorage.flush();
  }

  // The X of the filter field. set_value() sends no change event.
  clear(cx) {
    this.search.set_value("");
    this.refilter(cx);
  }

  // The helper filters, over every table: ask for the first page again once typing pauses.
  refilter(cx) {
    const typing = (this.typing = {});
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(250);
      const live = this.typing === typing && this.active && focused()?.space === this.space;
      if (live && this.search.value().trim() !== this.wanted) this.connect(this.active, cx);
      cx.notify();
    });
  }

  load(space, cx) {
    this.space = space.id;
    // Not `key`: a field hides the method of that name, and then no key works in the panel.
    this.storedAs = "connections:" + space.id;
    this.saved = JSON.parse(localStorage.getItem(this.storedAs) || "[]");
    this.found = [];
    this.fields[3].set_value("");
    this.shut();
    this.error = this.form = this.editing = null;
    this.search.set_value("");
    this.discovery = {};
    this.sweep(cx);
    this.find(space, cx);
  }

  // Looks for the databases of the project the space is in now: where its terminals are,
  // not the folder it was made in. Asked again when a terminal moves (draw()). `looking` is set
  // until the answer is there: the header's spinner.
  find(space, cx) {
    const folders = spaceFolders(space, panes());
    this.at = folders.join("\n");
    const current = this.discovery;
    const looking = (this.looking = {});
    cx.notify();
    cx.spawn(async (cx) => {
      const found = await discover(folders, home()).catch(() => []);
      if (current !== this.discovery || looking !== this.looking) return;
      this.looking = null;
      // The open connection stays the same object, so it stays open.
      const kept = (c) => this.found.find((x) => JSON.stringify(x) === JSON.stringify(c)) ?? c;
      this.found = found.filter((c) => !this.saved.some((s) => s.Port === c.Port)).map(kept);
      // A found connection that is gone with its project is no longer open.
      if (this.active && !this.saved.includes(this.active) && !this.found.includes(this.active)) this.shut();
      cx.notify();
    });
  }

  // `conn`: the connection an error belongs to, drawn under its row. None: at the top. An error
  // about what is in the form names its `fields`.
  work(cx, fn, conn = null) {
    const ticket = this.discovery;
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        await fn(() => ticket === this.discovery && focused()?.space === this.space, cx);
      } catch (e) {
        if (ticket === this.discovery) this.error = { text: e.message, conn, fields: e.fields };
      }
      cx.notify();
    });
  }

  // `old`: the saved connection the form edited, replaced in place. The list is written by
  // the next render: after an await, localStorage may answer for another copy.
  save(c, old) {
    const i = this.saved.indexOf(old);
    if (i < 0) this.saved.push(c);
    else this.saved[i] = c;
    this.queueSave(old);
    this.found = this.found.filter((x) => x.Port !== c.Port);
    if (old && this.active === old) this.shut();
    this.form = this.editing = null;
  }

  edit(c = { Engine: "mysql", Source: "Host", Port: 3306 }, saved = null) {
    if (shared("names.hidden")) return;
    this.form = { ...c };
    this.editing = saved;
    this.error = null;
    this.fields.forEach((f, i) => f.set_value(String([c.Database, c.User, c.Port, ""][i] ?? "")));
  }

  // Drops what the server form holds: its Cancel, and Escape.
  closeForm() {
    this.form = this.editing = null;
    this.fields[3].set_value("");
  }

  // Record retired entries before replacing the stored list, in render's own scope.
  // A shared entry is kept as long as another saved connection owns it.
  queueSave(old) {
    const retired = this.store?.retired ?? [];
    const entry = secretOf(old);
    if (entry && !this.saved.some((c) => c.Secret === entry)) retired.push({ space: this.space, entry });
    this.store = { key: this.storedAs, text: JSON.stringify(this.saved), retired };
  }

  persist(cx) {
    const { key, text, retired } = this.store;
    if (retired.length) {
      const notes = cleanupNotes();
      localStorage.setItem(NOTES, JSON.stringify([...notes, ...retired]));
    }
    localStorage.setItem(key, text);
    this.store = null;
    if (retired.length) this.sweep(cx);
  }

  // Retry unclaimed entries on load and after removing or replacing a password.
  sweep(cx) {
    const notes = cleanupNotes();
    if (!notes.length) return;
    const savedOf = (space) =>
      space === this.space ? this.saved : JSON.parse(localStorage.getItem("connections:" + space) || "[]");
    // A note a saved connection owns goes now. The others stay until their delete succeeds
    // (render() drops them then), so a failed or cut-off delete is tried again next time.
    const left = unclaimed(notes, savedOf);
    localStorage.setItem(NOTES, JSON.stringify(left));
    const todo = left.filter((n) => n.entry !== this.saving && !this.deleting.has(n.entry));
    if (!todo.length) return;
    for (const n of todo) this.deleting.add(n.entry);
    this.work(cx, async (_, cx) => {
      // persist() runs during render. Wait for the updated list and cleanup notes
      // to reach disk before deleting any password the old list referenced.
      await cx.sleep(0);
      try {
        await localStorage.flush();
      } catch (error) {
        for (const n of todo) this.deleting.delete(n.entry);
        throw error;
      }
      let failed = null;
      for (const { entry, pending } of todo) {
        try {
          const result = await request({ Action: "forget", Conn: { Secret: entry } });
          // A Keychain prompt can outlive the helper. Missing is inconclusive
          // until a save has returned or we have actually deleted its entry.
          if (!pending || result.Deleted === true) this.cleared.add(entry);
        } catch (e) {
          failed = e;
        } finally {
          this.deleting.delete(entry);
        }
      }
      if (failed)
        throw Error("An unused password is still in the system keyring. Cleanup will retry on reload. " + failed.message);
    });
  }

  // The form's connection, saved and opened. A typed password goes to the keyring first.
  // One at a time: until it settles the form's buttons and Enter do nothing, since the
  // keyring's answer cannot be called back.
  submit(c, old, cx) {
    if (this.submitting || shared("names.hidden")) return;
    this.submitting = true;
    this.work(cx, async (live, cx) => {
      try {
        const values = this.fields.map((f) => f.value());
        const conn = connection(c, values, randomUUID);
        const current = () => live() && this.form === c && (!old || this.saved.includes(old)) && !shared("names.hidden");
        // A new entry is noted before it is written, here before the first await, in this
        // copy's store. One the panel does not save is deleted below or by the next sweep().
        const fresh = values[3] ? conn.Secret : "";
        if (fresh) {
          this.saving = fresh;
          const notes = cleanupNotes();
          localStorage.setItem(NOTES, JSON.stringify([...notes, { space: this.space, entry: fresh, pending: true }]));
          await localStorage.flush();
          if (!current()) return void this.cleared.add(fresh);
          const task = {};
          try {
            await request({ Action: "save", Conn: conn, SQL: values[3] }, task);
          } finally {
            // A normal reply or a failure before dispatch rules out a late write.
            if (!task.inFlight) this.settled.add(fresh);
          }
        }
        // The save has settled, so a delete now finds what it wrote. One that fails is not
        // reported, since the panel shows something else now: its note stays for sweep().
        if (!current()) {
          if (fresh) await request({ Action: "forget", Conn: conn }).then(() => this.cleared.add(fresh), () => {});
          return;
        }
        this.fields[3].set_value("");
        this.save(conn, old);
        if (fresh) this.cleared.add(fresh);
        this.connect(conn, cx);
      } finally {
        this.saving = null;
        this.submitting = false;
      }
    });
  }

  // Stops waiting for tables. What is listed stays.
  stop(user = false) {
    if (user) this.typing = null;
    cancel(this.task);
    this.task = null;
    this.wanted = this.listing?.filter ?? null;
  }

  // Folds the open connection. Not called close(): that name is Herdr's, for a copy that goes.
  shut() {
    this.stop();
    this.active = this.tree = this.listing = null;
    this.wanted = null;
  }

  // Opens a connection, or folds the open one: a click on its row, Enter, Left and Right.
  toggle(c, cx) {
    if (this.active === c) this.shut();
    else this.connect(c, cx);
  }

  connect(c, cx) {
    if (!c.Database) return this.edit(c);
    if (this.active !== c) this.shut();
    this.active = c;
    this.stop();
    const filter = this.search.value().trim();
    if (!filter && this.tree) {
      this.error = null;
      this.wanted = "";
      this.listing = this.tree;
      return;
    }
    this.fetchPage(rootPage(filter), 0, cx);
  }

  // Keep the last good page on screen until the selected branch or search is ready.
  fetchPage(node, page, cx) {
    const c = this.active;
    if (this.search.value().trim() !== (node.filter ?? "")) return this.connect(c, cx);
    this.stop();
    this.wanted = node.filter ?? "";
    const task = this.task = {};
    const payload = { Action: node.action, Conn: c, Page: page, Schema: node.schema, Filter: node.filter };
    this.work(cx, async (live) => {
      try {
        const r = await request(payload, task);
        if (!live() || this.task !== task) return;
        fill(node, page, r);
        if (node.action === "schemas") this.tree = node;
        if (node.label) node.open = true;
        else this.listing = node;
      } catch (e) {
        if (this.task === task && !task.cancelled) throw e;
      } finally {
        if (this.task === task) this.task = null;
      }
    }, c);
  }

  toggleBranch(node, cx) {
    if (this.task || !node.count) return;
    if (node.action && !node.rows) this.fetchPage(node, 0, cx);
    else node.open = !node.open;
  }

  // `keys`: the pane takes the keyboard too, when it opens the table. The panel has lost it by then:
  // Herdr takes it on `pane.focus` and on `pane.split`, and gives a mod pane none.
  open(table, keys = false) {
    const { tab, space } = focused();
    if (space !== this.space) return;
    const existing = panes().find((p) => p.tab === tab && p.mod === "database-explorer");
    // In this order: a pane's localStorage is found by its props as text. Herdr gives a new
    // pane the props as written here, and after a restart with their names in alphabetical
    // order. Written any other way, a restart would leave the pane's kept tabs behind.
    const props = { space, tab };
    setShared("database.open", {
      ...props,
      Conn: this.active,
      Schema: table?.[0],
      Table: table?.[1],
      keys,
      time: Date.now(),
    });
    if (existing) run("pane.focus", { pane: existing.pane });
    else run("pane.split", { direction: "right", mod: "database-explorer", props });
  }

  // The table that is the shown tab of the Database pane in this Herdr tab, when it is one of the open
  // connection's: [schema, table], or null.
  shown() {
    if (!this.active) return null;
    const at = focused();
    const pane = panes().some((p) => p.tab === at?.tab && p.mod === MOD);
    return shownTable(shared("database.shown"), { space: this.space, tab: at?.tab, conn: this.active, pane });
  }

  // What the arrow keys go through, in the order draw() draws it: every connection and, under the
  // open one, its tables and the two rows that turn the page. "New SQL query" is a button: Tab goes
  // to it.
  lines(all) {
    const rows = [];
    for (const c of all) {
      const head = rows.length;
      const open = this.active === c;
      rows.push({ id: JSON.stringify(c), open, fold: (cx) => this.toggle(c, cx) });
      if (!open || !this.listing) continue;
      for (const { branch, table, node, page, id, or } of listItems(this.listing, c.Engine === "postgres")) {
        if (branch) rows.push({ id: branch.id, head, open: !!branch.open, fold: (cx) => this.toggleBranch(branch, cx) });
        else if (table) rows.push({ id: tableId(table), head, enter: () => this.open(table, true) });
        else if (node) rows.push({ id, or, head, enter: (cx) => this.fetchPage(node, page, cx) });
      }
    }
    return rows;
  }

  menu(c) {
    if (shared("names.hidden")) return;
    const menu = { space: this.space, conn: c, label: label(c) };
    openOverlay({ mod: "database-explorer", kind: "popup", width: 220, height: menuHeight(menu), props: { menu } });
  }

  // What the menu or its dialog asked for, on the saved connection it was opened on.
  act({ op, conn }) {
    if (shared("names.hidden")) return;
    const c = this.saved.find((s) => JSON.stringify(s) === JSON.stringify(conn));
    if (!c) return;
    if (op === "edit") return this.edit(c, c);
    if (op !== "forget") return;
    this.saved = this.saved.filter((x) => x !== c);
    this.queueSave(c);
    if (this.active === c) this.shut();
    if (this.editing === c) this.form = this.editing = null;
    if (this.error?.conn === c) this.error = null;
  }

  // Opens a SQLite file the person picks, saved and connected.
  pick(cx) {
    if (shared("names.hidden")) return;
    this.work(cx, async (live, cx) => {
      const paths = await pickFiles({ prompt: "Open database", multiple: false });
      if (paths?.length && live() && !shared("names.hidden")) {
        const c = { Engine: "sqlite", Database: paths[0], Source: "File" };
        this.save(c);
        this.connect(c, cx);
      }
    });
  }

  // Names the pane TITLE, once, when it has no name: a name someone gave it stays. From
  // render(), so a step later (a command is not run inside the draw).
  title(cx) {
    if (this.titled || checking()) return;
    const me = panes().find((p) => p.mod === MOD && p.tab === this.viewer.props.tab);
    if (!me) return;
    this.titled = true;
    if (me.name) return;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      run("pane.rename", { pane: me.pane, name: TITLE });
    });
  }

  // The panel's top row, as the Files, Search and Git panels': 32 px in the sheet, 42 px
  // with a line under it in a frame of its own. `tools`: its buttons, when there is a space.
  head(t, bare, tools = []) {
    return h_flex()
      .id("db-head")
      .h(bare ? 32 : 42)
      .flex_none()
      .pl(14)
      .pr(8)
      .gap(2)
      .items_center()
      .when(!bare, (el) => el.border_b(1).border_color(t.border))
      .child((bare ? div().font_medium() : div().font_semibold()).child("Databases"))
      .child(div().flex_1())
      .children(tools);
  }

  // The server form: the engine, each field under its name, and Connect or Save at the end.
  server(t, c, old) {
    // Each field under its name: a placeholder is gone once something is typed.
    const named = (i) =>
      v_flex()
        .min_w(0)
        .gap(3)
        .child(div().text_size(11).text_color(t.muted).child(FIELDS[i]))
        .child(this.own(field(this.fields[i], this.error?.fields?.includes(i))));
    const from = c.Source && c.Source !== "Host" ? " · " + c.Source : "";
    return v_flex()
      .id("server")
      .flex_none()
      .px(12)
      .pb(10)
      .gap(8)
      .child(heading(old ? "Edit server" : "New server").px(0))
      .child(
        h_flex().child(
          segmented("engine", ENGINES, c.Engine, (e) => {
            c.Engine = e;
            this.fields[2].set_value(e === "postgres" ? "5432" : "3306");
          }),
        ),
      )
      .child(div().text_size(11.5).text_color(t.dim).child("On this computer, 127.0.0.1" + from))
      .child(named(0))
      .child(h_flex().gap(6).child(named(1).flex_1()).child(named(2).flex_none().w(84)))
      .child(named(3))
      .child(
        div()
          .text_size(11.5)
          .text_color(t.dim)
          .child(
            old && secretOf(old)
              ? "Leave the password empty to keep the saved one."
              : "Passwords are saved in the system keyring.",
          ),
      )
      .child(
        h_flex()
          .pt(2)
          .gap(6)
          .justify_end()
          .child(
            button("cancel", "Cancel", () => this.closeForm(), { off: this.submitting }),
          )
          .child(
            button("save-server", old ? "Save" : "Connect", (cx) => this.submit(c, old, cx), {
              kind: "primary",
              off: this.submitting,
            }),
          ),
      );
  }

  // One connection: whether it is open, the database glyph, its name, then its engine and
  // port in a dimmer hand, all of it in the tooltip. A saved one has its menu on a button
  // too, for who never right-clicks. `lit`: the keyboard is on it. `chose`: the keys go on from here.
  row(t, c, i, lit, chose) {
    const d = this.hidden ? privateConnection(c) : describe(c);
    const active = this.active === c;
    const el = h_flex()
      .id("conn" + i)
      .h(ROW)
      .flex_none()
      .w_full()
      .min_w(0)
      .pl(8)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(7)
      .cursor_pointer()
      .when(lit, (e) => e.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .active((s) => s.bg(t.selected))
      .tooltip(d.full)
      .on_click((_, cx) => {
        chose();
        this.toggle(c, cx);
        cx.notify();
      })
      .child(svg(CHROME(active ? "chevron-down" : "chevron-right")).size(11).flex_none().text_color(t.dim))
      .child(svg(ICON("database")).size(12).flex_none().text_color(active ? t.accent : t.dim))
      .child(div().flex_shrink(1).min_w(0).truncate().when(active, (e) => e.font_medium()).child(d.name))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(11)
          .text_color(t.dim)
          .child([d.engine, d.where, d.from].filter(Boolean).join(" · ")),
      );
    if (this.hidden || !this.saved.includes(c)) return el;
    const tip = c.Engine === "sqlite" ? "Forget this connection" : "Edit or forget this connection";
    // Herdr gives the keyboard back to the list when the menu closes: to this row then.
    const menu = () => {
      chose();
      this.menu(c);
    };
    return el
      .on_mouse_down("right", menu)
      .child(icon("more" + i, ICON("more"), tip, menu, { place: "row" }));
  }

  // What an open connection holds: a new query, then its tables, the one the pane shows
  // marked. While tables are asked for, what is listed stays, dimmed, and the spinner turns
  // beside New SQL query. `out`: the children of the list, where each of these goes by itself, since
  // the list is scrolled only to a child of its own. `line` adds one that takes the keys (draw()).
  inside(t, c, shown, out, line) {
    const tools = h_flex()
      .id("query")
      .h(ROW)
      .flex_none()
      .pl(20)
      .pr(8)
      .gap(4)
      .items_center()
      .child(
        button("new-query", "New SQL query", () => this.open(), {
          off: this.hidden,
          icon: CHROME("terminal"),
          tip: "Write SQL on this connection, beside the terminals",
        }),
      )
      .child(div().flex_1());
    if (this.task) tools.child(working("", () => this.stop(true)).id("loading").tooltip("Loading tables…"));
    out.push(tools);
    const dim = this.task ? 0.5 : 1;
    if (!this.listing) {
      if (!this.task) out.push(button("retry", "Try again", (cx) => this.connect(c, cx)));
      return;
    }
    const pg = c.Engine === "postgres";
    for (const item of listItems(this.listing, pg)) {
      const { table, branch, indent } = item;
      if (branch) {
        const label = branch.label ?? (this.hidden ? alias("schema", branch.schema) : branch.schema);
        const symbol = branch.label ? ICON(branch.action === "only-views" ? "view" : "table") : CHROME("folder");
        const enabled = branch.count && !this.task;
        line((lit, chose) => h_flex().id(branch.id).h(ROW).when(lit, (e) => e.bg(t.selected)).flex_none().pl(indent).pr(9).gap(6).items_center().rounded(6)
          .role("button").accessibility_label(label + ", " + branch.count + (branch.open ? ", expanded" : ", collapsed"))
          .tooltip(label)
          .when(Boolean(enabled), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_, cx) => { chose(); this.toggleBranch(branch, cx); cx.notify(); }))
          .child(svg(CHROME(branch.open ? "chevron-down" : "chevron-right")).size(11).flex_none()
            .text_color(t.dim).opacity(branch.count ? 1 : 0))
          .child(svg(symbol).size(13).flex_none().text_color(branch.open ? t.accent : t.muted))
          .child(div().flex_1().min_w(0).truncate().text_color(branch.count ? t.foreground : t.dim).child(label))
          .child(div().text_size(11).text_color(t.dim).child(String(branch.count))));
        continue;
      }
      if (item.note) {
        out.push(div().pl(indent).py(5).text_color(t.dim).child(item.note));
        continue;
      }
      if (item.node) {
        line((lit, chose) => div().id(item.id).role("button").accessibility_label(item.label).flex().flex_none().h(ROW).pl(indent).items_center()
          .cursor_pointer().when(lit, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_, cx) => { chose(); this.fetchPage(item.node, item.page, cx); cx.notify(); })
          .child(item.label));
        continue;
      }
      const view = table[2].toLowerCase() === "view";
      const schema = this.hidden ? alias("schema", table[0] ?? "") : table[0];
      const name = this.hidden ? alias("table", table[1]) : table[1];
      const title = (pg ? schema + "." : "") + name;
      const on = Boolean(shown) && shown[0] === (table[0] ?? "") && shown[1] === table[1];
      line((lit, chose) =>
        h_flex()
          .id(item.id)
          .h(ROW)
          .flex_none()
          .w_full()
          .min_w(0)
          .pl(indent)
          .pr(8)
          .gap(7)
          .items_center()
          .rounded(7)
          .opacity(dim)
          .cursor_pointer()
          .when(lit, (e) => e.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .active((s) => s.bg(t.selected))
          .tooltip(title + (view ? " · view" : "") + (on ? " · shown in the pane" : ""))
          .on_click((_, cx) => {
            chose();
            this.open(table);
            cx.notify();
          })
          .child(svg(ICON(view ? "view" : "table")).size(12).flex_none().text_color(on ? t.accent : t.dim))
          .child(div().flex_1().min_w(0).truncate().when(on, (e) => e.font_medium()).child(this.listing.filter ? title : name)),
      );
    }
  }

  // Tab goes around the controls and the fields of the panel, or of the pane.
  render(cx) {
    return C.tabbed(this, cx, this.viewer?.keys ?? this.handle, () => this.draw(cx));
  }

  draw(cx) {
    if (this.other) return this.other.render();
    if (this.store) this.persist(cx);
    if (this.cleared.size || this.settled.size) {
      const notes = cleanupNotes().filter((n) => !this.cleared.has(n.entry));
      for (const n of notes) if (this.settled.has(n.entry)) n.pending = false;
      localStorage.setItem(NOTES, JSON.stringify(notes));
      this.cleared.clear();
      this.settled.clear();
    }
    const t = theme();
    const off = shared("powertools.features")?.database_explorer === false;
    const space = spaces().find((s) => s.id === focused()?.space);
    // Nothing to browse here: said the same way in the panel (at the start) and in the pane.
    const start = !this.viewer;
    const none = off
      ? empty("Database Explorer is off", "Turn it on in Power Tools Settings → Features.", {
          start,
          // empty() sets its quiet buttons 7 px out, so that their words stand under the text.
          actions: [button("open-features", "Open Features…", openFeatures, { kind: "secondary" }).mx(7)],
        })
      : !space || space.machine
        ? empty("Local spaces only", "Databases are browsed on this computer. Select a space that lives here.", {
            start,
          })
        : null;
    if (this.viewer) {
      this.title(cx);
      // The pane's open tabs, written here and not where they change (viewer.js, save()).
      if (this.viewer.dirty) this.viewer.save();
      // The Run key again, when keys.json changed: Herdr then dropped it with every binding.
      if (!checking()) fieldKeys.watch(MOD, cx);
      const pane = v_flex().id("database-pane").size_full().min_h(0).overflow_hidden().bg(t.background);
      pane.text_size(12.5).text_color(t.foreground);
      // "/" goes back into the SQL. Not while that or another text has the keyboard: there it is a letter.
      pane
        .on_key_down((e, cx) => {
          if (C.viewHasKeyboard(this)) this.viewer.slash(e, cx);
        })
        .on_key_up((e, cx) => {
          if (C.viewHasKeyboard(this)) this.viewer.toText(e, cx);
        });
      return none ? this.viewer.hold(pane).child(none) : this.viewer.draw(pane, cx);
    }
    // Bare in the sheet, as the panels beside: no frame of its own, a 32 px header with no
    // line. Found in the layout, not by a prop: a mod's localStorage is keyed by its props.
    const bare = this.bare || Boolean(panelPath(layout())?.some((node) => node.id === "sheet"));
    const root = v_flex().id("databases").size_full().min_h(0).overflow_hidden();
    root.text_size(12.5).text_color(t.foreground);
    root.on_key_down((e, cx) => this.key(e, cx)).on_key_up((e, cx) => this.keyUp(e, cx));
    for (const button of BUTTONS) root.on_mouse_down(button, (_e, cx) => this.press(cx));
    this.formUp = this.listed = false;
    this.draws++;
    if (!bare) root.rounded(10).bg(t.background).border_1().border_color(t.border);
    // Not on the list: a click there would take the keyboard from the terminal.
    root.child(div().id("keys").size(0).flex_none().track_focus(this.handle).on_mouse_down_out(() => this.pressed()));
    if (none) return root.child(this.head(t, bare)).child(none);
    // Under the title.
    const say = (text, error) => div().flex_none().px(6).child(C.message(t, text, error));
    if (space.id !== this.space && !checking()) {
      if (this.loading !== space.id) {
        this.loading = space.id;
        cx.spawn(async (cx) => {
          await cx.sleep(0);
          if (focused()?.space === space.id) this.load(space, cx);
          this.loading = null;
          cx.notify();
        });
      }
      return root.child(this.head(t, bare)).child(say("Looking for databases…"));
    }
    // A terminal of the space moved to another folder: the project may be another one.
    if (!checking() && spaceFolders(space, panes()).join("\n") !== this.at && !this.moving) {
      this.moving = true;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        this.moving = false;
        if (focused()?.space === this.space) this.find(space, cx);
      });
    }
    const ask = shared("database.connection");
    if (ask && ask.time !== this.asked) {
      this.asked = ask.time;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (shared("database.connection")?.time !== ask.time) return;
        setShared("database.connection", null);
        if (Date.now() - ask.time < 10000 && ask.space === this.space) this.act(ask);
        cx.notify();
      });
    }
    this.hidden = Boolean(shared("names.hidden"));
    root.child(
      this.head(
        t,
        bare,
        this.hidden
          ? []
          : [
              icon("reload", ICON("refresh"), "Look for this space's databases again", (cx) => this.load(space, cx), {
                spin: Boolean(this.looking),
              }),
              icon("host", ICON("add-server"), "Add a server…", () => this.edit()),
              icon("file", ICON("add-file"), "Open a SQLite file…", (cx) => this.pick(cx)),
            ],
      ),
    );
    const saved = this.saved || [];
    const found = this.found || [];
    const all = [...saved, ...found];
    if (this.error && (this.form || !all.includes(this.error.conn)))
      root.child(say(this.hidden ? "Database request failed" : this.error.text, true));
    if (this.hidden) root.child(say("Names hidden · Browse only"));
    this.formUp = Boolean(this.form) && !this.hidden;
    if (this.formUp) return root.child(this.server(t, this.form, this.editing));
    if (!all.length && this.hidden) return root.child(say("No databases yet"));
    if (!all.length)
      return root.child(
        empty(
          "No databases yet",
          [
            "Browse this space's local databases and run SQL in a pane beside the terminals.",
            "A running DDEV or Docker Compose database of this folder shows up here by itself.",
          ],
          {
            start: true,
            actions: [
              button("add-host", "Add a server…", () => this.edit(), { icon: ICON("add-server") }),
              button("add-file", "Open a SQLite file…", (cx) => this.pick(cx), { icon: ICON("add-file") }),
            ],
          },
        ),
      );
    if (!this.hidden) root.child(h_flex().flex_none().px(12).pb(6).child(this.own(finder(this.search, (cx) => this.clear(cx)))));
    const { list } = this;
    const shown = this.shown();
    const out = [];
    list.begin(this.space, this.lines(all), shown && tableId(shown));
    // A row that takes the keys too: `draw` gets whether it is marked, and what a click on it says.
    const line = (draw) => {
      const i = list.put(out.length);
      out.push(draw(list.lit(i), () => list.stand(i)));
    };
    // Saved by the person, then found running: each part under its own small heading.
    const part = (name, tip, items, from) => {
      if (!items.length) return;
      out.push(heading(name, items.length, tip));
      items.forEach((c, n) => {
        line((lit, chose) => this.row(t, c, from + n, lit, chose));
        if (this.error?.conn === c)
          out.push(C.message(t, this.hidden ? "Database request failed" : this.error.text, true).flex_none().pl(27));
        if (this.active === c) this.inside(t, c, shown, out, line);
      });
    };
    part("Saved", "Connections you added in this space", saved, 0);
    part("Found", "Running DDEV and Docker Compose databases of this space's folder", found, saved.length);
    list.end(this.draws, Date.now() - (this.pressedAt ?? 0) < PRESSED_MS);
    list.watch(cx);
    this.listed = true;
    return root.child(
      v_flex()
        .id("connections")
        .flex_1()
        .min_h(0)
        .px(5)
        .pb(5)
        .overflow_y_scrollbar()
        .track_scroll(list.scroll)
        .children(out),
    );
  }
}
