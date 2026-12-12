// What each machine is asked, and how its answer becomes numbers. No Herdr imports, so
// `node --test` runs it (parse.test.mjs).
//
// Every reader returns the same shape, with null for what the machine can't tell:
//   { os, cpu, gpu, ram, disk, temp, tempFrom, watts, wattsFrom, cpuW, gpuW, more }
// Percentages are 0..100, temp in °C, power in W. `watts` is the headline number; `cpuW` and
// `gpuW` are its parts where the machine reports them. `more` is what the hover card adds (see
// `emptyMore`): names, clocks, per-core load, and used and total sizes in bytes.

// Tells the OS: "Darwin", "Linux", or "MINGW64_NT-..." (Git's sh on Windows).
export const UNAME = "uname -s";

// macOS and Linux: one POSIX sh script, key=value lines. Every read is guarded: an empty or
// missing file prints nothing for its key and the script goes on (shell arithmetic on an empty
// value would end it, losing every value after it).
//
// macOS uses macmon (brew install macmon) when it's there: CPU/GPU load, RAM, temperature and
// power without sudo, ~0.07 s of CPU. Without it: iostat for CPU (no process walk, unlike
// `top -l 2`, which costs ~0.9 s of CPU), ioreg for the GPU and vm_stat for RAM; no temp or power.
//
// Run with "full" as $1 (the collector's first read of a machine), it also prints what doesn't
// change: the CPU's name and whether the disk is an SSD or an HDD (diskutil costs ~0.06 s of CPU).
export const SH = String.raw`
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/sbin"
full=$1
disk() { df -kP "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); if ($5 != "") print "disk="$5; printf "disk_total_kb=%.0f\ndisk_free_kb=%.0f\n", $2, $4}'; }
milli() { [ -r "$2" ] && awk -v k="$1" 'NF && $1 ~ /^-?[0-9]+$/ {printf "%s=%.1f\n", k, $1/1000; exit}' "$2" 2>/dev/null; }
nv() {
  command -v nvidia-smi >/dev/null 2>&1 || return 0
  nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,power.draw,name,clocks.gr,memory.used,memory.total --format=csv,noheader,nounits 2>/dev/null \
    | head -1 | awk -F', *' 'NF>=7 {print "gpu="$1; print "gpu_temp="$2; print "gpu_power="$3; print "gpu_name="$4; print "gpu_mhz="$5; print "vram_used_mb="$6; print "vram_total_mb="$7}'
}
case "$(uname -s 2>/dev/null)" in
Darwin)
  echo os=mac
  if [ -d /System/Volumes/Data ]; then vol=/System/Volumes/Data; else vol=/; fi
  if [ "$full" = full ]; then
    printf 'cpu_name=%s\n' "$(sysctl -n machdep.cpu.brand_string 2>/dev/null)"
    diskutil info "$vol" 2>/dev/null | awk -F': *' '/Solid State/{print "disk_kind=" ($2 ~ /Yes/ ? "SSD" : "HDD"); exit}'
  fi
  sysctl -n kern.boottime 2>/dev/null | awk -v now="$(date +%s)" '{gsub(",", "", $4); if ($4 > 0) printf "uptime=%.0f\n", now - $4}'
  if command -v macmon >/dev/null 2>&1; then
    echo "macmon=$(macmon pipe -s 1 -i 400 2>/dev/null | head -1)"
  else
    iostat -n 0 -c 2 -w 1 2>/dev/null | awk 'END{if (NF >= 3) print "cpu="$1+$2}'
    ioreg -r -d 1 -c IOAccelerator 2>/dev/null | sed -n 's/.*"Device Utilization %"=\([0-9]*\).*/gpu=\1/p' | head -1
    vm_stat 2>/dev/null | awk -v ps="$(sysctl -n hw.pagesize)" -v mem="$(sysctl -n hw.memsize)" '
      /Pages active/{a=$3} /Pages wired down/{w=$4} /occupied by compressor/{c=$5}
      END{if (mem > 0) printf "ram=%.1f\nram_used_kb=%.0f\nram_total_kb=%.0f\n", 100*(a+w+c)*ps/mem, (a+w+c)*ps/1024, mem/1024}'
    sysctl -n vm.swapusage 2>/dev/null | awk '{t=$3; u=$6; sub("M", "", t); sub("M", "", u); if (t > 0) printf "swap_used_kb=%.0f\nswap_total_kb=%.0f\n", u*1024, t*1024}'
  fi
  disk "$vol"
  # Every local volume: the data volume (shown as /) and each /dev disk under /Volumes. Only local
  # volumes are asked, picked from mount's list (which asks no volume): a network share that
  # stopped answering would block df, and the whole read with it. APFS volumes of one container
  # share its space, so one stands for it (the data volume for its own: Recovery, say, is left
  # out). Which container is told by its name ("disk3" of /dev/disk3s5), not by equal sizes: two
  # reads of a busy disk's free space differ. A volume's name can hold anything but a newline
  # ("slot|one", "a  b", "Backup (old)", "end|", "new\name"): a line of mount's list is
  # "<device> on <path> (<options>)", cut at its ends, and the name is never split, never given
  # to echo (which reads "\n" as a newline) and never read back from df.
  # The list comes as two lines a volume: its container (or its device), then its path.
  seen=" "
  while IFS= read -r key && IFS= read -r m; do
    case "$seen" in *" $key "*) continue;; esac
    set -- $(df -kP "$m" 2>/dev/null | awk 'NR==2 && $1 ~ /^\/dev\// {print $2, $4}')
    [ $# -eq 2 ] || continue
    seen="$seen$key "
    k=
    if [ "$full" = full ]; then
      k=$(diskutil info "$m" 2>/dev/null | awk -F': *' '/Solid State/{print ($2 ~ /Yes/) ? "SSD" : "HDD"; exit}')
    fi
    [ "$m" = "$vol" ] && m=/
    printf 'vol=%s|%s|%s|%s\n' "$1" "$2" "$k" "$m"
  done <<VOLS
$(mount 2>/dev/null | awk -v vol="$vol" -v n=0 '/^\/dev\/[^ ]* on \/.* \([^()]*\)$/ {
  o=$0; sub(/^.* \(/, ", ", o); sub(/\)$/, ",", o); if (o !~ /, local,/) next
  m=$0; sub(/^\/dev\/[^ ]* on /, "", m); sub(/ \([^()]*\)$/, "", m)
  if (m != vol && m !~ /^\/Volumes\//) next
  d=$1; sub(/^\/dev\//, "", d); if (o ~ /^, apfs,/) sub(/s[0-9]+(s[0-9]+)?$/, "", d)
  if (m == vol) first=d; else { key[n]=d; path[n++]=m }
} END { print (first == "" ? "-" : first); print vol; for (i=0; i<n; i++) { print key[i]; print path[i] } }')
VOLS
  ;;
*)
  echo os=linux
  cpus() { awk '/^cpu/{printf "%s %.0f %.0f\n", $1, $2+$3+$4+$5+$6+$7+$8+$9, $5+$6}' /proc/stat 2>/dev/null; }
  rapl=/sys/class/powercap/intel-rapl:0/energy_uj
  # CPU power only when this account can read the counter already: most distributions keep it
  # root-only, and the mod doesn't change that (docs/machine-stats.md, "Linux CPU power").
  energy() { [ -r "$rapl" ] && cat "$rapl"; }
  s1=$(cpus); e1=$(energy 2>/dev/null)
  sleep 1
  s2=$(cpus); e2=$(energy 2>/dev/null)
  # The whole CPU ("cpu") and each core ("cpu0"...), from the two samples. The list is joined with
  # "sep": BusyBox awk reads "c (...)" as a call of a function c, and gave no cores at all.
  printf '%s\n%s\n' "$s1" "$s2" | awk 'NF==3 {
    if (!($1 in t)) { t[$1]=$2; i[$1]=$3; next }
    dt=$2-t[$1]; di=$3-i[$1]; v=(dt>0) ? 100*(dt-di)/dt : 0
    if ($1 == "cpu") { if (dt>0) printf "cpu=%.1f\n", v } else { c=c sep sprintf("%.0f", v); sep="," }
  } END { if (c != "") print "cores="c }'
  cat /sys/devices/system/cpu/cpu[0-9]*/cpufreq/scaling_cur_freq 2>/dev/null \
    | awk '$1>0 {s+=$1; n++} END{if (n) printf "cpu_mhz=%.0f\n", s/n/1000}' | grep . \
    || awk -F': *' '/^cpu MHz/{s+=$2; n++} END{if (n) printf "cpu_mhz=%.0f\n", s/n}' /proc/cpuinfo 2>/dev/null
  awk '{printf "uptime=%.0f\n", $1}' /proc/uptime 2>/dev/null
  if [ "$full" = full ]; then
    awk -F': *' '/^(model name|Model)/{print "cpu_name="$2; exit}' /proc/cpuinfo 2>/dev/null
    dev=$(df -P / 2>/dev/null | awk 'NR==2{print $1}')
    b=$(basename "$(readlink -f "$dev" 2>/dev/null || echo "$dev")")
    for f in "/sys/class/block/$b/queue/rotational" "/sys/class/block/$b/../queue/rotational"; do
      [ -r "$f" ] && { awk '{print "disk_kind=" ($1 == "1" ? "HDD" : "SSD")}' "$f"; break; }
    done
  fi
  echo "$e1 $e2" | awk 'NF==2 && $2>=$1 {printf "cpu_power=%.1f\n", ($2-$1)/1e6}'
  awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} /^SwapTotal:/{st=$2} /^SwapFree:/{sf=$2}
    END{if (t) printf "ram=%.1f\nram_used_kb=%.0f\nram_total_kb=%.0f\n", 100*(1-a/t), t-a, t; if (st > 0) printf "swap_used_kb=%.0f\nswap_total_kb=%.0f\n", st-sf, st}' /proc/meminfo 2>/dev/null
  for h in /sys/class/hwmon/hwmon*; do
    case "$(cat "$h/name" 2>/dev/null)" in
      coretemp|k10temp|zenpower|cpu_thermal|soc_thermal) milli cpu_temp "$h/temp1_input" && break;;
    esac
  done
  milli zone_temp /sys/class/thermal/thermal_zone0/temp
  disk /
  # Every local disk: /dev devices, no loop (snaps), nothing under /boot, each device once, and
  # only where it is mounted on a folder (in a container the host's disk is mounted on single
  # files, /etc/hosts say). The mounts come from /proc/mounts and only those are asked: df with
  # no paths asks every mount, and an NFS or CIFS one that stopped answering would block it, and
  # the whole read with it. A mount's name can hold anything but a newline: it is kept as
  # /proc/mounts has it (its \040 for a space undone), never split, never given to echo (which
  # reads "\n" as a newline) and never read back from df (which prints a tab as "?").
  seen=" "
  while IFS= read -r m; do
    [ -d "$m" ] || continue
    set -- $(df -kP "$m" 2>/dev/null | awk 'NR==2 && $1 ~ /^\/dev\// && $1 !~ /^\/dev\/loop/ {print $1, $2, $4}')
    [ $# -eq 3 ] || continue
    case "$seen" in *" $1 "*) continue;; esac
    seen="$seen$1 "
    b=$(basename "$(readlink -f "$1" 2>/dev/null || echo "$1")"); k=
    for f in "/sys/class/block/$b/queue/rotational" "/sys/class/block/$b/../queue/rotational"; do
      [ -r "$f" ] && { k=$(awk '{print ($1 == "1") ? "HDD" : "SSD"}' "$f"); break; }
    done
    printf 'vol=%s|%s|%s|%s\n' "$2" "$3" "$k" "$m"
  done <<MOUNTS
$(awk '$1 ~ /^\/dev\// && $1 !~ /^\/dev\/loop/ && $2 !~ /^\/boot(\/|$)/ {
  m=$2; gsub(/\\040/, " ", m); gsub(/\\011/, "\t", m); gsub(/\\134/, "\\", m); print m
}' /proc/mounts 2>/dev/null)
MOUNTS
  nv
  ;;
esac
`;

