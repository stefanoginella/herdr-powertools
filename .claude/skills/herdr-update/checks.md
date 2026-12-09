# Herdr update checks

Newest first. Each entry is written by the `herdr-update` skill (see its step 8 for the format).

## 2026-12-08: 0.1.20 → 0.1.21, core 0.1.23 → 0.1.23

Open:
- None.

Settled:
- 1. tabs-names: port sheet-tabs' hidden-tab counts (a count on each side opening a popup of the hidden tabs, edge fades, no horizontal scrollbar), keeping drag feedback, the panel buttons and aliases in the popup — made: seen in a screenshot sandbox with sixteen tabs (both counts, the popup with names hidden); a click on a count, the popup's keys and a drag along an overflowing row not tried by hand
- 2. side-names: show the Settings dot for an available app update too (`updates().app.available`, not while Automatic is downloading) — made
- 3. File Editor native patch: say in `docs/native/README.md` that it applies to v0.1.21 (no patched file changed) — made
- 4. Screenshot sandbox: turn off self-updates for the sandbox app (`"updates": "off"` in the fixture or `HERDR_APP_NO_UPDATE=1`), owner's decision — declined
- 5. After 1 and 2: move the clone baseline to 0.1.21 — made (AGENTS.md, the clones' notes, README, NOTICE)

## 2026-12-03: 0.1.19 → 0.1.20, core 0.1.23 → 0.1.23

Open:
- None.

Settled:
- 0.1.20 changed 8 files: the program-colored terminal padding now follows only full-width bars and full-height sidebars, and WSL worktree fixes in the `worktree` mod, whose props are unchanged. Nothing touches the setup.

## 2026-12-03: 0.1.18 → 0.1.19, core 0.1.23 → 0.1.23

Open:
- None.

Settled:
- 14. Try by hand what a shell can't drive: wheel containment in Agent Usage, git graph paging by wheel at 1.3 zoom, a Files drag and a Finder drop, Cmd+Enter commit, side buttons over a terminal, keys in text fields (go-to-file, Search, editor, branch picker, Quick Actions), the tab bar's drag, rename and show-sidebar, helper folds, the Idle toggle — made: the owner tried each by hand and all work; the clone baseline moves to 0.1.20
- 1. Power Tools layout: stay on main's 0.1.18 structure as a declared difference, or rebase on 0.1.19's sheet (sheet-side, sheet-tabs, sheet-pane, no status row) — rebased on the sheet, with the status row kept and side-names for the sidebar top and foot — made
- 2. Power Tools layout: make `box-status` optional with a layout option, so an install without Box Dashboard keeps the layout (Herdr hides a layout naming a missing mod and starts on main) — made: a `box_lamp` switch whose `set` hides `box-status`, so its mod is optional; tried in a sandbox without and with the mod
- 3. Power Tools layout: root `title`, the `sidebar-lists` divider hover, and optionally `focus_lone: false` — made (the root title, main's sidebar-lists divider and `focus_lone: false` came with the rebase)
- 4. file-explorer: port `under()` (root `/` path join) and the WSL guard in `directory()` — made
- 5. Shortcut labels: port `formatShortcut` into hide-names' `hint()` and the spaces-sidebar and mark-agents-unread menus, as a shared helper — made (`shortcut.js` shared by spaces-sidebar and mark-agents-unread)
- 6. tabs-names: from sheet-tabs, end a tab drag released outside the row; keep a space's Search panel choice and clear `pending` with a timer — made, as a re-clone of sheet-tabs
- 7. spaces-sidebar: from sheet-side, the `space.colors` prune guard, reconnect cleanup and timers gated on a visible window; optional color picker and rail tooltip and menu — made, with space marks and the rail's mark and tooltip; the color picker was not
- 8. mark-agents-unread: from sheet-side, kept helper folds with blocked helpers forced open and a visible-window timer; optional count in the heading, kept Idle fold and `since` — made, with the heading count, the kept Idle fold and `since`
- 9. pane-names: from sheet-pane, ignore address-like titles and show `folder · branch` (alias while hidden); optional zoom chip — made, as a re-clone of sheet-pane with the zoom chip
- 10. powertools-settings: clamp the height as stock Settings now does; optionally the card look — made: the height clamp, nav widths and card look of stock Settings
- 11. `checking()` guards in the init of the seven mods the check now warns about — made
- 12. File Editor native patch: port to 0.1.19 (it no longer applies) and update its docs — made: `herdr-0.1.19-indent-guides.patch`, which also applies to 0.1.20; its tests pass and a patched build was shot in a sandbox
- 13. Notes: the script bridge moved to `crates/herdr-shell`; add `api/released` to step 5; powertools-settings note on layout options — made
- 15. settings.json: Herdr rewrote the tracked file (number format, `layouts.main`) — commit it or not, owner's decision — no change needed: it holds only display preferences and layout options, nothing private
- Also found while retaking the pictures, made: the status-row items' top lines removed; the status bar's labels truncate; the Quick Actions dialog fits its content; tasks started from `render()` wait `cx.sleep(0)` instead of `await null` in every mod (a continuation could run as another mod, whose reload released the editor's text); the sidebar's "Search or run" field removed (owner's choice); the color dot made 12 px (owner's choice)
- Also taken from sheet-side and sheet-tabs at the owner's request, made: the space menu's Color picker, the branch tooltip, `spaceLocations()`, the instant pin (`hc label`), `formatShortcut` in file-editor, file-explorer and spotify-mini (`shortcut.js` family), `under()` in go-to-file and project-search; and drag feedback in tabs-names (Herdr's sheet-tabs has none)

## 2026-12-02: 0.1.18 → 0.1.18, core 0.1.22 → 0.1.23

Core start inferred: the entry below names no core; 0.1.22 was the newest core release before it.

Open:
- None.

Settled:
- 1. Quick Actions: run one local and one remote background action under core 0.1.23 (terminals now start from the login environment) — no change needed: `hc run --bg`, `get`, `read` and the remote `hc put` behave as before; jobs get the login PATH and no variables of the caller (the remote core was still 0.1.22); the dialog itself was not driven
- 2. Screenshot sandbox: take one picture again to confirm its core starts with the sandbox's PATH from its own home's login profile — no change needed: a core started from an agent's shell gave its terminals the demo bin first and none of the agent's variables, and the `tools` step shot as before; Homebrew now comes after the system folders in its terminals' PATH

## 2026-11-24: 0.1.17 → 0.1.18

Open:
- None.

Settled:
- 1. editor-links: take `link.line` / `link.column`; strip line ranges and `#L` anchors for remote paths — made
- 2. files-actions: fix the duplicated `watch()` (the folder watch never ran) and port Files' CPU work (own shared scan, `refreshIfDue`, per-context watch, pause while inactive) — made
- 3. space-folders: port the emoji avatar and the emoji-aware `gitTail()`; `window()?.active` — made
- 4. git-panel: pause reads and GitHub polling while the window is inactive — made
- 5. git-diff: back off after slow reads and pause while the window is inactive — made
- 6. file-editor: pause `look()` / `head()` while the window is inactive — made
- 7. Share one git scan between files-actions and git-panel through `globalThis` (undocumented contract) — declined
- 8. files-actions: end drags with `on_window_mouse_move` / `on_window_mouse_up` — made
- 9. `palette` entries in mod.json for unbound mod commands — made
- 10. Keys for `agent.select:1..9` — made
- 11. file-editor: highlight find matches in the preview; keep the preview selection when going back to the text — made
- 12. file-editor: detect tab width; a soft wrap toggle — made
- 13. main-folders: `veil` and divider hover color — made
- 14. git-panel and project-search: load more when the list is scrolled to its end — made
- 15. Smaller ideas: pickFiles "Add Files…", mouse back/forward, `raw_html(false)`, `blur()` on Escape, explicit Markdown syntax colors — made
- 16. Try again the `exec` paths after the `setsid` change (no edit) — no change needed: nothing broke in use
