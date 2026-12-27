# Quick Actions

Save the commands you use in a project and open them with Alt+Q. Run a test suite in a new tab or follow a background job’s output from the picker.

![Quick Actions picker with saved commands for a demo project](preview.png)

## What you see

Place a terminal icon in a 34 px block in the status row, with the key that is bound at the end of its tooltip. It opens an 820 px wide dialog, as tall as its list up to 640 px; the form and the output are 640 px. Show the target machine and folder under the title, then a search field and a list of named actions. Each row shows its script source, where it runs, any project filter, and controls to run, favorite, edit or delete it. **Run** is the primary button in the selected row, which Enter runs, and a secondary one in the others.

## How it behaves

Open the picker from the status bar, the command palette or Alt+Q. Search by name, select with Up or Down and press Enter to run. Favorites sort first. In an empty list, **Add 2 examples** saves Git status and DDEV project details. **New action…** opens the form for an inline script or a local script file. An action can ask for confirmation or prompt for values before it runs. The trash icon asks before it deletes an action. Esc goes from the form back to the list, and asks first when the draft was changed. It goes from a job’s output back to the list or to the form that opened it, and from the question before a run back to the list. In the form, Tab goes around through the fields, buttons, icons and variables. The script field keeps Tab for an indent, so what comes after it is reached with Shift+Tab from the other end. In the list, Tab reaches the buttons and the job states of the selected row, Cmd+N (Ctrl+N on Windows) opens the empty form and Cmd+E (Ctrl+E) edits the selected action.

Run foreground actions in a named tab in the originating space and folder. For a background action, show the job’s status, output and Stop control in the picker. The default background timeout is 30 minutes. With Power Tools Settings installed, the header gear opens the script folder and timeout preferences. **Write with an agent** starts the chosen local agent when the user asks for help authoring a script.

## Built from

Mount the launcher in a custom layout’s status row.

```json
{ "id": "quick-actions-status", "type": "block", "size": { "px": 34 }, "content": { "mod": "quick-actions", "props": { "part": "status" } } }
```

Merge the package’s Alt+Q binding for `mod.open:quick-actions`, and its section `mod:quick-actions` with the keys of `quick-actions.new` and `quick-actions.edit`. Let these two act only in the list: in the form they would drop the draft. The dialog manages the action list. The status copy remembers the last focused terminal, handles `quick-actions.run-<id>` shortcuts and tracks jobs. Store presets in `data/quick-actions.json`, and expanded scripts and output under `data/quick-actions/`. Launch foreground runs through `herdr-app do tab.new` and background runs through `hc run`. For a remote terminal, copy the expanded script to its machine with `hc put` first.

Adapted from PowerMods Quick Actions. [Upstream source](https://github.com/dougcunha/herdr-mods/tree/93c58b5a7d0b3ab7564c45e9ecad68cc1e10cc7c/quick-actions-app) · [MIT license](mods/quick-actions/LICENSE)

## Watch out

Capture the terminal, machine, space, tab and folder when the picker opens. Recheck the target and project filter before launch. If the terminal closes, moves or changes directory, ask the user to reopen the picker. Quote each template value for the selected interpreter so paths with spaces remain one argument. Use expected-text writes when saving presets so a stale dialog cannot overwrite newer edits. Give the dialog no height in `mod.json`: a height there is a fixed height, and Herdr fits a dialog to its root only without one. Cap the root itself at 640 px. Herdr binds Escape to `overlay.close` in every dialog, before any `on_key_down`: the form, the output and the question before a run take that action with `on_action`. They get it only while the keyboard is in them, so bind Tab there and in the questions: Herdr's own Tab leaves them all. A task begun in `render()` that builds states (the question's fields) waits `cx.sleep(0)` first, not a plain `await`.

## Done when

In a project terminal, save a foreground action that prints the working directory. Run it with Alt+Q and Enter. A named tab should open in the same space and print the original folder. Run it again as a background action and read the folder in the picker’s output. Reopen the picker and confirm the saved action is still there.