// Windows, every poll: typeperf (one sample, ~0.3 s of CPU) and nvidia-smi (~0.05 s), not
// PowerShell (~0.75 s, whose own start shows up in the CPU load and power it reads).
// typeperf takes counter names only in the Windows display language, and rejects them all when it
// knows none ("No valid counters"). These are the English names: WIN_ONCE asks Windows for each
// one's local name (PdhAddEnglishCounter), and winCounters() hands typeperf those.
export const WIN_COUNTERS = [
  // Every core and the total: "(0,3)" is group 0, core 3; "(_Total)" is the whole CPU.
  "\\Processor Information(*)\\% Processor Utility",
  // The base clock, and the share of it the cores run at now (over 100 under turbo).
  "\\Processor Information(_Total)\\Processor Frequency",
  "\\Processor Information(_Total)\\% Processor Performance",
  "\\Memory\\Available Bytes",
  // Every drive: the system drive for the row, every lettered one for the card.
  "\\LogicalDisk(*)\\% Free Space",
  "\\LogicalDisk(*)\\Free Megabytes",
  "\\Paging File(_Total)\\% Usage",
  "\\System\\System Up Time",
  // Intel RAPL, CPU package, in mW. No admin needed; absent on most AMD CPUs.
  "\\Energy Meter(RAPL_Package0_PKG)\\Power",
];

