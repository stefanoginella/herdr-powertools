import { div } from "gpui-kit";
import { EditorState, Editor, InputState, h_flex, v_flex, ScrollHandle, Scrollbar } from "gpui-base";
import { focused, shared, setShared, theme } from "herdr";
import { cancel, request } from "./client.js";
import { cellText, columnWidths, exportPage, inspect, numeric, rangeText, selection } from "./model.js";
import { bar, button, field, working } from "./ui.js";

const ROW = 27;
const BAR = 12;
// A theme color, see-through: the open cell and its row are lit over the row's own stripe.
const tint = (color, alpha) => (color.length === 7 ? color + alpha : color);

// A grid, as the request it answers asked for it: the mode, page, sort and filter it is
// drawn by until the next answer, each column's width, type and whether it holds numbers.
function answer(r, mode, page, sort, filter) {
  const Rows = r.Rows || [];
  const types = r.Columns.map((_, j) => (r.Types?.[j] || "").toLowerCase());
  const keys = (mode === "data" && r.Keys) || [];
  return {
    ...r,
    Rows,
    mode,
    page,
    sort,
    filter,
    types,
    keys,
    // What each cell draws, worked out once: a draw only places it.
    texts: Rows.map((row) => row.map(cellText)),
    widths: columnWidths(r.Columns, Rows, types, keys),
    right: types.map(numeric),
  };
}

