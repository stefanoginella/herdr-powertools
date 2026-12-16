import { View, div } from "gpui-kit";
import { v_flex, InputState } from "gpui-base";
import { checking, props, focused, panes, pickFiles, run, shared, setShared, spaces, theme } from "herdr";
import { discover, request } from "./client.js";
import { bar, button, field } from "./ui.js";
import { Viewer } from "./viewer.js";

function label(c) {
  return c.Engine === "sqlite"
    ? c.Database.split(/[\\/]/).pop()
    : c.Source + " · " + c.Engine + " · " + c.Database + " :" + c.Port;
}

export default class Explorer extends View {
  init() {
    if (props()?.tab) this.viewer = new Viewer(props());
    this.search = InputState.new({ placeholder: "Filter tables" });
    this.search.on("change", (_, cx) => cx.notify());
    this.fields = ["Database", "User", "Port", "Password"].map((placeholder) => InputState.new({ placeholder }));
    this.fields[3].set_masked(true);
  }

  load(space, cx) {
    this.space = space.id;
    this.key = "connections:" + space.id;
    this.saved = JSON.parse(localStorage.getItem(this.key) || "[]");
    this.found = [];
    this.fields[3].set_value("");
    this.active = this.error = this.form = null;
    this.search.set_value("");
    const current = (this.discovery = {});
    cx.spawn(async (cx) => {
      const found = await discover(space.folder).catch(() => []);
      if (current !== this.discovery) return;
      this.found = found.filter((c) => !this.saved.some((s) => s.Port === c.Port));
      cx.notify();
    });
  }

  work(cx, fn) {
    const ticket = this.discovery;
    this.error = "";
    cx.spawn(async (cx) => {
      try {
        await fn(() => ticket === this.discovery && focused()?.space === this.space, cx);
      } catch (e) {
        if (ticket === this.discovery) this.error = e.message;
      }
      cx.notify();
    });
  }

  save(c) {
    this.saved.push(c);
    localStorage.setItem(this.key, JSON.stringify(this.saved));
    this.found = this.found.filter((x) => x.Port !== c.Port);
    this.form = null;
  }

  edit(c = { Engine: "mysql", Source: "Host", Port: 3306 }) {
    this.form = { ...c };
    this.fields.forEach((f, i) => f.set_value(String([c.Database, c.User, c.Port, ""][i] ?? "")));
  }

  connect(c, cx, page = 0) {
    if (!c.Database) return this.edit(c);
    this.active = c;
    this.tables = [];
    this.more = false;
    this.page = page;
    const pending = (this.pending = {});
    this.work(cx, async (live) => {
      const r = await request({ Action: "tables", Conn: c, Page: page });
      if (live() && this.pending === pending) {
        this.tables = r.Rows || [];
        this.more = r.More;
      }
    });
  }

  open(table) {
    const { tab, space } = focused();
    if (space !== this.space) return;
    const existing = panes().find((p) => p.tab === tab && p.mod === "database-explorer");
    const props = { tab, space };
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

  render(cx) {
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
    if (this.error) root.child(div().text_color(t.blocked).child(this.error));
    if (this.form) {
      const c = this.form;
      return root
        .child(
          bar("engines").children(
            ["mysql", "mariadb", "postgres"].map((e) =>
              button(
                e,
                e,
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
        .children(this.fields.map(field))
        .child("Passwords are saved in the system keyring.")
        .child(
          bar("save")
            .child(
              button("cancel", "Cancel", () => {
                this.form = null;
                this.fields[3].set_value("");
              }),
            )
            .child(
              button(
                "save-server",
                "Connect",
                (cx) =>
                  this.work(cx, async (live, cx) => {
                    const [Database, User, port, password] = this.fields.map((f) => f.value());
                    const Port = Number(port);
                    if (!Database || !User || !Number.isInteger(Port) || Port < 1 || Port > 65535)
                      throw Error("Enter database, user and port");
                    const conn = { ...c, Database, User, Port, Secret: password ? this.space + "-" + Date.now() : "" };
                    if (password) await request({ Action: "save", Conn: conn, SQL: password });
                    if (!live()) return;
                    this.fields[3].set_value("");
                    this.save(conn);
                    this.connect(conn, cx);
                  }),
                true,
              ),
            ),
        );
    }
    if (!this.saved?.length && !this.found?.length) return root.child("Add a local server or open a SQLite file.");
    const list = v_flex().id("connections").flex_1().overflow_y_scrollbar();
    for (const [i, c] of [...(this.saved || []), ...(this.found || [])].entries()) {
      const active = this.active === c;
      const row = bar("conn" + i).child(
        button(
          "toggle" + i,
          (active ? "▾ " : "▸ ") + label(c),
          (cx) => {
            if (active) this.active = null;
            else this.connect(c, cx);
          },
          active,
        ),
      );
      if (this.saved.includes(c))
        row.child(
          button("remove" + i, "Forget", () => {
            this.saved = this.saved.filter((x) => x !== c);
            localStorage.setItem(this.key, JSON.stringify(this.saved));
            if (active) this.active = null;
          }),
        );
      list.child(row);
      if (!active) continue;
      list.child(button("query", "+ SQL query", () => this.open()));
      const filter = this.search.value().toLowerCase();
      this.tables.forEach((table, j) => {
        const title = (c.Engine === "postgres" ? table[0] + "." : "") + table[1];
        if (title.toLowerCase().includes(filter))
          list.child(
            button("table" + j, "   " + (table[2].toLowerCase() === "view" ? "◇ " : "▦ ") + title, () =>
              this.open(table),
            ),
          );
      });
      if (this.page) list.child(button("prev", "Previous tables", (cx) => this.connect(c, cx, this.page - 1)));
      if (this.more) list.child(button("more", "More tables", (cx) => this.connect(c, cx, this.page + 1)));
    }
    return root.child(field(this.search)).child(list);
  }
}
