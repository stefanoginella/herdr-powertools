# Go To

Find an agent waiting for input, preview its question and go straight to the right pane. Search all open projects, agents, tabs and terminals from one field.

![An agent waiting for approval in Go To](preview.png)

## What you see

Open a 668 px wide popup near the top of the window. Put a search field, with Esc at its right end, above a scrolling list. Use 27 px section headings with counts, 45 px rows with the program icon, title, project and program, and a time on the right. Show a short preview below the list for the selected agent, in a box that keeps its place and says “No preview” for any other row, and a footer with arrow, Enter and Esc hints.

## How it behaves

Cmd+P opens the popup on the longest waiting agent. Show Needs you first, then Done, Working, Tabs & terminals and collapsed Idle. Use the theme's blocked and done colors and a native spinner for Working. Show why an agent is waiting when known. Select Idle and press Enter to toggle it. Search words in any order across groups, including Idle. Arrows wrap, Enter or a click opens a row and Esc closes. Put the project first when there is no useful title.

## Built from

Install `mods/go-to/` and merge the keys, including `mod:go-to > Input`. No layout block is needed. Use live `agents()`, `terminals()`, `spaces()` and `panes()`. Read shared `agents.unread` and `names.hidden`. Use `agent.focus`, `terminal.peek`, `pane.focus` and `tab.select`. Use the program's icon, Herdr's search icon and spinner. Preview the selected agent's report, else run `hc read <address> --lines 0` and extract a recognizable reply or prompt.

## Watch out

Keep the selection by identity. Debounce screen reads and discard stale results. A screen can lack a recognizable reply. Leave the preview unavailable in that case. Hide Names substitutes aliases and disables the preview entirely. Never persist screen text. Leave unread marks and agent navigation order to the sidebar.

## Done when

Check two agents in one tab, an unnamed shell, an unread idle agent and a search across machines. The correct pane opens in each case. The first row shows a pending approval when one exists. Moving quickly cannot put the wrong preview under the selection.
