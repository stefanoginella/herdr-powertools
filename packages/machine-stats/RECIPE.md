# Machine Stats

See how busy each machine is, right under its name in the Spaces sidebar: CPU, GPU, RAM and disk, with power and temperature. It works the same for this computer and for every connected machine, on macOS, Linux and Windows, and installs nothing on them.

![Machine Stats](preview.png)

## What you see

Under each machine header of the Spaces sidebar, one row: four columns, CPU, GPU, RAM and SSD, each a muted label over a semibold percentage, then a right-aligned column with power (`16W`) over temperature (`47°`). Every line is 11 px, the machine header's size, so the labels and the power share one line and the percentages and the temperature the next. Load colors come from the theme: `ansi4` under 70%, `ansi5` from 70% and `ansi13` from 85%, kept apart from the yellow and red of Working and Needs you. The disk figure is in the foreground color. With only this computer there is no machine header, so the row brings its own label, drawn as a header is: the monitor icon and "This computer".

A CPU, RAM or SSD figure a machine can't read shows as `–`, and its column stays. The GPU column is left out without an NVIDIA GPU on Linux or Windows, and power and temperature are left out when the machine can't tell them, as on a Mac without macmon. On a Linux machine whose CPU energy counter is kept to root, there is no CPU power: the package never asks for admin rights. A read that brought only some of CPU, RAM and disk shows `–` for the rest. Hover a row for the OS, the figures, where the temperature comes from and the power split into CPU and GPU. While names are hidden, a failed read says no more than that.

## How it behaves

While `layoutOptions().machine_stats` is false, cancel the timer, clear shared readings and discard pending results. Restart on the next enabled draw.

The figures come every 10 s by default, and only while Herdr is the active window. Settings > Look has two options of the Power Tools layout: **Machine stats** (on by default) and **Stats refresh** (10, 30 or 60 s). Turned off, the row goes and nothing is read. Each machine is read on its own: a slow machine holds no other row back, and a connected machine whose read keeps failing is asked less often, doubling up to 5 minutes, with its last figures dimmed. A machine that isn't connected has no row, since its header already shows its state. The rail draws no row.

## Built from

A collector, the mod `machine-stats` in a 0 px block of the sidebar column with props `{"headless": true}`, and a few lines in `spaces-sidebar` that draw `stats-row.js` under each machine header from shared state `machine-stats`, `{ machines: { "": {...}, "<machine>": {...} } }`. The collector decides a machine's OS once (`uname -s` through `sh`, else `cmd /c ver`) and then asks it with that OS's commands only, through `exec(..., { on })`: on macOS and Linux one POSIX `sh` script printing `key=value` lines (macmon when installed, else `iostat`, `ioreg` and `vm_stat`; on Linux `/proc/stat`, `/proc/meminfo`, hwmon, RAPL, `df` and `nvidia-smi`); on Windows `typeperf` and `nvidia-smi`, with one PowerShell call per session for the RAM size and the system drive. This computer's script goes through `sh()` from `sh.js`. Shared state is written only when a figure as drawn changes, and once a minute besides: each machine's figures carry `at`, and `currentStats()` in `stats-row.js` drops those older than three minutes, so a sample saved with Herdr's state never shows as current after the collector is gone. Without `headless`, the mod draws its own panel of every machine, for layouts without this sidebar.

## Watch out

Every `setShared` redraws every mod: compare what is drawn, rounded, before writing. Shell arithmetic on a value read from a file ends the script when the file is empty, losing every figure after it: do numbers in `awk`. `top -l 2` costs about 0.9 s of CPU on a Mac and PowerShell about 0.75 s on Windows, whose own start then shows in the load and power it reads; `iostat` and `typeperf` don't. The package asks for no admin rights anywhere: Linux CPU power is read only when the counter is already readable. Windows counters are asked by their English names, and typeperf leaves out a counter it doesn't know: on a Windows in another language those figures stay empty. CPU+GPU power is not the wall's: the board, RAM, drives, fans and the power supply's loss come on top. The layout's switch hides the collector's block with `set`, so the layout loads without this package.

## Done when

The row shows under "This computer" and under a connected machine, with figures that move with the machine's load. With Herdr in the background nothing is read. Turning Machine stats off removes the rows and stops the reads; Stats refresh changes the pace without a restart. A failed read on a connected machine dims its last figures, and they come back to full color when it answers again; disconnecting a machine removes its row and forgets its figures, even with Herdr in the background, and drops a read of it still under way, so when it reconnects its row comes back with its next read, not with old figures. The collector looks at the machine list once a second: a disconnect shorter than that can go unseen.
