# Design guide

How the mods of this repository look, read and take keys. The core values were measured in Herdr **0.1.21**.

## Whom it binds

- New and changed UI in every mod follows this guide. Old UI changes only when a task asks for it.
- **A clone follows its original first**, and this guide for what the clone adds. `AGENTS.md` says which mods are clones. Three rules hold in a clone even where its original breaks them: "…" (under "Wording"), the table under "Icons", and everything under "Keyboard and accessibility". Write each such difference in the clone's notes.
- Where this guide says nothing: new UI takes the value of the nearest core mod (see "Where the core values come from"), and existing UI stays as it is. If core has nothing like it, ask the owner. Do not choose a value.
- "The exceptions that stay" wins over every other section.

## How to read the values

- `32/14/r8` means 32 px tall, 14 px padding at the left and the right, `rounded(8)`. All sizes are px at zoom 1.
- `t` is `theme()`. A color with two more digits, such as `t.ansi1 + "18"`, is that color made see-through.
- **Core** means the mods Herdr ships. A value marked "core" is theirs, and the others are the owner's choice.

The surfaces:

| Surface | What it is |
|---|---|
| Side panel | Files, Search, Issues, Git and Databases, in the sheet at the right |
| Pane | File Editor, Git Diff and the pane of Database Explorer, beside the terminals |
| Large window | The dialogs of Power Tools Settings, Agent Usage and Quick Actions, apart from their questions. A **settings window** is Power Tools Settings, or the settings of Agent Usage in a dialog of their own |
| Small dialog | Every other dialog: a name, a question, a form, the failed CI run. The player of Spotify Mini takes only the close mark and the form field from the small dialog, in colors of its own |
| Picker | A popup with a search field over a list: Go To, Go to File, the Git branch picker, the file and commit picker of Git Diff. The list of Quick Actions is a picker inside a large window |
| Context menu | A right-click menu, and every other menu except the list of a dropdown button |
| Status row | The row under the sheet |
| Sidebar | The usage widget, Spaces, Agents and the row at the foot |

## Text sizes

New text never has another size than these. A use that is named here has only that size. Existing text whose use is not named keeps its size, also one that is not in the table, until a task names it.

| px | Use |
|---|---|
| 8.5 | Two places only: the agent count badge on a space and the author's initials in the Git graph |
| 10 | A count badge |
| 10.5 | A pill with a word ("Needs you"), the letter on a space's square |
| 11 | In side panels and panes: a section heading, and the folder beside a file name. A heading in a menu. "Esc". A key at the end of a menu item or a row. The footer line of a picker. At the end of a row: a status letter, `+3 −1`, `↑3 ↓1`, a date. Notes about a limit. The machine header. The power, the temperature and the card of Machine Stats |
| 11.5 | Sidebar headings. In a small dialog: a field's label and the hint under a field. The dropdown button. Segmented controls in side panels and panes |
| 11.8 | Text in the status row |
| 12 | Empty and loading text. Toolbar buttons. Primary, secondary and red buttons in side panels, panes and the sidebar, apart from "Commit" and "Push". Dropdown lists outside a large window. Filter fields. The commit message. The match rows of Search. Descriptions and captions in settings. The figures of the usage widget and of the machine stats, except in their small forms, such as the rail |
| 12.5 | Panel headers. Dense rows. The base text of Git, Databases and Issues. Panel fields. Primary, secondary and red buttons in small dialogs and large windows, "Commit" and "Push" |
| 12.8 | Context menus. The dialog input. The search field of a picker and its rows with one line, apart from the rows of Quick Actions |
| 13 | The base text everywhere else: the rows of Files, the file rows of Search, sidebar rows, the text of a question. Form fields. Section headings and dropdown lists in a large window. Segmented controls in small dialogs and large windows. The database grid |
| 13.5 | In a settings window: a row's title and the entries of the left list |
| 14 | The name of Power Tools Settings when Herdr's window is narrower than 700 px. In the player of Spotify Mini: the artist and "Pinned playlists" |
| 15 | The title of a small dialog, a picker, or a large window that is not a settings window. The `−` and `+` of a stepper |
| 16 | In a settings window: its name and the title of a page |
| 20 | The large figures of the Agent Usage dashboard: the percentage of a limit and the count of tokens |
| 22 | The title in the player of Spotify Mini |
| 15 to 22, whole numbers | The forecast headline of the Agent Usage dashboard, one size for all forecasts |