export class Viewer {
  constructor(props) {
    this.props = props;
    this.tabs = [];
    this.count = 0;
    this.serial = 0;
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
      n: ++this.serial,
      Conn,
      Schema,
      Table,
      Page: 0,
      Sort: 0,
      Filter: "",
      mode: Table ? "data" : "run",
      title: Table || "Query " + ++this.count,
      // The rows scroll down by themselves, and across together with their header.
      scroll: ScrollHandle.new(),
      across: ScrollHandle.new(),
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
        if (r.Columns) grid = answer(r, Action, Page, Sort, Filter);
        // The last page says how many rows there are. Before it, a count does.
        if (Action === "data" && r.More) this.countRows(tab, cx, Filter);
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
          tab.cell = tab.at = null;
          // Another page starts at its first row, and other columns at the first of them.
          if (grid && this.tabs.includes(tab)) {
            tab.scroll.scroll_to_item(0);
            if (String(grid.Columns) !== String(tab.grid?.Columns)) tab.across.scroll_to_item(0);
          }
        }
        tab.grid = grid;
        tab.task = null;
        cx.notify();
      }
    });
  }

  // How many rows the table has under a filter, asked apart from the page so that a slow
  // count never holds the rows back. One count a filter: turning pages and sorting keep it,
  // Data and Filter ask again. A count that fails says nothing and is not tried again.
  countRows(tab, cx, Filter) {
    if (tab.total?.Filter === Filter || tab.counting?.Filter === Filter) return;
    this.uncount(tab);
    const counting = (tab.counting = { Filter, task: {} });
    const { Conn, Schema, Table } = tab;
    cx.spawn(async (cx) => {
      let n = null;
      try {
        n = (await request({ Conn, Schema, Table, Filter, Action: "count" }, counting.task)).Total ?? null;
      } catch {
        // Too slow, cancelled or refused: the range alone says where the page is.
      }
      // Another filter, a refresh or a closed tab since: this answer is for rows no longer shown.
      if (tab.counting !== counting) return;
      tab.counting = null;
      tab.total = { Filter, n };
      cx.notify();
    });
  }

  // Forgets the total and stops a count on its way.
  uncount(tab) {
    cancel(tab.counting?.task);
    tab.counting = tab.total = null;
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
          this.uncount(item);
          for (const state of [item.editor, item.filter, item.typed, item.cell, item.scroll, item.across])
            state?.release();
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
              this.uncount(tab);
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
                  this.uncount(tab);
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
    const data = g.mode === "data";
    const controls = rest(bar("results"));
    if (data) {
      // Both arrows are always there, so the range between them and the page never moves.
      const turn = (id, label, by, on) =>
        controls.child(
          button(
            id,
            label,
            idle((cx) => {
              if (!on) return;
              tab.Page = g.page + by;
              this.load(tab, cx);
            }),
          ).opacity(on ? 1 : 0.3),
        );
      turn("prev", "‹", -1, g.page > 0);
      turn("next", "›", 1, g.More);
      const total = tab.total?.Filter === g.filter ? tab.total.n : null;
      controls.child(
        div().flex_none().px(4).text_color(t.muted).child(rangeText(g.page, g.Rows.length, g.More, total)),
      );
    }
    controls.child(div().flex_1());
    for (const format of ["CSV", "JSON"])
      controls.child(
        button(
          format,
          "Copy " + format,
          idle((cx) => cx.write_to_clipboard(exportPage(g, format === "JSON"))),
        ),
      );
    root.child(controls).child(rest(this.grid(tab, g, t)));
    // The open value, in a strip under the grid: the grid's top stays where it is.
    const at = tab.cell && tab.at;
    if (!at) return root;
    const shut = () => {
      tab.cell.release();
      tab.cell = tab.at = null;
    };
    const where = g.Columns[at.col] + " · row " + ((data ? g.page * 100 : 0) + at.row + 1);
    return root
      .child(
        rest(bar("inspect"))
          .child(div().flex_1().min_w(0).truncate().px(4).text_color(t.muted).child(where))
          .child(
            button(
              "raw",
              "Copy original",
              idle((cx) => cx.write_to_clipboard(tab.raw)),
            ),
          )
          .child(button("dismiss", "×", idle(shut)).tooltip("Close value")),
      )
      .child(rest(div().flex_none().child(Editor.new(tab.cell).h(135))));
  }

  // Opens a cell's value in the strip under the grid. A second click on the open cell closes it.
  pick(tab, row, col) {
    if (tab.task || !tab.grid?.Rows[row]) return;
    const same = tab.cell && tab.at?.row === row && tab.at.col === col;
    tab.cell?.release();
    tab.cell = tab.at = null;
    if (same) return;
    const value = tab.grid.Rows[row][col];
    tab.raw = value ?? "NULL";
    tab.at = { row, col };
    tab.cell = EditorState.new({ readonly: true, soft_wrap: true, value: inspect(value) });
    // The strip takes the grid's last rows: keep the open one in sight.
    tab.scroll.scroll_to_item(row);
  }

  // The header stays while the rows scroll down, and goes across with them: both are in one
  // area that scrolls across, and only the rows scroll down inside it. No draw reads a
  // scroll position. The rows' bar is drawn at the pane's edge: their own may be out of sight.
  //
  // Both areas own both axes, though each has room to move along one only. Every scroll
  // area under the pointer gets the same wheel event (no one stops it), and an area that
  // owns one axis takes a movement along the other for its own: rows that own only "down"
  // would go down on a sideways swipe, and the outer area sideways on a plain wheel. An
  // area that owns both keeps the larger movement and drops the other, as one area would.
  grid(tab, g, t) {
    const data = g.mode === "data";
    const rows = "rows" + tab.n;
    const across = "across" + tab.n;
    const head = g.types.some(Boolean) ? 40 : 30;
    const at = tab.cell && tab.at;
    const header = h_flex().h(head).flex_none().bg(t.raised).border_b(1).border_color(t.border);
    g.Columns.forEach((name, j) => {
      const n = j + 1;
      const key = g.keys.includes(name);
      const title = h_flex().gap(4).child(div().min_w(0).truncate().font_medium().child(name));
      if (data && Math.abs(g.sort) === n)
        title.child(
          div()
            .flex_none()
            .text_color(t.accent)
            .child(g.sort > 0 ? "↑" : "↓"),
        );
      const type = h_flex().gap(4).text_size(10.5).text_color(t.dim);
      if (key) type.child(div().flex_none().font_semibold().text_color(t.accent).child("PK"));
      type.child(div().min_w(0).truncate().child(g.types[j]));
      const cell = v_flex()
        .id("sort" + j)
        .w(g.widths[j])
        .h_full()
        .flex_none()
        .px(7)
        .justify_center()
        .overflow_hidden()
        .tooltip([name, g.types[j], key && "primary key"].filter(Boolean).join(" · "))
        .child(g.right[j] ? title.justify_end() : title);
      if (head > 30) cell.child(g.right[j] ? type.justify_end() : type);
      if (data)
        cell
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_, cx) => {
            if (tab.task) return;
            tab.Sort = g.sort === n ? -n : n;
            tab.Page = 0;
            this.load(tab, cx);
          });
      header.child(cell);
    });
    const body = v_flex().id(rows).flex_1().min_h(0).overflow_scroll().track_scroll(tab.scroll);
    g.Rows.forEach((row, i) => {
      const open = at?.row === i;
      const line = h_flex()
        .h(ROW)
        .flex_none()
        .bg(open ? tint(t.accent, "1f") : i % 2 ? t.surface : t.background);
      row.forEach((v, j) => {
        const lit = open && at.col === j;
        const cell = div()
          .id("cell-" + i + "-" + j)
          .w(g.widths[j])
          .h_full()
          .flex_none()
          .px(7)
          .line_height(ROW + "px")
          .truncate()
          .text_color(v == null ? t.dim : t.foreground)
          .hover((s) => s.bg(lit ? tint(t.accent, "59") : t.hover))
          .child(g.texts[i][j])
          .on_click((_, cx) => {
            this.pick(tab, i, j);
            cx.notify();
          });
        if (lit) cell.bg(tint(t.accent, "47"));
        line.child(g.right[j] ? cell.text_right() : cell);
      });
      body.child(line);
    });
    // Room past the last column and the last row, where the bars are drawn over the grid.
    const width = g.widths.reduce((sum, w) => sum + w, BAR);
    body.child(div().h(BAR).flex_none());
    return div()
      .relative()
      .flex_1()
      .min_h(0)
      .child(
        h_flex()
          .id(across)
          .size_full()
          .overflow_scroll()
          .track_scroll(tab.across)
          // Zero wide, at the start: what a grid with other columns is scrolled back to.
          .child(div().w(0).flex_none())
          .child(v_flex().w(width).min_w_full().h_full().flex_none().child(header).child(body)),
      )
      .child(Scrollbar.horizontal(across).absolute().inset_0())
      .child(Scrollbar.vertical(rows).viewport_from_layout().absolute().top(head).right(0).bottom(0).w(BAR));
  }
}
