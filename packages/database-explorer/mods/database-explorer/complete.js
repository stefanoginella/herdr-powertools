// Offsets use UTF-16, like EditorState. Keep the suffix of the statement for FROM aliases.
const words = (s) => s.split(" ");
const keywords = words("SELECT FROM WHERE AS AND OR NOT NULL IS TRUE FALSE IN EXISTS BETWEEN LIKE DISTINCT JOIN INNER LEFT RIGHT FULL CROSS OUTER ON USING GROUP BY ORDER ASC DESC LIMIT OFFSET HAVING UNION ALL CASE WHEN THEN ELSE END WITH RECURSIVE INSERT INTO VALUES UPDATE SET DELETE RETURNING OVER PARTITION CAST INTERSECT EXCEPT");
const common = words("COUNT SUM AVG MIN MAX ABS ROUND COALESCE NULLIF UPPER LOWER LENGTH TRIM REPLACE SUBSTR");
const functions = {
  postgres: "NOW DATE_TRUNC DATE_PART TO_CHAR TO_DATE TO_TIMESTAMP AGE STRING_AGG ARRAY_AGG GENERATE_SERIES CURRENT_DATABASE NEXTVAL ROW_NUMBER RANK",
  mysql: "NOW CURDATE DATE_FORMAT DATE_ADD DATEDIFF IFNULL IF CONCAT GROUP_CONCAT JSON_EXTRACT DATABASE",
  mariadb: "NOW CURDATE DATE_FORMAT DATE_ADD DATEDIFF IFNULL IF CONCAT GROUP_CONCAT JSON_EXTRACT DATABASE",
  sqlite: "DATE TIME DATETIME STRFTIME JULIANDAY IFNULL GROUP_CONCAT TYPEOF HEX RANDOM SQLITE_VERSION",
};
const relations = new Set(words("FROM JOIN UPDATE INTO"));
const reserved = new Set([...keywords, ...words("TABLE VIEW INDEX USER PRIMARY KEY DEFAULT COLLATE WINDOW NATURAL FOR FETCH LOCK")]);
const upper = (s) => s?.toUpperCase();
const same = (a, b) => upper(a) === upper(b);
const asciiFold = (s) => s?.replace(/[A-Z]/g, (c) => c.toLowerCase());
const sameAscii = (a, b) => asciiFold(a) === asciiFold(b);
const id = /^[\p{L}_][\p{L}\p{N}_$]*$/u;

function quote(name, engine) {
  const q = engine === "mysql" || engine === "mariadb" ? "`" : '"';
  return q + name.split(q).join(q + q) + q;
}

// One statement, excluding comments and literals. Treat quoted names as identifiers.
function tokens(sql, pos, engine) {
  const mysql = engine === "mysql" || engine === "mariadb";
  const re = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|\$(?:[a-z_]\w*)?\$|[\p{L}_][\p{L}\p{N}_$]*|\d+(?:\.\d*)?|[^\s]/giu;
  const out = [];
  for (let m; (m = re.exec(sql)); ) {
    let text = m[0], quoted = false;
    const start = m.index;
    if (mysql && text === "#") {
      const end = sql.indexOf("\n", start);
      re.lastIndex = end < 0 ? sql.length : end;
    } else if (text === "'" || text === '"' || text === "`" || (text === "[" && engine === "sqlite")) {
      const q = text === "[" ? "]" : text;
      let i = start + 1, closed = false;
      for (; i < sql.length; i++) {
        if (sql[i] === "\\" && (mysql || /[eE]/.test(sql[start - 1] ?? ""))) i++;
        else if (sql[i] === q) {
          if (sql[i + 1] === q) i++;
          else { closed = true; i++; break; }
        }
      }
      if (pos > start && (pos < i || !closed)) return null;
      re.lastIndex = i;
      quoted = text !== "'";
      text = quoted ? sql.slice(start + 1, i - 1).split(q + q).join(q) : "?";
    } else if (engine === "postgres" && text.startsWith("$") && text.endsWith("$") && text.length > 1) {
      const end = sql.indexOf(text, re.lastIndex);
      re.lastIndex = end < 0 ? sql.length : end + text.length;
      if (pos > start && (end < 0 || pos < re.lastIndex)) return null;
      text = "?";
    }
    if (!quoted && (text.startsWith("--") || text.startsWith("/*") || (mysql && text === "#"))) {
      if (pos > start && pos <= re.lastIndex && !(text.endsWith("*/") && pos === re.lastIndex)) return null;
      continue;
    }
    if (!quoted && text === ";") {
      if (start >= pos) break;
      out.length = 0;
    } else out.push({ start, end: re.lastIndex, text, quoted, word: quoted ? "" : upper(text), name: quoted || id.test(text) });
  }
  return out;
}

