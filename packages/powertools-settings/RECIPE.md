# Power Tools Settings

Turn features on and off and configure project menu apps, Quick Actions and tab labels in one dialog. When Agent Usage is installed, manage its subscriptions, collection and model prices here too.

![Power Tools Settings](preview.png)

## What you see

Open an 880 px dialog, up to 620 px tall or 85% of a shorter window. Keep the title on one line. Use a 212 px section list on the left, narrowing to 174 px below 700 px. Scroll the right page independently, with its title and the close button in place above it, and show its scrollbar whenever there is more than fits. Group settings in rounded cards with short headings, muted descriptions and controls that wrap when narrow.

- **External apps** lists enabled launchers in menu order, switches and reorder arrows. Its File Explorer field lists extensions to open with the system default app on double-click.
- **Features** controls Agent Usage, Machine Stats, Docker and DDEV in Spaces, Agent tasks and Spotify Mini in shared `powertools.features`. Offer 10, 30 and 60 seconds for Stats refresh while Machine Stats is enabled. Show unavailable packages and platform requirements in place of their switches. Group the switches by the part of the window they change: the sidebar, the right panel, tabs and pane headers, and the status bar. **Toolbar labels** is under tabs and pane headers.
- **Bare repositories** adds, edits and forgets local project folders with separate Git directories and worktrees. Warn that Git can change files outside the project folder. Keep filesystem roots and network paths intact when removing extra separators. Validate all three paths before saving in shared `git-panel.repositories`. Keep edits made during validation and ask the user to save again. Keep the files untouched.

- **Quick Actions** shows the script directory and the background timeout in minutes, between a − and a + button.
- **Agent Usage** keeps Subscriptions, Collection, Models and Forecast visible above the scrolling page. Show the section only when the mod is installed.

## How it behaves

Open **Power Tools Settings…** from the palette. Tab and Shift-Tab move focus. Outline focused controls. Enter or Space activates a button or switch. Escape closes an open launcher form or the restore question first, as Cancel does. It goes back from an Agent Usage guide or link confirmation, or cancels the question before the forecast hours are restored, before closing Settings. The close button dismisses the dialog directly.

Enable, disable and reorder apps, edit a custom launcher or restore presets after confirmation. Pick the script folder with the system picker. Change the timeout by 5 minutes a press, and by 1 below 5. Save each press and use it for future jobs.

The **Settings…** button in either Agent Usage view opens its section directly. For Vibe sign-in, close Settings and the view that opened it so the local sign-in space is visible. Show the same setup instructions, quota sources, account confirmations and online status as standalone Agent Usage. Keep **Show**, **Check online** and agent collection independent. Offer one weekly schedule across agents, with multiple active periods and days off. Preserve price drafts when switching models, tabs or sections until the dialog closes.

## Built from

Install `mods/powertools-settings/` as a palette dialog. Read `props()` at initialization. Use the host’s theme, native fields, `pickFolder` and expected-text writes to `external-apps.json`. Share `file-explorer.externalExtensions`, `quick-actions.scriptDir`, `quick-actions.timeoutMin` and `tabs-names.toolbarLabels` with their consumers.

Check for the `agent-usage` manifest and each installed helper. Show the Simple mode switch in Collection when `compact.js` is installed. It keeps local quota checks and pauses dashboard scans. Render the shared panel in `section: "usage"` with the parent focus handle. Accept `tab`, `setup`, `agent` and `model` to open a specific guide, the devcontainer switch or a model price. Use a fresh scroll area for each guide and link confirmation.

## Watch out

Herdr imports only from the current mod. Ship identical copies of the shared Agent Usage controls and preference readers in both packages. Settings reads shared results and launches no collector. Check the installed Agent Usage registry before offering Claude or Mistral online checks. For an older package, show an update hint and keep Claude’s offline controls available. Claude, Codex, Copilot, Mistral Vibe and Antigravity online checks each default to off. Make their scope on connected machines clear. Hide private folders on screen in Hide Names mode while copying the full paths.

Preserve other platforms’ launcher definitions. Leave a changed file untouched if an expected-text write fails. A missing helper should offer an update instead of a broken command.

## Done when

- Opening preferences preserves the current configuration. Disabling and re-enabling a custom app keeps its arguments. A stale write preserves the disk version.
- Quick Actions opens its own section. The Agent Usage dashboard opens the requested tab and returns to the same project filter on close.
- A link confirmation opens in view. Escape returns without linking. A model price draft survives a trip to another section.
- Without Agent Usage the other sections work, and an old link to its section opens External apps.
