# Database Explorer

![A table of books and the Databases panel](images/database-explorer.webp)

## Setup

Install the Power Tools layout, Hide Names, Power Tools Settings and Database Explorer together. The helper is a separate executable. This version requires Go 1.26 or newer to build it from the checkout. On macOS or Linux, from the repository root, run

```sh
mkdir -p "$HOME/.local/bin"
(cd packages/database-explorer/helper && go build -o "$HOME/.local/bin/herdr-db" .)
```

On Windows, run `go build -o herdr-db.exe .` inside the helper folder and put the executable in a folder on PATH. Ensure Herdr can find it on PATH and rebuild when updating. No database client or background server is needed for the explorer itself. The drivers support MySQL 8.0, MariaDB 10.11, PostgreSQL 14 and newer. Older servers may work, but the drivers no longer support them.

## Hide Names

With [Hide Names](hide-names.md) on, the panel and pane use matching made-up names for connections, schemas, tables and columns. Every data value, including NULL, appears as `••••••` even when you open it. Row counts, common data types and primary key marks stay visible. The explorer hides connection details, filter text, SQL, history and error details.

You can browse, sort and page through tables. **Copy still puts real values on your clipboard**, including the original column names in CSV and JSON. Show names again to change filters, add, edit or forget connections, or run SQL. Hiding names clears an open write confirmation. Requests already sent can still finish.

## Connect

