# Issues

The open GitHub issues of the project you are in, in the right panel: what is ready to start, what waits on what, and what each one says. Start an agent on one, or copy it for an agent, without opening a browser. The panel reads with [`gh`](https://cli.github.com), which must be installed and signed in (`gh auth login`). It writes to GitHub only what you change in an unfolded issue: its priority, its labels, and its title and description. A second tab, **Actions**, shows the latest runs of the project's GitHub Actions workflows, read-only.

![The Issues panel grouped by what is ready to start and what waits, beside an agent at work](images/issues.webp)

*The Flow view. The issues and names in the pictures are made up.*

- **Open it** with **Issues** (the dot in a circle), after Git on the Power Tools tab bar. The same button closes it. No button? Check that **Issues** is on in [Power Tools Settings → Features](powertools-settings.md).
- **The project.** The panel follows the active tab's terminal to its repository, on this computer or another machine. With the editor or a diff focused, it keeps the repository of the tab's terminal. A repository on another GitHub host is read from that host, which `gh` must be signed in to, and shows as `host/owner/name`.
- **Group by:**

  | View | Groups |
  |---|---|
  | Priority | P0 to P3, from labels such as `priority:P1`, `P1`, `priority: high`, `high priority` or Kubernetes' `priority/critical-urgent` |
  | Flow | In progress (an open pull request says it closes the issue), Ready to start, Waiting on sub-issues, Waiting on other issues ("blocked by" on GitHub) and Marked as blocked (a label such as `blocked`, `blocked: upstream` or `status: blocked`). A blocked issue stays under blocked, also with a pull request |
  | Area | `area:*`, `component:*` and `scope:*` labels, also with a `/`. Listed only when an open issue has one |
  | Type | GitHub's issue type, else `type:*` and `kind/*` labels and common ones such as `bug`, `feature` and `documentation` |

  The choice is remembered per repository. Until you make one, a repository with priority labels starts on Priority. Without them it starts on Flow when an issue waits, is blocked or has a pull request, else on Type.
- **A row** is one issue on one line: its number, its title, and how long ago it changed. A title too long for the line is cut: hover it, or unfold the issue, to read it whole. In a repository with priority labels the priority stands before the title, except in the Priority view, where the groups say it. A second line under the title shows what the issue waits on, who it is assigned to, and its labels. An issue that is blocked is dimmed.
- **Search** narrows every view to the issues that match all the words typed: in the title, the labels, the issue type, the assignees or the start of the number. `#12` is that issue, or the ones whose number starts with 12 when there is no open issue 12 in the list. `@name` is an assignee. Escape or × clears it.
- **Order in a group:** what can start comes before what is blocked. Then by priority, then issues labelled `release`, bugs, those that hold up the most others, and the last changed.
- **What waits on what:** after `waits on` are the issues that must be done first, and after `blocks` the ones that wait on this one. `parent #12` and `sub 1/3` are GitHub's sub-issues. Click a number to go to that issue in the list. One that is not in it opens on GitHub, and so does one of another repository, shown as `owner/name#12`. A number that opens on GitHub ends with ↗.
- **Connected pull requests:** after `PR` is each open pull request that says it closes the issue ("Closes #12" in its description, or linked on GitHub), with what it needs most: `draft`, `checks fail`, `changes requested`, `checks running`, `approved`, `needs review`, `checks pass` or `open`. Click its number to open it on GitHub. Merged and closed pull requests are not shown.
- **Read an issue:** click it to unfold its description under it, with its whole title, who opened it and when, how many comments it has, and its pull requests with their titles.
- **Start agent** starts an agent on an unfolded issue: see below.
- **Copy for agent** copies an unfolded issue's title, description and URL, ready to paste into an agent's prompt. Characters that a terminal would act on are left out, and so are HTML comments and characters that draw nothing. An issue written by someone outside the repository asks first, as **Start agent** does: it shows the text as plain text, and **Copy anyway** copies it. On a public repository anyone can write an issue: read one from a stranger before an agent does.
- **Open on GitHub** shows it in the browser.
- **Right-click an issue,** or press `M` on its row, for a menu, without unfolding it: Start, Copy for agent, Open on GitHub, Copy link, Copy number (`#12`), Edit labels… and Edit… (its title and description). The two edits unfold the issue and open its fields.

## Start an agent on an issue

**Start agent** in an unfolded issue, `S` on its row, or **Start** in its right-click menu starts an agent with the issue as its first message: its title, its address and its description.

- **The first time**, the panel asks which agent, among those installed on the project's machine, and where it starts:
  - **New tab:** a tab of the shown space, in the project's folder.
  - **New worktree:** Herdr's own worktree dialog makes a worktree on a branch named after the issue, such as `issue-12-fix-the-clock`, and opens it as a space. Where worktrees go is Herdr's `worktrees.directory` setting.
- **The choice is kept** for every issue and repository. The button then says **Start** with the agent's name, and starts at once. The arrow beside it opens the choice again.
- **An issue written by someone outside the repository asks first.** An agent takes the text as instructions, and on a public repository anyone can write an issue. GitHub says who belongs: the owner, the members and the collaborators. The question shows the text exactly as the agent would get it, as plain text. Read it, then click **Start anyway**: the agent gets that text and nothing else. `S` never answers for you, and Enter does only on that button, once you went to it with Tab.
- **The agent gets only what you can read.** HTML comments, which the description's view hides, are left out. So are characters that draw nothing, and the title of a link definition (`[label]: address "title"`), which is not drawn either. **Copy for agent** leaves them out too. Markdown has more ways to hide text than these: that is why an outsider's issue is shown as plain text first.
- A description longer than 6,000 characters is cut, and the text says so. For an issue by someone of the repository, the agent is told to read the rest at the address. For an outsider's issue it is not: you read only the part shown.
- **On Windows the issue is copied, not passed.** There an agent can be a batch file, and Windows would read a quote or `&` in the issue's text as part of a command. So the agent starts without the text, the issue is on the clipboard, and a notice asks you to paste it. With WSL, and on macOS and Linux, the agent gets the text when it starts. Another machine is asked once what system it is.
- The tab is named after the issue (`#12 Fix the clock`).
- Nothing is written to GitHub: the issue is not assigned, labeled or commented on.

## Change an issue

An unfolded issue can be changed from the panel, as your `gh` login. GitHub decides what that login may change: labels need at least triage access to the repository, and the title and description write access unless you wrote the issue. When it refuses, the issue says why. A priority change is an add and a remove: if GitHub refuses the second, the first stays, and the panel reads the issue again to show what GitHub has.

- **Priority** sets P0 to P3, or None. It adds the repository's own label for that level, such as `P1` or `high priority`, and removes the issue's other priority labels. Only the levels the repository has labels for are offered. A repository without any priority label is offered all four, and the panel asks before it creates the one you pick (`priority:P0` to `priority:P3`).
- **Edit labels…** lists the repository's other labels. Click one to add or remove it, or type to narrow the list. Enter adds the one typed in full. For a name the repository doesn't have, Enter or **+ Create** makes the label and adds it, after you confirm with **Create label**. A new priority label replaces the issue's other one. The refresh button reads the list again.
- **Edit…** turns the title and description into fields. **Save**, Cmd+Enter (Ctrl+Enter on Windows and Linux) or Enter in the title writes them to GitHub, and **Cancel** drops them. Only what you changed is written, so a description you left alone stays exactly as it was. If the issue was changed on GitHub after you began, nothing is saved: copy your text, cancel, refresh and edit again. That check is made just before saving, and GitHub has no way to save only if nothing changed, so a change someone saves in that same moment is still overwritten. Text you type while a save runs stays in the fields. Several issues can be edited at once, each with its own draft. Going to another repository, or to the same one on another machine, drops what you haven't saved. Another folder of the same repository doesn't. When the panel can't look the repository up, for example without a network, your text is out of sight and comes back with the repository.

A change shows at once, and the panel then reads GitHub again. Nothing else is written: no comments, assignees or change of state, and no change to a label that exists.

## Actions

**Actions** in the switch at the top of the panel, after **Issues**, shows the latest runs of the project's GitHub Actions workflows, as a board. It is read-only and only for GitHub: nothing here writes, and a run never reaches an agent (no **Start agent**, no **Copy for agent**, no right-click menu).

- **A row** is one workflow on one branch: a mark for its last run (a cross, a check, a dot while it runs or a dash for the rest), the workflow's name, and under it the branch, the event that started it and how long ago. The runs of a pull request have rows of their own, shown by its number (`#12`), apart from the branch of the same name.
- **Groups** are by the state of each row's last run: Failing, Running, Passed and Other, then Pull requests, which starts folded. Empty groups are left out, and in a group the newest comes first. There is no **Group by** here. The line above the list counts the workflows and how many are failing and running (`6 workflows · 1 failing · 2 running`, leaving out what is in Pull requests). The last 100 runs are read: with more, it says so (`last 100 of 340 runs`), and an older workflow may have no row.
- **Unfolded**, a row lists the workflow's earlier runs on that branch, newest first, each opening on GitHub, so you can see whether it passed there an hour ago. **Open on GitHub** opens the last run. On a failed run, **Show failed jobs…** opens the Git panel's window with the failed jobs and their logs, or the run on GitHub when the Git panel isn't installed.
- **Search** matches the workflow, the branch and the event, all the words typed. `#12` is the pull request 12.
- A repository with Actions turned off, or that your login can't see the runs of, shows **No workflow runs**.

## Keys

With the panel open, Cmd+Alt+Right goes to it as to a pane (Herdr's `pane.go`), and so does a click on an issue or a group. The row the keys act on is highlighted. They act only while the list has the keyboard. Tab and Shift+Tab go through the **Issues | Actions** switch, the refresh button, **Group by**, the search field and the buttons and fields of the marked issue, and back to the list. Enter or Space presses a button.

| Key | |
|---|---|
| Up, Down, Home, End | Move. Up on the first row goes to the search field |
| Enter, Space | Unfold or fold the issue or the group |
| Right, Left | Unfold, fold. Left on a folded issue goes to its group |
| `/` | Search. Enter there goes to the first result |
| `G` | Group by |
| `S` | Start an agent on the issue. It unfolds the issue, where its questions show |
| `C` | Copy for agent, and back to the pane to paste it. For an outsider's issue it unfolds the issue, where its question shows |
| `O` | Open on GitHub. On **Actions**, the row's last run |
| `M` | The issue's right-click menu. After Escape the keyboard is back in the list |
| `R` | Refresh |
| Escape | Back to the pane |

On **Actions**, `G`, `S`, `C` and `M` do nothing.

## When it reads

While it is on screen and Herdr is the active app: every five minutes, when you go to another project, a few seconds after a commit, merge, pull or push moves a branch, and on the refresh button or **Issues: Refresh** in the command palette. Otherwise it starts nothing by itself, and catches up when you come back. A refresh you asked for is finished even if you hide the panel meanwhile. With **Issues** turned off nothing runs at all, but a change you clicked before that is still finished. Going back to a project seen before shows its issues at once, as that machine's `gh` last read them. So does starting Herdr with another app in front: the issues kept from the last time show, and are read again once Herdr is in front. Once GitHub says that your login can't see a repository, its issues are gone from the panel too. Only the tab in front is read: **Actions** keeps its own list per project, read when you switch to it if it is more than a minute old, and then on the same schedule as the issues.

After changing a project's remote, refresh once from any folder in the checkout. This updates all its folders on that machine. Until then the panel keeps reading the old repository.

Up to 500 open issues are read, the last changed first. With more, the line above the list says so ("500 of 812 open"), and the views and the search cover those 500. That line also counts the issues in progress, the blocked ones and, in a repository with priority labels, the ones without a priority.

To do without it, turn **Issues** off in [Power Tools Settings → Features](powertools-settings.md).

---

[Back to the README](../README.md)