- Code in the editor and the diff has the font and the size of the terminals: `settings().font_family` and `settings().font_size`. Code, SQL and logs elsewhere have that font and a size of the table.
- An emoji that stands for an icon has the size of its slot. The table is for text.
- Never set `.font_family(".SystemUIFont")`. It ignores the interface font the person chose.

## Colors

Use theme colors only. Write no hex color, `rgb()` or color name outside the files below.

| Color | Use |
|---|---|
| `t.foreground` | Names, titles and typed text. A control under the pointer. A chosen option |
| `t.muted` | **Values that carry meaning:** states, amounts, dates, folders, column types, line numbers, axis labels, descriptions. Unchosen options. Icons at rest, apart from those `t.dim` names |
| `t.dim` | **Hints only:** keys, "Esc", the footer line, empty and loading text, notes about a limit, field labels and hints in small dialogs, headings in menus, chevrons, the search icon in a field. Also the project name in a panel header, the count in a section heading, sidebar headings, the machine header, and the icon buttons of the sidebar at rest. Its contrast is about 3 to 1 on the dark theme, too low for a value someone needs |
| `t.accent` | Focus, a switch or checkbox that is on, the check of the current choice, links. With `t.accent_foreground` on it |
| `t.solid` | The primary button, with `t.solid_foreground` on it. Never a chosen option |
| `t.ansi1` | **Every error and every failure**, removed lines, the red button. With `t.background` on it |
| `t.ansi2` | Success, added lines |
| `t.working` | Something that runs now |
| `t.blocked` | An agent that needs the person, the border of a field with an error, the letter of a modified file (core) |
| `t.done` | An agent that finished |
| `t.hover`, `t.selected` | The background under the pointer. The background of the chosen row, the row the keyboard is on, and a control that is on |
| `t.selection` | Several rows selected in Files |
| `t.popover` | The background of dialogs, large windows, pickers and menus |
| `t.surface` | A card in a large window, always with a `t.border` border: on a light theme it has the color of the dialog |
| `t.raised` | Secondary buttons, dropdown buttons, the box of a segmented control in a panel |
| `t.background` | The inside of a field, apart from the filter field and the commit message |
| `t.border`, `t.input` | Lines, the track of the bars in the sidebar, and the border of cards, badges, the filter field and the commit message. The border of the other fields, checkboxes and secondary buttons, and the track of a switch that is off |
| `t.chrome` | The sidebar and the status row |

The files that may hold hex colors, by mod:

| File | Why |
|---|---|
| `spaces-sidebar`: `appearance.js`, `colors.js`, `marks.js` | The colors a person picks for a space or a folder, and the ink that can be read on them |
| `agent-usage`: `main.js` | The six project colors, shared with the spaces, and the near-black ink for a name on one of them (or white, whichever is easier to read) |
| `spotify-mini`: `views.js` | The player has its own colors under every theme (see the exceptions). The playing mark on the status row is Spotify's green, `#1ed760`, or the darker `#169c46` when the row is light |
| `git-panel`: `writer-claude.js` | The color of a brand's icon |
| `side-names`: `spaces.js`. `tabs-names`: `main.js` | Copied from the originals: the space colors, and the ink on a program's own background |
| `holiday-goodies`: `goodies.js`, `mascots.js` | Pictures. A picture cannot follow the theme |
| `issues`: `main.js` | `#ededed`, the color GitHub gives a new label |
| Every file | `#00000000`, which is no color |

An SVG file may hold the colors of a brand or a picture. Every other SVG is drawn in `currentColor`.

## Surfaces

### Side panel

| Part | Value |
|---|---|
| Frame | In the sheet: no background, border, radius or line of its own. Elsewhere: `rounded(10)`, `t.background`, a `t.border` border, and a header of 42 px with a line under it (core) |
| Header | In the sheet 32 px, `pl(14) pr(8)`, with `gap(2)` between all parts. From the left: title, project name, buttons |
| Title | 12.5 px `font_medium`: "Files", "Search", "Issues", "Git", "Databases" |
| Project name | 12.5 px `t.dim`, `px(6)` (so 8 px from the title), truncated, at the right end before the buttons, in every panel. Where the panel has several repositories, their dropdown button is in this place |
| Header buttons | Icon buttons. While the panel reads, the spinner takes the place of the refresh icon |
| Fields under the header | 12 px from the left and the right edge of the panel |
| List | `p(6)` around the rows. The first chevron or icon of a list starts 14 px from the panel's left edge, under the title |
| Count badge | `px(5) py(1) rounded(4)`, `t.border` border, 10 px `t.muted` (core). For every count that stands in a mark of its own. A count in a section heading has no badge |

