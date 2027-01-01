import { sources, tableKey } from "./complete.js";

// Per pane, indexed by the complete saved descriptor. No metadata on disk.
// Coalesce bursts of typing. A refresh drops both finished and in-flight results.
export class Catalog {
  constructor(conn, request) {
    this.conn = conn;
    this.request = request;
    this.tables = null;
    this.columns = new Map();
    this.pending = new Map();
    this.errors = new Set();
    this.truncated = new Set();
  }

  async pages(key, args, consume, live) {
    // A pending request may belong to a caller whose editor has since changed.
    while (live() && !this.errors.has(key)) {
      if (this.pending.has(key)) {
        if (await this.pending.get(key)) return;
        continue;
      }
      const load = async () => {
        const rows = [];
        for (let Page = 0; live(); Page++) {
          const r = await this.request({ Conn: this.conn, ...args, Page });
          rows.push(...(r.Rows ?? []));
          if (!r.More || !r.Rows?.length || Page >= 199) {
            if (r.More) this.truncated.add(key);
            consume(rows);
            return true;
          }
        }
      };
      const pending = load().catch(() => { this.errors.add(key); }).finally(() => this.pending.delete(key));
      this.pending.set(key, pending);
      if (await pending) return;
    }
  }

  async fetch(ctx, live) {
    if (!this.tables) {
      await this.pages("tables", { Action: "tables" }, (rows) => {
        this.tables = rows.map(([schema, name, type]) => ({
          schema, name, kind: /view/i.test(type) ? "View" : "Table",
        }));
      }, live);
    }
    if (!live() || !this.tables) return;
    for (const t of sources(ctx, this.tables)) {
      const key = tableKey(t);
      if (!live()) return;
      if (this.columns.has(key)) continue;
      await this.pages(key, { Action: "columns", Schema: t.schema, Table: t.name },
        (rows) => this.columns.set(key, rows), live);
    }
  }
}