// The local names, by Windows itself: PdhAddEnglishCounter takes an English path on any language,
// and after a first collection PdhGetCounterInfo gives the path as this Windows names it. Not a
// table of our own: it knows every language and every counter set, and the names that read the
// same in English across counter sets ("Power"). A counter this machine doesn't have comes back
// empty. A path with "(*)" that PDH won't take is asked with "(_Total)" and given its "*" back.
// About 0.2 s, once per session (compiling the C#); in a try, so a PowerShell that can't load it
// (Constrained Language Mode) keeps the English names, as before.
const PDH_LOCAL = String.raw`using System; using System.Runtime.InteropServices;
public static class HerdrPdh {
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQueryW(string s, IntPtr u, out IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounterW(IntPtr q, string p, IntPtr u, out IntPtr c);
  [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhGetCounterInfoW(IntPtr c, bool e, ref uint n, IntPtr b);
  [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr q);
  static string Ask(string path) {
    IntPtr q, c;
    if (PdhOpenQueryW(null, IntPtr.Zero, out q) != 0) return null;
    try {
      if (PdhAddEnglishCounterW(q, path, IntPtr.Zero, out c) != 0) return null;
      PdhCollectQueryData(q);
      uint n = 0;
      PdhGetCounterInfoW(c, false, ref n, IntPtr.Zero);
      if (n == 0) return null;
      IntPtr b = Marshal.AllocHGlobal((int)n);
      try {
        if (PdhGetCounterInfoW(c, false, ref n, b) != 0) return null;
        /* PDH_COUNTER_INFO_W: six 4-byte fields, two DWORD_PTRs, then szFullPath. */
        return Marshal.PtrToStringUni(Marshal.ReadIntPtr(b, 24 + 2 * IntPtr.Size));
      } finally { Marshal.FreeHGlobal(b); }
    } finally { PdhCloseQuery(q); }
  }
  public static string Local(string path) {
    string p = Ask(path);
    if (p == null && path.Contains("(*)")) { p = Ask(path.Replace("(*)", "(_Total)")); if (p != null) p = p.Replace("(_Total)", "(*)"); }
    return p;
  }
}`;