| Rows of | Height | Radius | Text | Icon | Chevron |
|---|---|---|---|---|---|
| Files, and the file rows of Search (core) | 28 | 7 | 13 | 14 | 12 |
| Git, Git Diff and Databases: the dense row | 26 | 7 | 12.5 | 12 | 11 |
| Search, the match rows under a file | 24 | 6 | 12, the code font | | |

The first two have `px(8) gap(7)`, `t.hover` under the pointer and `t.selected` when chosen. Each level of a file tree is set in 18 px (core).

**Section heading**, in side panels and panes: capitals and a count, "STAGED 1". 26 px, `px(8) gap(6)`, 11 px. The label is `t.muted` `font_medium`. The count is a text of its own after it, in `t.dim`, with no "·" and no brackets. A heading that folds its section starts with a chevron. The model is `section()` in `git-panel/main.js`, without the line it draws above a heading (see the exceptions).

### Pane

| Part | Value |
|---|---|
| Strip of file tabs | 36 px. A tab is 26/9/r7, 12.5 px. Its close button is a row's icon button with `mods/pane/close.svg` |
| Bar with buttons or a field | 32 px, also while its buttons are away: the status line of an SQL tab holds "Cancel" only while a request runs. Each row of a find bar is 32 px too. When the content of a bar can wrap, 32 px is its smallest height |
| Line of text at the bottom of a file | 24 px. Any other line that holds only text has no fixed height, such as the note above a file that is read-only |
| Buttons in a bar | Quiet toolbar buttons and icon buttons. In Database Explorer, "Run" is a primary button (24/10/r6), and "Execute", which writes to a database, is a red one |
| Lists and headings | The dense row and the section heading of the side panels |
| Name | Set with `pane.rename`. A pane never shows the name of its mod's folder |

The heights of the strip, the bars and the line at the bottom include the 1 px border at their edge.

### Small dialog (core)

| Part | Value |
|---|---|
| Frame | `p(18)`, `t.popover`, 12 px between the parts. No border of its own: Herdr draws the frame |
| Title | 15 px `font_semibold`, at the top left |
| Close | The text "Esc" at the top right: 11 px `t.dim`, `px(6) py(2) rounded(5)`, `t.hover` and `t.foreground` under the pointer. A click closes the dialog. No X and no "Close" button |
| Field label | 11.5 px `t.dim`, `pt(16) pb(7)`. This padding takes the place of the 12 px |
| Field for a name | The placeholder is "Name". 32 px between the field and the buttons (not core). An error about the name stands in this space |
| Text of a question | 13 px `t.muted`. It scrolls when it is longer than the dialog |
| Buttons | At the bottom right, `gap(8)`: "Cancel" first, then the primary or the red button |

### Large window

| Part | Value |
|---|---|
| Close | An icon button with `mods/workspace-chrome/x.svg`, at the top right: 26 px, `rounded(7)`, 14 px icon, `t.muted` (core) |
| Section heading, in the dashboard too | Sentence case, 13 px `font_semibold`, `px(2) pb(8)` (core) |
| Card | `rounded(11)`, `t.border` border, `t.surface`, a line between two rows (core) |
| Row in settings | At least 52 px, `px(16) py(12) gap(12)`. Title 13.5 px, normal weight, `t.foreground`. Description 12 px `t.muted`, line height 17 px. The control is at the right (core) |
| Caption under a card in settings | 12 px `t.muted`, line height 17 px, `px(2) pt(8)` (core) |
| Buttons of a form | At the bottom right, `gap(8)`: "Cancel" first, then the primary button |

Every page of the settings uses these values and one set of controls, the pages of Agent Usage too.

### Picker (core)

| Part | Value |
|---|---|
| Frame | `p(18) gap(10)`, `t.popover` |
| Close | The "Esc" of the small dialog. In the title row, or at the right end of the field when there is no title |
| Field | The picker search |
| Row with one line, not in Quick Actions | 32 px, `px(10) gap(10) rounded(7)`, 12.8 px |
| Row colors | The row the keyboard is on `t.selected`, the row under the pointer `t.hover`. When both are the same row, `t.hover` |
| Footer | One line, 11 px `t.dim`: "↑ ↓ Navigate · Enter Open · Esc Close". The verb after "Enter" is the one that fits: "Go to", "Switch", "Run". Go to File has what was found at the left of this line, and the keys at the right |

