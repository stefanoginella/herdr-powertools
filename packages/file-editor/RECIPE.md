# File Editor

Cmd-click a source path printed by an agent and edit the file beside its terminal. Open another path in the same tab to add it to the editor's file strip. Show the shortest distinguishing parent on same-named tabs and the machine for identical paths. Offer **Reveal active file in Files** from the palette. Markdown has a formatting toolbar. Preview Markdown, images, PDF, Office and OpenDocument files, CSV, SVG and HTML in the pane.

![A Markdown file in the editor and its rendered preview](preview.png)

## What you see

Use a split pane with tabs across the top, a dot beside unsaved files, a find bar when requested, and text at the terminal's font size. A thin strip at the right maps additions, deletions and edits since the last commit. The pane header follows the selected filename unless the user has named the pane. The footer shows disk size, live text counts and line endings, PDF page count, CSV dimensions, and image dimensions where available.

## How it behaves

Cmd+S saves. Cmd+F finds, Cmd+Alt+F replaces, and Cmd+Shift+V or Ctrl+Shift+V toggles source and preview for Markdown, CSV, SVG and HTML. Cmd-click a web URL in source or CSV (Ctrl-click on Linux or Windows), or click a link in Markdown preview. HTML and SVG snapshots surface clickable source links in a separate bar. Fit an image's first frame to the pane and show a **Try again** button if decoding or staging fails. Show PDF and converted pages with continuous scrolling, arrows and a collapsible thumbnail column. Show spreadsheets as a read-only grid with sheet tabs, CSV as a paged table, SVG in full color and HTML as a static snapshot with a separate browser button. Drag a CSV column edge to resize and double-click a cell to edit. Applying a cell updates only that field in the draft. Support multiple cursors, per-file wrap, indentation inferred from the file, and line and Markdown commands from the package keys. Preserve unsaved drafts when a pane closes. If the file changes outside the editor, refresh clean text and ask how to reconcile dirty text.

While Find or Replace has focus, highlight the current match over the source. Keep the last column clear of the scrollbar so the match is clickable with Wrap on or off. Keep the editor open underneath so undo still works. Cover it with the solid theme background. Limit syntax coloring across all visible rows and keep the match highlighted even when colors are skipped.

A single click in Files reuses one temporary tab per pane, with its filename in italics. Double-clicking the file or its tab, editing it, or pinning it keeps that tab open.

In Markdown preview, show a relative raster image written as `![alt](path)` in its own paragraph. Resolve the path on the document’s machine and fit the picture to the pane.

Ctrl+W or Cmd+W closes just the active file tab when the editor has focus; bind both in the mod's section and its text-field section, so Cmd+W beats the global `tab.close` there. Give each file tab a right-click menu with Close, Pin or Unpin, Close others, Close to the right, and Close all. Show the key bound to an item at its right end. Offer Copy path and Copy relative path for the clicked file, using the folder shown in Files as the base. Disable the relative option without confirmation from Files, outside that folder or for Unix parent segments. On macOS, offer Reveal in Finder for local files. Run `open -R` with the clicked file’s path as one argument. Keep the active tab and side unchanged. When **Git Diff** is installed, add Open history, which lists the commits that changed the file in the tab's diff pane. Keep pinned tabs at the left with a pin icon and preserve their state across reopen. Hide the close button and disable Close in the menu for pinned tabs. Require unpinning before a shortcut can close a pinned tab. Bulk closes skip pins, close clean files first, and offer Save, Discard or Cancel for each remaining unsaved file. Close others and Close to the right use the clicked tab.

The pane has one side or two, left and right or one above the other, each with its own tabs, find bar and footer. A file is on one side at a time. Cmd+\\ and the tab menu's Split right, Split down or Move to other side send a tab across, never the only tab of the only side. A request with `aside` opens on the other side. A tab can be dragged onto the other side, or toward an edge of an unsplit pane to make a side there, with the file's name beside the pointer and the landing place lit. The side without the keyboard fades by the layout's pane `veil`. The line between the sides drags to resize. A side closes with its last tab, and both come back with the pane. A Markdown file's rendered page can be a tab of the other side that follows the text as it is typed.

## Built from

Install both `mods/file-editor/` and `mods/editor-links/` and merge the editor key sections. Include `editor-links` in the personal layout's root `link_handlers`. The link handler accepts regular text files, supported images, PDFs and Office documents, sends `file-editor.open` with the tab and optional selection, and opens or focuses one editor pane per tab. Use Herdr's native editor and Markdown views. Keep drafts and their last-read text in per-tab local storage. Remote saves use a shell on the file's machine. Stage remote media via `hc exec` and render it locally. Use Poppler or MuPDF for PDF. Convert documents and slides locally with an isolated LibreOffice profile. Fall back to plain text via macOS textutil or Python for supported files. Try python-calamine, LibreOffice sheet exports and Python XML parsing for workbooks. Offer an external opener even when no reader is installed. Use `sips` on macOS or ImageMagick on Linux for image metadata, and Python 3.9+ with a headless Chromium browser for HTML snapshots. Make the browser action serve saved HTML and project assets on an expiring loopback address.

## Watch out

Treat truncated content as read-only. Compare the last-read text before saving and preserve remote file permissions. Forward unsupported binaries and folders to the next link handler. Herdr recognizes terminal paths containing a slash. Preserve Git change marks for staged files and compute marks outside the draw loop.

## Done when

Cmd-click a source path ending in a line and column, edit a line, then close and reopen the pane. The draft returns. An intervening disk edit prompts on save. Opening a second path reuses the pane, and a Markdown selection in preview can be located back in the source.

Pin one of several open files. Close all leaves the pinned tab and asks about unsaved files. Ctrl+W and Cmd+W leave the pinned tab open until you unpin it. Close to the right leaves the clicked tab and tabs to its left open.

With two files open, Cmd+\\ puts the one shown on a second side and Cmd+Alt+\\ moves the keyboard between them. Close the pane and reopen it: both sides return. Close a side's last tab and the other fills the pane. **Editor: Preview to the side** on a Markdown file shows its page beside the text, and typing updates it.

Open an image, a two-page PDF, a Word file, a multi-sheet workbook, a quoted CSV, an SVG and an HTML file from a local project and a paired core. Verify file details and page controls, and that the HTML snapshot shows linked styles and images while the browser can run the saved page. On macOS and Linux, preview an HTML page 4000 px tall and scroll to its last line. Above 8000 px, a line over the preview says where it stops. On Windows, check that the preview stops at 1440 px and that the line says so. Open a UTF-8 page with no declared encoding in the browser and check that its accented text is right.
