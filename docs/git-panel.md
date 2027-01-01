# Git Panel

Press **Ctrl+Cmd+G** or click **Git** (the branch icon) on the Power Tools tab bar to show the Git panel. Use either control again to close it. The panel follows the focused pane’s repository, on this Mac or another machine.

![The Git panel's graph of commits and branches, and its list of branches, remotes, tags and stashes](images/git-panel.webp)

*The graph with what is not committed, and the Refs view. The names in the pictures are made up.*

- **Graph:** every branch, tag and remote branch as lines of commits, newest on top, with merges drawn as curves. A filled name is the branch you are on. A name with a small cloud is in the same place as its remote branch. Hover over a branch label to see its full name. Right-click its commit row to copy the branch name. The same menu switches to that branch. If several branches share the commit, the menu lists them by name. HEAD is a ring, and a merge is hollow. Before its date, each commit has its author's initials in a circle, in a color that is always the same for a name. Hover over the circle to read the name. On narrow rows, branch labels and commit subjects give way to the workflow dot, initials and date. The first 1,000 commits are read, and the next 1,000 when you scroll to the end (or click "Load more").
- **Uncommitted changes:** a row of its own on top of the graph, hanging from HEAD by a dashed line. Selected, the lower half of the panel lists the files, staged and not.
- **Several repositories:** the panel shows the repository the pane's folder is in. When there are others, the name in the header becomes a list: the repositories inside that one (nested ones, submodules, up to five folders down), and the ones it is itself inside of. In a folder that is not a repository but holds some, as deep as a WordPress site's themes and plugins (`wordpress/wp-content/themes/<name>`), the first is shown and the list has the rest. The panel remembers the choice for that folder. If the selected worktree is removed, the panel returns to the folder’s own repository. If the machine is unreachable or denies access to the folder, the panel keeps the choice and shows the error. Folders of installed packages (`node_modules`, `vendor`, `.venv`, `target`) and of uploaded files (`uploads`) are not looked into, nor is a home folder.
- **Stage and commit.** The `+` and `−` on a file's row stage and unstage it. Use the same buttons in the headings for all files, or use the diff pane to stage a single hunk. Type a message and press Cmd+Enter (Ctrl+Enter on Windows and Linux) or click Commit. The panel remembers your draft for each worktree and machine, including when you change terminal directories or reopen Herdr. The button shows how many files the commit will include. With nothing staged, it includes all changes: **Commit all 3 files**, or **Commit 1 file** when only one changed.
- **Have the message written.** The sparkle below the message field names the [writer](#the-message-writer) that will receive the diff. Click it or run **Git: Write commit message** for a Conventional Commit in the style of the repository’s earlier commits. If the field is hidden, the command reveals it first. Check the writer, then repeat the command or click the sparkle. The result fills the field. If you typed while the writer was running, **Use generated message** lets you decide whether to replace your draft.
- **A commit:** its row shows the short commit ID when there is room for it after the whole subject. Click the row to read its message and see its files below. Click a file to see its diff in the [diff pane](git-diff.md). The file shown there is highlighted in the panel's list.
- **Two commits:** click one, then Shift-click or Cmd-click another (Ctrl-click on Linux and Windows). Both rows stay selected, marked **from** and **to**, and the lower half lists the files that differ between them, the older commit first whichever you clicked first. Click a file to see that change in the [diff pane](git-diff.md). Or right-click the second commit and choose **Compare with selected commit**, which also opens the first file in the diff pane. Click **from** or **to** in the lower half to scroll the graph to that commit. Add a third commit the same way to compare it with the first instead. A plain click goes back to one commit. When the two are on separate lines of history, the panel and the diff pane say so: the comparison is then of one commit's files with the other's, and what only the first one has shows as removed.
- **Review a branch:** right-click a local or remote branch in Refs, choose **Review branch…**, then pick the base. The [diff pane](git-diff.md) opens the committed comparison and remembers the last revision you mark reviewed. The repository menu also offers this for the checked-out branch.
- **Refs:** the other view lists branches, stashes, each remote's branches and tags, each in a section that folds. The branch you are on comes first, then the most recently changed. A branch shows its latest commit's subject, how far it is ahead and behind its upstream, **merged** when all its commits are in what is checked out, and otherwise **local** when it has no upstream. If Git can no longer find the upstream, the local branch stays visible with an **Upstream missing** badge. Hover over the badge to see the upstream's name. A remote's section starts folded. Tags show the five newest and a long section its first 100 rows, until you click **Show all**. The `+` beside **Branches** starts a branch from the current commit. The mouse's back button goes back to the graph.
- **Find and act in Refs:** type in the field above the list to filter every section by name, and stashes by their message. Escape empties the field. With the pointer on a row, buttons take the place of its date: **Switch** for a branch (**Go to** when another worktree has it open), **Apply** for a stash, **Show in graph** for a tag, and `⋯` for the row's menu. Click a branch to select its commit, double-click to switch to it, or right-click and choose **Show in graph**. Click a stash to see its files in the lower half, and click it again or its `✕` to put them away. Refs shows the lower half only for a stash: the commit field and a commit's files are in the Graph view.
- **Releases:** the third view lists the repository's releases on GitHub, newest first: each one's title, its tag when it has a name of its own, **latest**, **pre-release** or **draft**, and its date. Click a release, or press Enter, to unfold its notes, set as Markdown, with its assets underneath: each file's name, size and download count. Hover over a count to read the exact number. The notes are read from GitHub when you first unfold a release, so the list itself costs nothing more than the tags' marks do. With the pointer on a row, **Show in graph**, **Open release on GitHub** and `⋯` take the place of its date. A release whose tag isn't in your clone (one cloned without its tags, say) says **no local tag** and can't be shown in the graph; fetch the tags to show it. The view shows the 60 newest releases. It only reads: it doesn't create, edit or publish releases. GitLab's releases still mark their tags in Refs, but the Releases view is for GitHub only for now. In a narrow panel the Graph, Refs and Releases switch shows icons; hover over one to read its name. The mouse's back button goes back to the graph.
- **Switch branch.** Click the current branch in the header or choose **Git: Switch branch** from the command palette while the Git panel is open. Search local and remote branches by name and see their latest commit subjects and tracking counts. Use ↑ or ↓, then Enter. A branch already in another worktree opens its Herdr checkout if one is available. Choosing a remote branch switches to a local branch tracking that exact remote ref or creates one. In the graph, right-click the commit a branch points at and choose **Switch to branch**. The menu names the branch when it is a remote one or when the commit has several, and offers **Go to open checkout** for a branch that another worktree has open.
- **Go to open checkout** appears in the right-click menu of a local branch that is checked out. It focuses a terminal already working on that branch on the repository’s machine. When several spaces qualify, pick one by name. When no space has it open, the panel says so.
- **Delete a local branch.** In Refs, right-click the branch and choose **Delete branch…**. If Git says the branch isn’t fully merged, a second dialog offers **Cancel** or **Delete anyway**. You may lose commits that exist only on that branch. Remote branches stay unchanged.
  - If the branch is in use, **Go to open checkout** looks for a Herdr terminal on that branch. Switch to another branch there before trying again.
  - If the branch changed or disappeared, **Refresh** reloads the list. It never retries the deletion.
- **Fetch, pull, push:** the three buttons in the header, with how many commits wait in each direction. Pull is fast-forward only. Push is never forced, and a branch with no upstream is pushed to `origin` and starts tracking it.
- **Right-click** a commit, a branch, a tag, a stash or a file for the rest: new branch or tag here, switch, fast-forward, push, delete a branch or a tag, apply or drop a stash, open the file in [File Editor](file-editor.md), copy an ID, a name or a path.
- **A file's history:** right-click a file in the lower half and choose **Open history** to see the commits that changed it in the [diff pane](git-diff.md#a-files-history). From a commit's file, that commit is the one shown first. A file Git doesn't have yet has no history to open.
- **Stashes:** "Stash all" in the changes list puts everything uncommitted away, untracked files too. A stash shows its files like a commit, with Apply and Pop.
- **Discard:** right-click a changed file and choose **Discard changes…**. It asks first, and the changes are not thrown away: they become a stash named "Discarded: …", which can be applied again. A file with staged changes too goes back to the last commit, and the stash holds both.
- **Discard all.** Right-click any file in the changes list or the **Uncommitted changes** row at the top of the graph and choose **Discard all…**. This puts staged and unstaged changes into one recovery stash. Check **Also remove untracked files** to include those files in the same stash. Ignored files stay untouched. Find **Discarded: all changes** under **Refs → Stashes** to recover the changes.
- **GitHub:** when the repository is on GitHub and [`gh`](https://cli.github.com) is installed and logged in, a branch shows its open pull request's number with the state of its checks, a commit shows a dot for its workflow run (green, red, or yellow while it runs), and a tag says when it is a release. Hover over a dot to read the state. The menus open them on GitHub. It is read once a minute while the panel is shown, more often while a workflow runs. Without `gh` there are simply no marks. When `origin` is your fork and `upstream` the project, the marks come from the project, as `gh` reads it; a branch shows only a pull request from your fork, or one of the same commit. **Open branch on GitHub** opens a branch of `origin` in your fork; **Open pull request** opens the pull request where it is, on the project.
- **GitLab:** the same for a repository on gitlab.com or a GitLab server of your own, when [`glab`](https://gitlab.com/gitlab-org/cli) is installed and logged in to that server (`glab auth login --hostname git.example.com`): a branch shows its open merge request, a commit its last pipeline, and a tag its release. A pipeline that waits for a manual job has a blue dot and says **waiting**. A canceled or skipped pipeline does not count: the commit shows the one before it, or no dot when there is none. The panel ignores GitLab tokens in the environment and uses `glab`'s own login for each server, so a token never goes to a host that a clone happens to name. With remotes on both services, `origin` decides; without an `origin`, GitHub goes first, and GitLab when `gh` finds nothing. When `origin` is your fork and another remote (such as `upstream`) is the project it was forked from, the panel shows the project's merge requests, pipelines and releases, as it does on GitHub.

Rebase, merge, cherry-pick, reset and force push stay in a terminal. While a rebase or a merge is under way the panel only looks, and says so.

Click **failed** in a commit's details, or a red pull request check in Refs, to inspect a GitHub Actions failure. The commit and branch menus also offer **Show failed step…**. The window opens on the failed job, shows its failed step names and fetches their log. Select another failed job to inspect it. **Copy log** copies the displayed excerpt (up to the last 160 lines and 32 KiB). **Open on GitHub** opens the original run or check, including when a log has expired. Checks from other providers open at their own link. On GitLab the window lists the failed jobs of the pipeline and the end of each one's log; GitLab does not say which step failed. Jobs that are allowed to fail come last and say so.

![A failed test step and its copyable output](images/failed-ci.webp)

Before anything is changed the panel checks that what it showed is still true: that HEAD is on the same branch, that the branch or the stash clicked is still the same commit. If an agent moved something in between, nothing is done and the panel says why.

The panel reads the repository only while it is on screen: when a file changes on this Mac, and every few seconds on another machine. While Herdr is in the background it reads nothing, and asks GitHub nothing, until you come back.

## Bare repositories

A bare repository holds Git history. The folder with the files you edit is called a worktree.

### Dotfiles in an external worktree

In **Power Tools Settings → Bare repositories**, choose **Add repository…**. Enter three existing folders on this computer. The following example tracks files in your home folder.

| Field | Example | Purpose |
|---|---|---|
| Project folder | `~/.config/dotfiles` | Open this folder in Herdr and start Claude Code or Codex here. |
| Git directory | `~/.dotfiles` | This bare repository stores the history and staging area. |
| Worktree | `~` | Git resolves tracked paths from this folder. |

Save the entry and open the project folder. Git follows the entry in that folder and its subfolders. The closest matching entry wins. Other terminals, Files and Search keep their own folders. An agent may need permission to edit files outside its starting folder. The setting does not change how a terminal runs Git.

- Git shows only tracked files. A click opens the diff. **Open in File Editor** opens the live file, even outside the project folder.
- **Stage all** and **Commit all** update tracked files only. If a tracked file appears to be missing, check access to it and stage changes individually. Git can mistake a file it cannot read for a deletion.
- To add a file, use **Track a file…** in the Git header. Check the file for secrets before confirming. This stages one file even if Git ignores it. With Windows Subsystem for Linux (WSL), the panel converts the Windows file selection to a Linux path before checking it.
- **Discard all…** and **Stash all** are unavailable. Discarding one file still saves its changes in a stash.
- Switching branches, pulling or applying a stash can change files outside the project folder. Git Panel shows the worktree path and asks before each action. This includes switching to a new branch and using **Apply** or **Pop**. Choose **Cancel** or press Esc to leave the files alone. Opening a checkout in another space needs no confirmation.
- The panel checks periodically for changes. Choose **Git: Refresh** to check immediately. Forgetting the entry keeps your files. A running Git command can finish. If you forget the entry while **Commit all** stages files, the files stay staged and the commit stops.

### Linked worktrees

Open the bare Git directory in a Herdr terminal and show Git. This also works when the Git directory is inside a project folder you set up above. Graph and Refs show history without a checkout. Choose **Worktrees** to open an existing checkout in a new space.

If you listed this Git directory in **Power Tools Settings → Bare repositories**, the **Worktrees** menu offers **Open project folder**. Both **New worktree…** and **New worktree here…** are available only for Git directories you haven't listed there.

To create a checkout, choose **New worktree…** and enter an existing branch name or a new one. A new branch starts at HEAD by default. To choose another commit, right-click it and select **New worktree here…**. The first worktree in an empty repository needs Git with `worktree add --orphan` support.

New checkouts use Herdr’s worktree directory, normally `~/.herdr/worktrees`. Start your agent in the new space. You can also open a linked worktree directly. It has the usual Git actions and needs no settings entry.

## Keys

With the panel open, Cmd+Alt+Right goes to it as to a pane (Herdr's `pane.go`), and so does a click in it. The row the keys act on is highlighted. Tab goes from the graph or Refs to the files in the lower half, then to the commit message and the buttons, and back.

| Key | |
|---|---|
| Up, Down in the graph | Select the commit above or below, as a click does |
| Up, Down in Refs, Releases and the files | Move |
| Enter | In Refs, what one click does: select a branch's commit, or show a stash's files. It never switches branch. On a heading: fold or unfold it. In Releases: unfold or fold a release's notes. On a file: show its diff |
| Left, Right in Refs | Fold and unfold a section. Left on a row goes to its heading |
| Left, Right in Releases | Fold and unfold a release's notes |
| M | Open the menu of the row, the one a right-click opens |
| Space on a file that is not committed | Stage it, or unstage it |
| S on a branch in Refs | Switch to it. When another worktree has it open, go to it there |
| A on a stash in Refs | Apply it, and keep the stash |
| Escape | Back to the pane. In the commit message, to the list |

The menu that M opens is at the pointer. After it the keyboard is back in the list.

The command palette and `keys.json` can invoke `git-panel.branches`, `git-panel.fetch`, `git-panel.pull`, `git-panel.push`, `git-panel.refresh` and `git-panel.write` while the panel is shown.

## The message writer

Git Panel checks this computer’s PATH when it opens and when you run **Git: Refresh**, even for a remote repository. The check looks for executable files without starting a writer, reading project files or contacting a model. It can’t check your login or model access.

Until you choose a writer, the panel uses the first installed option in this order.

1. Claude Haiku (`claude`)
2. Codex GPT-6 Luna (`codex`)
3. Copilot Auto (`copilot`)

Click the arrow beside the writer or right-click the sparkle to choose another. The menu lists the programs you have installed, each with the models it offers now. The panel remembers your choice. New models never change the default above.

The panel asks the programs for their models when you open that menu, at most every ten minutes, and when you run **Git: Refresh**. It sends no prompt, nothing of your project, and starts none of your MCP servers or hooks. Claude Code contacts Anthropic for its list and Copilot contacts GitHub, with your login, also when you write with another program. The panel asks Codex for its installed list in read-only mode.

The first time, the menu waits for the answers, usually about a second. Press Esc or return to your terminal to cancel the menu. The panel still saves the answers for next time. After that it opens at once with the last lists, and newer models are there the next time. While an installed program has never given a list, for example because you aren’t signed in to it, the menu waits again each time it asks. A program that can’t answer keeps its last list or a short built-in one. For Claude you get your account’s current models, without its older ones. For Codex it is the models that your installed version knows and can run without tools. For Copilot it is Auto and the models your account can use. If the writer is missing or fails, your draft stays intact. **Choose writer** opens the picker. The panel never retries with a different provider.

If you see **Set up writer**, install a CLI on this computer, sign in and run **Git: Refresh**. You can always type your own message.

The program runs on this computer, with your own login to it, in your home folder and with no tools. Claude and Codex keep no session; Copilot keeps a local session record. It is sent, as its prompt: the diff of what is about to be committed (what is staged, else everything, cut at 60,000 characters), the text of new files (a few thousand characters), the branch's name and the last twelve commit messages. So whatever is in that diff goes to GitHub Copilot, Anthropic or OpenAI: look before you ask when a change holds something secret. For a repository on another machine git is read there, and the program still runs here.

For Copilot, install the [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli) and sign in with `copilot login` in your terminal. The panel calls `copilot` directly; no other agent runner is required. On Windows, install it with `winget install GitHub.Copilot`: the npm install provides only a `copilot.cmd` script, which the panel can't start. The panel disables tools, built-in MCP servers, project instructions, questions and remote export. Before generating, it lists configured MCP servers and disables each for that invocation, without changing your configuration. This avoids starting custom tool servers for a task that needs no tools. If the list cannot be read, your draft stays unchanged and the panel reports the error. Models that support it use low reasoning effort; Auto lets the CLI choose its model and effort. Copilot's CLI startup and model choice still affect how long it takes.

Codex has no single option that turns its tools off. The panel turns off its shell, its other tools, web search, plugins, hooks and your command rules, and disables each configured MCP server, for that run only. It also gives Codex a copy of its own entry for the model with the tools taken out, in a file under `data/git-panel` in the Herdr home. Your Codex configuration is not changed. Your other Codex settings, such as your own model provider, stay in use, except a model list of your own (`model_catalog_json`).

Before it sends the diff, the panel asks Codex what it would give the model. If that shows a tool, for example from an experimental feature you turned on, the panel doesn't send the diff, keeps your draft and names the tool. It does the same when Codex can't list its models, MCP servers or tools, or doesn't know the chosen model. Updating Codex helps when the model is too new for it. Codex older than 0.162.0 can't show its tools, so the panel asks you to update it.

Each program that can write has its own file in `packages/git-panel/mods/git-panel/` (`writer-claude.js`, `writer-codex.js`, `writer-copilot.js`), with its built-in models and how it is asked for the current ones: a model's name is the program's own (`copilot --model`, `claude --model`, `codex exec --model`). Copilot Auto lets the CLI choose an available model; specific models depend on your CLI version and account.

---

[Back to the README](../README.md)