// Windows, asked once per machine, what the row needs: the system drive, the installed RAM
// (typeperf has available memory but no total) and the local name of each of WIN_COUNTERS.
// -ErrorAction Stop: without it a failed Get-CimInstance still exits 0 (tried on Windows 11),
// and the RAM size would be kept empty; with it the exit code is 1 and the call is asked again.
export const WIN_ONCE = [
  // Windows PowerShell writes to a pipe in the console's OEM code page (850 on a German one),
  // which turns the "ü" of a local counter name or a drive label into U+FFFD: UTF-8 instead,
  // with no BOM to stick to the first key.
  "[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false",
  'Write-Output "drive=$env:SystemDrive"',
  'Write-Output ("ram_total=" + (Get-CimInstance Win32_ComputerSystem -ErrorAction Stop).TotalPhysicalMemory)',
  // counter_0= ... the local name of each of WIN_COUNTERS, in order (empty when it has none).
  `try { Add-Type -TypeDefinition '${PDH_LOCAL.replace(/\n\s*/g, " ")}' -ErrorAction Stop; $i = 0; foreach ($p in @(${WIN_COUNTERS.map((c) => `'${c}'`).join(", ")})) { Write-Output ("counter_" + $i + "=" + [HerdrPdh]::Local($p)); $i++ } } catch {}`,
].join("; ");

// The hover card's extras, a call of their own after WIN_ONCE, allowed to fail: the CPU's name,
// each drive's kind (SSD or HDD), label and size, and the page file's size. Loading the Storage
// module (Get-PhysicalDisk, Get-Partition, Get-Volume) can take seconds on a cold machine or one
// with many disks; if this call times out, the row still has its drive and RAM size. Each part is
// in a try: one of them failing doesn't fail the rest.
export const WIN_EXTRA = [
  // Windows PowerShell writes to a pipe in the console's OEM code page, which turns a drive
  // label's letters past ASCII into "?" or U+FFFD: UTF-8 instead, with no BOM to stick to the
  // first key.
  "[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false",
  'try { Write-Output ("cpu_name=" + ((Get-CimInstance Win32_Processor -ErrorAction Stop | Select-Object -First 1).Name).Trim()) } catch {}',
  'try { $n = (Get-Partition -DriveLetter $env:SystemDrive[0] -ErrorAction Stop).DiskNumber; Write-Output ("disk_kind=" + (Get-PhysicalDisk -ErrorAction Stop | Where-Object DeviceId -eq "$n" | Select-Object -First 1).MediaType) } catch {}',
  // Each lettered drive's kind and label, for the card's disk list.
  'try { $pd = @{}; Get-PhysicalDisk -ErrorAction Stop | ForEach-Object { $pd["$($_.DeviceId)"] = $_.MediaType }; Get-Partition -ErrorAction Stop | Where-Object DriveLetter | ForEach-Object { Write-Output ("kind_" + $_.DriveLetter + "=" + $pd["$($_.DiskNumber)"]) } } catch {}',
  'try { Get-Volume -ErrorAction Stop | Where-Object DriveLetter | ForEach-Object { Write-Output ("label_" + $_.DriveLetter + "=" + $_.FileSystemLabel); Write-Output ("size_" + $_.DriveLetter + "=" + $_.Size) } } catch {}',
  'try { Write-Output ("swap_total_mb=" + (Get-CimInstance Win32_PageFileUsage -ErrorAction Stop | Measure-Object AllocatedBaseSize -Sum).Sum) } catch {}',
].join("; ");

/**
 * The counters for typeperf: the local names WIN_ONCE found (`once.counters`), less those this
 * machine doesn't have; the English names when it found none (an older answer, or PDH failed).
 */
export const winCounters = (once) => (once?.counters ? once.counters.filter(Boolean) : WIN_COUNTERS);

export const TYPEPERF_TAIL = ["-sc", "1"];
export const NVIDIA_ARGS = ["--query-gpu=utilization.gpu,temperature.gpu,power.draw,name,clocks.gr,memory.used,memory.total", "--format=csv,noheader,nounits"];

