# Agent Usage

How much of the AI agents' limits is used, whether each will last the week, and where the usage went: for Claude Code and Codex, on this Mac and every connected machine. Cmd+Shift+U opens it (or "Usage" in the command palette), and a widget above Spaces shows the same readings at a glance.

![The Usage dialog: a forecast and ruler for each agent, two weekly charts, then projects, models, sessions and a year calendar](images/usage-whole.webp)

*The Usage dialog. Every project, session and figure in the picture is made up.*

Tokens are the unit everywhere: input, output, cache write and cache read together. Dollars are a side figure: Claude Code's own cost for Claude, and an estimate, marked with "≈", from OpenAI's API prices for Codex and from your own prices for [other models](#where-the-figures-come-from).

## Will it last

- **Weekly forecasts.** Each agent with a weekly reading gets a note with a colored left border showing how close the limit is to running out. It gives the expected usage at reset, when the limit will run dry, or when a dry limit resets. The second line gives the daily budget or a recent surge in usage. In the week's first usable day, what was used so far counts as a whole day's use, and the second line says so: early in the week the forecast can be far from 100% while the ruler is already past its even-pace line. The two forecasts sit side by side from 900 px and stack on narrower panels. Each weekly run-out time is rounded to the same half hour on the ruler, chart and sidebar.
- **A ruler for each limit:** the weekly limits (Claude, then Codex), then shorter windows such as five hours when there is a reading. Its length is the limit: the colored segments are what each project used, the hatch is what this pace will still burn, the line is where an even pace would be now, and the ticks are the midnights (the hours, in a short window).
- **The weekly charts:** one for each agent with a reading, side by side from 900 px of width and taking turns below it. Each chart shows the recorded usage, an even pace and the projection at the week's average pace. When recent readings show a rise of at least two percentage points over at least 20 minutes, a second dashed line shows when that pace would hit 100%. It appears when the limit would run out within eight hours of the latest reading and before the weekly reset. The weekly average counts usable time from 08:00 to midnight. Nights are shaded.
- **Burning now:** under each chart, the projects that used that agent in the last hour, with their tokens and their share of the limit an hour, sessions outside Herdr included. Its heading says what 1% of that week costs.

## Where it went

- **Range:** 24 hours, 7 days, 30 days or everything on record (`1` to `4`), with the range's tokens, their split, the dollars, and the change against the period before.
- **Projects:** tokens, cost and share, with a sparkline. Click a row to filter the page to that project; click the name of a project that is open to go to its space. A project keeps one color on the whole page. Two projects of one name each get what tells them apart beside the name: the folders above them as far as they differ on one machine, and the machine when they are on different machines and their parent folders don't tell them apart.
- **Bars and biggest sessions:** the range by day (or hour, or week), stacked by project, and the sessions at or over the range's average.
- **Models and machines:** tokens and cost by model, in a group for each agent that folds, and by machine. A machine's dev containers and plugin evals are listed under it. Models that aren't Claude's or Codex's are a third group, **Other models** (see below).

## The year

A calendar of the last twelve months, the busiest day, the active days and the longest streak, and the highest recorded usage in each earlier week. The bars are green, amber from 85%, and red at 100%. If Codex briefly reports a later reset date and then returns to the original window, that temporary window is left out.

## The sidebar widget

Above Spaces, each agent gets a row for its most urgent limit. The shared note below the bars shows the most urgent forecast, or “both will last” when both have room and neither shows a recent surge. Hover a row to preview that agent’s note. Moving the pointer away restores the summary. In the collapsed sidebar, hover either logo and percentage for its reading. Click the readings to open the dialog. The widget updates whenever the dialog finishes collecting. It also checks Claude's limits every minute and Codex's every five while Herdr is active. Click the refresh icon next to the working-agent count at the right end of the bottom row to check both immediately.

## Keys

`1` to `4` choose the range, `r` reads again, `h` [hides names](hide-names.md), and Escape clears the project filter, then closes. `cmd-shift-u` is in `keys.json` under `global` (`mod.open:agent-usage`). More commands can be bound: `agent-usage.refresh`, `agent-usage.day`, `agent-usage.week`, `agent-usage.month`, `agent-usage.all`, `agent-usage.names`, `agent-usage.claude` and `agent-usage.codex`.

## Where the figures come from

It only reads, and it asks the network nothing.

- **Usage:** Claude Code's transcripts and cost records (`~/.claude/projects`) and Codex's sessions (`~/.codex/sessions`), read by one Node script, `packages/agent-usage/mods/agent-usage/collect.mjs`. It needs `node` 18 or later, and uses ripgrep when there is one.
- **Limits:** Codex's come from its own session files, leaving out a sub-agent's copy of its parent's history (old readings, stamped anew) and a model's own limit such as Spark's; a reading 3 points or more lower is believed, as a reset, once another 10 minutes later is as low. Claude's come from the file my statusline writes, `~/.claude/statusline/.usage-cache.json`: without one there is no Claude limit, and the usage still shows ([a few lines of your own are enough](#limits-from-a-statusline-of-your-own)). Every Claude Code session writes that file with the reading of its own last reply, so a session left idle puts an older, lower one back. A reset of the limit inside the week shows as soon as the statusline sees it, when the file keeps each session's last reading (`week.seen`); without that, a lower reading is believed once the file has said it twice, at least ten minutes apart, with nothing higher in between.
- **Plugin evals:** `claude plugin eval` runs each session with a config folder of its own, so those sessions are not in `~/.claude/projects`. Their cost is read from the result files the harness keeps in the plugin's project (`evals/results`, or the eval folder its manifest names), in every project a session started in, and counted under that project. A run's tokens are known only while its trace is kept (`--keep-temp`), and once read they stay; without one it counts its dollars alone. **Machines** lists them under the machine as **Plugin evals**, with their dollars. Results written elsewhere with `--output-dir` are not found.
- **Other machines:** the same script runs there through Herdr, with nothing installed. From Herdr on Windows the script is too long to pass as it is, so a copy is kept in that machine's `~/.cache/herdr-agent-usage` (it needs `sh` there). A machine that fails, or has no `node`, is shown as unreachable.
- **Other models:** Claude Code and Codex can run models that aren't Anthropic's or OpenAI's: Ollama or LM Studio on your own machine, or DeepSeek, GLM and others, through `ANTHROPIC_BASE_URL` or Codex's model providers. Claude Code has no price for such a model, so it records its default model's price. Agent Usage leaves that price out. Those models are a group of their own in **Models**, **Other models**: each with its tokens and the agent that ran it. Their tokens count in the totals, projects, bars and calendar, and never in a weekly limit, its chart, its ruler or **Burning now**. A session that mostly used them shows the group's icon in **Biggest sessions**. They have no dollars until you give a model its price in [Power Tools Settings](powertools-settings.md) → **Agent Usage**, with **Price…** on the model or on a pattern: its dollars are then an estimate, marked ≈ by the same rule as Codex's, and count in every total. Agent Usage finds most of these models by itself:
  - **Claude Code:** a model is other when it ran only in sessions where Claude Code had no price for a model, and never in one where it had every price. A model whose name contains `claude` stays Claude's: an older Claude Code has no price for a Claude model released after it.
  - **Codex:** a model is other when it ran only with a model provider other than OpenAI's and has no price in Agent Usage's table.

  Each machine remembers what it found in `~/.local/state/herdr-usage/models.json`, so a model stays other after Claude Code deletes its transcripts. Two cases can't be told apart from the transcripts. Another vendor's model served under a Claude name is counted as Claude, with a Claude price: some endpoints accept Claude's model names and answer with their own models. A Claude or OpenAI model that a gateway serves under another name is counted as other. A model is also counted as its agent's when it ran in a session where the agent had a price for every model, as with prices your organization sets for Claude Code. When Agent Usage misses a model, choose **Other** for it in Power Tools Settings → **Agent Usage**, or add a pattern such as `qwen*`; choose **Claude** or **Codex** for one it took for other by mistake. The open dialog collects again when a choice or a price changes.

  A choice moves a model's usage in Agent Usage's figures, not in the limit itself: the weekly percentage is the one Claude or Codex reports. A model your subscription serves that you choose **Other** for still uses the limit, and leaves only the breakdown under it.
- **Dev containers:** collected by default through Docker and counted under their projects. If Docker cannot answer, **Machines** shows the error for that machine. If you only run agents on the host, turn off **Collect devcontainer usage** in [Power Tools Settings](powertools-settings.md) → **Agent Usage**. The warning’s **Open settings** link jumps there when the settings mod is installed. On the next refresh, Docker is skipped on this computer and connected machines, and only host usage is shown. Previously collected container history is kept for when you turn collection back on.
- **History:** Claude Code keeps its transcripts for 30 days, so the day totals are kept in `~/.local/state/herdr-usage/` on each machine, with each weekly window's readings.
- **Codex prices:** the table `CODEX_PRICES` in `collect.mjs`, with the day it was fetched. A model not in it shows "no price".

The dialog reads again every 5 minutes while it is open and Herdr is the active app, every 2 while an agent works.

### Limits from a statusline of your own

Claude Code gives its limits to any statusline command, as `rate_limits` in the JSON it sends: a percentage and a reset time for the five-hour and the seven-day window. They are there only for subscribers, and only after a session's first reply. This script writes them where Agent Usage reads them and prints the week's reading as the statusline. Save it as `~/.claude/statusline/limits.mjs`:

```js
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const { five_hour: five, seven_day: week } = JSON.parse(readFileSync(0, "utf8")).rate_limits ?? {};
if (five || week) {
  const dir = join(homedir(), ".claude", "statusline");
  const file = join(dir, ".usage-cache.json");
  const reading = {};
  // Claude Code gives a percentage from 0 to 100 and the reset in seconds; the file wants milliseconds.
  if (week) Object.assign(reading, { sevenDay: Math.round(week.used_percentage), sevenDayResets: week.resets_at * 1000 });
  if (five) Object.assign(reading, { fiveHour: Math.round(five.used_percentage), fiveHourResets: five.resets_at * 1000 });
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${file}.${process.pid}`, JSON.stringify(reading));
    renameSync(`${file}.${process.pid}`, file);
  } catch {}
}
console.log(week ? `week ${Math.round(week.used_percentage)}%` : "");
```

Then name it in `~/.claude/settings.json`:

```json
{
  "statusLine": { "type": "command", "command": "node ~/.claude/statusline/limits.mjs" }
}
```

If you already have a statusline, add the same write to it. The file holds `sevenDay` and `fiveHour` as percentages, and `sevenDayResets` and `fiveHourResets` as milliseconds or as a date.

---

[Back to the README](../README.md)
