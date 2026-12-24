# Agent Sleep

An idle agent keeps its memory: several hundred MB for a Claude Code process, before its MCP servers. Agent Sleep stops agents that have been idle for long and keeps their tabs. When you come back to the tab, the same conversation resumes.

It is **off** until you turn on **Agent Sleep** in Power Tools Settings → Features. **Sleep after** sets how long an agent must be idle: 4 hours, 12 (the default), 24, or 3 days.

It works with Claude Code, Codex and Antigravity, for terminals of this computer, on macOS and Linux. It needs [Node.js](https://nodejs.org); for Codex and Antigravity, also the `lsof` and `sqlite3` commands, which macOS has.

## What you see

![A sleeping agent: its tab has a moon, and its terminal says that Enter resumes it](images/agent-sleep.webp)

- The tab has a moon in the place of the program's icon. Its terminal shows the conversation's name.
- A sleeping agent is not running, so it isn't in the agents list.
- Stay on the tab for about a second and it resumes. Enter does the same at once.
- Right-click a terminal for **Sleep agent** and **Resume agent**, or use the command palette. An agent you put to sleep by hand stays asleep until you leave its tab and come back.

## What stays awake

By itself, it never stops an agent that is working, needs you, has a reply you haven't seen, is marked unread, is pinned, is on screen or has helpers. Sleep agent skips those checks for an agent that is idle or done.

An agent is also left running, by hand too, when anything is in doubt:

| Check | How |
|---|---|
| Unsent text in its input | The last input line on its screen must be seen empty, or hold exactly the program's own hint. Any other text, a suggestion too, keeps it running. |
| Something it started | Every direct child process counts, except the agent's own helpers (MCP and language servers), told by their program's name. An MCP server that Codex or Antigravity runs as a script, such as `node my-mcp/dist/index.js`, isn't recognized and keeps the agent running. A shell always counts. What an agent detached completely isn't seen, and stopping the agent doesn't stop it. |
| A scheduled task | A Claude Code conversation that ever scheduled one. |
| Its conversation | Claude Code: its session file for that process. Codex: the log it holds open, else the one conversation with its title and folder. Antigravity: the conversation it holds open. Exactly one must match. |
| Its options | The model, permissions and other known options are used again. An option it doesn't know, or a prompt on the command line, keeps it running. |
| Its environment variables | They must be the ones a new shell sets. The notification doesn't name the one that differs, since a piece of a key could be taken for a name. One given only to that command, by a shell function or typed in that shell, such as `ANTHROPIC_BASE_URL=... claude`, keeps it running: the resumed agent wouldn't have it. Those that differ from one terminal to the next, such as `PWD`, and `PATH` aren't compared. |
| Its shell | The agent must have been started from a shell in its terminal. |

## When a resume fails

The conversation is written in the terminal's label before the agent stops, and removed only once that same conversation has been running again for some seconds. A failed resume, Ctrl+C or a restart of the computer doesn't lose it. A notification says what went wrong. Use **Resume agent**, or leave the tab and come back, to try again. Nothing is typed while another program runs in that terminal. If you start another conversation there, it isn't put to sleep, and the sleeping one is kept until you end the other and use **Resume agent**. A command left half-typed in its shell is cleared.

Turning the feature off wakes nothing: press Enter in a sleeping tab to resume it.

[Back to the README](../README.md)
