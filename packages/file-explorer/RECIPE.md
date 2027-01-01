# File Explorer

Browse project files with file-type icons and Git change indicators. Open a file in the editor, start a project search, or manage files with drag and drop and the right-click menu.

![The file tree and a file's action menu](preview.png)

## What you see

Use the Files tree in the side panel. Give files and folders Material Icon Theme icons, fade ignored entries and mark folders containing Git changes with a dot whose tooltip says what changed. Highlight the file shown in the tab's editor or its enclosing collapsed folder. Right-clicking blank space targets the project folder.

Fade the folder name and icon when the enclosing repository ignores a nested Git checkout. Show a full-color Git badge alongside them. Use the nested checkout's Git status for its children when expanded.

## How it behaves

Click a folder to fold it. Single-click a file to open it temporarily in **File Editor** while the tree keeps the keyboard, or double-click to keep it open and type in it by default. For local files with an extension chosen in Power Tools Settings, wait for the double-click interval before opening a single-click preview. A second press cancels the preview and a double-click opens only the system default app. Enter always keeps the file in the editor. Alt-click opens it on the editor's other side. Arrow keys navigate the focused tree, Enter opens the selection, Space or M opens the row's right-click menu and Escape returns to the pane. After Escape or a choice in a menu opened with the keyboard, the tree has the keyboard again. A click beside that menu leaves the keyboard with what was clicked. Show the bound keys of New file, New folder, Rename, Copy path, Copy relative path and the Trash at the right end of their menu rows. Option+Cmd+N, Shift+Option+Cmd+N and F2 open the name dialog for a new file, a new folder and a rename at the keyboard's row, while the tree has the keyboard. An explicit reveal expands the editor file’s ancestors, scrolls it into view and focuses its row. A tree drop moves the entry, a terminal drop pastes the quoted path and a Finder drop copies in the files. Offer New file, New folder, Rename and Duplicate on local and remote projects. Show available external apps and the desktop file manager for local items on macOS, Linux and Windows. Offer them for the project in the menu of the header and of blank space, and in a row's menu only when the keyboard opened it. Offer the Finder clipboard and Trash on macOS. Offer **Copy path** and **Copy relative path** (under the folder shown) everywhere, local and remote, as text on the clipboard with a toast, and the folder shown's Copy path on blank space; Option+Cmd+C and Shift+Option+Cmd+C copy the selected entry's while the tree has the keyboard. Cmd-click (Ctrl-click off macOS) toggles a row in a selection and Shift-click or Shift+Up/Down selects a range in row order; these only select. A drag from a selected row moves all of them (a folder selected with its contents moves once), checked whole first, and pastes all their paths in a terminal; right-click on one offers Copy, Copy path, Copy relative path and Trash for all of them. Cmd+Backspace in the tree sends the selection, else the keyboard's row, to the Trash at once. Cmd+Z reverses the last move, rename or Trash, all of a selection at once, for five minutes in the same folder.

When **Git Diff** is installed, offer **Open diff** for changed and untracked files. Open or reuse the tab’s diff pane with the selected file and its checkout. Start with unstaged changes if the file has both staged and unstaged changes. Offer **Open history** for a file Git has, changed or not, to list the commits that changed it in the same pane. Leave it out for new and ignored files.

On macOS, check for a local file or folder of the same kind at the same absolute path as the single remote item selected. Only on a match, end the menu with **Local copy on this Mac**. Offer **Reveal in Finder** for both and **Open with default app** for files only. Check the path and type again before launching locally. If the check fails, report **Local copy unavailable**. Keep double-clicks and file operations on the remote machine.

## Built from

Install `mods/file-explorer/` and merge its shortcuts: undo in `global`, and the two path copies, the delete key, New file, New folder and Rename in `mod:file-explorer`. Set the personal layout's existing `files` block to `file-explorer`. Install **File Editor** for opening files, **Git Diff** for Open diff and Open history, and **Project Search** for the lens and Find in folder. Use Herdr file watches, `exec` on the target machine, and Git for change marks. The bundled SVGs and their license are inside the mod. Route changes requested by short-lived menus through the visible panel.

Read optional `external-apps.json` beside `keys.json`. The shared `apps` array orders presets and custom launchers. Default to available VS Code and Obsidian, plus TextEdit on macOS. Use the operating system’s default app and file manager for the standard actions. [Settings and examples](../../docs/external-apps.md)

## Watch out

Refuse a destination that already exists. Move to Trash without asking, with a toast naming what went and the undo key. Where there is no Trash (Linux, WSL, another machine), offer Delete permanently… after a red question, with the paths as script arguments, and nothing to undo. A release outside the tree ends a drag. Handle a Finder drop before the corresponding mouse release so it cannot trigger an earlier move. The global Cmd+Z binding also takes that shortcut while the terminal has focus.

## Done when

Drag a file into another folder and undo it. A duplicate gets an unused copy name. Dropping a path onto a terminal leaves the file where it was. An externally edited file updates its tree markers when Herdr becomes active again. Copy relative path on a file in a subfolder pastes as its path under the folder shown, and Copy path as its full path.

An ignored nested checkout shows a faded folder name and icon with a bright Git badge while folded. Expand it and check that its tracked files are at full brightness and its own ignored files are faded. Repeat with a linked worktree.
