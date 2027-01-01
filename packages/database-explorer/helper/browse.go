package main

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

var likeEscape = strings.NewReplacer("!", "!!", "%", "!%", "_", "!_")

// Use the same visible catalog for the tree, flat search and completion.
func catalogSQL(engine string) (string, string, string) {
	s, name, mark := "SELECT table_schema,table_name,table_type FROM information_schema.tables WHERE table_schema=DATABASE()", "table_name", "?"
	switch engine {
	case "postgres":
		s = "SELECT table_schema,table_name,table_type FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')"
		name, mark = "table_schema || '.' || table_name", "$1"
	case "sqlite":
		s, name = "SELECT 'main' AS table_schema,name AS table_name,type AS table_type FROM sqlite_schema WHERE type IN ('table','view')", "name"
	}
	return s, name, mark
}

// The root returns counts of objects, never counts of data rows. PostgreSQL 9.3
// predates aggregate FILTER, so use CASE for the two groups.
func treeQuery(q Request) (string, []any) {
	base, _, mark := catalogSQL(q.Conn.Engine)
	page := fmt.Sprintf(" LIMIT 101 OFFSET %d", 100*max(q.Page, 0))
	const view = "LOWER(table_type) = 'view'"
	if q.Action == "schemas" {
		return "SELECT table_schema, SUM(CASE WHEN " + view + " THEN 0 ELSE 1 END), SUM(CASE WHEN " + view + " THEN 1 ELSE 0 END) FROM (" + base + ") AS objects GROUP BY table_schema ORDER BY 1" + page, nil
	}
	var args []any
	if q.Conn.Engine == "postgres" {
		base += " AND table_schema = " + mark
		args = append(args, q.Schema)
	}
	predicate := view
	if q.Action == "only-tables" {
		predicate = "NOT (" + view + ")"
	}
	return "SELECT table_schema,table_name,table_type FROM (" + base + ") AS objects WHERE " + predicate + " ORDER BY 1,2" + page, args
}

// A flat search always covers the whole connection, including collapsed schemas.
func tablesQuery(engine, filter string, page int) (string, []any) {
	s, name, mark := catalogSQL(engine)
	var args []any
	if filter != "" {
		s += " AND LOWER(" + name + ") LIKE LOWER(" + mark + ") ESCAPE '!'"
		args = append(args, "%"+likeEscape.Replace(filter)+"%")
	}
	return s + fmt.Sprintf(" ORDER BY 1,2 LIMIT 101 OFFSET %d", 100*max(page, 0)), args
}

// A table's primary key columns in the key's order, read from the catalog before its
// page: one lookup per engine. A failure leaves the headers unmarked and the page in
// the order of every column (rowOrder()).
func primaryKey(ctx context.Context, tx *sql.Tx, q Request, name string) []string {
	s := "SELECT column_name FROM information_schema.key_column_usage WHERE constraint_name='PRIMARY' AND table_schema=? AND table_name=? ORDER BY ordinal_position"
	args := []any{q.Schema, q.Table}
	switch q.Conn.Engine {
	case "postgres":
		// indkey also lists a key's INCLUDE columns, after its own: only the first
		// indnkeyatts are the key. Read through to_jsonb, that column is null before
		// PostgreSQL 11, which has no INCLUDE, and the lookup still runs there.
		s = "SELECT a.attname FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, n) JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum WHERE i.indisprimary AND i.indrelid=to_regclass($1) AND k.n <= COALESCE((to_jsonb(i)->>'indnkeyatts')::int, i.indnatts) ORDER BY k.n"
		args = []any{name}
		// An error ends a PostgreSQL transaction, and the page comes after this: a
		// savepoint keeps it going.
		if _, err := tx.ExecContext(ctx, "SAVEPOINT primary_key"); err != nil {
			return nil
		}
		keys, err := readKeys(ctx, tx, s, args)
		if err != nil {
			tx.ExecContext(ctx, "ROLLBACK TO SAVEPOINT primary_key")
			return nil
		}
		tx.ExecContext(ctx, "RELEASE SAVEPOINT primary_key")
		return keys
	case "sqlite":
		s, args = "SELECT name FROM pragma_table_info(?) WHERE pk>0 ORDER BY pk", []any{q.Table}
	}
	keys, _ := readKeys(ctx, tx, s, args)
	return keys
}

