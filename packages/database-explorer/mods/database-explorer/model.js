export function connections(folder, rows) {
  const clean = (s) => s?.replace(/[\\/]+$/, "");
  const found = [];
  for (const [root, project, name, mysql, pg] of rows) {
    const ddev = clean(root) === clean(folder);
    if (!ddev && clean(project) !== clean(folder)) continue;
    for (const [port, engine] of [
      [mysql, "mysql"],
      [pg, "postgres"],
    ]) {
      if (!Number(port)) continue;
      found.push({
        Source: ddev ? "DDEV" : name,
        Port: Number(port),
        Engine: engine,
        Database: ddev ? "db" : "",
        User: ddev ? "db" : "",
        Secret: ddev ? "ddev" : "",
      });
    }
  }
  return found;
}

// The keyring entry a connection owns. DDEV's fixed login and a connection without a password have none.
export function secretOf(c) {
  return c?.Secret && c.Secret !== "ddev" ? c.Secret : "";
}

// The connection the form describes, from `base` and its fields. A typed password goes to the
// entry `base` already owns, else to a new one. An empty field keeps what is there.
export function connection(base, [Database, User, port, password], mint) {
  const Port = Number(port);
  if (!Database || !User || !Number.isInteger(Port) || Port < 1 || Port > 65535)
    throw Error("Enter database, user and port");
  return { ...base, Database, User, Port, Secret: password ? secretOf(base) || mint() : base.Secret || "" };
}

export function selection(editor) {
  const { start, end } = editor.selected_range();
  return (start === end ? editor.value() : editor.value().slice(start, end)).trim();
}

// Whether a database type holds numbers, as a driver names it (INT4, UNSIGNED BIGINT) or as
// a SQLite table declares it (decimal(8,2)). Arrays, ranges, bits and booleans do not.
const NUMBERS =
  /\b(?:INT|INTEGER|TINYINT|SMALLINT|MEDIUMINT|BIGINT|INT2|INT4|INT8|SERIAL|SMALLSERIAL|BIGSERIAL|FLOAT|FLOAT4|FLOAT8|DOUBLE|REAL|DEC|DECIMAL|NUMERIC|NUMBER|MONEY|YEAR|OID)\b/i;
export function numeric(type) {
  return NUMBERS.test(type || "");
}

// What a cell draws of a value: its first line, as far as the widest column shows it.
const CELL = 120;
export function cellText(value) {
  if (value == null) return "NULL";
  const head = value.slice(0, CELL);
  const end = head.search(/[\r\n]/);
  const line = end < 0 ? head : head.slice(0, end);
  return line.length < value.length ? line + "…" : line;
}

// About how wide a text draws, from its characters: the interface font is not measured.
// A share of the font size for each ASCII character, 0.6 for other letters, 1 for wide scripts.
const EM = Array.from({ length: 128 }, (_, code) => {
  const c = String.fromCharCode(code);
  if (/[iljI.,:;'|! ]/.test(c)) return 0.3;
  if (/[ftr()[\]\-/"]/.test(c)) return 0.4;
  if (/[mwMW@%]/.test(c)) return 0.9;
  return /[A-Z0-9_#$&+<=>?~]/.test(c) ? 0.68 : 0.58;
});
function span(text, size) {
  let em = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    em += code < 128 ? EM[code] : code > 0x2e7f ? 1 : 0.6;
  }
  return em * size;
}

// A column is as wide as its heading and the widest value of the page need, between a
// minimum that keeps a flag readable and a cap that keeps one long text from taking the
// pane. `keys`: the primary key columns, whose headings carry a mark.
export const COLUMN = { min: 44, max: 320, pad: 16, text: 13, small: 10.5 };
export function columnWidths(columns, rows, types = [], keys = []) {
  return columns.map((name, j) => {
    // The heading: the name with room for the sort arrow, over its type.
    let width = Math.max(
      span(name, COLUMN.text) + 14,
      span((keys.includes(name) ? "PK " : "") + (types[j] || ""), COLUMN.small),
    );
    for (const row of rows) {
      if (width >= COLUMN.max) break;
      width = Math.max(width, span(cellText(row[j]), COLUMN.text));
    }
    return Math.min(COLUMN.max, Math.max(COLUMN.min, Math.ceil(width + COLUMN.pad)));
  });
}

// 2340 as 2,340.
function grouped(n) {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

// Where a page of a table is: "101–200 of 2,340". `total` is the count once it has come,
// else null. The last page says the total itself, and a count that the page contradicts
// (rows were added since) is left out.
export function rangeText(page, rows, more, total = null) {
  const first = page * 100;
  if (!rows) return page ? "No more rows" : "No rows";
  const last = first + rows;
  const known = more ? (total > last ? total : null) : last;
  return grouped(first + 1) + "–" + grouped(last) + (known == null ? "" : " of " + grouped(known));
}

export function exportPage(grid, json) {
  const data = [grid.Columns, ...grid.Rows];
  if (json) return JSON.stringify({ columns: grid.Columns, rows: grid.Rows }, null, 2);
  return data
    .map((row) =>
      row
        .map((v) => {
          if (v == null) return "";
          const safe = /^[=+@\-\t\r]/.test(v) ? "'" + v : v;
          return '"' + safe.replace(/"/g, '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
}

// Decode data only. Never instantiate PHP classes or evaluate embedded content.
export function inspect(value) {
  if (value == null) return "NULL";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {}
  let i = 0;
  function take(s) {
    if (!value.startsWith(s, i)) throw Error();
    i += s.length;
  }
  function number(end) {
    const j = value.indexOf(end, i);
    if (j <= i) throw Error();
    const n = Number(value.slice(i, j));
    if (!Number.isFinite(n)) throw Error();
    i = j + 1;
    return n;
  }
  function parse(depth) {
    if (depth > 32) throw Error();
    const type = value[i++];
    if (type === "N") {
      take(";");
      return null;
    }
    take(":");
    if (type === "b") return !!number(";");
    if (type === "i" || type === "d") return number(";");
    const count = number(":");
    if (type === "s") {
      take('"');
      const start = i;
      for (let bytes = 0; bytes < count; ) {
        const c = value.codePointAt(i);
        if (c == null) throw Error();
        bytes += c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4;
        i += c < 65536 ? 1 : 2;
      }
      const s = value.slice(start, i);
      take('";');
      return s;
    }
    if (type !== "a") throw Error();
    take("{");
    const a = Object.create(null);
    for (let j = 0; j < count; j++) a[parse(depth + 1)] = parse(depth + 1);
    take("}");
    return a;
  }
  try {
    const decoded = parse(0);
    if (i === value.length) return JSON.stringify(decoded, null, 2);
  } catch {}
  return value;
}
