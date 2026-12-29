# Agent Sleep

Keep every agent tab open without keeping every agent in memory. An agent idle for hours is stopped, its tab stays where it is, and coming back to the tab resumes the same conversation.

![Agent Sleep](preview.png)

## What you see

A sleeping agent's tab has a moon in the place of the program's icon. Its terminal says what is asleep and that Enter resumes it. The agent leaves the agents list until it is back. With the Power Tools pane menu, a right-click on the terminal offers **Sleep agent** or **Resume agent**. The command palette has both for the focused terminal.

## How it behaves

Off until **Agent Sleep** is turned on in Power Tools Settings → Features, where **Sleep after** sets the delay: 4, 12 or 24 hours, or 3 days.

Put to sleep only an idle agent that is not pinned, unread, on screen or running helpers. Leave it running when its input may hold text, something it started still runs, it has a scheduled task, its conversation can't be identified, or it was started with options or environment variables that can't be carried over. Sleeping by hand skips the delay and the first list, never the second.

Resume after about a second on the tab, so going through tabs resumes nothing. Try once per visit. When a resume fails, keep the conversation and say why: come back to the tab, or use Resume agent, to try again.

Store the conversation in the terminal's label before the program stops. It outlasts Herdr and a restart of the computer.

## Built from

Install `mods/agent-sleep/` and give it a 0 px block with `{ "mod": "agent-sleep" }`, hidden in the layout file and outside any column that can be hidden, such as the sidebar. Set shared `powertools.features.agent_sleep` to `true` to turn it on and `agent_sleep_hours` (a string) to the delay. The Power Tools status row shows the block while it is on. `sleep.mjs` needs Node.js, and for Codex and Antigravity the `lsof` and `sqlite3` commands.

## Watch out

It stops programs. It handles Claude Code, Codex and Antigravity on this computer, on macOS and Linux, when a shell is behind the agent in its terminal. Never clear the label before the resumed agent has been seen to stay. Each agent's input line, process tree and session files belong to that program and can change with its versions: anything not recognized has to mean "leave it running".

## Done when

Sleep an idle agent by hand, and its program is gone while its tab shows a moon. Leave the tab and come back: the conversation is there. Type half a sentence in another agent and Sleep agent leaves it running. Press Ctrl+C in a sleeping terminal, then Resume agent: the conversation comes back.