The list of Quick Actions uses this frame, field, row colors and footer. The height, the text and the content of its rows are not covered by this guide: they stay as they are. Its title and its X are those of a large window.

### Context menu (core)

| Part | Value |
|---|---|
| Frame | `p(5)`, `t.popover`, 12.8 px |
| Row | 31 px, `px(8) gap(9) rounded(7)`. Under the pointer `t.hover`, with the keyboard `t.selected` |
| Icon | 14 px `t.muted`, at the left |
| Key | The key that is bound to the action, 11 px `t.dim`, at the right |
| Current choice (not core) | `check.svg`, 12 px `t.accent`, at the right |
| Heading (not core) | 11 px `t.dim`, normal weight, `px(8) pt(3) pb(4)` |
| Separator | 1 px `t.border`, `mx(7) my(4)`. One stands above "Close" |
| Keys | Up, Down, Enter, Escape. "Move to" in the menu of a space opens its rows in place, with a click, Enter or Right |

### Status row

| Part | Value |
|---|---|
| Row | 28 px. Text 11.8 px `t.muted`, `px(14) gap(16)` (core) |
| Icon beside a text (machine, branch) | 13 px (core) |
| Button | An icon button of 22 px, `rounded(5)`, 14 px icon |

### Sidebar

| Part | Value |
|---|---|
| Left and right line | Text and icons start 16 px from the left edge, and the last thing in a row ends 16 px from the right edge. A list has `px(8)` and its rows have `px(8)` |
| Heading | "Spaces", "Agents 6": first letter only in capital, 11.5 px `font_medium` `t.dim`, the count apart (core) |
| Space and agent rows | 30 px, `rounded(7)`, 13 px (core) |
| Machine header | 26 px, 11 px `t.dim` (core) |
| A row or a block that lights under the pointer | `rounded(7)`. On the rail: 26 px, `rounded(6)` (core) |
| State of an agent | The mark of `status()` in `agent-row.js`, everywhere in the sidebar |

## Controls

`controls.js` has a builder for each control of this set except the commit message and the stepper, with its sizes and its states, and a mod draws them with it. The stepper is `stepper()` in `powertools-settings/ui.js`. The source is `packages/database-explorer/mods/database-explorer/controls.js`, and `AGENTS.md` says which mods have a copy and how to refresh them.

Sizes, by place:

| Control | Place | Size | Text | Icon |
|---|---|---|---|---|
| Primary, secondary and red button | Small dialog. Also "Commit" and "Push" in the Git panel | 32/14/r8 (core) | 12.5 `font_medium` | |
| | Large window | 28/11/r7 | 12.5 `font_medium` | |
| | Side panel, pane, sidebar | 24/10/r6. "Log in" in the usage widget is 20 px tall | 12 `font_medium` | |
| Quiet toolbar button | Bars of panels and panes, the header of the dashboard | 24/7/r6 | 12 | 13 |
| Icon button | Panels, panes, dialogs, large windows. Also in a section heading | 24 px, r6 | | 14 |
| | In a row of a list, in every place, the sidebar too. A machine header counts as a row | 20 px, r6 | | 12 |
| | Sidebar, outside the rows | 26 px, r7 (core) | | 15 |
| Dialog input | A small dialog that asks for one name | 36/10/r9 (core) | 12.8 | |
| Form field | Every other field in a small dialog or a large window | 30/9/r7 | 13 | |
| Panel field | Every other field in a side panel or a pane: find, replace, a value, the label filter of an issue, the row filter of Database Explorer | 26/8/r6 | 12.5 | |
| Filter field | Filters the whole list of a side panel. While it has text, an X at its right end clears it | 28/8/r8 | 12 | search, 13 |
| Picker search | A picker | 36/10/r9 (core) | 12.8 | search, 15 |
| Commit message | The Git panel | at least 32 px, `px(10) py(6)`, r8 (core) | 12 | |
| Dropdown button | A choice from a list. A word and a chevron | 24/8/r6 | 11.5 | chevron, 11 |
| Dropdown list | What a dropdown button opens. It takes Up, Down, Enter and Escape | box `p(4) rounded(8)`, rows `px(10) py(6) rounded(6)` (core) | 13 in a large window, 12 elsewhere | check, 12, at the right |
| Segmented control | Large window, small dialog | box `p(2) gap(2) rounded(8)`, items `px(12) py(4) rounded(6)` (core) | 13 | |
| | Side panel, pane | box `p(2) gap(2) rounded(8)`, items 22/9/r6 | 11.5 | |
| Switch | Everywhere | 36×20, `rounded(10)`, `p(2)`, knob 16 px (core) | | |
| Stepper | Large window. A number that goes up and down in steps, saved at once | box `rounded(7)`, the buttons 28 px, the value at least 54 px wide (core) | 13, `−` and `+` 15 | |
| Checkbox | Everywhere, from the base `Checkbox` | 16 px, r4, a label beside it that can be clicked too | the text around it | check, 12 |
| Chevron | Files, and the file rows of Search | | | 12 (core) |
| | Everywhere else | | | 11 |
| Link | In a text | | the text around it | |