export const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const first = (...pairs) => pairs.find(([v]) => v != null) ?? [null, null];
const clamp = (v) => (v == null ? null : Math.min(100, Math.max(0, v)));
const KB = 1024, MB = 1024 ** 2;
const bytes = (v, unit) => { const n = num(v); return n == null ? null : n * unit; };
const list = (v) => (v ? String(v).split(",").map(num).filter((n) => n != null).map(clamp) : null);
const name = (v) => (v && String(v).trim() && !/^\[?N\/A\]?$/i.test(String(v).trim()) ? String(v).trim() : null);
const kind = (v) => (/^(SSD|SCM)$/i.test(v ?? "") ? "SSD" : /^HDD$/i.test(v ?? "") ? "HDD" : null);

/**
 * What the hover card adds, all null when a machine can't tell it. Sizes are bytes, clocks MHz.
 * `cores` is each core's load (0..100) on Linux and Windows; on a Mac with macmon `clusters` has
 * the performance and efficiency cores instead: [{ label: "P", mhz, cores: [load...] }].
 * `gpuMem` is the GPU's share of a Mac's unified memory. `uptime` is in seconds. `disks` is every
 * local disk, the system one first: [{ mount: "/" or "C:", label, kind: "SSD" | "HDD" | null, total, free }].
 */
export const emptyMore = () => ({
  cpuName: null, cpuMHz: null, cores: null, clusters: null,
  gpuName: null, gpuMHz: null, vramUsed: null, vramTotal: null, gpuMem: null,
  ramUsed: null, ramTotal: null, swapUsed: null, swapTotal: null,
  diskTotal: null, diskFree: null, diskKind: null, disks: null, uptime: null,
});

// The system disk first, then by mount; `system` marks it (the row's disk figure is its own), and
// none is marked when the list doesn't have it (a container's overlay root, say).
const sortDisks = (disks, system) => (disks.length
  ? disks.map((d) => ({ ...d, system: d.mount === system }))
    .sort((a, b) => (a.system ? -1 : b.system ? 1 : a.mount.localeCompare(b.mount)))
  : null);

/** Power from its parts: [sum, what it counts], e.g. [85.2, "CPU+GPU"]; [null, null] with neither. */
export function parts(cpuW, gpuW) {
  const named = [[cpuW, "CPU"], [gpuW, "GPU"]].filter(([v]) => v != null);
  if (!named.length) return [null, null];
  return [named.reduce((a, [v]) => a + v, 0), named.map(([, n]) => n).join("+")];
}

/** `uname -s` output to an OS: "mac", "linux", "windows" (Git's sh), or null. */
export function osFromUname(text) {
  const s = String(text ?? "").trim();
  if (/^Darwin/.test(s)) return "mac";
  if (/^Linux/.test(s)) return "linux";
  if (/^(MINGW|MSYS|CYGWIN)/i.test(s)) return "windows";
  return null;
}

/** The SH script's answer. */
export function parseSh(text) {
  const kv = {};
  const vols = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    if (key !== "vol") { kv[key] = line.slice(i + 1).trim(); continue; }
    // vol=<total kB>|<free kB>|<kind>|<mount>, the mount last and as it came (not trimmed),
    // since it can hold anything: "|", a space at its end.
    const [total, free, k, ...mount] = line.slice(i + 1).split("|");
    if (num(total) > 0 && mount.length) vols.push({ mount: mount.join("|"), label: null, kind: kind(k), total: num(total) * KB, free: (num(free) ?? 0) * KB });
  }
  const out = {
    os: kv.os ?? null, cpu: clamp(num(kv.cpu)), gpu: clamp(num(kv.gpu)), ram: clamp(num(kv.ram)), disk: clamp(num(kv.disk)),
    cpuW: num(kv.cpu_power), gpuW: num(kv.gpu_power),
  };
  const more = {
    ...emptyMore(),
    cpuName: name(kv.cpu_name), cpuMHz: num(kv.cpu_mhz), cores: list(kv.cores),
    gpuName: name(kv.gpu_name), gpuMHz: num(kv.gpu_mhz),
    vramUsed: bytes(kv.vram_used_mb, MB), vramTotal: bytes(kv.vram_total_mb, MB),
    ramUsed: bytes(kv.ram_used_kb, KB), ramTotal: bytes(kv.ram_total_kb, KB),
    swapUsed: bytes(kv.swap_used_kb, KB), swapTotal: bytes(kv.swap_total_kb, KB),
    diskTotal: bytes(kv.disk_total_kb, KB), diskFree: bytes(kv.disk_free_kb, KB),
    diskKind: kind(kv.disk_kind), disks: sortDisks(vols, "/"), uptime: num(kv.uptime),
  };
  out.more = more;
  let temp = first([num(kv.cpu_temp), "CPU"], [num(kv.zone_temp), "CPU"], [num(kv.gpu_temp), "GPU"]);
  let watts = parts(out.cpuW, out.gpuW);
  if (kv.macmon) {
    try {
      const j = JSON.parse(kv.macmon);
      if (j.cpu_usage_pct != null) out.cpu = clamp(j.cpu_usage_pct * 100);
      if (Array.isArray(j.gpu_usage)) out.gpu = clamp(j.gpu_usage[1] * 100);
      if (j.memory?.ram_total) out.ram = clamp((100 * j.memory.ram_usage) / j.memory.ram_total);
      temp = first([num(j.temp?.cpu_temp_avg), "CPU"], [num(j.temp?.gpu_temp_avg), "GPU"]);
      watts = first([num(j.sys_power), "system"], [num(j.all_power), "chip"]);
      out.cpuW = num(j.cpu_power);
      out.gpuW = num(j.gpu_power);
      // Each cluster's clock and its cores' load. Newer macmon has cpu_tiers; older has the two.
      const tiers = Array.isArray(j.cpu_tiers) ? j.cpu_tiers.map((x) => [x.label, x.freq_mhz, x.cores])
        : [["P", j.pcpu_freq_mhz ?? j.pcpu_usage?.[0], j.pcpu_cores], ["E", j.ecpu_freq_mhz ?? j.ecpu_usage?.[0], j.ecpu_cores]];
      const clusters = tiers
        .filter(([, , cores]) => Array.isArray(cores) && cores.length)
        .map(([label, mhz, cores]) => ({ label: String(label ?? "?"), mhz: num(mhz), cores: cores.map((c) => clamp(num(c.scaled_ratio ?? c.active_ratio) * 100)) }))
        .sort((a, b) => (a.label === "P" ? -1 : b.label === "P" ? 1 : 0));
      if (clusters.length) more.clusters = clusters;
      more.gpuMHz = num(j.gpu_freq_mhz ?? j.gpu_usage?.[0]);
      more.gpuMem = num(j.gpu_mem_in_use);
      if (j.memory?.ram_total) { more.ramUsed = num(j.memory.ram_usage); more.ramTotal = num(j.memory.ram_total); }
      if (j.memory?.swap_total) { more.swapUsed = num(j.memory.swap_usage); more.swapTotal = num(j.memory.swap_total); }
      if (num(j.uptime) != null) more.uptime = num(j.uptime);
    } catch { /* a cut line: keep what the rest said */ }
  }
  out.temp = temp[0]; out.tempFrom = temp[1];
  out.watts = watts[0]; out.wattsFrom = watts[1];
  return out;
}

