# Git Diff

A pane beside the terminals for reading a change, opened by clicking a file in the [Git panel](git-panel.md): of what is not committed, of a commit, of a stash, of a branch comparison, or of what changed between two commits. It also shows [one file's history](#a-files-history), commit by commit. One a tab; the next file clicked shows in the same pane.

![The diff pane with its file list and a changed function](images/git-diff.webp)

*An uncommitted change side by side, with the changed words marked and one file ticked as viewed. The names in the pictures are made up.*

- **Unified and Split.** Use the header or press `S` to switch. Auto uses Split when both columns fit and Unified for new or deleted files. Unified shows both line numbers.
- **Images.** Click a changed PNG, JPEG, GIF or WebP to see **Before** and **After** with their pixel dimensions. Choose **Slider** to compare both versions in the same frame. Drag the divider or click anywhere on the image to reveal Before on the left and After on the right. Split puts them side by side and Unified stacks them. Press `S` to cycle through the available views. An added or deleted image shows its one available version. Each preview accepts up to 5 MiB and 40 megapixels. Working images can be in subfolders even when the worktree is `/`. Git Diff skips working images reached through symbolic links. The viewer uses the built-in image tools on macOS and ImageMagick 7 for other desktops or formats those tools cannot read.
- **Wrap.** Long lines wrap by default in both layouts. Click **Wrap** above the diff or choose **Git Diff: Toggle line wrap** in the command palette. The pane remembers your choice. With wrapping off, scroll sideways to read long lines. In Split, a horizontal scrollbar moves both code columns together and keeps the line numbers and center divider in place.
- **Code and word highlights.** Added lines have a green background and removed lines have a red one. Changed words get a stronger tint. When an accent or part of a joined emoji changes, the tint covers the whole glyph. Syntax colors identify keywords, strings, comments and numbers in common code formats.
- **Hunks and context.** Each hunk shows its starting line numbers and function name when Git provides one. Click a gap to show its unchanged lines in groups of up to 80. Click **Hide** to collapse that gap. Press `W` or click **Whole file** to see the whole diff with context.
- **Files.** The list shows additions and deletions per file and groups uncommitted changes into staged and unstaged. Click **Files** in the header to hide or show the list in a wide pane. The pane remembers your choice. Narrow panes hide the list automatically. Click the filename when the list is hidden, or press `F` at any width, to search the changed files. `J` and `K`, the arrows, and the mouse's forward and back buttons move between files.
- **The lines from the keyboard.** Press Shift+Tab from the pane, or Tab past the buttons, to go to the lines of the diff. The marked line is highlighted. ↑ and ↓ move it, Page Up and Page Down by a screen, Home and End to the first and the last line. Enter or Space does what a click there does: stage or unstage the hunk of a heading, show or hide the unchanged lines of a gap, write a note on a changed line of a branch review. `N` and `Shift+N` go to the next and the previous hunk, from anywhere in the pane. `A` stages or unstages the hunk with the marked line, while that line is on the screen. The other letters work there too. Escape goes back, and the arrows change the file again.
- **Stage or unstage a hunk.** In the uncommitted changes view, click **Stage hunk** or **Unstage hunk** in its header, or mark the hunk with `N` and press `A`. Git updates the index and keeps your working file as it is. Return to the changes view to stage individual hunks after looking at the whole file. Use the Git panel to stage an untracked or binary file.
- **Viewed:** `V`, or the **Mark viewed** button, ticks the file and goes to the next one not viewed. On a ticked file the button says **Viewed** with a check mark, and takes the tick away. The header counts them. A tick on an uncommitted file goes away when the file changes again.
- **Two commits:** select two commits in the Git panel's graph (click, then Shift-click or Cmd-click) and click a file. The header names both by their short IDs, the older one first, and the file list, the views and the ticks work as for one commit. The ticks belong to that pair of commits. The header says **Separate lines of history** when neither commit leads to the other.
- **To the editor:** `O`, or the pencil, opens the file as it is now in the [editor](file-editor.md), at the first changed line for an uncommitted file.

Uncommitted changes refresh as files change while Herdr is active, less often after a slow read. Commit, stash, branch and two-commit comparisons are read-only, and so is a file's history. The shortcuts work while the pane has the keyboard. The diff displays up to 6,000 patch lines.

![A slider reveals the earlier sunset illustration on the left and the revised night scene on the right](images/image-diff.webp)

For [bare repositories](git-panel.md#bare-repositories), Git Diff uses the repository selected by the Git panel. An external worktree shows tracked files only. You can stage individual hunks and open the live files in File Editor. A bare repository opened without a worktree shows committed files and their history. An open file history on the current branch still refreshes when new commits arrive. Open a worktree to edit the files.

## A file's history

![One file's history: its three commits listed beside what the newest one changed in it](images/file-history.webp)

The commits that changed one file, newest first, in the place of the file list. Each row has the commit's subject, its author and its day, and says when the commit added, renamed or deleted the file. Click a row to see what that commit changed in the file, in the same Unified and Split views.

- **Ways in.** In this pane, the clock above a file's diff, or `H`: the history of the file shown, at the commit you were reading, or at the last one before it that changed the file. **Open history** is also in a file's menu in the [Git panel](git-panel.md), in the menu of a file Git has in [Files](file-actions.md), and in a tab's menu in the [editor](file-editor.md).
- **From one commit to the next.** `J`, the down arrow and the mouse's forward button go to the older commit. `K`, the up arrow and the back button go to the newer one. The bar above the diff names the commit shown, with its short ID, author and time, and its place in the list.
- **Renames.** The history goes on past a rename. The commit that renamed the file says **Renamed**, the bar says what the file was called before, and the diff shows only the lines that commit changed. Older commits are read under the old name.
- **Uncommitted changes.** When the file has changes that are not committed, staged or not, they are the first row, compared with the last commit. To stage one of its hunks, open the file from the Git panel's uncommitted changes.
- **Long histories.** The newest 100 commits are read first. Scrolling to the end of the list, **Load older commits**, or `J` on the last row reads further back, up to 3,000 commits.
- **Commit list.** Click **Commits** in a wide pane to hide or show the list. Click the subject above the diff when the list is hidden, or press `F` at any width, to find a commit by its subject, author or the start of its ID.
- **Back.** A history opened from another diff has an arrow at the start of its header. Click it, or press `B`, to go back to what the pane showed before.

A history is read from the checked-out commit. Opened from a commit that it doesn't lead back to, such as one on another branch, the list starts at that commit and has no row for uncommitted changes. A merge commit is never a row, even when the merge itself changed the file: Git lists none when it follows a file across renames. There are no viewed ticks. A new commit and a change to the file show in an open history the way uncommitted changes refresh. `O` opens the file as it is now, under the name it has now.

## Review a branch

![Branch comparison showing the base, commit range and review controls](images/branch-review.webp)

In the Git panel’s Refs view, right-click the branch you want to read, choose **Review branch…**, then choose a base branch. Type to filter, use the arrow keys to highlight a match, and press Enter. The repository header’s menu offers the same action for the current branch. The viewer shows the committed changes from the common ancestor to the reviewed tip. The two short commit IDs identify the exact comparison. **Refresh** reads both branch tips again, using refs available on the repository’s machine.

- **Mark this revision reviewed** remembers the displayed tip. Opening the branch again, or refreshing it after more commits, shows the follow-up changes. **Show whole branch** and **Since my last review** switch between the two ranges. If the original tip is outside the new history or the common ancestor moved, the viewer explains why it opened the whole branch.
- **Viewed** applies to the file’s content and mode on both sides. Files whose diff stays identical keep their ticks. Reading a follow-up for a file you previously marked viewed brings its whole-branch tick up to date. A file you skipped initially still needs its original changes reviewed.
- Click an added or removed line to write feedback. A split row with changes on both sides lets you choose the side. **Save note** keeps its path, original revision, side, line, excerpt and feedback. **Notes…** lists these drafts for this checkout, branch and base, including after a restart. A note follows its line only when its context matches one changed line. Ambiguous or missing lines are marked outdated.
- In **Notes…**, tick the feedback to include and choose **Copy review notes**. The copy names the branch, the base and the pinned tip. Outdated or unverified notes stay in the list. **Remove** deletes a saved note.

You can bind `git-diff.next`, `git-diff.prev`, `git-diff.viewed`, `git-diff.mode`, `git-diff.wrap`, `git-diff.whole`, `git-diff.edit`, `git-diff.files`, `git-diff.toggle-list`, `git-diff.history` and `git-diff.back` in `keys.json`. Use `git-diff.unified`, `git-diff.split`, `git-diff.slider` or `git-diff.auto` to choose a layout directly.

---

[Back to the README](../README.md)
