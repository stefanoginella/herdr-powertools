# `agent-sleep`

Notes for agents on the mod in `packages/agent-sleep/mods/agent-sleep/`. The index and what holds for every mod are in `AGENTS.md`. Not a clone. Proposed in issue #128.

It stops agents that have been idle for long, keeps their tabs, and resumes the same conversation when the tab is shown again.

## What is where

- `main.js`: headless, in a hidden 0 px block (`agent-sleep`), in the `work` column. Every 5 minutes it offers sleep.mjs the agents that may sleep as far as Herdr shows (`sweep()`). Every half second it looks for a sleeping terminal on the tab shown (`tick()`). Its commands are `sleep` and `resume`, for the focused terminal or, as `sleep:t8`, for the one named.
- `sleep.mjs`: run with `node`, for one or more addresses: `sleep [--dry] [--hours H] [--max N]` or `resume`. It makes every check that needs the process, the screen or the agent's files, then acts. Prints `{ done, kept: { address: why } }`.
- `programs.mjs`: what is known of each agent, and the rules on text alone, so `programs.test.mjs` runs them as they are.
- `rest.sh`: what a sleeping terminal runs, in its own shell. After Enter it becomes the agent (`exec`), so Herdr sees the agent in the foreground.
- State: the terminal label `powertools.sleep`, JSON `{ app, id, cwd, argv, since, name }`. `tabs-names` draws its moon from it, and `pane-menu` chooses between Sleep and Resume by it. `pane-menu` runs the command `agent-sleep.sleep:<address>` or `agent-sleep.resume:<address>`. The switch and the delay are `agent_sleep` and `agent_sleep_hours` in shared `powertools.features`.

## Behavior to preserve

- **Off unless `agent_sleep` is true**, unlike the other features: it stops programs. `wanted()` in `feature-blocks.js` and `features()` in the settings have the same exception.
- **In doubt, leave the agent running.** A check that throws is a doubt (`main()` in `sleep.mjs`). Don't widen a rule to make more agents sleep without a case that shows it is safe.
- **The block stays out of the sidebar.** A copy starts the first time it shows and gets commands only while it does, and the sidebar can be hidden.
- **A variable of its own keeps an agent running,** and is never saved: it can hold a key, and anyone can read a label. `ownVariable()` compares what `ps` shows of the agent with what it shows in a new shell like the terminal's, with the person's profile, started once a run. That shell is started by the core (`hc exec`), as terminals are: one started by the helper has Herdr's own variables (`COMMAND_MODE`, `XPC_FLAGS`), which no agent has, and no agent would ever sleep. `ps` doesn't show where a value ends, so what looks like a name can be a piece of a key: `sleep()` shows only names that can't be. `OWN` lists what differs from one terminal to the next. Add a name there only if it can't choose a service or an account.
- **The label is written before the stop and cleared last.** Clear it only after the agent was seen again and is still there 5 seconds later (`SETTLED_MS`): an agent given a conversation it can't find starts, then ends. After Enter by hand, `tick()` has the helper do the same.
- **Never type into another program.** `resume()` types only into a bare shell, and presses Enter only while `rest.sh` is in the foreground. `rest()` first writes `RESET` to the terminal, since a stopped Codex leaves keyboard modes on that turn keys into text, then presses Ctrl+C: without it, a command left half-typed in that shell runs with the resume line as its arguments.
- **An input is empty only when all of it is.** Text can sit under an empty first line, so `inputEmpty()` reads down to the input's border. A program that draws none (Codex) must show its hint: a blank first line proves nothing.
- **One resume by itself per visit of the tab** (`stay`). An agent put to sleep on the tab shown is in `stay` too, or it would wake at once.
- **A helper is told by its program's name,** or the package or command given to `npx` and the like, never by a folder: a dev server can be in one called `mcp`. So an MCP server run as a script (`node /x/my-mcp/dist/index.js`) keeps its agent running, except under Claude Code, whose shell for them is known. A shell child is never one. The one exception is the `sh -c exec 3<&0;` that Claude Code starts MCP servers with.
- `hc` signs what it sends with the terminal it is run from, which a shell can't read: `HC_ENV` drops those variables.
- The last checks (children, input, `status_ms`) come right before the stop. Between them and the stop a key can still arrive.

## Trying it

`node --test packages/agent-sleep/mods/agent-sleep/*.test.mjs`. `sleep.test.mjs` runs the helper against a stand-in `hc`, with a process of its own as the agent (macOS and Linux). To see what would sleep without stopping anything: `node sleep.mjs sleep --dry t1 t2`.

Tried from a shell on macOS (Herdr 0.1.21), with throwaway agents. Claude Code, Codex and Antigravity: sleep, then resume, the same conversation each time. Claude Code also with its model kept, text in the input (also under an empty first line), a conversation that doesn't exist (the label stays) and another program in the foreground. Claude Code and Antigravity also after Ctrl+C in the sleeping terminal, with a half-typed command in the shell. In the screenshot sandbox: the moon, a labelled bare shell (as after a restart) resumed by a command naming its terminal, the menu on an agent, a sleeping one and a plain shell, and the notification of a resume that fails. An earlier version's tests passed on Linux (a Debian container). Not tried: real agents on Linux, a click on the menu or the switch, a real restart, the timed sweep on real agents (`main.test.mjs` covers what it picks), and the block's place with the sidebar hidden from the start. The variables were compared on real agents on macOS with `--dry` and the variables Herdr has, without stopping any.

The picture was shot on a Retina display and halved, so it is in the pixels `pictures.json` expects.
