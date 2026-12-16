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
