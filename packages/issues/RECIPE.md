# Issues

See what the project needs next beside the agent that will do it. Its open GitHub issues are grouped by what is ready to start and what waits, and one click starts an agent on an issue or copies it for the agent's prompt.

![Open issues grouped by what is ready to start and what waits on what](preview.png)

## What you see

A panel beside the terminal lists the open issues under foldable headings: a fold mark, the title in capitals and its count, with a line above every heading but the first. A **Group by** menu and a search field sit above a one-line summary. Each issue is one line: its number, its priority, its title cut to the line, and its age at the right end, all in columns that line up from row to row. A quiet second line shows what it waits on, the open pull requests that close it with what each needs most (`PR #12 checks fail`), its assignees and its labels by name. Click an issue to unfold it: its whole title, when it was opened, its comment count and its description, with **Start agent**, **Copy for agent**, **Edit** and **Open on GitHub** above the text, and rows to set its priority and labels. A right-click on an issue opens a menu with the same actions, **Copy Link** and **Copy Number**.

## How it behaves

Follow the focused terminal to its repository. Group by priority, flow, area or type, and remember the choice per repository. Start on priority where there are priority labels, else on flow when an issue waits, is blocked or has a pull request, else on type. In the flow view, put the issues with an open pull request first, under In progress, unless they are blocked. In a group, list what can start before what is blocked, and dim the blocked issues. Read GitHub's "blocked by" relations, sub-issues and issue types, and labels in the spellings repositories commonly use. Search titles, numbers, labels and assignees in any view.

Go to the panel with `pane.go` or a click. Arrows move, Enter unfolds, `/` searches, `G` groups, `S` starts an agent, `C` copies for an agent and returns to the pane, `O` opens the browser and Esc gives the keyboard back.

**Start agent** starts an agent with the issue's title, address and description as its first message. The first time it asks which of the machine's installed agents, and where: a new tab of the shown space in the project's folder, or a new worktree on a branch named after the issue. Keep that choice for every issue, and let an arrow beside the button change it. Ask before starting on an issue written by someone who is not the repository's owner, a member or a collaborator.

Read while the panel is on screen and Herdr is the active app: every five minutes, on another project, and soon after a branch moves. Keep the last repositories' issues so that switching back is instant. Write to GitHub only an issue's priority, labels, title and body, when asked to in its card, and show the change before GitHub is read again.

## Built from

Install `mods/issues/` and give it a block with `{ "mod": "issues" }`, as a child of the Files/Changes stack in a personal layout. It needs a signed-in `gh` on the machine holding the project. The agents come from `knownAgents()`, a tab from `tab.new` with the issue's text as the last argument of `argv`, and a worktree from Herdr's own `worktree` mod, opened as a dialog with `{ space, folder, branch, tab, argv }`. The menu is the mod itself opened as a popup with `{ menu }` in its props. What it chooses goes back to the panel through shared `issues.request`. In the full layout the block is optional: **Issues** in Power Tools Settings → Features shows and hides it.

## Watch out

Start no `git` or `gh` by itself while the panel is hidden or another app is in front, and none at all with the feature off. Leave control characters out of copied text, since it is pasted into a terminal. Put the keyboard's focus on an element that takes no clicks, or Enter acts twice. Keep the stored issues under the 1 MiB that a mod's store accepts. Ask before creating a label the repository doesn't have. Don't save a title or body that changed on GitHub after editing began (checked just before the write: GitHub can't make the write itself conditional), and write only the fields that changed. An agent takes an issue's text as instructions, and anyone can write an issue on a public repository: only a click may answer the question about an outsider's issue, never a key pressed twice. Show that question's text as plain text, exactly as the agent would get it, and send that very text after a yes. Ask the same question before copying an outsider's issue for an agent. Leave out of an agent's text what a person can't see: HTML comments outside code blocks, a link definition's title, and characters that draw nothing. Don't trust that filter alone: the question is what protects. When an outsider's description is cut, don't tell the agent to read the rest at the address. Pass the text as one argument only on macOS, Linux and WSL, where arguments stay as they are. On Windows an agent may be a batch file, which reads its arguments again as a command line: start the agent without the text there, copy the text and ask the person to paste it. Ask a machine for its agents only on a click or a key, since the check runs its shell. Cut a description after 6,000 characters, since the text is one argument of a command. The menu is another copy of the mod with a store of its own: give it the chosen agent's name in its props.

## Done when

Open a repository with issues that block each other and choose Flow. The blocked one is under Waiting on other issues, and the number after `waits on` goes to the other. Press `C` on an issue and paste it into the agent's prompt. Press `S` on an issue you wrote: choose an agent and New tab, and a tab named after the issue opens with the agent reading it. Press `S` on another: it starts at once. Hide the panel, change projects, and see no `gh` run until it shows again. Set a priority in a repository without priority labels: it asks first, then the issue moves to that group.
