# `go-to`

A standalone popup in `packages/go-to/mods/go-to/`. Cmd+P (Windows Alt+P) runs `mod.open:go-to`. Herdr's shipped `picker` is unchanged.

## What is where

- `main.js` owns the input, selection, Idle fold, scroll handle and preview for one opening. The optional `query` prop seeds the field for a test. No writes to shared state or storage.
- `rows.js` builds destinations from live spaces, tabs, agents, terminals and panes. It searches words in any order, gives automatic tab numbers no title, and only adds positions when labels collide. A pane already represented by an agent gets no second row. A mod pane shows its feature's name as the README writes it (`features`, the mods here that open as a pane), and any other mod its folder's name. Search matches both.
- `attention.js` is shared with Agents Sidebar for its direct jump. `byAttention` reads shared `agents.unread`, includes live helpers with an agent ancestor and sorts the results. Only idle marks count. Blocked agents wait longest first, then done and marked agents together with the most recent status change first. Missing times sort last. A helper without a pane opens with `terminal.peek`. Its error means blocked and its completion belongs to the parent. Kept helpers have their own agent row.
- `preview.js` uses the selected agent's Core report or looks for a prompt or reply in `hc read <address> --lines 0`. It recognizes common Claude Code and Codex screen formats. The text is an estimate from the screen, capped at 160 characters. No transcript or disk cache.
- `fieldkeys.js` and `alias.js` are the shared helpers checked by `docs/check-shared.py`.
- `controls.js`: the shared controls of `design.md`. The field, "Esc", the fold mark of a heading and the text in the place of the list are drawn with it.

## Behavior to preserve

- Keep the sidebar's navigation order untouched. Never call `setAgentOrder` or change a mark in the popup. Use `agent.focus` with the full address, including any machine prefix. Other panes use `pane.focus`, a tab without a pane uses `tab.select`.
- Open with Idle collapsed. A query reveals matching idle agents without changing the fold. Skip section labels with the arrow keys except the Idle toggle. Preserve the selected identity when live statuses reorder results. Enter comes from the field's submit event. Handle raw keys only when the popup itself has focus.
- Hide Names uses the same aliases as the sidebar. The name that a mod of this repository gives its own pane stays (`paneNames`, the rule is in [the notes on Hide names](hide-names.md)). Match the displayed title and final details as well as the original search fields. Assign tab and pane positions before filtering so searching for a visible position keeps the same labels. Suppress preview reads and clear preview text while hidden or inactive. Never put previews in tooltips, search terms or persistent storage. The typed query remains visible. Wait 100 ms before a screen read and discard stale replies, including a previous read of the same address. No screen polling.
- The box of the preview is drawn for every row, and also when nothing matches, so the popup keeps its height from row to row. It says "No preview" for a row that is no agent and while the window is not the active one. "No message available" is about an agent whose screen has no message that can be recognized. While names are hidden there is no box.
- Keep the popup content sized, with a bounded scroll area. Its field uses the `mod:go-to > Input` section for arrows.

## Trying it

Run `node --test packages/go-to/mods/go-to/*.test.mjs` and `python3 docs/check-shared.py`. In a screenshot sandbox run `./shoot.sh switcher`, then `./make.sh go-to`. With the popup open, `herdr-app do go-to.down` moves the selection.

Tried on macOS with Herdr 0.1.21 and Core 0.1.23 in the screenshot sandbox. Checked the Codex approval, a Claude reply, search by prop, a manual unread mark, opening its agent through a temporary call to `pick`, arrows by command, expanding Idle, hidden names and the direct jump. Physical keys, typing, pointer clicks, remote agents and Windows were not tried by hand.