func readKeys(ctx context.Context, tx *sql.Tx, s string, args []any) ([]string, error) {
	rows, err := tx.QueryContext(ctx, s, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var keys []string
	for rows.Next() {
		var key string
		if err = rows.Scan(&key); err != nil {
			return nil, err
		}
		keys = append(keys, key)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return keys, nil
}

// The order of a table's pages, which must be unique: without one, LIMIT and OFFSET may
// show a row twice and another never. `sort` is a column's number, negative for
// descending, 0 for none. Then come the primary key's columns or, in a table without
// one, every column: PostgreSQL's as text, since some of its types have no order.
func rowOrder(sort int, keys, names []string, pg bool, quote func(string) string) string {
	var by []string
	if sort != 0 {
		dir := " ASC"
		if sort < 0 {
			sort, dir = -sort, " DESC"
		}
		by = append(by, fmt.Sprintf("%d%s", sort, dir))
	}
	for _, k := range keys {
		by = append(by, quote(k))
	}
	if len(keys) == 0 {
		for i, col := range names {
			if pg {
				by = append(by, "CAST("+quote(col)+" AS TEXT)")
			} else {
				by = append(by, fmt.Sprint(i+1))
			}
		}
	}
	if len(by) == 0 {
		return ""
	}
	return " ORDER BY " + strings.Join(by, ",")
}

func browse(ctx context.Context, tx *sql.Tx, q Request) (Result, error) {
	pg := q.Conn.Engine == "postgres"
	lite := q.Conn.Engine == "sqlite"
	run := func(s string, args ...any) (Result, error) { return grid(tx.QueryContext(ctx, s, args...)) }
	if q.Action == "schemas" || q.Action == "only-tables" || q.Action == "only-views" {
		s, args := treeQuery(q)
		return run(s, args...)
	}
	if q.Action == "tables" {
		s, args := tablesQuery(q.Conn.Engine, q.Filter, q.Page)
		return run(s, args...)
	}
	delim := "\x60"
	if pg || lite {
		delim = "\x22"
	}
	quote := func(s string) string { return delim + strings.ReplaceAll(s, delim, delim+delim) + delim }
	name := quote(q.Schema) + "." + quote(q.Table)
	columns := func() ([]string, error) {
		cols, e := tx.QueryContext(ctx, "SELECT * FROM "+name+" LIMIT 0")
		if e != nil {
			return nil, e
		}
		defer cols.Close()
		return cols.Columns()
	}
	// The rows a filter keeps: every column as text, matched against one bound value.
	// A page and its count share it, so the total is of the rows the pages show.
	filter := func() (string, []any, error) {
		if q.Filter == "" {
			return "", nil, nil
		}
		names, e := columns()
		if e != nil {
			return "", nil, e
		}
		var parts []string
		var args []any
		for i, col := range names {
			typ, mark := "CHAR", "?"
			if pg {
				typ = "TEXT"
				mark = fmt.Sprintf("$%d", i+1)
			}
			parts = append(parts, "CAST("+quote(col)+" AS "+typ+") LIKE "+mark)
			args = append(args, "%"+q.Filter+"%")
		}
		return " WHERE " + strings.Join(parts, " OR "), args, nil
	}
	if q.Action == "count" {
		where, args, e := filter()
		if e != nil {
			return Result{}, e
		}
		var n int64
		if e = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+name+where, args...).Scan(&n); e != nil {
			return Result{}, e
		}
		return Result{Total: &n}, nil
	}
	if q.Action == "data" {
		where, args, e := filter()
		if e != nil {
			return Result{}, e
		}
		keys := primaryKey(ctx, tx, q, name)
		var names []string
		if len(keys) == 0 {
			if names, e = columns(); e != nil {
				return Result{}, e
			}
		}
		s := "SELECT * FROM " + name + where + rowOrder(q.Sort, keys, names, pg, quote)
		r, e := run(s+fmt.Sprintf(" LIMIT 101 OFFSET %d", 100*q.Page), args...)
		r.Keys = keys
		return r, e
	}
	if lite {
		f := map[string]string{"structure": "table_info", "indexes": "index_list", "relations": "foreign_key_list"}[q.Action]
		return run("SELECT * FROM pragma_"+f+"(?)", q.Table)
	}
	s := "SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=? AND table_name=? ORDER BY ordinal_position"
	if q.Action == "indexes" {
		if pg {
			return run("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=$1 AND tablename=$2", q.Schema, q.Table)
		}
		return run("SHOW INDEX FROM " + name)
	}
	if q.Action == "relations" {
		s = "SELECT column_name,referenced_table_name,referenced_column_name FROM information_schema.key_column_usage WHERE referenced_table_name IS NOT NULL AND table_schema=? AND table_name=?"
		if pg {
			return run("SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE contype='f' AND conrelid=to_regclass($1)", name)
		}
	}
	if pg {
		s = strings.Replace(strings.Replace(s, "?", "$1", 1), "?", "$2", 1)
	}
	return run(s, q.Schema, q.Table)
}
