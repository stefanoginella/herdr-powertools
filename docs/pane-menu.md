# Equalize panes

Right-click a terminal or agent in a split tab and choose **Equalize panes** below **Zoom**. It gives each pane in that tab an equal share of the available space, including File Editor and Git Diff. Each pane keeps its position and content. For example, when two panes are stacked beside a single pane, the stacked pair gets about two-thirds of the width. Divider gaps and rounding can make the areas differ slightly.

![Equalize panes below Zoom in an agent’s right-click menu](images/pane-menu.webp)

If the tab is zoomed, **Equalize panes** shows the full tab after resizing. When right-clicks go to the terminal program, Shift+right-click opens the Herdr menu.

While [Agent Sleep](agent-sleep.md) is on, the menu also has **Sleep agent** for an agent and **Resume agent** for a sleeping one.

The Power Tools layout uses this menu on Herdr 0.1.21 and later. To use it in another personal layout, install `pane-menu` and set the layout root’s `"terminal_menu"` to `"pane-menu"`.

[Back to the README](../README.md)