Open **Databases** beside Git, press **Ctrl+Cmd+D**, or choose **Databases** in the command palette. The button and the key close the panel again. The feature must be on in Power Tools Settings → Features to connect: turn it off there only to hide it. While it is off, the panel says so, and its **Open Features…** button opens that page. Each space on this computer keeps its own connections. The spaces of another machine share theirs: see [On another machine](#on-another-machine).

The panel's header has three buttons. Hover one to read what it does.

- **Open a SQLite file…** opens an existing database file. It is not there in a space on another machine.
- **Add a server…** connects to 127.0.0.1 on the space's machine. Choose MySQL, MariaDB or PostgreSQL and enter the database, user, local port and optional password. Press Enter in a field to connect. Use this for standalone Docker containers too.
- **Look for this space's databases again** shows a spinner while it looks. It discovers the running containers of the project the space is in. The space is where its terminals are now, not the folder it was made in. A DDEV project or a Compose folder is found from any folder inside it, and from up to three levels above it. A project can sit as high as two levels under the root, as `/opt/shop`. The root, a folder just under it, a disk root, a home folder, and a folder holding more than four database services find nothing. On Linux, ordinary project folders under `/mnt` work when the mount table is readable. Otherwise the explorer treats folders directly under `/mnt` as disk roots. The panel looks again by itself when a terminal moves to another folder. Publish port 3306 or 5432 to the host. If one container port maps to multiple local ports, discovery skips it. Use **Add a server…** to choose the intended port. DDEV uses its default database and login. MariaDB uses the MySQL protocol. For custom credentials or ports use **Add a server…**. Stopped or unpublished services stay unavailable.

The connections you added are listed under **Saved**, and the ones found running under **Found**. A row shows the database (or a SQLite file's name), then its engine and port in dimmer text. A found service that has no database yet is called by its container. Hover a row for the whole of it. Click a row to open or fold it.

Click **⋯** on a saved connection, or right-click it, for its menu. **Edit…** opens the server form with its values. Saving replaces the connection. Leave the password empty to keep the saved one. **Forget…** asks first, then removes the saved connection and deletes its password from the system store. A SQLite file has only Forget. Found connections have no menu.

Passwords use the system credential store under `herdr-db`. A new password gets its own entry. An interrupted edit leaves the previous password in place. When you change a password, reopen tabs that still use the old connection. The explorer removes unused entries after saving or forgetting a connection. If deletion fails, it retries when the panel next loads or refreshes. A system password prompt can finish after a timeout. The explorer keeps the entry ID for later cleanup until it confirms deletion. If the password never arrives, that ID can remain on disk indefinitely.

The helper normally removes its private temporary request file before processing it. If the helper fails to start, the explorer tries to clear the file. A crash or failed cleanup can leave SQL or a typed password on disk.

**Filter tables** searches every table of the open connection by name, not only the 100 listed. It ignores case. On PostgreSQL it matches `schema.table`. The X in the field clears it. An error in a connection shows under that connection.

## On another machine

In a space on another machine the panel finds and opens the MySQL, MariaDB and PostgreSQL databases that listen on that machine's own 127.0.0.1. The server form, the line under the pane's tabs and the confirmation of a write name the machine.

A connection you add there is listed under **Saved** in every space on that machine, such as the spaces of a project's worktrees. Editing or forgetting it changes it in all of them. The ones under **Found** still belong to the project the space is in.

The helper runs on this computer and connects through `ssh`. Nothing has to be installed on the other machine. Passwords stay in this computer's credential store, and neither SQL nor passwords appear in process arguments there. A PostgreSQL password file and `PGPASSWORD` count only for databases on this computer. The `ssh` on this computer has to meet two conditions:

- It is OpenSSH 8.5 or newer.
- It logs in without asking for anything, so use a key from an agent or one without a passphrase.

Three checks make sure that a connection reaches the machine it was added on. They run before every request, including the first one of a tab that comes back after a restart:

1. Herdr has a machine with that name and the same permanent ID. Another machine that took the name has another ID.
2. `ssh` gets the address that Herdr itself uses for that machine.
3. The machine that answers `ssh` has one of the host keys that Herdr reads there from `/etc/ssh`.

When a check fails or can't be done, neither a password nor SQL is sent, and the panel or the pane says why. The checks have these limits:

- Herdr has to be connected to the machine.
- Each connection logs in to `ssh` again, because `ssh` checks no host key when it reuses a connection that is already open. A machine that asks for a code at every login doesn't work.
- A machine that Herdr reaches with a custom command (`--via`), or whose host keys can't be read from `/etc/ssh`, is refused.
- After you rename a machine in Herdr, add its connections again. Do the same when Herdr says that a machine is a different one, for example after you set it up anew.
- Machines that were cloned with their SSH host keys look the same to the third check. The first two still apply. To tell clones apart, give each one host keys of its own.

When the login or the port is refused, the panel shows what `ssh` said. If it says to rebuild `herdr-db`, the helper on this computer is older than this feature: build it again as in [Setup](#setup).

SQLite files open only from this computer. For a file on another machine, use a terminal there.

## Browse and query

Click a table or view to browse 100 rows at a time. A view has an eye for its icon. The table that the pane is showing is highlighted in the panel's list. The paging shows which rows are on screen and how many the table has, as in `101–200 of 2,340`. The total is counted apart from the page and appears when it is ready. A total reused after sorting or paging is marked **last count**. Execute clears earlier counts in this pane. The next page request counts again if needed. A failed count leaves the total out. Click a heading to sort. Rows come in a fixed order: the sorted column, then the primary key, or every column in a table without one. Rows tied on all of those can still move between pages: SQLite lets some primary keys hold NULL in more than one row. Each page is asked for apart, too: a row added or deleted before the page you are on can push a row onto the next page as well, or past it. Filter matches text across columns with SQL LIKE patterns, and the total follows the filter. The filter is beside the views. Press Enter in its field to apply it. Use Structure, Indexes and Relations to inspect metadata.

The headings stay in place while the rows scroll. Each shows the column's type, and **PK** on a primary key column of a table. A column is as wide as its heading and the values of the page need, up to a limit, so long text is cut in the grid. Numbers are right-aligned. A NULL is dim and in italics, so you can tell it from the text `NULL`.

Select a cell to inspect text, JSON or serialized PHP arrays and scalar values in a strip under the grid. The cell stays highlighted. Click it again, or the strip's close button, to close the strip. Copy the original value or copy a page as CSV or JSON. Results use text and null. CSV prefixes possible spreadsheet formulas with an apostrophe.

After a click on a cell the grid takes keys. The arrows move the highlight and scroll it into view. **Page Up** and **Page Down** move it by the rows on screen, and **Home** and **End** to the first and the last column. **Enter** or **Space** opens or closes the value, **Escape** closes it, and **Cmd+C** copies the original value. Click a cell again after a menu or dialog has been open. In a table, **Up** from the first row goes to the column headings: **Enter** sorts by that column, and again turns the order.

The pane's header says **Databases**. A name you give the pane yourself stays. Zoom the pane from its header. Click **New SQL query** under a connection, or **+** after the pane's tabs, and use a selection or the whole editor. **Cmd+Enter** in the editor does what **Run** does. Results are limited to 100 rows and 512 KiB of values. Use LIMIT and OFFSET for more. A page whose values pass 512 KiB is not cut: it fails with an error. Select fewer columns or rows then, or leave the widest columns out. Requests time out after 15 seconds. While one runs, the previous result stays dimmed and a spinner with **Cancel** shows under the editor or, for a table, at the right end of the row with the page arrows. With no table on screen, as on the first load or after an error, it is at the left of that row. Errors appear in the same places in red. Cancellation is best effort. Check the database before retrying an interrupted write.

## Tabs and history

Each tab of the pane shows whether it is a table or a query, and its close button when it is the shown tab or the pointer is on it. The line under the tabs says where the tab is: the engine, the database and the schema.

The pane keeps its tabs while you switch spaces, and brings them back after Herdr restarts: each table tab with its view, sort and filter, each SQL tab with its text, and the last 20 successful queries under **History**. Closing a tab forgets it. A pane you closed and open again in the same Herdr tab shows its tabs again.

Nothing runs by itself when the tabs come back. A table tab loads its first page when you show it. An SQL tab waits until you edit it or press a button. Results, cell values and a write waiting for confirmation are never saved.

**The SQL text is written to disk**, as plain text in the Herdr home under `data/database-explorer/`, together with each tab's connection (never a password). Do not leave secrets in an SQL tab. Up to 12 tabs come back. SQL longer than 64 KiB, or beyond about 200 KiB in all, is not saved, though its tab is. If Herdr quits within half a second of your last key, that last bit of typing can be missing. The saved tabs of a Herdr tab you closed stay in that folder: delete its files to remove them.

## Validation and writes

**Cmd+Enter** never executes a write. For a write it opens the same confirmation as **Run**, and while the confirmation is open it does nothing. Enter in the editor or in the table's name does not confirm either: press **Execute**.

The editor checks the statement after a pause. If you type during Execute, the result stays visible until you edit again or request another check. **Validate** asks the engine to compile it and reports errors below the editor. Checks depend on the engine. **Explain** requests a plan without ANALYZE. For MySQL and MariaDB writes it can only explain a supported preview.

**Run** checks again. Reads use read-only transactions or a read-only SQLite file. The grid never edits data. INSERT, UPDATE, DELETE, DROP TABLE and TRUNCATE require separate confirmation for each execution. The confirmation shows the engine's warning, the connection in full (a SQLite file with its whole path) and the exact statement, with the red **Execute** button at the end. Check the connection and SQL. For DROP TABLE and TRUNCATE also type the table name. The engine must support the statement.

Execute asks for a fresh review if the database identity changes. SQLite checks the file itself, so reopening the same file leaves its identity unchanged. PostgreSQL checks the server start time and database ID. MySQL and MariaDB estimate start time from uptime and allow a three-second difference. A quick restart or a replacement with matching details can pass that check. Changes to rows alone do not invalidate a review. On SQLite, writes enforce foreign keys: a row that others still point at can't be deleted, and `ON DELETE CASCADE` runs.

For simple single-table updates and deletes with literal values, **Preview rows** runs a separate SELECT for up to 100 matching rows. Run the original again to review and confirm. Data can change between requests. A preview cannot predict triggers or cascading changes.

Use trusted databases and SQL. Read-only transactions cannot isolate external side effects of server functions. Prefer restricted accounts. The explorer rejects unsupported statements, comments, batches and some ambiguous input, including embedded semicolons and some keywords inside strings. It cannot guarantee that a prepared statement will succeed.

## Keys

Cmd+Alt and an arrow go to the panel and to the pane as to any pane (Herdr's `pane.go`). In the pane the grid takes the keyboard, or the SQL editor when there is no grid. In the SQL editor, Cmd+Alt+Up and Cmd+Alt+Down add a cursor above or below. Press Escape first, then they go to the next pane. `/` goes back into the SQL. Escape in the panel, outside a field, goes back to the pane you came from. While the server form is open, it closes the form first.

In the panel the arrows go through the connections and the tables. Opening a table with Enter gives the pane the keyboard. A click in the panel does not give the panel the keyboard.

| Key | What it does |
|---|---|
| Ctrl+Cmd+D | Show or hide the Databases panel. `ctrl-cmd-d` in `global`, run by the Power Tools tab bar |
| Cmd+Enter in the SQL editor | Run, as the button. `cmd-enter` in the section `mod:database-explorer > Input` |
| Tab, Shift+Tab | Go to the next or previous button or field of the panel or the pane that has the keyboard, also to the pane's tabs and the query history. In the SQL editor, Tab indents |
| Enter or Space on a button or a tab of the pane | Press it, or show the tab |
| Up, Down in the panel | Go to the next connection or table, and to **Previous tables** and **More tables** |
| Enter in the panel | Open or fold a connection, open a table, or turn the page |
| Right, Left in the panel | Open or fold a connection. Left on a table goes to its connection |
| Enter in the filter field | Apply the filter |
| Enter in the server form | Connect or Save |
| Arrows on the grid | Move the highlighted cell. Up from a table's first row goes to the column headings |
| Enter or Space on a column heading | Sort by it, or turn the order |
| Page Up, Page Down on the grid | Move it by the rows on screen |
| Home, End on the grid | Move it to the first or the last column |
| Enter or Space on the grid | Open or close the cell's value |
| Escape on the grid | Close the value |
| Escape in the SQL editor | Leave the text, for the grid or the pane |
| / on the grid or the pane | Go back into the SQL. Not while a write waits for its confirmation |
| Up, Down, Enter in the query history | Choose a query, and put it back in the editor |
| Escape in the panel | Close the server form, else back to the pane |
| Cmd+C on the grid | Copy the cell's original value |

On Windows the panel is Alt+Shift+D and Run is Ctrl+Enter (`keys.windows.json`). Copy on the grid is Ctrl+C on Windows and Linux.