- The size of the icon button on the status row and of the X of a large window is under "Surfaces".
- A field with several lines has the padding at the sides, the radius, the text and the colors of the field with one line in the same place. It is as tall as it needs.
- A dropdown list with a search field is a picker.
- A tile to pick an icon is 28 px, r7. At rest it has no border and no background, and under the pointer `t.hover`. The chosen one has a `t.accent` border and `t.selected`. `controls.js` has no builder for it.

States:

| Control | Rest | Hover | On, chosen or open |
|---|---|---|---|
| Primary | `t.solid`, text `t.solid_foreground` | `opacity(0.88)` | |
| Secondary | `t.raised`, `t.input` border, text `t.foreground` | `opacity(0.88)` | |
| Red | `t.ansi1`, text `t.background` | `opacity(0.88)` | |
| Quiet toolbar button, icon button | No background, `t.muted`. In the sidebar `t.dim` (core) | `t.hover`, `t.foreground` | `t.selected`, `t.foreground` |
| Dialog input, form field, panel field | `t.background`, `t.input` border | As at rest | |
| Filter field, commit message | No background, `t.border` border | As at rest | |
| Picker search | `t.background`, `t.accent` border, always | As at rest | |
| Dropdown button | `t.raised`, text `t.foreground`, chevron `t.dim` | `t.hover` | `t.selected` while its list is open |
| Dropdown list | `t.popover`, `t.border` border | Row `t.hover` | Current choice: the check, in `t.accent`. Row with the keyboard: `t.selected` |
| Segmented, large window and small dialog | Box `t.background`, `t.border` border. Item `t.muted` | Item `t.foreground` | Item `t.raised`, `t.border` border, `t.foreground`, the same weight |
| Segmented, side panel and pane | Box `t.raised`. Item `t.muted` | Item `t.foreground` | Item `t.selected`, `t.foreground` |
| Switch | Off: `t.input`, knob `t.foreground` | As at rest | On: `t.accent`, knob `t.accent_foreground`, at the right |
| Stepper | Box `t.raised`, `t.border` border. Value `t.foreground`, `−` and `+` `t.muted` | Button `t.hover`, `t.foreground` | |
| Checkbox | `t.input` border | `t.hover` behind the square and its label. The square keeps its colors | `t.accent`, the check in `t.accent_foreground` |
| Link | `t.accent`, no underline | Underline | |

Two states are the same for every control:

- **Focused by the keyboard:** a 1 px `t.accent` border. On a switch, a checkbox and a chosen swatch or icon it is `t.foreground`, which can be seen on `t.accent` or beside it too. A field with an error keeps its `t.blocked` border.
- **Disabled:** `opacity(0.4)`, no pointer cursor, no hover color, no click. The tooltip stays. A disabled primary button has the colors of a secondary one, since `t.solid` is so light on a dark theme that it stands out also when it is dimmed. This holds on the status row too. A button of a stepper that is at the end of its range looks disabled and keeps the keyboard.

An icon keeps its color under the pointer, in a button too: Herdr 0.1.21 gives an SVG the color its parent has at rest. The background and the words change.

When to use which:

- **Red** is only for an action that cannot be undone. Today these are the only red buttons: delete permanently, drop a stash, delete an unmerged branch anyway, delete a quick action, execute a write in a database. An action that can be taken back has a primary button: discard all (it keeps a stash), move to the Trash, forget a connection.
- Every control that can be clicked has a pointer cursor, apart from a field, which has a text cursor. A disabled one has neither.

## Wording

