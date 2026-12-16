# Database Explorer

Browse the current space’s local SQL databases in a panel and inspect tables or run queries in a zoomable pane.

![Database Explorer](preview.png)

## What you see

The right panel has a refresh button, server and file pickers, a table filter and expandable connections. The server form shows the engines as MySQL, MariaDB and PostgreSQL and each field under its name in muted 11 px text: Database, then User beside an 84 px Port, then Password. The pane has internal tabs, a connection label, table views or an SQL editor, a status line and a scrollable results grid. Use the window theme, 13 px text and 27 px rows.

The grid's header is 40 px: each column's name over its type in dim 10.5 px text, with an accent **PK** on a table's primary key columns and an accent arrow on the sorted one. Columns are 44 to 320 px wide, sized from the heading and the page's values. Numbers and their headings are right-aligned, NULL is dim. Above the grid: both page arrows, the row range and total (`101–200 of 2,340`) and, at the right end, Copy CSV and Copy JSON. An open value shows in a 135 px read-only editor under the grid, with the column, the row number, Copy original and ×. The highlighted cell is tinted with the accent color, and its row too while its value is open.

## How it behaves

Reuse the database pane in this tab. Keep each table’s sort and filter. Select a value to inspect it under the grid, and select it again to close it. Keep the header in place while rows scroll down, and in line with the columns while the grid scrolls across. Count a table’s rows apart from the page, once per filter, and add the total when it comes. Leave it out when the count fails. Validate SQL on pause and before running. Show the exact statement and target before executing any write. Require the table name for DROP TABLE and TRUNCATE.

Show or hide the panel with the tab bar's Databases button or Ctrl+Cmd+D, and show it from the command palette's Databases entry. Enter in the filter field applies the filter, and Enter in the server form connects. Cmd+Enter in the SQL editor (Ctrl+Enter on Windows and Linux) does what Run does: a write only opens its review, and the key does nothing while a review is open. Enter never executes a write. A click on a cell gives the grid the keyboard: the arrows move the highlighted cell and scroll it into view, Enter or Space opens or closes its value, Escape closes it, Cmd+C copies the original value.

Bring the pane's tabs back after a restart: table tabs with their view, sort and filter, query tabs with their SQL, and the last 20 successful queries. Send no request for a tab until it is shown, and none for a query tab until it is edited or a button is pressed.

Filter tables in the helper, over every table, 250 ms after typing stops. Right-click a saved connection for Edit and Forget. Confirm Forget in a dialog, then delete the connection’s keyring password. While a request runs, keep every control and the previous grid in place, dimmed, and show a spinner with Cancel in the status line. Show errors in the blocked color: under the editor, under a table’s toolbars, or under the connection’s row.

## Built from

Use one database-explorer mod. The database stack child has no props. The pane gets `{ space, tab }` IDs, in that order. The menu popup and the confirm dialog are copies with a menu or confirm prop. They leave a request in shared `database.connection` for the panel. The palette entry in `mod.json` runs `mod.open` on the mod, whose `overlay` is a 1 px frameless popup: that copy selects and shows the panel block through `layout.select` and `layout.show`, then closes itself. The panel key is `tabs-names.toggle-database`, handled by the Hide Names tab bar. Bind `cmd-enter` to `database-explorer.run` in the keys section `mod:database-explorer > Input` and install that section with `cx.bind_keys` under the context `mod == database-explorer > Input`, again whenever `keys()` changes. Keep the session in the pane's own `localStorage` and write it from `render()`. Use Herdr's file picker, native editor and exec. Run Docker for discovery and the separate herdr-db helper for queries. Build it from the helper folder following the feature page. The helper returns each column’s type, a table’s primary key columns with its page, and a `count` action. The grid is one `overflow_scroll` area for the header and the rows’ own `overflow_scroll` area, with a `Scrollbar` for each placed over the pane’s edges.

## Watch out

Use only published local ports. Never store passwords in shared state. Keep editable SQL out of pane props. Use a fresh connection per request and limit each page to 100 rows. A preview is a separate read. Bind the table filter as a LIKE value. Setting an input from code sends no change event. Never delete the DDEV login or an empty keyring entry. Size columns when the answer arrives, not in a draw. Let both grid areas own both scroll axes: an area that owns one takes wheel movement along the other for its own, and every area under the pointer gets the event. Bind the count’s filter like the page’s, in a read-only transaction. A multi-line editor takes Cmd+Enter for a new line over the selection before it reports a submit, so bind the Run key as deep as the text and act on it only while the SQL has the keyboard. A pane's `localStorage` is found by its props as text, and after a restart Herdr hands them back with their names in alphabetical order: write them that way when splitting the pane, or the saved tabs are left behind. Herdr refuses a stored value over 1 MiB, so cap the SQL saved (64 KiB a text, 200 KiB in all, 12 tabs). A write made while the app quits does not reach the disk: save as things change. Save no result, cell value, pending write or password, and treat stored text that does not parse as an empty pane. A palette entry reaches only an app command or a copy on screen, and the panel is a hidden stack child.

## Done when

Check the mod, run its Node and Go tests and inspect a sample SQLite table in a zoomed pane. Verify invalid SQL fails, a cancelled update leaves rows unchanged and a confirmed change runs once. In a table wider and longer than the pane, verify the header stays put and in line, the paging gains its total, and turning a page asks for no new count. Open a table tab and a query tab with text, restart Herdr, and verify both come back, the hidden tab sent no request and the SQL did not run. Verify the Run key on an UPDATE opens the review and changes no row.
