# Git Diff

Review a branch, commit, stash, working tree, the change between two commits or one file's history beside the terminal. Mark a file viewed and move straight to the next unread change.

![A side-by-side diff with word highlights and a viewed file](preview.png)

## What you see

Put a file list with addition and deletion counts on the left and the patch on the right in the terminal's font size. Split working-tree files into staged and unstaged groups. Use syntax colors and distinct backgrounds for changed lines and words. Label the Unified, Split, Whole file and Wrap controls. Auto chooses two columns when the text fits and the file exists on both sides. Long lines wrap by default in both layouts. With wrapping off, both layouts scroll horizontally. In Split a single scrollbar moves both sides together, with the line numbers and divider fixed. Unified shows both line numbers.

## How it behaves

Click a file in the **Git Panel** to open or reuse the current tab's diff pane. J and K move through files, V marks viewed, S changes columns, W shows the whole file, and F opens the searchable file picker. The Files button hides or shows the file list in a wide pane. A narrow pane hides the list automatically. The filename opens the picker whenever the list is hidden. O opens the current file in **File Editor**. Make the lines a list that Tab goes to: the arrows, Page Up, Page Down, Home and End move a mark, Enter and Space do what a click on that line does, the letters keep working, and Escape gives the arrows back to the files. N and Shift+N mark the heading of the next and the previous hunk. A stages or unstages the hunk with the marked line, only while that line is on screen. Keep the green and red of a marked line visible. Show the hunk's line numbers and the function name Git supplies. Click a gap to expand its unchanged lines in groups of up to 80 and click Hide to collapse it. For uncommitted text changes, show **Stage hunk** or **Unstage hunk** in each eligible hunk's heading. Remember review progress across restarts and clear a working-tree tick when that file changes again.

A branch review compares the common ancestor of a chosen base with the branch tip. Mark the displayed revision reviewed to open only follow-up commits on the next visit. Keep the whole-branch view available, preserve still-identical file ticks, and show the whole comparison with an explanation after a history rewrite. Click a changed line for a saved note. Show its original revision and excerpt, retain outdated notes, and copy the selected, verified notes as a single message.

A file's history lists the commits that changed one file, newest first, in the place of the file list. Show each commit's subject, author and day, and whether it added, renamed or deleted the file. Open it with H or the clock above a file's diff, and from **Open history** in Git Panel, File Explorer and File Editor. A row shows what that commit changed in the file. J and K step to the older and the newer commit. Follow the file across renames and show the renaming commit as one diff of the lines it changed. Put uncommitted changes first when the file has any, against the last commit. Read the newest 100 commits, and further back as the list reaches its end. Show a back arrow, also on B, when the pane showed something else before. The same list toggle is labeled Commits in history. When the list is hidden, clicking the subject opens the commit picker. F finds a commit by subject, author or ID at any width.

Carry the Git panel’s bare repository through all reads, notes and hunk actions. Skip untracked files and recursive watches for an external worktree. Check its settings again before staging. Without a worktree, hide editor actions and keep checking for new commits in file history on the current branch.

## Built from

Install `mods/git-diff/` alongside the **Git Panel** package, which opens this view. The editor shortcut also needs **File Editor**. The panel sends `git-diff.open` with the tab, repository, machine, source, path and group. The pane says in `git-diff.shown`, by tab, which file it shows, so the panel can highlight it. Reuse a `git-diff` pane with matching tab props or split one beside the terminal. Run Git on the source machine, parse patch rows once per read and draw them in a virtual list. Read a file's history with `git log --follow --name-status -z`.

## Watch out

Keep commit, two-commit, branch and stash comparisons and a file's history read-only. Accept only full commit IDs for a commit, a stash and a two-commit comparison, and key a comparison's viewed marks by both. Check the checkout and exact patch before piping a single hunk to Git on the checkout's machine with `git apply --cached`. Keep mode changes separate from content edits. Limit the diff to 6,000 lines and bound word and syntax processing. Save the source, mode, wrap and list preferences and non-branch viewed marks in local storage. Share branch checkpoints, viewed blob pairs and notes by machine, checkout, branch and base. Key working-tree marks to changed content so switching context display does not clear them. A history request names a path and at most one full commit ID. Keep a row of a history only when its IDs are full commit IDs: a commit's subject can hold the separators of the log's format. Read more of a history as a longer list, never with `--skip`, which `git log --follow` counts before it keeps to the file. It lists no merge commits.

## Done when

Review two files, mark one viewed, and change it again from the terminal. Its tick clears. Switching between Unified and Split or revealing unchanged lines preserves ticks on the other files. In a narrow pane, wrap a long line in both layouts and check that the next numbered line starts below both sides. Stage one of two hunks in a file, then unstage it. The working file stays intact. Open the history of a renamed file from a commit's diff. The commit that renamed it shows only the lines it changed, older commits show under the old name, and B returns to the diff.