/**
 * WIN_ONCE's answer: { drive: "C:", ramTotal, cpuName, diskKind, swapTotal, kinds, labels, sizes, counters }
 * (null for what's missing; kinds, labels and sizes in bytes by "D:"; counters the local name of
 * each of WIN_COUNTERS, null for one this machine doesn't have).
 */
export function parseWinOnce(text) {
  const kv = {};
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const drive = /^[A-Za-z]:$/.test(kv.drive ?? "") ? kv.drive.toUpperCase() : null;
  // kind_D=HDD, label_D=Backup, size_D=<bytes>: each lettered drive's.
  const kinds = {}, labels = {}, sizes = {};
  for (const [k, v] of Object.entries(kv)) {
    if (/^size_[A-Za-z]$/.test(k) && num(v) > 0) sizes[`${k[5].toUpperCase()}:`] = num(v);
    const m = /^(kind|label)_([A-Za-z])$/.exec(k);
    if (m && m[1] === "kind" && kind(v)) kinds[`${m[2].toUpperCase()}:`] = kind(v);
    if (m && m[1] === "label" && name(v)) labels[`${m[2].toUpperCase()}:`] = name(v);
  }
  // counter_N=<local path>, one per WIN_COUNTERS; all of them or none.
  const counters = WIN_COUNTERS.map((_, i) => kv[`counter_${i}`]);
  const found = counters.every((c) => c != null) && counters.some(Boolean) ? counters.map((c) => c || null) : null;
  return { drive, ramTotal: num(kv.ram_total), cpuName: name(kv.cpu_name), diskKind: kind(kv.disk_kind), swapTotal: bytes(kv.swap_total_mb, MB), kinds, labels, sizes, counters: found };
}

// One CSV line, quoted fields.
function csv(line) {
  const out = [];
  const re = /"((?:[^"]|"")*)"|([^,]+)|(?<=,)(?=,|$)/g;
  for (const m of line.matchAll(re)) out.push((m[1] ?? m[2] ?? "").replace(/""/g, '"'));
  return out;
}

// "\\HOST\Object(instance)\Counter" -> { object, instance (or null), counter }, the HOST optional.
function split(path) {
  const m = /^(?:\\\\[^\\]+)?\\([^\\(]+)(?:\(([^)]*)\))?\\(.+)$/.exec(path);
  return m && { object: m[1], instance: m[2] ?? null, counter: m[3] };
}
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
// typeperf writes its header in the console's OEM code page whatever the code page is set to, so
// past ASCII its letters read back as U+FFFD: compared with every such letter as one.
const fold = (s) => String(s ?? "").toLowerCase().replace(/[^\x00-\x7f]/g, "?");
const alike = (a, b) => fold(a) === fold(b);

