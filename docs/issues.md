# Issues

The open issues of the project you are in, on GitHub or a Forgejo server, in the right panel: what is ready to start, what waits on what, and what each one says. Start an agent on one, or copy it for an agent, without opening a browser. The panel reads GitHub with [`gh`](https://cli.github.com), which must be installed and signed in (`gh auth login`), and [Forgejo](#forgejo) with `tea`. It writes to them only what you change in an unfolded issue: its priority, its labels, and its title and description.

![The Issues panel grouped by what is ready to start and what waits, beside an agent at work](images/issues.webp)

*The Flow view. The issues and names in the pictures are made up.*

- **Open it** with **Issues** (the dot in a circle), after Git on the Power Tools tab bar. The same button closes it. No button? Check that **Issues** is on in [Power Tools Settings → Features](powertools-settings.md).
- **The project.** The panel follows the active tab's terminal to its repository, on this computer or another machine. With the editor or a diff focused, it keeps the repository of the tab's terminal. A repository on another GitHub host is read from that host, which `gh` must be signed in to, and shows as `host/owner/name`, as one on a Forgejo server does.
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
- **Open on GitHub** (or **Open on Forgejo**) shows it in the browser.
- **Right-click an issue,** or press `M` on its row, for a menu, without unfolding it: Start, Copy for agent, Open on GitHub, Copy link, Copy number (`#12`), Edit labels… and Edit… (its title and description). The two edits unfold the issue and open its fields.

## Forgejo

A repository on a Forgejo server, such as Codeberg or one of your own, works as one on GitHub does. Install [`tea`](https://gitea.com/gitea/tea) 0.13 or later on your computer, and log in to the server with `tea login add`. `tea` is made for Gitea and works with Forgejo too. If you make the token yourself, it needs `read:user` for the login, `read:repository` and `write:issue`, and `read:organization` for the organization's labels. Then refresh the panel.

- **Which service:** the server of `origin` decides. A repository that also has a remote on GitHub, such as a mirror, shows the issues of `origin`. Without an `origin`, any remote on github.com makes it GitHub, else the server of the first remote decides. When that isn't a Forgejo server with a login, the panel asks `gh`, also for a GitHub host of your own.
- **Only a server `tea` has a login for is asked,** and always with that login: the panel never sends a token to another host that a clone happens to name. A login added with an `http` address isn't used for a repository that the clone reaches by `https`.
- **A redirect can take the token further.** `tea` follows the redirects of a server, and the panel can't prevent it. When a redirect points to an address on the same host or on a subdomain of it, `tea` sends the token there too, and unencrypted when that address starts with `http`. It sends no token to any other host. Forgejo's own redirect, for a repository that was renamed, stays on the same address. So this takes a server, or a proxy before it, that is set up to redirect its API elsewhere.
- **Which login:** a change goes out with the login that read the issues on screen when you made it, also when a refresh finds another one before the change is saved. With two logins for one server, the default one is used. Two servers in folders of one host (`git.example.com/one` and `git.example.com/two`) are told apart by an `https` address. An SSH address doesn't name the folder: there the default login is used, else the first.
- **A project on another machine** is read and changed with that machine's `tea` when it has a login for the server, else with the one on this computer. So the other machine needs neither `tea` nor a token, but this computer must reach the server.
- **A fork** shows the issues of the project it came from when that one is a remote too (such as `upstream`), else its own.
- **Not shown:** what an issue waits on or blocks, and the pull requests that close it. Forgejo gives the first only one issue at a time, and doesn't list the second. In the Flow view an issue is ready to start, or marked as blocked by a label.
- **Who belongs to the repository:** Forgejo doesn't say it of an issue's author. The panel takes the people an issue can be assigned to, who may write to the repository. Anyone else is an outsider, and so is the author of an issue that was imported from another service.
- **Labels:** those of the repository and of its organization, without the archived ones. The organization's are missing when the login may not read them.

Gitea servers are left alone: they answer much like Forgejo, but nobody has tried the panel with one.

## Start an agent on an issue

**Start agent** in an unfolded issue, `S` on its row, or **Start** in its right-click menu starts an agent with the issue as its first message: its title, its address and its description.

- **The first time**, the panel asks which agent, among those installed on the project's machine, and where it starts:
  - **New tab:** a tab of the shown space, in the project's folder.
  - **New worktree:** Herdr's own worktree dialog makes a worktree on a branch named after the issue, such as `issue-12-fix-the-clock`, and opens it as a space. Where worktrees go is Herdr's `worktrees.directory` setting.
- **The choice is kept** for every issue and repository. The button then says **Start** with the agent's name, and starts at once. The arrow beside it opens the choice again.
- **An issue written by someone outside the repository asks first.** An agent takes the text as instructions, and on a public repository anyone can write an issue. GitHub says who belongs: the owner, the members and the collaborators. On Forgejo it is [who can be assigned](#forgejo). The question shows the text exactly as the agent would get it, as plain text. Read it, then click **Start anyway**: the agent gets that text and nothing else. `S` never answers for you, and Enter does only on that button, once you went to it with Tab.
- **The agent gets only what you can read.** HTML comments, which the description's view hides, are left out. So are characters that draw nothing, and the title of a link definition (`[label]: address "title"`), which is not drawn either. **Copy for agent** leaves them out too. Markdown has more ways to hide text than these: that is why an outsider's issue is shown as plain text first.
- A description longer than 6,000 characters is cut, and the text says so. For an issue by someone of the repository, the agent is told to read the rest at the address. For an outsider's issue it is not: you read only the part shown.
- **On Windows the issue is copied, not passed.** There an agent can be a batch file, and Windows would read a quote or `&` in the issue's text as part of a command. So the agent starts without the text, the issue is on the clipboard, and a notice asks you to paste it. With WSL, and on macOS and Linux, the agent gets the text when it starts. Another machine is asked once what system it is.
- The tab is named after the issue (`#12 Fix the clock`).
- Nothing is written to GitHub or Forgejo: the issue is not assigned, labeled or commented on.

## Change an issue

An unfolded issue can be changed from the panel, as your `gh` or `tea` login. GitHub decides what that login may change: labels need at least triage access to the repository, and the title and description write access unless you wrote the issue. Forgejo asks for write access to the issues in place of triage access. What follows holds for both. When it refuses, the issue says why. A priority change is an add and a remove: if GitHub refuses the second, the first stays, and the panel reads the issue again to show what GitHub has.

- **Priority** sets P0 to P3, or None. It adds the repository's own label for that level, such as `P1` or `high priority`, and removes the issue's other priority labels. Only the levels the repository has labels for are offered. A repository without any priority label is offered all four, and the panel asks before it creates the one you pick (`priority:P0` to `priority:P3`).
- **Edit labels…** lists the repository's other labels. Click one to add or remove it, or type to narrow the list. Enter adds the one typed in full. For a name the repository doesn't have, Enter or **+ Create** makes the label and adds it, after you confirm with **Create label**. A new priority label replaces the issue's other one. The refresh button reads the list again.
- **Edit…** turns the title and description into fields. **Save**, Cmd+Enter (Ctrl+Enter on Windows and Linux) or Enter in the title writes them to GitHub, and **Cancel** drops them. Only what you changed is written, so a description you left alone stays exactly as it was. If the issue was changed on GitHub after you began, nothing is saved: copy your text, cancel, refresh and edit again. That check is made just before saving, and GitHub has no way to save only if nothing changed, so a change someone saves in that same moment is still overwritten. Text you type while a save runs stays in the fields. Several issues can be edited at once, each with its own draft. Going to another repository, or to the same one on another machine, drops what you haven't saved. Another folder of the same repository doesn't. When the panel can't look the repository up, for example without a network, your text is out of sight and comes back with the repository.

A change shows at once, and the panel then reads GitHub again. Nothing else is written: no comments, assignees or change of state, and no change to a label that exists.

## Keys

With the panel open, Cmd+Alt+Right goes to it as to a pane (Herdr's `pane.go`), and so does a click on an issue or a group. The row the keys act on is highlighted. They act only while the list has the keyboard. Tab and Shift+Tab go through the refresh button, **Group by**, the search field and the buttons and fields of the marked issue, and back to the list. Enter or Space presses a button.

| Key | |
|---|---|
| Up, Down, Home, End | Move. Up on the first row goes to the search field |
| Enter, Space | Unfold or fold the issue or the group |
| Right, Left | Unfold, fold. Left on a folded issue goes to its group |
| `/` | Search. Enter there goes to the first result |
| `G` | Group by |
| `S` | Start an agent on the issue. It unfolds the issue, where its questions show |
| `C` | Copy for agent, and back to the pane to paste it. For an outsider's issue it unfolds the issue, where its question shows |
| `O` | Open on GitHub or Forgejo |
| `M` | The issue's right-click menu. After Escape the keyboard is back in the list |
| `R` | Refresh |
| Escape | Back to the pane |

## When it reads

While it is on screen and Herdr is the active app: every five minutes, when you go to another project, a few seconds after a commit, merge, pull or push moves a branch, and on the refresh button or **Issues: Refresh** in the command palette. Otherwise it starts nothing by itself, and catches up when you come back. A refresh you asked for is finished even if you hide the panel meanwhile. With **Issues** turned off nothing runs at all, but a change you clicked before that is still finished. Going back to a project seen before shows its issues at once, as that machine's `gh` or `tea` last read them. So does starting Herdr with another app in front: the issues kept from the last time show, and are read again once Herdr is in front. Once the server says that your login can't see a repository, its issues are gone from the panel too.

After changing a project's remote, refresh once from any folder in the checkout. This updates all its folders on that machine. Until then the panel keeps reading the old repository.

Up to 500 open issues are read, the last changed first. With more, the line above the list says so ("500 of 812 open"), and the views and the search cover those 500. That line also counts the issues in progress, the blocked ones and, in a repository with priority labels, the ones without a priority.

To do without it, turn **Issues** off in [Power Tools Settings → Features](powertools-settings.md).

---

[Back to the README](../README.md)