function scanScope(ts, start, end, pos, nameOf) {
  const refs = [];
  let from = false, depth = 0, inFrom = false;
  for (let i = start; i < end; i++) {
    const w = ts[i].word;
    if (w === "(") depth++;
    if (w === ")") depth = Math.max(0, depth - 1);
    if (depth) continue;
    if (["UNION", "INTERSECT", "EXCEPT"].includes(w)) {
      if (ts[i].start >= pos) break;
      refs.length = 0;
      from = false;
      if (ts[i].end <= pos) inFrom = false;
      continue;
    }
    if (["WHERE","GROUP","ORDER","SET","VALUES","LIMIT","HAVING","RETURNING"].includes(w)) from = false;
    if (ts[i].end <= pos) inFrom = from;
    if (!relations.has(w) && !(from && w === ",")) continue;
    from = true;
    let j = i + 1, schema;
    if (j >= end || !ts[j]?.name) continue;
    if (j + 1 < end && ts[j + 1]?.word === ".") {
      schema = ts[j];
      j += 2;
    }
    if (j >= end || !ts[j]?.name) continue;
    const name = ts[j++];
    if (j < end && ts[j]?.word === "AS") j++;
    const alias = j < end && ts[j]?.name && !reserved.has(ts[j].word) ? ts[j] : null;
    refs.push({ schema: schema && nameOf(schema), name: nameOf(name), alias: alias && nameOf(alias),
      schemaQuoted: schema?.quoted, nameQuoted: name.quoted, aliasQuoted: alias?.quoted });
  }
  return { refs, inFrom };
}

export function context(sql, pos, engine, manual = false) {
  const ts = tokens(sql, pos, engine);
  if (!ts) return null;
  const left = ts.filter((t) => t.start < pos);
  const token = left.at(-1);
  const part = token?.end >= pos && token.name && token.word ? left.pop() : null;
  const prefix = part ? sql.slice(part.start, pos) : "";
  const dot = left.at(-1)?.word === ".";
  // PostgreSQL folds only unquoted names. Keep quoted spelling through alias lookup.
  const nameOf = (t) => engine === "postgres" && !t.quoted ? t.text.toLowerCase() : t.text;
  const ownerToken = dot && left.at(-2)?.name ? left.at(-2) : null;
  const owner = ownerToken ? nameOf(ownerToken) : null;
  const schemaToken = owner && left.at(-3)?.word === "." && left.at(-4)?.name ? left.at(-4) : null;
  if (dot && !owner) return null;
  if (!manual && !prefix && !(owner && token.end === pos)) return null;
  const stack = [];
  const subqueries = [];
  const isQuery = (i) => ["SELECT", "WITH"].includes(ts[i]?.word);
  for (let i = 0; i < ts.length; i++) {
    if (ts[i].word === "(") stack.push(i);
    else if (ts[i].word === ")" && stack.length) {
      const open = stack.pop();
      if (ts[open].end <= pos && ts[i].start >= pos && isQuery(open + 1)) subqueries.push([open + 1, i]);
    }
  }
  for (const open of stack) {
    if (ts[open].end <= pos && isQuery(open + 1)) subqueries.push([open + 1, ts.length]);
  }
  subqueries.sort((a, b) => b[0] - a[0]);
  const scopes = [...subqueries, [0, ts.length]];
  const { refs, inFrom } = scanScope(ts, scopes[0][0], scopes[0][1], pos, nameOf);
  const outerRefs = scopes.slice(1).map(([s, e]) => scanScope(ts, s, e, pos, nameOf).refs);
  const previous = left.at(owner ? -3 : -1)?.word;
  const table = relations.has(previous) || (previous === "," && inFrom);
  if (!manual && !owner && prefix.length < (table || refs.length ? 1 : 2)) return null;
  return { engine, pos, prefix, owner, refs, outerRefs, table, nested: subqueries.length > 0,
    schema: schemaToken && nameOf(schemaToken),
    schemaQuoted: schemaToken?.quoted, ownerQuoted: ownerToken?.quoted,
    start: part?.start ?? pos, end: part?.end ?? pos, paren: sql[part?.end ?? pos] === "(" };
}

