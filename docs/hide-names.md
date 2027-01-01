# Hide Names

For a screenshot or a screen share: Cmd+Shift+H (or "Hide names / Show names" in the command palette) gives every space, folder, tab, branch and machine around the content a plausible made-up name, in the sidebar (its machine menu too), the agents list, the tab bar, the pane headers, the status bar and its recent spaces menu, the Usage dialog and the notifications. The same real name always gets the same made-up one. Press it again to show the names; the app also shows them again when it starts.

![The sidebar, tab bar and pane header with real names, and the same window with made-up names](images/hide-names.webp)

*The same window, with names shown and hidden. The names in the pictures are made up.*

When a space has two or more tabs, the down arrow after **+** lists them. A check marks the current tab. The list uses the same made-up names as the tab bar while names are hidden.

With Agent Usage installed and on, the **+** menu also offers [the saved Codex accounts](usage.md#codex-accounts-in-the-tab-bar). The right-click menu of a Claude Code, Codex, Grok or Antigravity tab on this computer also offers **Copy session ID** and, on a Codex tab, those accounts. The notification after reopening a tab leaves out the account name and email.

What stays as it is:

- The content: terminals, the editor, the diff, and the right panel (Files, Git, Search).
- This computer, `~`, a tab's number and a program's name.
- The names that the database pane, the diff pane and an editor with no file give themselves: Databases, Git Diff and File Editor.
- `main`, `master`, `develop`, `dev`, `staging`, `production`, `trunk`, `HEAD` and a branch's prefix (`feat/`, `fix/`, …).
- What is Herdr's own: its menus and dialogs, and the window's title where the system shows it.

In [Go To](go-to.md), Hide Names disguises the results and disables message previews. Your typed search stays visible.

In [Agent Usage](usage.md#subscriptions), Hide Names disguises account labels and remote machine names in the dashboard, sidebar and settings. The Claude and Pi setup guides hide private folders while keeping filenames visible. Copy buttons still put the full paths and commands on the clipboard.

In [Database Explorer](database-explorer.md#hide-names), the panel and pane mask names, values and SQL. You can browse and copy the original data. SQL and connection changes are disabled.

A rename dialog still holds the real name, and copying a machine’s login command copies the real one.

Notifications show in a card of one size, names shown or hidden: a title or a text too long for it is cut to its first line, and resting the pointer on the card shows all of it. Herdr's own notification card grows with its text, but Herdr gives that card only to its own notifications mod.

The key is in `keys.json` under `global`: `cmd-shift-h` runs `hide-names.toggle`. The Usage dialog's Hide names button and its `h` key switch the same mode.

---

[Back to the README](../README.md)
