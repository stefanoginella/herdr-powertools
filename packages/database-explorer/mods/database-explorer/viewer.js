import { div } from "gpui-kit";
import { EditorState, Editor, InputState, h_flex, v_flex, ScrollHandle } from "gpui-base";
import { focused, shared, setShared, theme } from "herdr";
import { cancel, request } from "./client.js";
import { exportPage, inspect, selection } from "./model.js";
import { bar, button, field, working } from "./ui.js";

export class Viewer {
  constructor(props) {
    this.props = props;
    this.tabs = [];
    this.count = 0;
    this.history = [];
  }

  open({ Conn, Schema, Table }, cx) {
    const key = JSON.stringify([Conn, Schema, Table]);
    const old = Table && this.tabs.find((x) => x.key === key);
    if (old) {
      if (this.current) this.current.pending = null;
      this.current = old;
      return;
    }
    const tab = {
      key,
      Conn,
      Schema,
      Table,
      Page: 0,
      Sort: 0,
      Filter: "",
      mode: Table ? "data" : "run",
      title: Table || "Query " + ++this.count,
      scroll: ScrollHandle.new(),
      filter: InputState.new({ placeholder: "Filter rows…" }),
      typed: InputState.new({ placeholder: "Type table name" }),
    };
    this.tabs.push(tab);
    if (this.current) this.current.pending = null;
    this.current = tab;
    if (Table) return this.load(tab, cx);
    tab.editor = EditorState.new({ language: "sql", value: "", soft_wrap: true });
    tab.editor.on("change", (_, cx) => {
      tab.pending = null;
      tab.message = tab.error = "";
      const version = (tab.version = {});
      cx.notify();
      cx.spawn(async (cx) => {
        await cx.sleep(650);
        if (
          tab.version === version &&
          this.active() &&
          tab === this.current &&
          !tab.task &&
          tab.editor.value().trim()
        ) {
          this.load(tab, cx, "validate", tab.editor.value(), true);
        }
      });
    });
    tab.editor.focus();
  }

  active() {
    return (
      focused()?.tab === this.props.tab &&
      focused()?.space === this.props.space &&
      shared("powertools.features")?.database_explorer !== false
    );
  }

