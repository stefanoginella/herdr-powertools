# Database Explorer

Browse the current space’s local SQL databases in a panel and inspect tables or run queries in a zoomable pane.

![Database Explorer](preview.png)

## What you see

The right panel has a refresh button, server and file pickers, a table filter and expandable connections. The pane has internal tabs, a connection label, table views or an SQL editor, a status line and a scrollable results grid. Use the window theme, 13 px text and 27 px rows.

The grid's header is 40 px: each column's name over its type in dim 10.5 px text, with an accent **PK** on a table's primary key columns and an accent arrow on the sorted one. Columns are 44 to 320 px wide, sized from the heading and the page's values. Numbers and their headings are right-aligned, NULL is dim. Above the grid: both page arrows, the row range and total (`101–200 of 2,340`) and, at the right end, Copy CSV and Copy JSON. An open value shows in a 135 px read-only editor under the grid, with the column, the row number, Copy original and ×. Its cell and row are tinted with the accent color.

## How it behaves

Reuse the database pane in this tab. Keep each table’s sort and filter. Select a value to inspect it under the grid, and select it again to close it. Keep the header in place while rows scroll down, and in line with the columns while the grid scrolls across. Count a table’s rows apart from the page, once per filter, and add the total when it comes. Leave it out when the count fails. Validate SQL on pause and before running. Show the exact statement and target before executing any write. Require the table name for DROP TABLE and TRUNCATE.

Filter tables in the helper, over every table, 250 ms after typing stops. Right-click a saved connection for Edit and Forget. Confirm Forget in a dialog, then delete the connection’s keyring password. While a request runs, keep every control and the previous grid in place, dimmed, and show a spinner with Cancel in the status line. Show errors in the blocked color: under the editor, under a table’s toolbars, or under the connection’s row.

## Built from

Use one database-explorer mod. The database stack child has no props. The pane gets tab and space IDs. The menu popup and the confirm dialog are copies with a menu or confirm prop. They leave a request in shared `database.connection` for the panel. Use Herdr's file picker, native editor and exec. Run Docker for discovery and the separate herdr-db helper for queries. Build it from the helper folder following the feature page. The helper returns each column’s type, a table’s primary key columns with its page, and a `count` action. The grid is one `overflow_scroll` area for the header and the rows’ own `overflow_scroll` area, with a `Scrollbar` for each placed over the pane’s edges.

## Watch out

Use only published local ports. Never store passwords in shared state. Keep editable SQL out of pane props. Use a fresh connection per request and limit each page to 100 rows. A preview is a separate read. Bind the table filter as a LIKE value. Setting an input from code sends no change event. Never delete the DDEV login or an empty keyring entry. Size columns when the answer arrives, not in a draw. Let both grid areas own both scroll axes: an area that owns one takes wheel movement along the other for its own, and every area under the pointer gets the event. Bind the count’s filter like the page’s, in a read-only transaction.

## Done when

Check the mod, run its Node and Go tests and inspect a sample SQLite table in a zoomed pane. Verify invalid SQL fails, a cancelled update leaves rows unchanged and a confirmed change runs once. In a table wider and longer than the pane, verify the header stays put and in line, the paging gains its total, and turning a page asks for no new count.
