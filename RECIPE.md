# Herdr Power Tools

Keep your agents, their code and the change you are reviewing in one Herdr window. The sidebar shows which projects need attention and whether Claude Code and Codex will have enough weekly quota. Open a file beside its terminal, search the project, and follow a branch from a commit to a word-level diff.

![Weekly usage, project folders and a Git commit graph in the demo workspace](preview.png)

## What you see

Start from Herdr's 0.1.19 look: tab, pane header and program are one rounded sheet whose color follows the program. The 268 px left sidebar has the fold button on top, a 62 px usage widget, spaces grouped into folders, the Agents list with its count, and the machine menu at the bottom. The 46 px tab bar's active tab joins the sheet. Terminal and mod panes have a 32 px header with the folder and branch, and a softer background when inactive. A resizable 368 px panel on the right of the sheet switches among Files, Git and Search, drawn bare. A 28 px status bar runs under the sheet. Settings › Look offers Herdr's own options for the layout (pane gaps, the sidebar button, space marks and helpers) and a Spotify Mini switch, on by default.

## How it behaves

- File spaces into a folder, fold it, or start and stop its project's containers. Mark an idle agent unread to revisit it later. Blocked, done, working and idle agents retain their distinct indicators and keyboard order.
- Click the usage widget for weekly projections and project costs. Agent Usage and the optional commit-message writer support Claude Code and Codex. File editing, project navigation, Git and the sidebar work with ordinary terminals and Herdr's other agents.
- Press Cmd+Shift+E or click Editor just left of Files to open or close the editor pane. Reopening restores the tab’s last active file and drafts. Cmd-click a source path or use Cmd+O to open a file. Cmd+Shift+F searches across the project. The editor keeps unsaved drafts and asks before saving over a change. Search keeps one undo step per project within its memory budget.
- Toggle the Git Panel with Ctrl+Cmd+G or the Git button beside Files and Search. Select a commit, stash or working-tree file to read its diff. Review an entire branch from its common ancestor, mark a revision reviewed and copy line notes. The next review can start at that revision. Go to a checked-out branch’s open space or inspect a failed CI step from the panel. Stage and commit in the panel. Cmd+Shift+H disguises names around the content for screen sharing.

## Built from

Install the mod packages under `packages/`, then install `layouts/herdr-powertools.json` and merge the root `keys.json`. Follow the full install in the [README](README.md). Start from Herdr's `main` layout of 0.1.19, keeping its block IDs, options and active-tab content. Replace the sidebar top and foot, Spaces, Agents, Tabs, pane header, Files and Changes mod references as shown in the layout, and add the status row in place of the empty bottom margin. Add the usage block, the search child and its always-present zero-height key receiver. Register `editor-links` at the layout root. Install `powertools-settings` for the preferences dialog in the command palette. The status row includes Spotify Mini, Back and Forward and the Quick Actions launcher. Declare a `spotify_mini` switch, default `true`, whose `set` gives `off` the patch `{ "spotify-status": { "hidden": true } }`. The individual Power Tools recipes under `packages/` describe each part, its dependencies and its acceptance checks.

## Watch out

Run Git and ripgrep on the machine holding the project. Agent Usage needs Node 18+ on each machine it reads. Claude's quota needs the statusline cache described in the usage guide. GitHub marks use an authenticated `gh`. The optional message writer sends the change to the chosen provider when requested. Finder, Trash and the system clipboard integrations are Mac-specific. Spotify Mini works on macOS only. Herdr requires the mod of every block that is neither hidden in the file nor hideable by a layout option, itself or a node above it: without the `spotify_mini` switch, a home that lacks the `spotify-mini` package gets the mod's name in red in the status row, and Herdr's own layout at the next start. Keep real identifiers for actions while drawing disguised names. Screenshots use a separate demo workspace.

## Done when

Open Settings → Look and check that the Power Tools layout card shows the workspace with its usage sidebar, agent pane, code diff and Git panel.

Switch to `herdr-powertools` and open Files, Git and Search from the same tab. Follow a search match to the editor, save it and review the working-tree diff beside the terminal. Mark an agent unread and revisit it. Switch name hiding on and off and confirm the same spaces and files still open. Move the `spotify-mini` folder out of `mods/` and restart: Power Tools still shows, with nothing where Spotify Mini was and its switch off in Settings → Look. Put the folder back. Switch back to the previous layout.