  load(tab, cx, Action = tab.mode, SQL = "", automatic = false) {
    if (!this.active() || tab.task) return;
    if (!automatic) tab.version = {};
    const { Conn, Schema, Table, Page, Sort, Filter, pending, version } = tab;
    const payload = { Conn, Schema, Table, Page, Sort, Filter, Action, SQL };
    if (Action === "apply") {
      if (!pending || pending.sql !== selection(tab.editor)) {
        tab.pending = null;
        tab.message = "";
        tab.error = "Selection changed. Run again to review.";
        return;
      }
      payload.Confirm = pending.Token;
      payload.Typed = tab.typed.value();
    }
    const task = (tab.task = {});
    const start = Date.now();
    tab.message = tab.error = "";
    tab.pending = null;
    tab.typed.set_value("");
    // The grid on screen stays, dimmed, while the request runs. When it ends the grid is the
    // answer's, or gone: only a validation leaves the one before it.
    let grid = Action === "validate" ? tab.grid : null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await request(payload, task);
        if (!this.tabs.includes(tab) || (version !== tab.version && Action !== "apply")) return;
        if (r.Write && Action === "run" && this.active() && this.current === tab) tab.pending = { ...r, sql: SQL };
        if (r.Columns) grid = { ...r, Rows: r.Rows || [], mode: Action, page: Page };
        tab.message =
          (r.Message || (r.Rows?.length || 0) + " rows" + (r.More ? " · limited" : "")) +
          " · " +
          (Date.now() - start) +
          " ms";
        if (r.Write && Action === "validate") tab.message = r.Write + " requires confirmation · " + r.Message;
        if ((Action === "run" && !r.Write) || Action === "apply") {
          this.history = [{ Conn, SQL }, ...this.history].slice(0, 20);
        }
      } catch (e) {
        if (!automatic || version === tab.version) tab[e.message === "Cancelled" ? "message" : "error"] = e.message;
      } finally {
        if (grid !== tab.grid) {
          tab.cell?.release();
          tab.cell = null;
        }
        tab.grid = grid;
        tab.task = null;
        cx.notify();
      }
    });
  }

  draw(root, cx) {
    if (!this.active()) {
      if (this.current) this.current.pending = null;
      return root;
    }
    const req = shared("database.open");
    if (req && req.tab === this.props.tab && req.space === this.props.space && req.time !== this.last) {
      this.last = req.time;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (!this.active() || shared("database.open")?.time !== req.time) return;
        setShared("database.open", null);
        if (Date.now() - req.time < 10000) this.open(req, cx);
        cx.notify();
      });
    }
    const tab = this.current;
    if (!tab) return root.child("Select a table or SQL query in Databases.");
    const t = theme();
    // While a request runs, every control stays in its place, dimmed and doing nothing.
    const busy = Boolean(tab.task);
    const idle = (fn) => (cx) => tab.task || fn(cx);
    // A grid is drawn as what it answered (its mode and page), so a click that asks for
    // another view moves nothing until that view is there.
    const rest = (el) => el.opacity(busy ? 0.5 : 1);
    const tabs = bar("tabs");
    this.tabs.forEach((item, i) => {
      tabs.child(
        button(
          "tab" + i,
          item.title,
          () => {
            tab.pending = null;
            this.current = item;
          },
          item === tab,
        ),
      );
      tabs.child(
        button("close" + i, "×", () => {
          if (item.task) return;
          item.version = {};
          for (const state of [item.editor, item.filter, item.typed, item.cell]) state?.release();
          this.tabs.splice(i, 1);
          if (tab === item) this.current = this.tabs.at(-1);
        }).opacity(item.task ? 0.4 : 1),
      );
    });
    root.child(tabs.child(button("new", "＋ SQL", (cx) => this.open({ Conn: tab.Conn }, cx))));
    const { Conn: c, pending, grid: g } = tab;
    root.child(
      div()
        .text_color(t.muted)
        .child(
          [
            c.Source,
            c.Engine,
            c.User,
            c.Port,
            c.Engine === "sqlite" && !pending ? c.Database.split(/[\\/]/).pop() : c.Database,
            tab.Schema,
          ]
            .filter(Boolean)
            .join("  /  "),
        ),
    );
    // One spot, always there: the running request and its Cancel, else what went wrong, else
    // what the last request said. Under the editor, or under a table's toolbars.
    const status = h_flex().id("status").min_h(30).flex_none().items_center().px(7);
    if (busy) status.child(working("Working…", () => cancel(tab.task)));
    else if (tab.error) status.child(div().flex_1().min_w(0).text_color(t.blocked).child(tab.error));
    else if (tab.message) status.child(div().flex_1().min_w(0).text_color(t.muted).child(tab.message));
    if (tab.editor) {
      root.child(Editor.new(tab.editor).h(145)).child(status);
      if (!pending) {
        const tools = rest(bar("actions"));
        for (const action of ["Validate", "Explain", "Run"])
          tools.child(
            button(
              action,
              action,
              idle((cx) => this.load(tab, cx, action.toLowerCase(), selection(tab.editor))),
              action === "Run",
            ),
          );
        tools.child(button("history", "History", idle(() => (tab.history = !tab.history))));
        root.child(tools);
        if (tab.history) {
          const history = rest(v_flex().id("recent").h(100).overflow_y_scrollbar());
          this.history
            .filter((h) => JSON.stringify(h.Conn) === JSON.stringify(c))
            .forEach(({ SQL }, i) => {
              history.child(
                button(
                  "history" + i,
                  SQL.slice(0, 80),
                  idle(() => {
                    tab.editor.set_value(SQL);
                    tab.history = false;
                  }),
                ),
              );
            });
          root.child(history);
        }
      }
    } else {
      const modes = rest(bar("modes"));
      for (const name of ["Data", "Structure", "Indexes", "Relations"])
        modes.child(
          button(
            name,
            name,
            idle((cx) => {
              tab.mode = name.toLowerCase();
              this.load(tab, cx);
            }),
            tab.mode === name.toLowerCase(),
          ),
        );
      root.child(modes);
      if ((busy && g ? g.mode : tab.mode) === "data")
        root.child(
          rest(bar("filter"))
            .child(field(tab.filter).w(185))
            .child(
              button(
                "apply-filter",
                "Filter",
                idle((cx) => {
                  tab.Filter = tab.filter.value();
                  tab.Page = 0;
                  this.load(tab, cx);
                }),
              ),
            ),
        );
      root.child(status);
    }
    if (pending) {
      root
        .child(
          div()
            .text_color(t.blocked)
            .font_semibold()
            .child("Confirm " + pending.Write + " · " + pending.Warning),
        )
        .child(div().id("sql").max_h(120).overflow_y_scrollbar().child(pending.sql));
      if (pending.Target) root.child("Type " + pending.Target + " to continue").child(field(tab.typed));
      const actions = bar("confirm").child(button("back", "Cancel", () => (tab.pending = null)));
      if (pending.Preview)
        actions.child(button("preview", "Preview rows", (cx) => this.load(tab, cx, "run", pending.Preview)));
      return root.child(
        actions.child(button("apply", "Execute " + pending.Write, (cx) => this.load(tab, cx, "apply", pending.sql))),
      );
    }
    if (!g) return root;
    const controls = rest(bar("results"));
    if (g.mode === "data") {
      if (g.page)
        controls.child(
          button(
            "prev",
            "‹",
            idle((cx) => {
              tab.Page--;
              this.load(tab, cx);
            }),
          ),
        );
      controls.child(div().child("Page " + (g.page + 1)));
      if (g.More)
        controls.child(
          button(
            "next",
            "›",
            idle((cx) => {
              tab.Page++;
              this.load(tab, cx);
            }),
          ),
        );
    }
    for (const format of ["CSV", "JSON"])
      controls.child(
        button(
          format,
          "Copy " + format,
          idle((cx) => cx.write_to_clipboard(exportPage(g, format === "JSON"))),
        ),
      );
    root.child(controls);
    if (tab.cell)
      root
        .child(
          rest(bar("inspect"))
            .child(
              button(
                "raw",
                "Copy original",
                idle((cx) => cx.write_to_clipboard(tab.raw)),
              ),
            )
            .child(
              button(
                "dismiss",
                "Close value",
                idle(() => {
                  tab.cell.release();
                  tab.cell = null;
                }),
              ),
            ),
        )
        .child(Editor.new(tab.cell).h(135));
    const area = rest(v_flex().id("grid").flex_1().overflow_scrollbar().track_scroll(tab.scroll));
    const width = Math.max(1, g.Columns.length) * 155;
    const header = h_flex().w(width).h(30).flex_none().bg(t.raised);
    g.Columns.forEach((name, j) => {
      const n = j + 1;
      header.child(
        div()
          .w(155)
          .overflow_hidden()
          .child(
            button(
              "sort" + j,
              name + (g.mode === "data" && Math.abs(tab.Sort) === n ? (tab.Sort > 0 ? " ↑" : " ↓") : ""),
              idle((cx) => {
                if (g.mode !== "data") return;
                tab.Sort = tab.Sort === n ? -n : n;
                tab.Page = 0;
                this.load(tab, cx);
              }),
            ),
          ),
      );
    });
    area.child(header);
    g.Rows.forEach((row, i) => {
      const line = h_flex()
        .w(width)
        .h(27)
        .flex_none()
        .items_center()
        .bg(i % 2 ? t.surface : t.background);
      row.forEach((v, j) =>
        line.child(
          div()
            .id("cell-" + i + "-" + j)
            .w(155)
            .px(7)
            .truncate()
            .text_color(v == null ? t.dim : t.foreground)
            .hover((s) => s.bg(t.hover))
            .child(v ?? "NULL")
            .on_click((_, cx) => {
              if (tab.task) return;
              tab.raw = v ?? "NULL";
              tab.cell?.release();
              tab.cell = EditorState.new({ readonly: true, soft_wrap: true, value: inspect(v) });
              cx.notify();
            }),
        ),
      );
      area.child(line);
    });
    return root.child(area);
  }
}
