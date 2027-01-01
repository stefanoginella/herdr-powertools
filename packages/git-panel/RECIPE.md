# Git Panel

Follow a repository's history across branches, then stage files, write a commit or push from the same panel. Select a commit to read its message and see exactly which files changed.

![Commit graph and references in the Git panel](preview.png)

## What you see

Put the graph above a resizable detail area in the right panel. Draw branch lanes and merge curves, a ring at HEAD and a dashed line to the uncommitted row. Show staged and unstaged files separately. A second view groups branches, remotes, tags and stashes. A third lists the repository's GitHub releases, newest first, each with its title, tag, date and latest, pre-release or draft mark. Show ahead and behind counts beside Fetch, Pull and Push.

## How it behaves

Follow the focused pane's repository, with a chooser for repositories inside it or enclosing it. Page history in groups of 1,000. Click to inspect, double-click a branch to switch, and right-click for actions on that exact reference or file. In the graph, the menu of a commit that a branch points at offers to switch to it, or to go to its open checkout. Show the author's name as the tooltip of the initials. Highlight the file that the tab's **Git Diff** pane shows. Take the keyboard from `pane.go`. Up and Down select the next commit in the graph and move through Refs and the files, Enter does what one click does, Left and Right fold a section of Refs, M opens the menu of the row, Space stages or unstages a file, S switches to a branch, A applies a stash, Tab goes from the upper list to the files, and Escape goes back to the pane. While a list has the keyboard, highlight only the row it is on. After a menu that M opened, or a dialog that menu opened, the list has the keyboard again. Shift-click or Cmd-click a second commit to list the files that differ between the two, older commit first, and mark the two rows from and to. **Compare with selected commit** in a commit's menu does the same and opens the first file in Git Diff. Say when the two are on separate lines of history. The current branch and the **Git: Switch branch** palette entry open a picker with a name filter, tip subjects and tracking counts. Arrow keys move the selection and Enter switches or goes to the branch's open checkout. Stage with +, unstage with −, and commit with Cmd+Enter. Show the number of files on the commit button. With nothing staged, the button includes all changes and says **Commit all 3 files**, or **Commit 1 file** for one. Discard saves a recoverable stash. Persist commit drafts per machine and resolved worktree. If the user edits while the message writer is running, show **Use generated message** for that worktree.

Open a failed commit run or PR check on request. For GitHub Actions, show the failed jobs, step names and a bounded log with Copy log. Offer the original URL when GitHub cannot supply the log or the provider hosts its own check.

Offer **Discard all…** in the Uncommitted changes row's right-click menu and in the menu of each file in its changes list. Ask first and save staged and unstaged changes in one recovery stash. Include untracked files in that stash only if the user checks **Also remove untracked files**. Leave ignored files alone.

Offer **Review branch…** on a branch in Refs and on the current repository. Let the reader filter local and remote base refs and open a committed branch comparison in the tab’s Git Diff pane.

Confirm local branch deletion first. Only if Git refuses because the branch is unmerged, warn that commits may be lost and offer **Cancel** or **Delete anyway**. Recheck the checkout, HEAD and the selected branch’s commit before either attempt. Offer **Go to open checkout** when the branch is in use and **Refresh** when it changed or disappeared. Neither button retries deletion.

Unfold a release on a click or Enter to show its notes as Markdown and its assets with their sizes and download counts. Read those only then, one release at a time, and take the list itself from the release read that marks the tags. Offer **Show in graph** and **Open release on GitHub** on each release. When the clone lacks a release's tag, say so and leave **Show in graph** off. Never create, edit or publish a release.

Offer **Open history** in the menu of a file Git has. It lists the commits that changed the file in the tab's Git Diff pane, at the selected commit.

For an external worktree configured in Power Tools Settings, keep the terminal in its project folder. Use the selected Git directory and worktree for all reads and writes. List tracked files only. Show the worktree path and ask before switching branches, pulling or applying a stash. Check the mapping again before each Git command that writes. Allow one new file after confirmation. In WSL, convert the Windows selection to a Linux path first. Never discard or stash the whole worktree. Open a bare directory directly to show history and a Worktrees menu. Open or create a linked checkout in a new space.

## Built from

Offer **Go to open checkout** in the menu for a checked-out branch. Focus the terminal using that checkout, offering a choice if several spaces have one open. Check the repository and branch on the space’s machine before navigating.

Install `mods/git-panel/` and point the existing `changes` block at `git-panel` so the tab bar opens it. Install the **Git Diff** package for file diffs and **File Editor** for **Open in File Editor**. Read and change Git through Herdr's `exec` on the project's machine. Keep graph layout separate from Git parsing. Optional `gh` reads GitHub status. On request, a local Claude, Codex or Copilot CLI receives the diff, new-file excerpts and recent commit messages to draft a message. Start none of them with tools: the diff can hold a stranger's text, and a read-only sandbox still lets a command read every file. Call Copilot directly, with no other agent runner. Codex needs its features, rules and MCP servers off and a copy of its own model entry without tools. Group the writer menu by installed program, each with the models that program offers now. Ask Claude Code with the Agent SDK's `initialize` request and its hooks and MCP servers off, Codex with `codex debug models --bundled`, and Copilot with `models.list` over `--headless --stdio`. Send no prompt. Leave out the Codex models whose tools can't be taken away. Keep each program's last list, and a short built-in one for a program that has never answered. Copilot Auto lets the CLI choose its model and effort; another Copilot model gets low reasoning effort only when it supports it.

Check the local PATH on opening the panel without starting any program or sending project data. Ask the installed programs for their models only when the writer menu opens, at most every ten minutes, and on **Git: Refresh**. Ask Codex for its bundled list in read-only mode, as in the checks before writing. The menu waits only while an installed program has never given a list. If the user leaves the panel or presses Esc while waiting, save the lists without opening the menu. Keep an explicit choice. Otherwise prefer Claude Haiku, then Codex GPT-6 Luna, then Copilot Auto, whatever the lists say. Show the recipient beside the sparkle before either the sparkle or **Git: Write commit message** sends the diff. If no CLI is available, offer setup and keep manual commits working. On failure, keep the draft, explain the error and offer the picker. Never retry with another provider automatically.

## Watch out

After `pane.go` Herdr sends the command `focus` each time a popup closes, also when a menu's choice just opened a dialog: ignore it while a dialog of the panel is open. Draw the element that takes the keyboard in every state of the panel.

Before a write, recheck HEAD and the selected reference or stash. Pull fast-forward only. Preserve staged and unstaged changes in a discarded file's stash. Treat filenames as literal Git pathspecs. End each record of the log, the refs and the stashes with a NUL, and keep a row only when its IDs are full commit IDs: a commit subject can hold any other separator. Pause background reads while the panel is hidden or Herdr is inactive.

## Done when

In a scratch repository, stage one of two files and commit just that file. Click the commit to review it. Discard a change and recover it from its stash. If another terminal moves a selected reference before an action runs, the panel reports the change and asks the user to start again.
