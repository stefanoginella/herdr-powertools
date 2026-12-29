# Machine Stats

How busy each machine is, right under its name in the Spaces sidebar: CPU, GPU, RAM and disk, with power and temperature. This computer and every connected machine, on macOS, Linux and Windows, with nothing installed on the other machines.

![Machine Stats at the top of Spaces and after scrolling. The readings stay visible as the bars fade out.](images/machine-stats.webp)

## What the row shows

| Column | macOS | Linux | Windows |
|---|---|---|---|
| CPU | macmon, else `iostat` | `/proc/stat` | `typeperf` |
| GPU | macmon, else `ioreg` | `nvidia-smi` | `nvidia-smi` |
| RAM | macmon, else `vm_stat` | `/proc/meminfo` | `typeperf` |
| Disk | the data volume (`df`) | `/` (`df`) | the system drive (`typeperf`) |
| Power | macmon: the whole system | CPU package (RAPL) + NVIDIA GPU | CPU package (Intel RAPL) + NVIDIA GPU |
| Temperature | macmon: CPU | the CPU's sensor, else the GPU's | the NVIDIA GPU's |

CPU, GPU, RAM and the disk each have an icon, a figure and a thin load bar under it; rest the pointer on one for its name. Power and temperature are at the right of the machine's name, on the line above. On a very narrow sidebar the four columns become two lines, CPU and GPU over RAM and the disk. A figure is plain until it is high. A load's bar is blue, and figure and bar turn magenta from 70% and bright magenta from 85%; the disk's bar is grey, and turns with its figure from 85% and 95%. A CPU, RAM or disk figure a machine can't read shows as `–`, and its column stays. The GPU column is left out without an NVIDIA GPU on Linux or Windows, and power and temperature are left out when the machine can't tell them, as on a Mac without macmon. CPU+GPU power is not what the machine draws from the wall: the board, memory, drives, fans and the power supply's loss come on top.

On Linux and Windows with several NVIDIA GPUs, the row shows the average of the available loads. On Linux the temperature stays the CPU's when the machine can read it. Without it, and on Windows, it is the hottest GPU's. GPU power is the sum across devices. If a device lacks a power reading, only CPU power can contribute to the header.

With only this computer, the readings stay below **Spaces** as you scroll. Power and temperature sit beside **Spaces**. On a narrow sidebar they move below the heading.

With several machines, the name and readings of the machine at the top stay together. The next machine takes their place as its name reaches the top. Scrolling leaves your selected space unchanged.

The bars fade out as you scroll down through a machine’s spaces. The icons and numbers stay visible. Scroll back to the start of that machine to see the bars again. If the panel is too short to fit the header and one space, the whole list scrolls together.

## The detail card

Click a row for the detail card, and click outside it or press Escape to close it: a load bar for each figure, the uptime, and

| | macOS | Linux | Windows |
|---|---|---|---|
| CPU | chip name; P and E cores' clock and each core's load (macmon) | model, average clock, each core's load | model, clock now, each core's load |
| GPU | GPU clock and its share of unified memory (macmon) | NVIDIA name, clock, VRAM used / total | the same |
| RAM | used / total, free, swap | the same | the same, swap from the page file |
| Disks | every local volume: free, size, how full, SSD or HDD (`diskutil`) | every `/dev` disk but loops and `/boot`, SSD or HDD (`/sys/block/*/queue/rotational`) | every lettered drive, with its label, SSD or HDD (`Get-PhysicalDisk`) |

with the power split into CPU and GPU, and where the temperature comes from. The row keeps the system disk; the card lists every disk, the system one first, and the name the row's disk icon gives is HDD instead of SSD when the system disk spins. The CPU's name is asked once: on Linux and macOS with a machine's first read (and again when a new volume shows up), on Windows with the card's extras (below). Whether a disk is an SSD or an HDD is read each time on Linux; on a Mac it is asked on the first read and again when a new volume shows up; on Windows when collection starts, so a drive added later has no kind until you restart Herdr or turn Machine Stats off and back on. For the card's list only local disks are asked: a network share (NFS, SMB, CIFS) never is, so one that stops answering can't hold up the read. The row's own disk figure is the system disk's, as it always was, wherever `/` is mounted from. On a Mac, APFS volumes that share a container count as one disk.

With several GPUs, click the row to see each device by its `nvidia-smi` index, with load, VRAM used and total in GiB, temperature and power. Different models have their names beside their readings. Scroll the list on machines with many devices. A missing reading shows as `–`. If only two of three loads are available, `Avg 2/3` marks their average. The card shows combined VRAM only when every device reports it.

On Windows the card's extras (the CPU's name, each drive's kind, label and size, the page file's size) take a few seconds to ask, so they are asked on their own, right after a read, once the row has its first figures. No read waits for them: the card shows them from the read after they came (up to a Stats refresh later), and a call that fails, takes too long or brings only some of them is tried again ten minutes on.