// typeperf's header names columns as this Windows does ("\\HOST\Arbeitsspeicher\Verfügbare
// Bytes"): each back to its English name, by the local names typeperf was given (`local`, in
// WIN_COUNTERS' order), so the parser reads every language alike. The instance stays: "_Total",
// "C:" and core numbers aren't translated.
function english(names, local) {
  if (!local) return names;
  const pairs = WIN_COUNTERS.map((en, i) => [split(en), local[i] ? split(local[i]) : null]).filter(([, l]) => l);
  return names.map((n, i) => {
    const h = i > 0 ? split(n) : null;
    if (!h) return n;
    // The exact name first; else the name with its non-ASCII letters folded (see `fold`).
    const match = (eq) => pairs.find(([, l]) => eq(l.object, h.object) && eq(l.counter, h.counter)
      && (l.instance === "*" || same(l.instance, h.instance)));
    const hit = match(same) ?? match(alike);
    if (!hit) return n;
    const en = hit[0];
    return `\\${en.object}${h.instance == null ? "" : `(${h.instance})`}\\${en.counter}`;
  });
}

/**
 * typeperf's answer: the header names each column ("\\HOST\Memory\Available Bytes"), and the
 * first data line holds the sample. Columns are matched by their counter's name, since typeperf
 * leaves out counters it doesn't know. Returns { cpu, availBytes, diskFree, cpuW }.
 */
export function parseTypeperf(text, drive = "C:", local = null) {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => l.startsWith('"'));
  const head = lines.findIndex((l) => l.startsWith('"(PDH-CSV'));
  const none = { cpu: null, availBytes: null, diskFree: null, cpuW: null, cores: null, cpuMHz: null, diskFreeMB: null, pagingPct: null, uptime: null, drives: null };
  if (head < 0 || !lines[head + 1]) return none;
  const names = english(csv(lines[head]), local);
  // A Windows that writes "19,4" for 19.4 (typeperf follows the regional format on some).
  const values = csv(lines[head + 1]).map((v) => (/^-?\d+,\d+$/.test(v) ? v.replace(",", ".") : v));
  const pick = (re) => {
    const i = names.findIndex((n) => re.test(n));
    return i > 0 ? num(values[i]) : null;
  };
  const mW = pick(/\\Energy Meter\([^)]*\)\\Power$/i);
  // Each core, in group and core order (typeperf sorts "0,10" before "0,2").
  const cores = [];
  names.forEach((n, i) => {
    const m = /\\Processor Information\((\d+),(\d+)\)\\% Processor Utility$/i.exec(n);
    if (m && i > 0 && num(values[i]) != null) cores.push([+m[1], +m[2], clamp(num(values[i]))]);
  });
  cores.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // Each lettered drive's % free and free MB ("HarddiskVolume5" and "_Total" are left out).
  const drives = new Map();
  names.forEach((n, i) => {
    const m = /\\LogicalDisk\(([A-Za-z]:)\)\\(% Free Space|Free Megabytes)$/i.exec(n);
    if (!m || i === 0 || num(values[i]) == null) return;
    const d = drives.get(m[1].toUpperCase()) ?? {};
    d[/%/.test(m[2]) ? "pct" : "mb"] = num(values[i]);
    drives.set(m[1].toUpperCase(), d);
  });
  const sys = drives.get(String(drive).toUpperCase()) ?? {};
  const base = pick(/\\Processor Information\(_Total\)\\Processor Frequency$/i);
  const perf = pick(/\\Processor Information\(_Total\)\\% Processor Performance$/i);
  return {
    cpu: pick(/\\Processor Information\(_Total\)\\% Processor Utility$/i),
    availBytes: pick(/\\Memory\\Available Bytes$/i),
    diskFree: sys.pct ?? null,
    cpuW: mW == null ? null : mW / 1000,
    cores: cores.length ? cores.map((c) => c[2]) : null,
    cpuMHz: base != null && perf != null ? (base * perf) / 100 : base,
    diskFreeMB: sys.mb ?? null,
    drives: drives.size ? [...drives].map(([letter, d]) => ({ letter, pct: d.pct ?? null, mb: d.mb ?? null })) : null,
    pagingPct: pick(/\\Paging File\(_Total\)\\% Usage$/i),
    uptime: pick(/\\System\\System Up Time$/i),
  };
}

/**
 * nvidia-smi's answer ("9, 42, 26.89, NVIDIA GeForce RTX 3090, 210, 1140, 24576"): { gpu, gpuTemp,
 * gpuW, gpuName, gpuMHz, vramUsed, vramTotal } of the first GPU, or nulls.
 */
export function parseNvidia(text) {
  const line = String(text ?? "").split(/\r?\n/).find((l) => l.trim());
  const f = (line ?? "").split(",").map((s) => s.trim());
  return {
    gpu: num(f[0]), gpuTemp: num(f[1]), gpuW: num(f[2]),
    gpuName: name(f[3]), gpuMHz: num(f[4]), vramUsed: bytes(f[5], MB), vramTotal: bytes(f[6], MB),
  };
}

