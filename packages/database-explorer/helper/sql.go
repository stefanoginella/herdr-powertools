package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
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

// How far apart two readings of a MySQL or MariaDB start time may be and still be one start.
const startSlack = 3

// Which database a statement reaches: the SQLite file itself (not its path), or the
// server and database answering on the port, since it last started. A write's token
// holds it, so a write reviewed on one database is refused on another that took its
// place: a file replaced at the same path, another server or a restart on the port.
// Rows changing don't alter it. The first is the reading; the others count as the same
// database too (a MySQL or MariaDB start time is known to a second or two).
func identities(ctx context.Context, db querier, c Connection) ([]string, error) {
	switch c.Engine {
	case "sqlite":
		id, err := fileID(c.Database)
		return []string{id}, err
	case "postgres":
		var s string
		err := db.QueryRowContext(ctx, "SELECT CAST(pg_postmaster_start_time() AS TEXT) || ' ' || CAST(oid AS TEXT) FROM pg_database WHERE datname=current_database()").Scan(&s)
		return []string{s}, err
	}
	// MySQL and MariaDB keep no start time: it is now less the uptime, both in whole
	// seconds and read one after the other.
	var name, uptime, host, dir, version string
	var now int64
	if err := db.QueryRowContext(ctx, "SHOW GLOBAL STATUS LIKE 'Uptime'").Scan(&name, &uptime); err != nil {
		return nil, err
	}
	if err := db.QueryRowContext(ctx, "SELECT @@hostname, @@datadir, @@version, UNIX_TIMESTAMP()").Scan(&host, &dir, &version, &now); err != nil {
		return nil, err
	}
	up, err := strconv.ParseInt(uptime, 10, 64)
	if err != nil {
		return nil, fmt.Errorf("server uptime %q: %w", uptime, err)
	}
	// MySQL's own id for the server. MariaDB has none: it answers with an error, which
	// a transaction there survives.
	var uuid string
	if db.QueryRowContext(ctx, "SELECT @@server_uuid").Scan(&uuid) != nil {
		uuid = ""
	}
	ids := []string{}
	for _, d := range []int64{0, -1, 1, -2, 2, -startSlack, startSlack} {
		ids = append(ids, fmt.Sprintf("%s %s %s %s %d", host, dir, version, uuid, now-up+d))
	}
	return ids, nil
}

// The confirmation digests of a write: the connection, the statement and the database it
// reaches, one for each reading of that database (identities()). The first is the token.
func tokens(q Request, ids []string) []string {
	var out []string
	for _, id := range ids {
		b, _ := json.Marshal([]any{q.Conn, q.SQL, id})
		out = append(out, fmt.Sprintf("%x", sha256.Sum256(b)))
	}
	return out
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
	if q.Conn.readOnly() && (write || r.Write != "") {
		return Result{}, errors.New("this connection is read-only")
	}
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
		ids, err := identities(ctx, db, q.Conn)
		if err != nil {
			return Result{}, err
		}
		r.Token = tokens(q, ids)[0]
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
	// A SQLite file is read by its path both before the transaction opens it and after:
	// one replaced in between could be what a token names, and not what was read.
	before := ""
	if sqlite && r.Write != "" {
		if before, err = fileID(q.Conn.Database); err != nil {
			return Result{}, err
		}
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
		ids, err := identities(ctx, tx, q.Conn)
		if err != nil {
			return Result{}, err
		}
		if sqlite && ids[0] != before {
			return Result{}, errors.New("the database file changed while it was read: run the statement again")
		}
		t := tokens(q, ids)
		r.Token = t[0]
		if write && !slices.Contains(t, q.Confirm) {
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
