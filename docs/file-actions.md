# File Explorer

Browse and manage project files in the Files panel. The tree shows file-type icons and Git change indicators. Single-click a file to preview it in the editor. Double-click the file or press Enter to keep it open. Alt-click it to open it on the editor's other side, beside the file shown. [File Editor](file-editor.md)

![The Files panel with file type icons, a nested checkout's Git badge, change marks and a right-click menu](images/file-actions.webp)

*The Files panel with a file's right-click menu and a Git badge on `demo-checkout`.*

- **Icons.** Each file and folder has an icon from Material Icon Theme. Ignored entries are faded. A bright Git badge on a faded folder identifies a nested checkout that its enclosing repository ignores. The files inside follow the nested checkout's own Git ignore rules. [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme)
- **The file in the editor:** the file the tab's editor shows is highlighted in the tree. When it is inside a closed folder, that folder is highlighted instead.
- **Changes in folders.** A folder shows a dot for modified, added or removed files in its repository. Expand a nested checkout to see its own change marks. The dot is green when everything inside is new, red when everything is removed or something is in conflict, and otherwise the color of a modified file.
- **Open Diff.** Right-click a changed file to open it in the tab’s [Git Diff viewer](git-diff.md). If the file has both staged and unstaged changes, it opens at the unstaged changes. This also works for new untracked files and changed files in nested checkouts.
- **Open History.** Right-click a file Git has to see the commits that changed it, newest first, in the tab’s [Git Diff viewer](git-diff.md#a-files-history). It is there for changed and unchanged files, also in nested checkouts, and not for new or ignored files, which no commit changed.
- **Open elsewhere.** Right-click a local file or folder to open it in an available external app or show it in your desktop’s file manager. A file can also open in its default app. Set which named apps appear in [External apps](external-apps.md).
- **Open the project:** the same menu ends with the project, and right-clicking the header or the room under the list shows the project and what the folder shown takes: a new file, a new folder, a paste.
- **New file or folder:** right-click, New File or New Folder, and name it. It is made in the folder you clicked, next to the file you clicked, or in the top folder when you clicked the header or the room under the list. A new file opens in the editor.
- **Rename:** right-click, Rename. The name is selected without its extension.
- **Duplicate:** right-click, Duplicate. The copy is named as Finder names it: `notes copy.md`, then `notes copy 2.md`.
- **Delete:** right-click, Move to Trash. It asks first, and the file can be put back from the Trash.
- **Move:** drag a file or a folder onto a folder to put it in, onto a file to put it next to that file, or under the list for the top folder. Its name follows the pointer while you drag, and a toast says where it went.
- **To a terminal:** drag a file or a folder onto a terminal to paste its path there, quoted and without Enter: a quick way to hand a file to an agent. Nothing is moved.
- **Undo:** Cmd+Z takes back the last move, rename or Trash, once, and a toast says what it did. A trashed file comes back out of the Trash. It is for slips: it works for five minutes, while the panel still shows the same folder. After a duplicate, a copy or a new file or folder there is nothing to take back.
- **From Finder:** drop files or folders from Finder onto a folder, onto a file for that file's folder, or under the list for the top folder. They are copied: the originals stay where they are.
- **Add Files…:** right-click, Add Files…, and pick them in the system's file picker. They are copied in the same way.
- **Browse with the keyboard.** Click a folder or move focus to Files with pane navigation. Use ↑ and ↓ to move, → to expand a folder or enter its first child, ← to fold it or move to its parent, and Enter to open the selected entry. Escape returns to the pane.
- **Reveal the active file.** Click the target beside the search button, or choose **Reveal Active File in Files** from the editor’s command palette. This opens its ancestor folders, scrolls the row into view and puts the keyboard in the tree. The file must be inside the folder Files is showing.
- **Search:** the lens in the header goes to the [search panel](project-search.md), and right-clicking a folder offers Find in Folder.
- **To and from the clipboard:** right-click, Copy puts a file or a folder on the clipboard, for Cmd+V in Finder; Paste copies in what was copied in Finder, or here. Dragging out to Finder is not possible: Herdr's file drag stays inside its window.
- **Copy Path and Copy Relative Path:** right-click a file or a folder to put its path on the clipboard as text: the full path, or the path under the folder Files shows (`src/app.js`), as Search's menu copies them. Right-clicking the header or the room under the list offers Copy Path for the folder shown. With the keyboard in Files, Option+Cmd+C and Shift+Option+Cmd+C copy the selected entry's path and relative path, as in VS Code's explorer. A toast shows what was copied. Unlike Copy, these work everywhere, also for a folder on a connected machine, where the path is the one on that machine.

Nothing is ever overwritten: a new file or folder, a rename, a move, a copy or a paste onto a name that exists is refused.

The panel notices changes on disk as they happen, and waits while Herdr is in the background: it catches up when you come back. In a big repository it reads git less often after a slow read.

External apps and reveal work on the computer running Herdr. The clipboard, **Add Files…**, desktop drops and the Trash work on macOS and Windows: on Windows the menu says **Move to Recycle Bin**, the file goes to the Recycle Bin and undo (Alt+Shift+Z) brings it back (on a drive with no Recycle Bin, such as a network drive or a USB stick, it is refused rather than deleted for good), and Copy and Paste go through File Explorer's clipboard (Ctrl+V there). On Windows the path keys are Alt+Shift+C (Copy Path) and Alt+Shift+R (Copy Relative Path); the relative path has `/` between its parts, and the full path is the folder shown as Windows names it followed by that relative path, the same as Search copies. For a folder on a connected machine, the menu offers New File, New Folder, Rename, Duplicate, Copy Path and Copy Relative Path. Drag still moves and undo reverses a move or rename.

Undo is the command `file-explorer.undo`, bound in `keys.json` under `global` so that it works while the keyboard is in a terminal, which is where it is after a drag. It works while the Files panel is shown. Two things follow from binding it there: terminal programs no longer receive Cmd+Z, and a Cmd+Z pressed by habit within those five minutes takes back the last file action. Text fields, such as the rename dialog, keep their own undo.

Copy Path and Copy Relative Path are the commands `file-explorer.copy-path` and `file-explorer.copy-relative-path`, bound in `keys.json` under `mod:file-explorer`: they work only while the keyboard is in Files, on the entry it has selected, and copy nothing otherwise.

---

[Back to the README](../README.md)
