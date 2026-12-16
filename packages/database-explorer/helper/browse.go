package main

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

var likeEscape = strings.NewReplacer("!", "!!", "%", "!%", "_", "!_")

// One page of tables whose name, as the panel shows it, contains the filter.
// The filter is a bound value with its LIKE wildcards escaped, never SQL.
func tablesQuery(engine, filter string, page int) (string, []any) {
	s, name, mark := "SELECT table_schema,table_name,table_type FROM information_schema.tables WHERE table_schema=DATABASE()", "table_name", "?"
	switch engine {
	case "postgres":
		s = "SELECT table_schema,table_name,table_type FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')"
		name, mark = "table_schema || '.' || table_name", "$1"
	case "sqlite":
		s, name = "SELECT 'main',name,type FROM sqlite_schema WHERE type IN ('table','view')", "name"
	}
	var args []any
	if filter != "" {
		s += " AND LOWER(" + name + ") LIKE LOWER(" + mark + ") ESCAPE '!'"
		args = append(args, "%"+likeEscape.Replace(filter)+"%")
	}
	return s + fmt.Sprintf(" ORDER BY 1,2 LIMIT 101 OFFSET %d", 100*max(page, 0)), args
}

func browse(ctx context.Context, tx *sql.Tx, q Request) (Result, error) {
	pg := q.Conn.Engine == "postgres"
	lite := q.Conn.Engine == "sqlite"
	run := func(s string, args ...any) (Result, error) { return grid(tx.QueryContext(ctx, s, args...)) }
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
	if q.Action == "data" {
		s := "SELECT * FROM " + name
		var args []any
		if q.Filter != "" {
			cols, e := tx.QueryContext(ctx, s+" LIMIT 0")
			if e != nil {
				return Result{}, e
			}
			names, e := cols.Columns()
			cols.Close()
			if e != nil {
				return Result{}, e
			}
			var parts []string
			for i, col := range names {
				typ, mark := "CHAR", "?"
				if pg {
					typ = "TEXT"
					mark = fmt.Sprintf("$%d", i+1)
				}
				parts = append(parts, "CAST("+quote(col)+" AS "+typ+") LIKE "+mark)
				args = append(args, "%"+q.Filter+"%")
			}
			s += " WHERE " + strings.Join(parts, " OR ")
		}
		if q.Sort != 0 {
			dir := " ASC"
			if q.Sort < 0 {
				q.Sort = -q.Sort
				dir = " DESC"
			}
			s += fmt.Sprintf(" ORDER BY %d%s", q.Sort, dir)
		}
		return run(s+fmt.Sprintf(" LIMIT 101 OFFSET %d", 100*q.Page), args...)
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
