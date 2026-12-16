import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState } from "gpui-base";
import {
  checking,
  props,
  focused,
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
import * as fieldKeys from "./fieldkeys.js";
import { connection, secretOf } from "./model.js";
import { Confirm, Launch, Menu, menuHeight } from "./overlays.js";
import { bar, button, field, working } from "./ui.js";
import { Viewer } from "./viewer.js";

const MOD = "database-explorer";
// The server form: its fields, each under its name, and the engines as they are called.
const FIELDS = ["Database", "User", "Port", "Password"];
const ENGINES = [
  ["mysql", "MySQL"],
  ["mariadb", "MariaDB"],
  ["postgres", "PostgreSQL"],
];

function label(c) {
  return c.Engine === "sqlite"
    ? c.Database.split(/[\\/]/).pop()
    : c.Source + " · " + c.Engine + " · " + c.Database + " :" + c.Port;
}

export default class Explorer extends View {
  init(_props, cx) {
    // Opened by itself: a connection's menu (a popup), the question before forgetting (a
    // dialog), or by the command palette's Databases entry, to show the panel and go.
    const p = props();
    const Other = p?.menu ? Menu : p?.confirm ? Confirm : p?.overlay && !p.tab ? Launch : null;
    if (Other) return void (this.other = new Other(p, cx));
    if (p?.tab) this.viewer = new Viewer(p, cx);
    this.search = InputState.new({ placeholder: "Filter tables" });
    this.search.on("change", (_, cx) => this.refilter(cx));
    this.fields = FIELDS.map((name) => InputState.new({ placeholder: name === "Password" ? "Optional" : "" }));
    this.fields[3].set_masked(true);
    // Enter in a field of the server form is its Connect or Save button.
    for (const f of this.fields)
      f.on("submit", (_, cx) => {
        if (this.form) this.submit(this.form, this.editing, cx);
        cx.notify();
      });
    if (!this.viewer || checking()) return;
    // The Run key in the SQL's own text (keys.json, `mod:database-explorer > Input`): the
    // text takes Cmd+Enter for a new line and passes nothing on, so the key is bound as deep
    // as the text (fieldkeys.js) and comes back as a command.
    fieldKeys.bind(MOD, cx);
    cx.spawn(async (cx) => {
      for (;;) if ((await nextCommand()) === "run") this.viewer.run(cx);
    });
  }

  // The pane is going, or the app: what is open is written for the next time. A write goes
  // to the disk in the background. A closed pane's lands. A quitting app's does not, flush()
  // or not (0.1.21, seen in a sandbox): that is why the tabs are written as they change.
  close() {
    this.stop();
    if (!this.viewer) return;
    this.viewer.save();
    return localStorage.flush();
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
    this.key = "connections:" + space.id;
    this.saved = JSON.parse(localStorage.getItem(this.key) || "[]");
    this.found = [];
    this.fields[3].set_value("");
    this.shut();
    this.error = this.form = this.editing = null;
    this.search.set_value("");
    const current = (this.discovery = {});
    cx.spawn(async (cx) => {
      const found = await discover(space.folder).catch(() => []);
      if (current !== this.discovery) return;
      this.found = found.filter((c) => !this.saved.some((s) => s.Port === c.Port));
      cx.notify();
    });
  }

  // `conn`: the connection an error belongs to, drawn under its row. None: at the top.
  work(cx, fn, conn = null) {
    const ticket = this.discovery;
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        await fn(() => ticket === this.discovery && focused()?.space === this.space, cx);
      } catch (e) {
        if (ticket === this.discovery) this.error = { text: e.message, conn };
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
    this.store = [this.key, JSON.stringify(this.saved)];
    this.found = this.found.filter((x) => x.Port !== c.Port);
    if (old && this.active === old) this.shut();
    this.form = this.editing = null;
  }

  edit(c = { Engine: "mysql", Source: "Host", Port: 3306 }, saved = null) {
    this.form = { ...c };
    this.editing = saved;
    this.error = null;
    this.fields.forEach((f, i) => f.set_value(String([c.Database, c.User, c.Port, ""][i] ?? "")));
  }

  // The form's connection, saved and opened. A typed password goes to the keyring first.
  submit(c, old, cx) {
    this.work(cx, async (live, cx) => {
      const values = this.fields.map((f) => f.value());
      const conn = connection(c, values, () => this.space + "-" + Date.now());
      if (values[3]) await request({ Action: "save", Conn: conn, SQL: values[3] });
      if (!live()) return;
      this.fields[3].set_value("");
      this.save(conn, old);
      this.connect(conn, cx);
    });
  }

  // Stops waiting for tables. What is listed stays.
  stop() {
    cancel(this.task);
    this.task = null;
  }

  // Folds the open connection. Not called close(): that name is Herdr's, for a copy that goes.
  shut() {
    this.stop();
    this.active = this.tables = null;
  }

  // One page of the tables whose name contains the filter. What is listed stays, dimmed,
  // until the answer comes. A newer request drops this one's answer and its error.
  connect(c, cx, page = 0) {
    if (!c.Database) return this.edit(c);
    if (this.active !== c) this.shut();
    this.active = c;
    this.stop();
    const task = (this.task = {});
    const Filter = (this.wanted = this.search.value().trim());
    this.work(
      cx,
      async (live) => {
        try {
          const r = await request({ Action: "tables", Conn: c, Page: page, Filter }, task);
          if (!live() || this.task !== task) return;
          this.tables = r.Rows || [];
          this.more = r.More;
          this.page = page;
          this.filter = Filter;
        } catch (e) {
          if (this.task === task && !task.cancelled) throw e;
        } finally {
          if (this.task === task) this.task = null;
        }
      },
      c,
    );
  }

  open(table) {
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
      time: Date.now(),
    });
    if (existing) run("pane.focus", { pane: existing.pane });
    else run("pane.split", { direction: "right", mod: "database-explorer", props });
  }

  menu(c) {
    const menu = { space: this.space, conn: c, label: label(c) };
    openOverlay({ mod: "database-explorer", kind: "popup", width: 220, height: menuHeight(menu), props: { menu } });
  }

  // What the menu or its dialog asked for, on the saved connection it was opened on.
  act({ op, conn }, cx) {
    const c = this.saved.find((s) => JSON.stringify(s) === JSON.stringify(conn));
    if (!c) return;
    if (op === "edit") return this.edit(c, c);
    if (op !== "forget") return;
    this.saved = this.saved.filter((x) => x !== c);
    this.store = [this.key, JSON.stringify(this.saved)];
    if (this.active === c) this.shut();
    if (this.editing === c) this.form = this.editing = null;
    if (this.error?.conn === c) this.error = null;
    const Secret = secretOf(c);
    if (!Secret || this.saved.some((s) => s.Secret === Secret)) return;
    this.work(cx, async () => {
      await request({ Action: "forget", Conn: c }).catch((e) => {
        throw Error("Connection forgotten, but its password is still in the system keyring. " + e.message);
      });
    });
  }

  render(cx) {
    if (this.other) return this.other.render();
    if (this.store) localStorage.setItem(...this.store);
    this.store = null;
    if (this.viewer) {
      // The pane's open tabs, written here and not where they change (viewer.js, save()).
      if (this.viewer.dirty) this.viewer.save();
      // The Run key again, when keys.json changed: Herdr then dropped it with every binding.
      if (!checking()) fieldKeys.watch(MOD, cx);
    }
    const t = theme();
    const root = v_flex().size_full().p(8).gap(5).text_size(13).text_color(t.foreground).bg(t.surface);
    if (shared("powertools.features")?.database_explorer === false) return root.child("Database Explorer disabled");
    const space = spaces().find((s) => s.id === focused()?.space);
    if (!space || space.machine) return root.child("Select a local space");
    if (this.viewer) return this.viewer.draw(root, cx);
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
      return root.child("Looking for databases…");
    }
    const ask = shared("database.connection");
    if (ask && ask.time !== this.asked) {
      this.asked = ask.time;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (shared("database.connection")?.time !== ask.time) return;
        setShared("database.connection", null);
        if (Date.now() - ask.time < 10000 && ask.space === this.space) this.act(ask, cx);
        cx.notify();
      });
    }
    const header = bar("head")
      .child(div().font_semibold().child("Databases"))
      .child(button("reload", "↻", (cx) => this.load(space, cx)))
      .child(button("host", "+ Server", () => this.edit()))
      .child(
        button("file", "+ SQLite", (cx) =>
          this.work(cx, async (live, cx) => {
            const paths = await pickFiles({ prompt: "Open database", multiple: false });
            if (paths?.length && live()) {
              const c = { Engine: "sqlite", Database: paths[0], Source: "File" };
              this.save(c);
              this.connect(c, cx);
            }
          }),
        ),
      );
    root.child(header);
    const all = [...(this.saved || []), ...(this.found || [])];
    if (this.error && (this.form || !all.includes(this.error.conn)))
      root.child(div().text_color(t.blocked).child(this.error.text));
    if (this.form) {
      const c = this.form;
      const old = this.editing;
      // Each field under its name: a placeholder is gone once something is typed.
      const named = (i) =>
        v_flex()
          .min_w(0)
          .gap(2)
          .child(div().text_size(11).text_color(t.muted).child(FIELDS[i]))
          .child(field(this.fields[i]));
      return root
        .child(
          bar("engines").children(
            ENGINES.map(([e, name]) =>
              button(
                e,
                name,
                () => {
                  c.Engine = e;
                  this.fields[2].set_value(e === "postgres" ? "5432" : "3306");
                },
                e === c.Engine,
              ),
            ),
          ),
        )
        .child("127.0.0.1 · " + c.Source)
        .child(named(0))
        .child(h_flex().gap(6).child(named(1).flex_1()).child(named(2).flex_none().w(84)))
        .child(named(3))
        .child(
          old && secretOf(old)
            ? "Leave the password empty to keep the saved one."
            : "Passwords are saved in the system keyring.",
        )
        .child(
          bar("save")
            .child(
              button("cancel", "Cancel", () => {
                this.form = this.editing = null;
                this.fields[3].set_value("");
              }),
            )
            .child(
              button(
                "save-server",
                old ? "Save" : "Connect",
                (cx) => this.submit(c, old, cx),
                true,
              ),
            ),
        );
    }
    if (!all.length) return root.child("Add a local server or open a SQLite file.");
    const list = v_flex().id("connections").flex_1().overflow_y_scrollbar();
    for (const [i, c] of all.entries()) {
      const active = this.active === c;
      const toggle = button(
        "toggle" + i,
        (active ? "▾ " : "▸ ") + label(c),
        (cx) => {
          if (active) this.shut();
          else this.connect(c, cx);
        },
        active,
      );
      const row = bar("conn" + i);
      if (this.saved.includes(c))
        row.child(toggle.tooltip("Right-click for more")).on_mouse_down("right", () => this.menu(c));
      else row.child(toggle);
      list.child(row);
      if (this.error?.conn === c) list.child(div().px(7).pb(4).text_color(t.blocked).child(this.error.text));
      if (!active) continue;
      const tools = bar("query").child(button("new-query", "+ SQL query", () => this.open()));
      if (this.task) tools.child(working("Loading tables…", () => this.stop()));
      list.child(tools);
      const tables = v_flex().opacity(this.task ? 0.5 : 1);
      (this.tables || []).forEach((table, j) => {
        const title = (c.Engine === "postgres" ? table[0] + "." : "") + table[1];
        tables.child(
          button("table" + j, "   " + (table[2].toLowerCase() === "view" ? "◇ " : "▦ ") + title, () => this.open(table)),
        );
      });
      if (this.tables && !this.tables.length)
        tables.child(div().px(7).py(4).text_color(t.muted).child(this.filter ? "No tables match" : "No tables"));
      if (this.tables && this.page)
        tables.child(button("prev", "Previous tables", (cx) => this.connect(c, cx, this.page - 1)));
      if (this.tables && this.more)
        tables.child(button("more", "More tables", (cx) => this.connect(c, cx, this.page + 1)));
      list.child(tables);
    }
    return root.child(field(this.search)).child(list);
  }
}