export const tableKey = (t) => JSON.stringify([t.schema, t.name]);

function matchesName(engine, actual, name, quoted) {
  if (engine === "sqlite") return sameAscii(actual, name);
  return quoted || engine === "postgres" ? actual === name : same(actual, name);
}

export function sources(ctx, tables) {
  if (ctx.table) return [];
  const matches = [];
  let refs = ctx.refs;
  if (ctx.owner) {
    const matchOwner = (list) => list.filter((r) => matchesName(ctx.engine, r.alias ?? r.name, ctx.owner,
      ctx.ownerQuoted || (r.alias ? r.aliasQuoted : r.nameQuoted)));
    refs = ctx.schema ? [] : matchOwner(refs);
    if (!refs.length && !ctx.schema) {
      for (const outer of ctx.outerRefs ?? []) {
        refs = matchOwner(outer);
        if (refs.length) break;
      }
    }
    if (!refs.length && (ctx.schema || !ctx.nested)) refs = [{ name: ctx.owner, schema: ctx.schema,
      nameQuoted: ctx.ownerQuoted, schemaQuoted: ctx.schemaQuoted }];
  }
  for (const r of refs) {
    const found = tables.filter((t) => matchesName(ctx.engine, t.name, r.name, r.nameQuoted) &&
      (!r.schema || matchesName(ctx.engine, t.schema, r.schema, r.schemaQuoted)));
    const t = found.find((t) => t.schema === "public") ?? found[0];
    if (t) matches.push({ ...t, alias: r.alias });
  }
  return matches;
}

export function suggestions(ctx, tables = [], columns = new Map()) {
  const { engine, prefix, owner, table } = ctx;
  const rows = [], seen = new Set();
  const q = (name) => quote(name, engine);
  const wanted = upper(prefix);
  function add(label, kind, detail, insert = label, back = 0) {
    if (!upper(label).startsWith(wanted) || seen.has(insert) || insert === prefix) return;
    seen.add(insert);
    rows.push({ label, kind, detail, insert, back });
  }
  const refs = sources(ctx, tables);
  if (!table) {
    for (const r of refs) {
      if (!owner && r.alias) add(r.alias, "Alias", r.name, q(r.alias));
      const collides = !r.alias && r.schema && refs.some((o) => o !== r && same(o.alias ?? o.name, r.name));
      for (const [name, type] of columns.get(tableKey(r)) ?? []) {
        const source = collides ? r.schema + "." + r.name : (r.alias ?? r.name);
        const qualifier = !owner && refs.length > 1
          ? (collides ? q(r.schema) + "." + q(r.name) : q(source)) + "."
          : "";
        add(name, "Column", [type, source].filter(Boolean).join(" · "), qualifier + q(name));
      }
    }
  }
  if (!owner || !refs.length) {
    if (!owner && !table) {
      for (const k of keywords) {
        if (k === "RETURNING" && engine === "mysql") continue;
        if (k === "FULL" && ["mysql","mariadb"].includes(engine)) continue;
        add(k, "Keyword", "");
      }
      for (const f of [...common, ...words(functions[engine] ?? "")])
        add(f, "Function", engine, f + (ctx.paren ? "" : "()"), ctx.paren ? 0 : 1);
    }
    if (owner || table || prefix) {
      for (const t of tables) {
        if (rows.length >= 150) break;
        if (owner && !matchesName(engine, t.schema, owner, ctx.ownerQuoted)) continue;
        if (!owner) add(t.schema, "Schema", "", q(t.schema) + ".");
        if (!upper(t.name).startsWith(wanted)) continue;
        const qualify = !owner && engine === "postgres" && t.schema !== "public";
        add(t.name, t.kind, t.schema, (qualify ? q(t.schema) + "." : "") + q(t.name));
      }
    }
  }
  return rows.slice(0, 150);
}
