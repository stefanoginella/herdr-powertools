package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
)

var (
	destructive = regexp.MustCompile("(?i)^(DROP|TRUNCATE)\\s+(?:TABLE\\s+)?([a-z_][a-z_0-9]*)$")
	// Only preview single-table changes with literal assignments and simple predicates.
	literal    = `(?:-?[0-9]+(?:[.][0-9]+)?|'[^'\\]*'|NULL|TRUE|FALSE)`
	ident      = `[a-z_][a-z_0-9]*`
	simple     = regexp.MustCompile(`(?i)^(?:UPDATE\s+(` + ident + `)\s+SET\s+` + ident + `\s*=\s*` + literal + `|DELETE\s+FROM\s+(` + ident + `))(\s+WHERE\s+` + ident + `\s*(?:=|<>|!=|<=|>=|<|>)\s*` + literal + `)?$`)
	where      = regexp.MustCompile(`(?i)\bWHERE\b`)
	quoted     = regexp.MustCompile(`'[^']*'`)
	unsafeRead = regexp.MustCompile(`(?i)\b(INTO|INSERT|DELETE|UPDATE|REPLACE|MERGE|LOAD_FILE|COPY|LOCK)\b`)
)

// Restrict the input before asking the connected engine to compile it.
// Reject ambiguous batches even inside literals. Never run client commands.
func classify(q Request) (Result, error) {
	var r Result
	s := q.SQL
	if s == "" || strings.ContainsAny(s, ";\x00") || strings.Contains(s, "/*") || strings.Contains(s, "--") || strings.Contains(s, "#") {
		return r, errors.New("use one statement without comments or embedded semicolons")
	}
	op := strings.ToUpper(strings.Fields(s)[0])
	switch op {
	case "SELECT", "WITH":
		if unsafeRead.MatchString(s) {
			return r, errors.New("unsupported read or nested write")
		}
		return r, nil
	case "UPDATE", "DELETE", "INSERT":
		if op != "INSERT" {
			r.Warning = "Check the filter before applying changes."
			if !where.MatchString(quoted.ReplaceAllString(s, "")) {
				r.Warning = "No WHERE clause. This may affect every row."
			}
			if m := simple.FindStringSubmatch(s); m != nil {
				r.Preview = "SELECT * FROM " + m[1] + m[2] + m[3] + " LIMIT 100"
			}
		}
	case "DROP", "TRUNCATE":
		m := destructive.FindStringSubmatch(s)
		if m == nil || op == "DROP" && len(strings.Fields(s)) != 3 {
			return r, errors.New("only simple DROP TABLE or TRUNCATE statements are supported")
		}
		r.Target = m[2]
		r.Warning = "This may permanently remove all data."
	default:
		return r, errors.New("unsupported statement")
	}
	r.Write = op
	return r, nil
}

type querier interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

// Which database a statement reaches: the SQLite file itself (not its path), or the
// server and database answering on the port. A write's token holds it, so a write
// reviewed on one database never runs on another that took its place: a file replaced
// at the same path, another server on a reused port. Changes to the rows don't alter it.
func identity(ctx context.Context, db querier, c Connection) (string, error) {
	switch c.Engine {
	case "sqlite":
		return fileID(c.Database)
	case "postgres":
		var s string
		err := db.QueryRowContext(ctx, "SELECT CAST(pg_postmaster_start_time() AS TEXT) || ' ' || CAST(oid AS TEXT) FROM pg_database WHERE datname=current_database()").Scan(&s)
		return s, err
	}
	var host, dir, version string
	err := db.QueryRowContext(ctx, "SELECT @@hostname, @@datadir, @@version").Scan(&host, &dir, &version)
	return host + " " + dir + " " + version, err
}

// The confirmation digest of a write: the connection, the statement and the database it reaches.
func token(ctx context.Context, db querier, q Request) (string, error) {
	id, err := identity(ctx, db, q.Conn)
	if err != nil {
		return "", err
	}
	b, _ := json.Marshal([]any{q.Conn, q.SQL, id})
	return fmt.Sprintf("%x", sha256.Sum256(b)), nil
}

func execute(ctx context.Context, q Request) (Result, error) {
	var r Result
	custom := false
	switch q.Action {
	case "validate", "run", "explain", "apply":
		custom = true
		q.SQL = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(q.SQL), ";"))
		var err error
		r, err = classify(q)
		if err != nil {
			return Result{}, err
		}
	case "tables", "data", "count", "structure", "indexes", "relations":
		q.SQL = ""
	default:
		return r, errors.New("unknown action")
	}
	write := q.Action == "apply"
	again := errors.New("review the statement and connection again")
	if write && (r.Write == "" || q.Confirm == "" || r.Target != q.Typed) {
		return Result{}, again
	}
	db, err := q.Conn.open(write)
	if err != nil {
		return Result{}, err
	}
	defer db.Close()
	sqlite := q.Conn.Engine == "sqlite"
	// MySQL and MariaDB reject even COM_STMT_PREPARE for DML in a
	// read-only transaction. Compile and immediately close the handle.
	// No execute command is sent on this path.
	mysql := q.Conn.Engine == "mysql" || q.Conn.Engine == "mariadb"
	if mysql && !write && r.Write != "" {
		if r.Token, err = token(ctx, db, q); err != nil {
			return Result{}, err
		}
		stmt, err := db.PrepareContext(ctx, q.SQL)
		if err != nil {
			return Result{}, err
		}
		r.Message = "Statement prepared successfully"
		if err = stmt.Close(); err != nil {
			return Result{}, err
		}
		if q.Action != "explain" {
			return r, nil
		}
		if r.Preview == "" {
			return Result{}, errors.New("no read-only plan for this write")
		}
		q.SQL = r.Preview
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: !write && !sqlite})
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback()
	if !custom {
		return browse(ctx, tx, q)
	}
	// Taken once the transaction holds the connection: what it reaches is what the write changes.
	if r.Write != "" {
		if r.Token, err = token(ctx, tx, q); err != nil {
			return Result{}, err
		}
		if write && r.Token != q.Confirm {
			return Result{}, again
		}
	}
	// SQLite's driver prepares lazily. EXPLAIN forces compilation without stepping the original.
	if sqlite {
		rows, e := tx.QueryContext(ctx, "EXPLAIN "+q.SQL)
		if e != nil {
			return Result{}, e
		}
		rows.Close()
	}
	if q.Action == "explain" {
		if r.Target != "" {
			return Result{}, errors.New("no plan available for this statement")
		}
		prefix := "EXPLAIN "
		if sqlite {
			prefix = "EXPLAIN QUERY PLAN "
		}
		plan, err := grid(tx.QueryContext(ctx, prefix+q.SQL))
		if mysql && r.Write != "" {
			plan.Message = "Plan for preview SELECT only"
		}
		return plan, err
	}
	stmt, err := tx.PrepareContext(ctx, q.SQL)
	if err != nil {
		return Result{}, err
	}
	defer stmt.Close()
	if write {
		result, e := stmt.ExecContext(ctx)
		if e != nil {
			return Result{}, e
		}
		n, _ := result.RowsAffected()
		if err = tx.Commit(); err != nil {
			return Result{}, err
		}
		return Result{Message: fmt.Sprintf("%s complete · %d affected", r.Write, n)}, nil
	}
	if r.Write != "" || q.Action == "validate" {
		r.Message = "Statement prepared successfully"
		return r, nil
	}
	return grid(stmt.QueryContext(ctx))
}
