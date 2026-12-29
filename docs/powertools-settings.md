# Power Tools Settings

Open **Power Tools Settings…** from the command palette. Choose a section on the left. Tab and Shift-Tab move between controls. Space or Enter activates a focused button or switch. The title of the page and the X stay in place while the page scrolls. The X closes Settings. Escape closes an open launcher form or the **Restore defaults…** question first, without saving. It goes back from an Agent Usage setup, forecast editor or link confirmation page first, and cancels the question before the forecast hours are restored, then closes Settings.

![Power Tools Settings showing the External apps section](images/powertools-settings.webp)

**External apps** controls the local **Open in** menus in File Explorer, Project Search, and Spaces Sidebar. Enable a launcher with its switch. The up and down arrows change the order of enabled apps. Use the pencil to edit a custom launcher. The changes appear the next time you open a menu.

Under **File Explorer**, enter the extensions to open in their system default app on double-click, then choose **Apply** or press Enter. For example, `.pdf, .png` opens local PDFs and PNG images externally. Matching ignores case and accepts compound extensions such as `.tar.gz`. The list starts empty. [File Explorer](file-actions.md)

**Add launcher…** accepts a menu name, a unique ID, and the file or folder targets. For a command, enter each argument on its own line. You can also configure file extensions, search-match arguments, or a macOS bundle identifier. Editing a launcher here keeps its definitions for other operating systems. **Restore defaults…** asks before replacing the list with the built-in presets. [External app file format](external-apps.md)

**Features** controls the background work of [Agent Usage](usage.md), [Machine Stats](machine-stats.md), [Database Explorer](database-explorer.md), [Docker and DDEV in Spaces](spaces-sidebar.md), [Agent tasks](unread-agents.md#agent-tasks), the [Issues](issues.md) panel and the [music player](spotify-mini.md). Each starts on when installed and supported. Switch it off to stop new work and hide its controls. An existing command can finish. Turning a feature back on restores your preferences. While Machine Stats is on, choose a **Stats refresh** interval of 10, 30 or 60 seconds. While the music player is on, choose the **Music app** it controls: Spotify or Apple Music. **Git state in Spaces** stops the Spaces sidebar's `git` runs and repo watches, and with them the branch and ahead and behind marks.

Under **Tabs and pane headers**, turn on **Toolbar labels** to show the names of the Editor, Files, Search, Git, Issues and Databases buttons on the Power Tools tab bar. Off, the default, they are icons, each named when you point at it. The tab bar changes at once. A window too narrow for the names shows the icons either way, and one too narrow for the icons hides the buttons.

![Power Tools Settings showing the feature switches and Stats refresh](images/settings-features.webp)

These choices follow you across layouts. On the first use of the updated Power Tools layout, it imports the choices saved for that layout in **Settings → Look**. Look keeps the appearance and sidebar options. The **Docker and DDEV in Spaces** switch controls the sidebar. To skip Docker when collecting agent usage too, turn off **Agent Usage → Collection → Collect devcontainer usage**.

**Bare repositories** connects a local project folder to an existing Git directory and worktree. Choose **Add repository…**, enter the three paths and save. Git can change files outside the project folder. Check the worktree path before saving. If you edit a path while Git checks the folders, the form stays open. Review the paths and save again. You can use a filesystem root such as `/` or `C:/` for the worktree. Settings removes repeated separators inside paths and keeps the leading `//` on network paths. Use the pencil to edit an entry or the X beside it to forget it. Escape cancels the form. [Set up dotfiles or open a linked worktree](git-panel.md#bare-repositories).

**Quick Actions** lets you choose where agents save new scripts and how long a new background job can run. **Reset** restores the default script directory. **−** and **+** change the timeout by 5 minutes, or by 1 minute below 5, and save it at once. The initial timeout is 30 minutes. The gear in the Quick Actions picker opens this section directly. [Quick Actions](quick-actions.md)

**Agent Usage** appears when that mod is installed. Click **Settings…** in Agent Usage to open this section directly. If Power Tools Settings is missing or too old to support Claude or Mistral Vibe online checks, Agent Usage opens the same tabs in a standalone dialog. When Agent Usage is too old for either check, Settings asks you to update it. You can still use Claude’s statusline and **Show** switch.

| Tab | What to do here |
|---|---|
| [Subscriptions](usage.md#subscriptions) | Show or hide limits, [link readings](usage.md#link-two-readings), set up [Claude Code](usage.md#set-up-claude-code) or [Pi](usage.md#set-up-pi), and manage [online checks](usage.md#online-quota-checks). |
| [Collection](usage.md#collection) | Turn on [Simple mode](usage.md#simple-mode) for local quota checks and a compact list of limits. Choose which agents to read here and on connected machines. Enable or disable Docker discovery for Claude Code and Codex. |
| [Models](usage.md#models) | Classify third-party models and set prices. **Resume draft** restores unfinished prices while Settings stays open, including models opened from a saved dashboard. |
| [Forecast](usage.md#forecast) | Set daily hours, breaks and days off for all agents. |

For Mistral Vibe, **Log in** closes Settings and any Agent Usage dialog that opened it. The [sign-in space](usage.md#online-quota-checks) opens on this computer.

**Show** only changes visibility. Claude, Codex, Copilot, Mistral Vibe and Antigravity each have a separate **Check online** switch, off by default. Enabling one allows that CLI to contact its provider here and on connected machines. Simple mode checks this computer only. The **omp** section has a **Check online** switch of its own, also off by default. With it on, omp contacts [every service it has a login for](usage.md#omp), from this computer only.
