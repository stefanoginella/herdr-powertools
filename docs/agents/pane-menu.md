# Pane menu

`packages/pane-menu/mods/pane-menu/` adapts the pane branch of Herdr’s `menu` mod from 0.1.21. The Power Tools layout selects it through the root’s `terminal_menu`. Herdr falls back to its bundled menu if the override is absent. The other Herdr menus use their normal mods.

- `main.js` draws the pointer popup. It uses the pane or terminal Herdr supplied in `props().target`, including for the stock actions. **Rename…** ends with "…", where the original has none, since Herdr asks for the name. **Equalize panes** appears below **Zoom** on tabs with at least two panes. Choosing it reads the clicked tab’s split tree and checks the active tab and ordered pane IDs before sending explicit `layout.resize` commands. It ends a zoom on the clicked pane after applying the weights.
- `mod.json` lets the popup grow to 300 px, where Herdr’s own menu stops at 260: with **Equalize panes** and Send back both present the rows need 267.
- `document.js` reads the owning machine’s layout with the read-only [Herdr Core protocol](https://github.com/herdrdev/herdr-core/blob/v0.1.23/schema/README.md#documents). It pipes a `doc.get` request through `hc connect` using the shared Windows-aware `sh.js`. Herdr publishes pane IDs and order to mods, and the Core document supplies the split containers. Herdr’s own commands apply and persist the weights.
- `equalize.js` assigns each sibling a weight proportional to the number of descendant panes. File Editor, Git Diff and terminal panes each count as one. Existing proportional weights can stay as they are. `equalize.test.mjs` covers fixed sizes, nested splits, remote IDs and a changed tab.

## Behavior to preserve

The mod keeps no state between openings. The action changes weights within the clicked tab and keeps its split structure, pane IDs, terminal sessions, and focus. A layout read that fails or disagrees with the window’s ordered pane list reports an error. When a composition terminal has no model pane, the menu keeps its terminal actions. Keep the keyboard menu navigation, shortcut hints, right-click routing and the kept sub-agent’s Send back action.

In an isolated Herdr 0.1.21 window, a staged menu action balanced an uneven terminal beside a terminal and a stacked editor. The saved weights were 1:2 across the columns and 1:1 across the stack. The same action revealed and balanced the tab from zoom. The screenshot sandbox opened the popup with the same props Herdr sends on a terminal right-click. Physical mouse and keyboard input were not exercised.

While `agent_sleep` in shared `powertools.features` is true, an agent of this computer gets **Sleep agent**, and a terminal with the label `powertools.sleep` **Resume agent** (`sleepItem()`). They run `agent-sleep`'s commands with the terminal's address. That mod makes the checks.
