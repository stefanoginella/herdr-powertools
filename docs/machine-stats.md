# Machine Stats

How busy each machine is, right under its name in the Spaces sidebar: CPU, GPU, RAM and disk, with power and temperature. This computer and every connected machine, on macOS, Linux and Windows, with nothing installed on the other machines.

![The Spaces sidebar with a row of CPU, GPU, RAM and SSD figures, power and temperature under This computer](images/machine-stats.webp)

## What the row shows

| Column | macOS | Linux | Windows |
|---|---|---|---|
| CPU | macmon, else `iostat` | `/proc/stat` | `typeperf` |
| GPU | macmon, else `ioreg` | `nvidia-smi` | `nvidia-smi` |
| RAM | macmon, else `vm_stat` | `/proc/meminfo` | `typeperf` |
| SSD | the data volume (`df`) | `/` (`df`) | the system drive (`typeperf`) |
| Power | macmon: the whole system | CPU package (RAPL) + NVIDIA GPU | CPU package (Intel RAPL) + NVIDIA GPU |
| Temperature | macmon: CPU | the CPU's sensor, else the GPU's | the NVIDIA GPU's |

Figures go blue under 70%, magenta from 70% and bright magenta from 85%. A CPU, RAM or SSD figure a machine can't read shows as `–`, and its column stays. The GPU column is left out without an NVIDIA GPU on Linux or Windows, and power and temperature are left out when the machine can't tell them, as on a Mac without macmon. Hover the row for the exact figures, where the temperature comes from and the power split into CPU and GPU. CPU+GPU power is not what the machine draws from the wall: the board, memory, drives, fans and the power supply's loss come on top.

With only this computer there is no machine header in the sidebar, so the row comes under a "This computer" label of its own.

On a Mac, [macmon](https://github.com/vladkens/macmon) (`brew install macmon`) reads temperature and power without `sudo`. Without it the row has CPU, GPU, RAM and disk.

## Linux CPU power access

Many distributions keep the CPU's energy counter (`/sys/class/powercap/intel-rapl:0/energy_uj`) to root. When it is, and the machine has `/usr/bin/sudo`, the power figure in that machine's row becomes a button: `W`, or the GPU's watts (`20W`, say) with an NVIDIA GPU. Without `sudo` there is no button. Clicking it opens a tab on that machine that asks for the administrator's password once. Nothing happens until you click.

The grant lets that one account read that one counter, through `sudo -n /bin/cat`, and nothing else. It survives reboots. To revoke it, an administrator removes `/etc/sudoers.d/herdr-rapl-<uid>`. The account can also stop the reads by removing `~/.config/herdr-powertools/machine-stats-rapl`, the opt-in marker the collector looks for before it calls `sudo`.

## When it reads

Every 10 seconds, and only while Herdr is the active window. **Stats refresh** in **Settings → Look**, among the Power Tools layout's options, makes it 30 or 60 seconds. **Machine stats** there turns it off: the rows go and nothing is read.

Each machine is read on its own, so a slow one holds no other row back. A connected machine whose read fails keeps its last figures, dimmed, and is asked less often until it answers again (up to every 5 minutes). A machine that isn't connected has no row: its header already says so (asleep, for one). Hide Names applies: a failed read's message, which can name the machine, isn't shown.

## Limits

- Windows counters are read by their English names. On a Windows in another language, those figures stay empty.
- Windows needs admin rights for the CPU's temperature, so the temperature there is the GPU's. The CPU's power comes from Intel's counter, which most AMD processors don't have.
- Linux CPU power needs a readable `/sys/class/powercap/intel-rapl:0/energy_uj`, or the one-time grant above. Each read then runs `sudo -n`, which many systems log.
- Tried on macOS with a Windows 11 machine connected, Ubuntu in WSL, and a native Ubuntu 20.04.6 remote with Intel integrated graphics. Running Herdr itself on Windows remains untested.

## In your own layout

Give the collector a block, 0 px tall, anywhere that is always in the layout: `{ "mod": "machine-stats", "props": { "headless": true } }`. `spaces-sidebar` then draws the rows. In a layout without `spaces-sidebar`, give the block a real size and leave out `headless`: it draws every machine itself. Its `interval` prop sets the seconds between reads when the layout has no **Stats refresh** option.

[Back to the tour](../README.md#machine-stats)