/** A Windows poll from its parts. `once` is parseWinOnce's answer. */
export function windowsStats(perf, nvidia, once) {
  const ram = perf.availBytes != null && once?.ramTotal ? 100 * (1 - perf.availBytes / once.ramTotal) : null;
  const watts = parts(perf.cpuW, nvidia.gpuW);
  return {
    os: "windows",
    // % Processor Utility can pass 100 under turbo, as Task Manager's does before it clamps.
    cpu: clamp(perf.cpu), gpu: clamp(nvidia.gpu), ram: clamp(ram),
    disk: clamp(perf.diskFree == null ? null : 100 - perf.diskFree),
    temp: nvidia.gpuTemp, tempFrom: nvidia.gpuTemp == null ? null : "GPU",
    watts: watts[0], wattsFrom: watts[1], cpuW: perf.cpuW, gpuW: nvidia.gpuW,
    more: {
      ...emptyMore(),
      cpuName: once?.cpuName ?? null, cpuMHz: perf.cpuMHz ?? null, cores: perf.cores ?? null,
      gpuName: nvidia.gpuName ?? null, gpuMHz: nvidia.gpuMHz ?? null,
      vramUsed: nvidia.vramUsed ?? null, vramTotal: nvidia.vramTotal ?? null,
      ramUsed: ram == null ? null : once.ramTotal - perf.availBytes, ramTotal: once?.ramTotal ?? null,
      swapUsed: once?.swapTotal && perf.pagingPct != null ? (once.swapTotal * perf.pagingPct) / 100 : null,
      swapTotal: once?.swapTotal || null,
      diskFree: perf.diskFreeMB == null ? null : perf.diskFreeMB * MB,
      diskTotal: perf.diskFreeMB != null && perf.diskFree > 0 ? (perf.diskFreeMB * MB * 100) / perf.diskFree : null,
      diskKind: once?.diskKind ?? null, uptime: perf.uptime ?? null,
      // A drive's size from its free MB and % free; a full one (0% free) from Get-Volume's size.
      disks: sortDisks((perf.drives ?? []).filter((d) => d.mb != null).map((d) => ({
        mount: d.letter, label: once?.labels?.[d.letter] ?? null, kind: once?.kinds?.[d.letter] ?? null,
        total: d.pct > 0 ? (d.mb * MB * 100) / d.pct : once?.sizes?.[d.letter] ?? null, free: d.mb * MB,
      })).filter((d) => d.total > 0), once?.drive ?? "C:"),
    },
  };
}

/**
 * What a row shows, rounded as drawn: two reads with the same key look the same, so the
 * collector publishes (and every mod redraws) only when this changes.
 */
export function shownKey(s) {
  if (!s) return "";
  const r = (v) => (v == null ? "" : Math.round(v));
  return [s.os, r(s.cpu), r(s.gpu), r(s.ram), r(s.disk), r(s.temp), s.tempFrom, r(s.watts), s.wattsFrom, r(s.cpuW), r(s.gpuW), s.error ? 1 : 0, moreKey(s.more)].join("|");
}

// The hover card's figures, as coarse as it draws them (stats-row.js): a core's bar in its 14 px,
// a clock in 10 MHz from 1 GHz ("2.05 GHz") and in MHz below, a size in 0.1 GB, the uptime in
// whole hours. Each change is one more write, so a busy machine's card costs about one write per read.
function moreKey(m) {
  if (!m) return "";
  const step = (v) => (v == null ? "" : Math.round((Math.min(100, Math.max(0, v)) / 100) * 14));
  const d = (v, unit) => (v == null ? "" : Math.round(v / unit));
  const mhz = (v) => (v == null ? "" : v >= 1000 ? `${Math.round(v / 10)}0` : Math.round(v));
  return [
    m.cpuName, mhz(m.cpuMHz), (m.cores ?? []).map(step).join(","),
    (m.clusters ?? []).map((c) => `${c.label}${mhz(c.mhz)}:${c.cores.map(step).join(",")}`).join(" "),
    m.gpuName, mhz(m.gpuMHz), d(m.vramUsed, 0.1 * 2 ** 30), d(m.vramTotal, 0.1 * 2 ** 30), d(m.gpuMem, 0.1 * 2 ** 30),
    d(m.ramUsed, 0.1 * 2 ** 30), d(m.ramTotal, 0.1 * 2 ** 30), d(m.swapUsed, 0.1 * 2 ** 30), d(m.swapTotal, 0.1 * 2 ** 30),
    d(m.diskTotal, 0.1 * 2 ** 30), d(m.diskFree, 0.1 * 2 ** 30), m.diskKind, m.uptime == null ? "" : Math.floor(m.uptime / 3600),
    (m.disks ?? []).map((x) => `${x.mount}:${x.system ? 1 : 0}:${x.label ?? ""}:${x.kind ?? ""}:${d(x.total, 0.1 * 2 ** 30)}:${d(x.free, 0.1 * 2 ** 30)}`).join(","),
  ].join("/");
}
