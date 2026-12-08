# Agent Usage

See whether Claude Code and Codex will make it to their next reset. The sidebar shows their weekly limits at a glance. The larger view shows which projects spent the tokens and which are spending them now, including Gemini CLI and GitHub Copilot CLI sessions when their local records are present.

![Weekly limits and the projects using them](preview.png)

## What you see

Put a 62 px widget above Spaces. In the dialog, lead with a forecast for each agent with a weekly reading. Give each a left border in its risk color. Place the forecasts side by side from 900 px and stack them below that width. Give each limit a ruler with colored project segments, a pace marker and a hatched projection. Place the Claude and Codex weekly charts side by side from 900 px and switch between them below that width. Follow them with project, session, model and machine breakdowns and a year of daily cells.

## How it behaves

On either weekly chart, add a second dashed line when recent limit readings project that usage will reach 100% within eight hours and before the reset.

Hover either widget row to show its forecast in the shared bottom line. On pointer exit, restore the most urgent forecast or the joint “both will last” summary. Keep the working-agent count and refresh button at the right end of that line. In the collapsed sidebar, show both agents’ icons and percentages with their forecasts on hover. Click the widget's readings or press Cmd+Shift+U to open the dialog. Click the widget's refresh icon to check both agents immediately. Keys 1 through 4 select the last day, week, month or all history. Click a project to filter, press R to refresh and H to disguise names. Escape clears the filter before closing. Refresh the open dialog every five minutes while Herdr is active, or every two minutes while an agent works. Apply each completed collection to the widget immediately.

## Built from

Install `mods/agent-usage/` and merge the package keys. Put `{"mod":"agent-usage","props":{"role":"side"}}` in the sidebar block. The dialog also opens from the palette. Run the Node 18+ collector through Herdr on each machine. Read Claude transcripts and costs, Codex sessions, Gemini CLI chat records, GitHub Copilot CLI usage records, and the optional Claude statusline usage cache. Count dev containers under their projects via Docker unless shared `agent-usage.collectDevcontainers` is false. When disabled, skip Docker entirely and leave saved container history out of the figures without deleting it. Count the models that are not Anthropic's or OpenAI's apart, as **Other models**: tokens out of every weekly limit, with dollars only at a price the person gave. Mark a Claude Code model other when it ran only in sessions whose cost record has `hasUnknownModelCost` and its name lacks `claude`. Mark a Codex model other when it ran only with a `model_provider` other than OpenAI's and has no price. Apply the person's choices from shared `agent-usage.modelRules` over that, and price an other model's tokens from shared `agent-usage.modelPrices` (USD per million input, output and cached input tokens), as an estimate. Keep daily totals, weekly readings and the models seen in `~/.local/state/herdr-usage/` on each machine.

## Watch out

The small widget reads limit figures directly. Keep the full collector out of its refresh loop. Keep readings monotonic within one reset window. Claude's limit needs a compatible statusline cache. Its token history works independently. Mark estimated Codex costs with ≈ and leave unknown prices unpriced. Keep the word "pace" for the even line and say the projection as "heading for N%": the projection counts at least one usable day as elapsed, so on a week's first day it can sit far under 100% while usage is past the even line, and the forecast's second line says so.

## Done when

Opening the widget shows the same run-out time as the sidebar. Selecting a project changes the totals and breakdowns. A machine without Node can be unavailable while readings from the other machines stay visible. A Docker failure leaves host stats intact and shows a warning per machine. When Power Tools Settings is installed, one link below the warnings opens its Agent Usage section. A Claude Code session against an Ollama model under its own name (no `claude` in it) counts its tokens under Other models, with no dollars, and leaves the Claude week alone. Gemini CLI and GitHub Copilot CLI rows are also treated as Other models because they do not provide Claude or Codex subscription readings. Cursor transcripts currently lack reliable local token usage, and Grok has no standard local session store, so neither is collected yet. Giving that model a price shows its dollars with ≈ and adds them to the range's total.
