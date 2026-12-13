# Equalize Panes

Right-click a terminal in a split tab to give all its panes an equal share of the tab. It works with agents, shells, editors and diffs.

![Equalize panes in the terminal right-click menu](preview.png)

## What you see

Keep the pane menu’s theme, icons, shortcut hints and usual actions. Put **Equalize panes** below **Zoom** when the clicked terminal belongs to a tab with two or more panes.

## How it behaves

Every pane keeps its position. Give each side of a split a share proportional to how many panes it holds. Show the full tab when the action is selected from a zoomed pane. Keep Up, Down, Enter and Escape working in the menu.

## Built from

Adapt Herdr 0.1.21’s terminal menu. Set the layout root’s `terminal_menu` to `pane-menu`. Read the owning Core’s `herdr-app` layout document through `hc connect` and apply the weights with explicit `layout.resize` commands.

## Watch out

Match the layout document’s pane IDs and order against the active tab before applying any weights. Core document IDs are local to the owning machine. Qualify remote pane and split IDs before sending app commands.

## Done when

Put a terminal beside two stacked panes, including a mod pane. Choose **Equalize panes** and check that all three take up about the same area.