- **Letter case.** Menu items, buttons, dialog titles, headings in dialogs and the titles of entries in the command palette are in sentence case: "Copy relative path", "Stash all". Only the section headings of side panels and panes are in capitals.
- **Names keep their capitals:**
  - the features, as the README writes them: Agent Usage, Agents Sidebar, Back and Forward, Database Explorer, File Editor, File Explorer, Git Diff, Git Panel, Go To, Go to File, Hide Names, Issues, Machine Stats, Power Tools Settings, Project Search, Quick Actions, Spaces Sidebar, Spotify Mini
  - the panels: Files, Search, Issues, Git, Databases
  - programs, services, places and formats: GitHub, Git, VS Code, Finder, Trash, Recycle Bin, Docker, DDEV, Claude Code, Codex, Copilot, Spotify, Herdr, Markdown, SQL, CSV, JSON, HTML, SVG, PDF, ID, URL
  - the names of keys: Enter, Esc, Cmd, Page Up
- **A feature has one name**, the one in the README. Side panels have the short titles of the table above: the feature is "Git Panel" and its header reads "Git".
- **"…"** (one character, not three dots) ends every menu item and button that opens a small dialog, a large window or a picker, or that asks for more before it acts, also in a form that opens in place ("Edit…"). An icon-only button has it in its tooltip. An item that acts at once, or that opens a pane, a panel or a web page, has none. A button that opens a menu or a dropdown list has none. A dropdown button shows the current choice, without "…". A placeholder has it only in a "Go to…" field: "Go to a file, or name:12 for a line…", but "Filter rows".
- **One word for one thing.** "description", not "body". "space", not "workspace". "Try again", not "Retry". "Show less", not "Show fewer". At the start of a message "Couldn't", not "Could not". An item in a menu and a button that do the same thing have the same words.
- **Quotes around a name** are curly: Rename “notes.md”.
- **Keys in a tooltip** stand at the end, in brackets: "Back (Esc)". Write them with `formatShortcut()` (`shortcut.js`) from the key that is bound now, so they are right on every system.

## Icons

- An icon the mod chooses is an SVG, never a text character. An emoji a person picked stays. First look in Herdr's `mods/workspace-chrome/`. Only if it has none, add one to the mod's own folder: a 24×24 drawing with a 2 px stroke in `currentColor`.
- One thing has one icon in every mod.

| Do not write | Use |
|---|---|
| `×` `✕` | `mods/workspace-chrome/x.svg`. On a tab: `mods/pane/close.svg` |
| `▸` `▾` `▴` | `chevron-right.svg` when folded, `chevron-down.svg` when open. A dropdown button always has `chevron-down.svg` |
| `‹` `›` | `chevron-left.svg`, `chevron-right.svg` |
| `✓` `□` | `check.svg`. For a choice that is on or off: the checkbox |
| `●` for unsaved text | The dot of core's tabs, `div().size(6).rounded(3)`, in `t.foreground` |
| `+` | `plus.svg` |
| `↗` on a button or a menu item | `open.svg`, a copy of `mods/issues/open.svg` in the mod's own folder |

The other names without a folder are in `mods/workspace-chrome/`. "Open in the editor" is `square-pen.svg` there. "Close" is `x.svg` in every menu.

These characters are text, and stay: `↑ ↓` and `+ −` before a number, `↑ ↓` in the footer line, `+` and `−` in a stepper around a value (core), `→` between two things, `·` between two facts, the signs of keys (`⌘ ⇧ ⌥ ⌃ ↩`), `»` on the rail (core), and `↗` as the last character of a link that leaves Herdr.

## Empty, loading and error

| State | Text | Look |
|---|---|---|
| Loading, nothing to show yet | What is read: "Loading files…" | `p(8)`, 12 px `t.dim`. The spinner in place of the refresh icon, when the panel has one |
| Loading, with a list on screen | None. The list stays | The spinner in place of the refresh icon |
| Empty | What there is none of: "No files", "No folder" | `p(8)`, 12 px `t.dim` |
| Nothing matches | That the search or filter found nothing: "No files match" | `p(8)`, 12 px `t.dim` |
| Part of a list | The limit: "File list limited to 500 entries per folder" | 11 px `t.dim` |
| Error | What failed, and what to do about it | `t.ansi1`, with the size and the place of the text it stands for |

- A list is never blank. It says which of these it is.
- The text of an empty list has no full stop when it is one short sentence.
- An error never has the look or the words of an empty list.
- A field with an error has a `t.blocked` border, and its message is in `t.ansi1`.
- The spinner is `svg("mods/workspace-chrome/spinner.svg").spin(900)`, never a timer.