While names are hidden ([Hide Names](hide-names.md)), a connected machine's card is titled "Remote" (this computer's stays "This computer"), its name in the **Choose machines** dialog and in Machine Stats' own panel is made up, and no name in a disk's path or label is drawn. When two connected machines would share a made-up name, they get a number in name order (`bastion`, `bastion 2`, …), the same in both places, so each row can be told apart without showing a real name; a made-up name or number that matches any connected machine's real name is skipped too. What stays names no one: `/`, a Windows drive's letter, and a first folder every Unix has (`/mnt`, `/media`, `/home`, `/Volumes`…). A home folder with its account is `~`, the account leaves a Linux removable disk's `/media/<account>/<label>`, and every other part of a path, like a drive's label, is a made-up name: `/home/<account>/Storage/blue` reads like `~/Archive/Clients`, and `/mnt/<a client's name>` like `/mnt/Prototypes`. On one card a name gets the same made-up one wherever it comes, and two different names never share one. A failed read says no more than that it failed.

On a Mac, [macmon](https://github.com/vladkens/macmon) (`brew install macmon`) reads temperature and power without `sudo`. Without it the row has CPU, GPU, RAM and disk.

## Linux CPU power

Linux reads the CPU's power from its energy counter, `/sys/class/powercap/intel-rapl:0/energy_uj`. Many distributions keep it to root, since its readings can tell something about other workloads on the machine ([Intel's note](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/advisory-guidance/running-average-power-limit-energy-reporting.html)). The package reads it only when the account already can, and never asks for more rights: otherwise that machine's row has no CPU power (an NVIDIA GPU's still shows).

## Choosing which machines show stats

If you hide every machine, the standalone panel tells you how to open the chooser again. If only remote machines are selected, the panel tells you when they are all offline or their first readings are pending.

Press **Ctrl+Shift+M**, or open **Machine Stats: choose machines…** from the command palette, to see **This computer** and all saved machines, including offline ones. You can change their checkboxes before they reconnect.

Untick a machine to hide it. Its row disappears at once. Herdr clears its figures and stops checking it. Other machines keep updating. A read already on its way for a machine you hide is dropped. If you show it again before that detect/read has ended, the fresh check waits for the old detect/read to finish first, so the machine isn't asked twice at once — even if you turned the **Machine Stats** switch off and back on in between. A Windows card-details query still running from before the hide only holds off asking those details again; it doesn't hold up the fresh read. Tick it again to read and show it from scratch: its cached setup, schedule and card extras are discarded, so it doesn't inherit an old failure backoff, even if you hid and showed it again before the next refresh. The choice is saved and applies wherever the rows are drawn, in the Spaces sidebar and in Machine Stats' own panel, where a hidden **This computer** has no row at all; hiding through the chooser clears that machine's saved figures too, even when no collector is running. With more than five machines the dialog's list scrolls and shows its scrollbar in its own lane, keeping the rows clear of it; use the mouse wheel, the scrollbar, Up and Down, or Home and End to reach the first or last machine (on macOS Fn+Left and Fn+Right work as Home and End). While names are hidden, the chooser draws made-up names for connected machines, still tied to their real ones, and numbers any collisions so every row can be told apart; Machine Stats' own panel uses the same labels. It works independently of the **Machine Stats** switch, which turns all collection off.

## When it reads

Every 10 seconds, and only while Herdr is the active window. **Stats refresh** in **[Power Tools Settings](powertools-settings.md) → Features** makes it 30 or 60 seconds. Turn **Machine Stats** off there to remove the rows and stop the timer and all local and remote checks. Power Tools discards any readings still on the way. Turning it back on starts fresh.

If you switch layouts during a read, Machine Stats starts a fresh read when you return to Power Tools. This also applies to the extra details on a Windows machine's card.

Each machine is read on its own, so a slow one holds no other row back. A read that brought only some of CPU, RAM and disk shows `–` for the rest. A connected machine whose read fails keeps its last figures, dimmed, and is asked less often until it answers again (up to every 5 minutes). A machine that isn't connected has no row: its header already says so (asleep, for one). Hide Names applies: a failed read's message, which can name the machine, isn't shown.

## Limits

- When collection starts, Machine Stats asks Windows for counter names in its display language. The counter lookup has been tested on English and Russian Windows, and an earlier version on German Windows. Tests simulate Japanese, Chinese and Russian counter names and encodings.
- Windows needs admin rights for the CPU's temperature, so the temperature there is the GPU's. The CPU's power comes from Intel's counter, which most AMD processors don't have.
- Linux CPU power needs `/sys/class/powercap/intel-rapl:0/energy_uj` to be readable by the account (above).
- On Linux, a suspended NVIDIA GPU is left asleep, since `nvidia-smi` would wake it: its figures are gone until something else wakes it. With several NVIDIA GPUs, none is read while one of them is suspended.
- The figures are saved with Herdr's state, and a row shows none more than three minutes old: removed, or before a restart's first read, the package leaves no old sample on screen.
- Tried on macOS with a Windows 11 machine connected, Ubuntu in WSL, and a native Ubuntu 20.04.6 remote with Intel integrated graphics. An automated check also verified local readings in Herdr on Russian Windows 11.

## In your own layout

Give the collector a block, 0 px tall, anywhere that is always in the layout: `{ "mod": "machine-stats", "props": { "headless": true } }`. `spaces-sidebar` then draws the rows. In a layout without `spaces-sidebar`, give the block a real size and leave out `headless`: it draws every machine itself. Its `interval` prop sets the seconds between reads when you have no saved **Stats refresh** choice.

[Back to the tour](../README.md#machine-stats)
