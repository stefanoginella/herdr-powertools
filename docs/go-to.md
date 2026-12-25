# Go To

Press **Cmd+P** on Mac or **Alt+P** on Windows. The first agent waiting for you is already selected. Press **Enter** to go straight to its pane, even when several agents share a tab.

![Go To with a Codex approval prompt, a finished reply, working agents, other panes and Idle folded](images/go-to.webp)

## Choose where to go

- **Needs you** puts the longest wait first. When the agent says why, the row shows Approval, Question or Sign in.
- **Done** includes replies you haven't seen and agents you [marked unread](unread-agents.md). Newer replies come first. The time beside an agent is the age of its status. Marking it unread keeps that time.
- **Working** lists agents still running.
- **Tabs & terminals** includes shells and editor panes, even alongside agents.
- **Idle** starts collapsed each time. Click the heading or select it and press Enter to expand or collapse it.

Use ↑ and ↓ to move, Enter or a click to open, and Esc to dismiss. A helper without its own pane opens in a peek. Looking through the list leaves unread marks alone.

Type words in any order to search across spaces, machines, named tabs, pane names, agent titles and programs. For example, `atlas codex` finds Codex in Atlas. Matches include idle agents even when Idle is closed. A name you gave a pane comes first, then the agent's title, then a named tab. If none helps, the project takes the lead. Tab and pane numbers distinguish otherwise identical rows. You can search those labels too, such as `Pane 2`.

## Preview

The selected agent's preview shows its reported message when available. Otherwise Go To looks for a recent reply or approval prompt on that agent's current terminal screen. This works best with Claude Code and Codex. It can miss a message that scrolled away or mistake other output for a reply. The preview is a short excerpt. Opening the pane shows the full context. For a row with no preview, such as a shell, the box stays in its place and says **No preview**.

Go To keeps no message history and reads no transcript files. [Hide Names](hide-names.md) disables the preview and replaces names in results. Search accepts both the displayed names and the originals. Text you type in the search field stays visible.

## Jump without opening Go To

With [Agents Sidebar](unread-agents.md) installed, **Cmd+Alt+P** on Mac or **Alt+Shift+P** on Windows steps through Needs you and Done. From another pane it starts at the top. When opening a reply clears its unread mark, the next jump continues down the list. It wraps at the end and skips working and idle agents.

## Install the shortcuts

Go To needs no layout block. Merge the `global` binding and the whole `mod:go-to > Input` section from [the package keys](../packages/go-to/keys.json), or use [the Windows keys](../keys.windows.json). If the installer kept Herdr's Cmd+P shortcut, change its action from `mod.open:picker` to `mod.open:go-to`. Both pickers remain installed. To keep Herdr's shortcut, assign another key or open **Go To…** from the command palette.

The new picker is for switching. Herdr's New Tab and New Space commands remain available from the palette and their usual shortcuts. [Go to File](go-to-file.md) stays on Cmd+O.

---

[Back to the README](../README.md)