## Keyboard and accessibility

1. **Every control can be reached and used from the keyboard.** In a dialog and a popup a control is a tab stop. A grid of tiles is one stop: Tab goes to the chosen tile, the arrow keys move in the grid, and Enter or Space chooses. In a side panel and a pane, `tabbed()` of `controls.js` takes Tab around inside the view, and in the sidebar and the status row Tab reaches no control. The reason: Herdr does not keep Tab in a dialog, so a tab stop under one would get the keyboard, and Enter would press a button nobody sees. An overlay of the kind "window", such as the failed CI run, stays open under dialogs, so Tab works in it as in a pane. A list, a menu and a picker take Up, Down and Enter. A side panel and a pane have `"focusable": true` in `mod.json` and take the keyboard on `"focus"`. What shows only under the pointer or on a right-click has a second way that needs no pointer. In the lists of Files, Search, Issues and Git, M opens the menu of the row the keyboard is on. When this menu closes, the list takes the keyboard back, but not after a click beside the menu: then the keyboard is for what was clicked, and the mod does not answer the `"focus"` that Herdr sends (`passedAt` in `file-explorer/main.js`).
2. **Every control has a role and a label:** `.role(…)` with the role that fits, from `Role` in `gpui-kit.d.ts`, such as "button", "switch", "check_box", "menu_item" or "link", and `.accessibility_label(…)`. The label is the control's words, or its tooltip without the key. The label of a switch ends with ", on" or ", off". A tooltip does not replace a label. In 0.1.21 a label does nothing on a `div`, an `h_flex` or a `v_flex`: draw a control with `controls.js`, or with `Button`, `Checkbox` or `Radio`.
3. **A control that has the keyboard shows it**, with the focus border under "Controls". The row the keyboard is on is `t.selected`.
4. **A click area is at least 20 px wide and 20 px tall.** The drawing in it can be smaller.
5. **An icon-only button has a tooltip** that says what it does, with its key when one is bound.
6. **Nothing is said by color alone.** A word, a letter, a shape or a tooltip says it too. "Needs you" and "Done" never share a mark.
7. **Escape goes back one step:** first an open list, a question or a form, then the dialog. Herdr binds Escape to `overlay.close` in every dialog, and that runs before `on_key_down`. While there is a step to go back, take it with `.on_action("overlay.close", …)`.
8. **In a small dialog, Enter does what the button at the far right does**, primary or red. While the keyboard is on another button, Enter presses that one. Escape does what "Cancel" does.

## The exceptions that stay

