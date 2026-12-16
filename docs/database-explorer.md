# Database Explorer

![A table of books and the Databases panel](images/database-explorer.webp)

## Setup

Install the Power Tools layout, Hide Names, Power Tools Settings and Database Explorer together. The helper is a separate executable. This version requires Go 1.24 or newer to build it from the checkout. On macOS or Linux, from the repository root, run

```sh
mkdir -p "$HOME/.local/bin"
(cd packages/database-explorer/helper && go build -o "$HOME/.local/bin/herdr-db" .)
```

On Windows, run `go build -o herdr-db.exe .` inside the helper folder and put the executable in a folder on PATH. Ensure Herdr can find it on PATH and rebuild when updating. No database client or background server is needed for the explorer itself.

## Connect

Open **Databases** beside Git. Turn the button off in Power Tools Settings → Features. Only local spaces are supported. Each space keeps its own connections.

- **+ SQLite** opens an existing database file.
- **+ Server** connects to 127.0.0.1. Choose MySQL, MariaDB or PostgreSQL and enter the database, user, local port and optional password. Use this for standalone Docker containers too.
- Refresh to discover running containers whose DDEV root or Compose working directory matches the space folder. Publish port 3306 or 5432 to the host. DDEV uses its default database and login. MariaDB uses the MySQL protocol. For custom credentials or ports use **+ Server**. Stopped or unpublished services stay unavailable.

Right-click a saved connection for its menu. **Edit…** opens the server form with its values. Saving replaces the connection. Leave the password empty to keep the saved one. **Forget…** asks first, then removes the saved connection and deletes its password from the system store. A SQLite file has only Forget. Discovered connections have no menu.

Passwords use the system credential store under `herdr-db`. If a password cannot be deleted, the panel says so. Remove it in the system store then. The panel and pane contents remain visible in Hide Names mode.

**Filter tables** searches every table of the open connection by name, not only the 100 listed. It ignores case. On PostgreSQL it matches `schema.table`. An error in a connection shows under that connection.

## Browse and query

Open a table or view to browse 100 rows at a time. The paging shows which rows are on screen and how many the table has, as in `101–200 of 2,340`. The total is counted apart from the page and appears when it is ready. It is left out if the count fails or takes too long. Click a heading to sort. Filter matches text across columns with SQL LIKE patterns, and the total follows the filter. Use Structure, Indexes and Relations to inspect metadata.

The headings stay in place while the rows scroll. Each shows the column's type, and **PK** on a primary key column of a table. A column is as wide as its heading and the values of the page need, up to a limit, so long text is cut in the grid. Numbers are right-aligned.

Select a cell to inspect text, JSON or serialized PHP arrays and scalar values in a strip under the grid. The open cell stays highlighted. Click it again, or **×**, to close it. Copy the original value or copy a page as CSV or JSON. Results use text and null. CSV prefixes possible spreadsheet formulas with an apostrophe.

The pane keeps its tabs while switching spaces. Zoom it from its header. Open **SQL** and use a selection or the whole editor. The last 20 successful queries are kept in memory per pane. Results are limited to 100 rows and 512 KiB of values. Use LIMIT and OFFSET for more. Requests time out after 15 seconds. While one runs, the previous result stays dimmed and a spinner with **Cancel** shows under the editor or the table toolbar. Errors appear there in red. Cancellation is best effort. Check the database before retrying an interrupted write.

## Validation and writes

The editor checks the statement after a pause. **Validate** asks the engine to compile it and reports errors below the editor. Checks depend on the engine. **Explain** requests a plan without ANALYZE. For MySQL and MariaDB writes it can only explain a supported preview.

**Run** checks again. Reads use read-only transactions or a read-only SQLite file. The grid never edits data. INSERT, UPDATE, DELETE, DROP TABLE and TRUNCATE require separate confirmation for each execution. Check the connection and SQL. For DROP TABLE and TRUNCATE also type the table name. The engine must support the statement.

For simple single-table updates and deletes with literal values, **Preview rows** runs a separate SELECT for up to 100 matching rows. Run the original again to review and confirm. Data can change between requests. A preview cannot predict triggers or cascading changes.

Use trusted local databases and SQL. Read-only transactions cannot isolate external side effects of server functions. Prefer restricted accounts. The explorer rejects unsupported statements, comments, batches and some ambiguous input, including embedded semicolons and some keywords inside strings. It cannot guarantee that a prepared statement will succeed.