| Where | What | Why |
|---|---|---|
| Agent count badge on a space, author's initials in the Git graph | Text of 8.5 px | The owner keeps the size and the layout of these two marks. Each has a tooltip |
| Section headings of Git's Refs view and of Issues | A `t.border` line above every heading but the first | The owner asked for it, to set the groups apart. Change both together |
| Issues, rows | They start at the fold mark of the heading. The labels keep their names, on a second line | Set in, the margin was too wide. The owner prefers names to colored dots |
| Issues, an unfolded issue | Its secondary buttons and its chips have a border and no fill | The card is `t.raised`, so a filled one could not be seen |
| Search, rows | The buttons of a row show under the pointer, in the place of the count or the line number | The match keeps its room while the pointer is elsewhere |
| Files | No preview. Several selected rows are `t.selection`. The search icon opens the Search panel | Files open in File Editor. `t.selected` is the row the keyboard is on or, while the panel does not have the keyboard, the row of the file the editor shows |
| The five side panels | They find out by themselves that they are in the sheet, and take no `bare` prop | A mod's `localStorage` goes by its props, so a new prop would lose what is stored |
| Git graph rows, commit rows of Git Diff | No hover color | The rows of a virtual list take no handlers |
| Git graph | 26 px rows with no radius | The lines of the graph are computed from the row's height |
| Database grid | 13 px text. The status is always there: in an SQL tab on a line of its own under the editor, and in a table tab at the right end of the row with the page arrows. That row shows also while the table loads and when it fails, and with no grid the status is at its left | The column widths are computed for that size. Loading must move nothing |
| Git Diff | Line backgrounds at 25%, and a second tint for changed words | A changed word has to stand out in a changed line |
| File Editor | The marks of changed lines are on a strip right of the text | Herdr lets no mod draw beside a line |
| Tab row | Its buttons are icons unless "Toolbar labels" is on | Up to six buttons have to fit |
| Status row | No line above it. It keeps the branch | A straight line would cut under the round corners of the sheet |
| Notifications | A fixed card of 340×72 px | Herdr lets only its own `toast` mod grow with the text |
| Panes without the keyboard | A veil of 0.3, where core has 0.15 | The owner's choice, set in the layout |
| Spotify Mini, player | Its own colors in place of those of `theme()`, under every theme: dark green with light text, Spotify's green for the border of the control that has the keyboard (a light one on the two green buttons), `#ff9b9b` for every error and for the border of a field with an error. Under a light theme its two fields are light with dark text | The owner chose Spotify's colors for the whole dialog. Herdr draws the cursor, the placeholder and the selection of a field in the theme's colors, and a mod cannot change them |
| Spotify Mini, status row | 320 px wide while paused too. The heart opens a menu | The buttons keep their place. Spotify does not tell for sure whether a song is saved |
| Goodie pictures | 16 px tall, where core's icons are 14 | A mascot is smaller under a hat |
| Spaces | A color dot of 12 px. One slot of 18 px for the mark at every depth. No "Search or run" field. One click starts or stops a container | The owner's choices |
| Machine Stats | Icons without words. High values in magenta. Geist Mono in the card. No row on the rail | The owner's choices. Yellow and red mean "Working" and "Needs you" in the sidebar |
| Agents | A "Close" button on the row of an idle agent | One click ends an agent that has nothing to do |
| Go to File | A title row with the project's name | It follows core's "Go to…" picker |
| Go To | Idle agents are folded each time it opens | It is there to find an agent that waits |
| Quick Actions | The window grows with its rows, up to 640 px | With a fixed height most of it was empty |
| Git Panel | "Delete anyway" is a question of its own, after the first one | It is offered only when Git refuses because the branch is not merged |
| Power Tools Settings | The left list is 212 px wide, or 174 px in a narrow window. A page title and the X stand above the cards | The name "Power Tools Settings" fits on one line. Core's settings have no title and no X above the cards |
| Agent Usage dashboard | 1280 px wide. One forecast for each limit. A headline of 15 to 22 px. Six fixed project colors | The charts stand side by side. The headline is as large as the longest one allows. A project has one color on the whole page |

## Where the core values come from

All paths are in the Herdr home. When Herdr changes, compare these files first.

| Values | File |
|---|---|
| Side panel, 28 px row, badge, commit message | `mods/files/main.js`, `mods/changes/main.js` |
| Small dialog, its buttons and input | `mods/prompt/main.js`, `mods/confirm/main.js` |
| Picker | `frame/palette/main.js`. "Esc" that can be clicked, and the 15 px search icon: `mods/picker/main.js` |
| Context menu | `mods/menu/main.js` |
| Settings card, row, segmented control, dropdown list, size of the switch | `frame/settings/main.js` |
| X of a large window | `frame/whatsnew/main.js` |
| Sidebar | `mods/sheet-side/main.js`, `spaces.js` and `agents.js` |
| Status row | `mods/workspace-status/main.js` |
| Icons | `mods/workspace-chrome/`, `mods/pane/` |

Core's form field is 32/10/r7, and its switch is `t.hover` with a `t.muted` knob when off. The values under "Controls" are other ones on purpose.

## Before a change to the UI is done

1. Every size, color, icon and word you changed is in this guide, or is core's.
2. Look at each changed surface with `herdr-app shot`, in a dark theme (`graphite`) and in the light one (`paper`), at the narrowest width it can have, and empty, loading and with an error where you can bring that about.
3. Go through each changed control: rest, hover, on, focused, disabled. Reach it with Tab or the arrows, and use it with Enter or Space. Say in your report what you could not try from a shell.
4. `herdr-app check <home>/mods/<mod>` passes for each changed mod.
5. `node --test packages/<package>/mods/*/*.test.mjs`, `python3 docs/check-shared.py`, `python3 docs/check-ui.py` and `python3 docs/gallery.py --check` pass. `check-ui.py` tests what a script can of this guide: text sizes, hex colors, characters used as icons, the font and letter case. What breaks one of these rules and stays has an entry with its reason in `docs/check-ui.json`. A change to one of these rules here goes into the script too.
6. The mod's notes, its page in `docs/` and its `RECIPE.md` say what is true now. A clone's notes name each new difference from its original.
7. The pictures in `docs/images/` that show the change are taken again (`docs/screenshots/README.md`), or your report names them.
