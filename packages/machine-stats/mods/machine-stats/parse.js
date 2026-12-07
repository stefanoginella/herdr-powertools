// What each machine is asked, and how its answer becomes numbers. No Herdr imports, so
// `node --test` runs it (parse.test.mjs).
//
// Every reader returns the same shape, with null for what the machine can't tell:
//   { os, cpu, gpu, ram, disk, temp, tempFrom, watts, wattsFrom, cpuW, gpuW }
// Percentages are 0..100, temp in °C, power in W. `watts` is the headline number; `cpuW` and
// `gpuW` are its parts where the machine reports them.

// Tells the OS: "Darwin", "Linux", or "MINGW64_NT-..." (Git's sh on Windows).
export const UNAME = "uname -s";

// macOS and Linux: one POSIX sh script, key=value lines. Every read is guarded: an empty or
// missing file prints nothing for its key and the script goes on (shell arithmetic on an empty
// value would end it, losing every value after it).
//
// macOS uses macmon (brew install macmon) when it's there: CPU/GPU load, RAM, temperature and
// power without sudo, ~0.07 s of CPU. Without it: iostat for CPU (no process walk, unlike
// `top -l 2`, which costs ~0.9 s of CPU), ioreg for the GPU and vm_stat for RAM; no temp or power.
export const SH = String.raw`
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/sbin:/sbin"
disk() { df -kP "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); if ($5 != "") print "disk="$5}'; }
milli() { [ -r "$2" ] && awk -v k="$1" 'NF && $1 ~ /^-?[0-9]+$/ {printf "%s=%.1f\n", k, $1/1000; exit}' "$2" 2>/dev/null; }
nv() {
  command -v nvidia-smi >/dev/null 2>&1 || return 0
  nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,power.draw --format=csv,noheader,nounits 2>/dev/null \
    | head -1 | awk -F', *' 'NF>=3 {print "gpu="$1; print "gpu_temp="$2; print "gpu_power="$3}'
}
case "$(uname -s 2>/dev/null)" in
Darwin)
  echo os=mac
  if command -v macmon >/dev/null 2>&1; then
    echo "macmon=$(macmon pipe -s 1 -i 400 2>/dev/null | head -1)"
  else
    iostat -n 0 -c 2 -w 1 2>/dev/null | awk 'END{if (NF >= 3) print "cpu="$1+$2}'
    ioreg -r -d 1 -c IOAccelerator 2>/dev/null | sed -n 's/.*"Device Utilization %"=\([0-9]*\).*/gpu=\1/p' | head -1
    vm_stat 2>/dev/null | awk -v ps="$(sysctl -n hw.pagesize)" -v mem="$(sysctl -n hw.memsize)" '
      /Pages active/{a=$3} /Pages wired down/{w=$4} /occupied by compressor/{c=$5}
      END{if (mem > 0) printf "ram=%.1f\n", 100*(a+w+c)*ps/mem}'
  fi
  if [ -d /System/Volumes/Data ]; then disk /System/Volumes/Data; else disk /; fi
  ;;
*)
  echo os=linux
  cpu() { awk '/^cpu /{printf "%.0f %.0f\n", $2+$3+$4+$5+$6+$7+$8+$9, $5+$6}' /proc/stat 2>/dev/null; }
  rapl=/sys/class/powercap/intel-rapl:0/energy_uj
  energy() {
    if [ -r "$rapl" ]; then cat "$rapl"
    elif [ -f "$HOME/.config/herdr-powertools/machine-stats-rapl" ]; then /usr/bin/sudo -n /bin/cat "$rapl"
    fi
  }
  s1=$(cpu); e1=$(energy 2>/dev/null)
  if [ -z "$e1" ] && [ -f "$rapl" ] && [ ! -r "$rapl" ] && [ -x /usr/bin/sudo ]; then
    echo rapl_locked=1
  fi
  sleep 1
  s2=$(cpu); e2=$(energy 2>/dev/null)
  echo "$s1 $s2" | awk 'NF==4 {dt=$3-$1; di=$4-$2; if (dt>0) printf "cpu=%.1f\n", 100*(dt-di)/dt}'
  echo "$e1 $e2" | awk 'NF==2 && $2>=$1 {printf "cpu_power=%.1f\n", ($2-$1)/1e6}'
  awk '/^MemTotal/{t=$2} /^MemAvailable/{a=$2} END{if (t) printf "ram=%.1f\n", 100*(1-a/t)}' /proc/meminfo 2>/dev/null
  for h in /sys/class/hwmon/hwmon*; do
    case "$(cat "$h/name" 2>/dev/null)" in
      coretemp|k10temp|zenpower|cpu_thermal|soc_thermal) milli cpu_temp "$h/temp1_input" && break;;
    esac
  done
  milli zone_temp /sys/class/thermal/thermal_zone0/temp
  disk /
  nv
  ;;
esac
`;

// Windows, asked once per machine: the system drive and the installed RAM (typeperf has
// available memory but no total). The one PowerShell start of the session.
// -ErrorAction Stop: without it a failed Get-CimInstance still exits 0 (tried on Windows 11),
// and the RAM size would be kept empty; with it the exit code is 1 and the call is asked again.
export const WIN_ONCE = "Write-Output $env:SystemDrive; Write-Output (Get-CimInstance Win32_ComputerSystem -ErrorAction Stop).TotalPhysicalMemory";

// Windows, every poll: typeperf (one sample, ~0.3 s of CPU) and nvidia-smi (~0.05 s), not
// PowerShell (~0.75 s, whose own start shows up in the CPU load and power it reads).
// Counter names are the English ones: a Windows in another language names them otherwise, and
// typeperf drops a counter it doesn't know, so those values stay null.
export const winCounters = (drive) => [
  "\\Processor Information(_Total)\\% Processor Utility",
  "\\Memory\\Available Bytes",
  `\\LogicalDisk(${drive})\\% Free Space`,
  // Intel RAPL, CPU package, in mW. No admin needed; absent on most AMD CPUs.
  "\\Energy Meter(RAPL_Package0_PKG)\\Power",
];
export const TYPEPERF_TAIL = ["-sc", "1"];
export const NVIDIA_ARGS = ["--query-gpu=utilization.gpu,temperature.gpu,power.draw", "--format=csv,noheader,nounits"];

export const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const first = (...pairs) => pairs.find(([v]) => v != null) ?? [null, null];
const clamp = (v) => (v == null ? null : Math.min(100, Math.max(0, v)));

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
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const out = {
    os: kv.os ?? null, cpu: clamp(num(kv.cpu)), gpu: clamp(num(kv.gpu)), ram: clamp(num(kv.ram)), disk: clamp(num(kv.disk)),
    raplLocked: kv.rapl_locked === "1", cpuW: num(kv.cpu_power), gpuW: num(kv.gpu_power),
  };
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
    } catch { /* a cut line: keep what the rest said */ }
  }
  out.temp = temp[0]; out.tempFrom = temp[1];
  out.watts = watts[0]; out.wattsFrom = watts[1];
  return out;
}

/** WIN_ONCE's answer: { drive: "C:", ramTotal: bytes } (null for what's missing). */
export function parseWinOnce(text) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const drive = lines.find((l) => /^[A-Za-z]:$/.test(l)) ?? null;
  const ramTotal = num(lines.find((l) => /^\d+$/.test(l)));
  return { drive: drive?.toUpperCase() ?? null, ramTotal };
}

// One CSV line, quoted fields.
function csv(line) {
  const out = [];
  const re = /"((?:[^"]|"")*)"|([^,]+)|(?<=,)(?=,|$)/g;
  for (const m of line.matchAll(re)) out.push((m[1] ?? m[2] ?? "").replace(/""/g, '"'));
  return out;
}

/**
 * typeperf's answer: the header names each column ("\\HOST\Memory\Available Bytes"), and the
 * first data line holds the sample. Columns are matched by their counter's name, since typeperf
 * leaves out counters it doesn't know. Returns { cpu, availBytes, diskFree, cpuW }.
 */
export function parseTypeperf(text) {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => l.startsWith('"'));
  const head = lines.findIndex((l) => l.startsWith('"(PDH-CSV'));
  if (head < 0 || !lines[head + 1]) return { cpu: null, availBytes: null, diskFree: null, cpuW: null };
  const names = csv(lines[head]);
  const values = csv(lines[head + 1]);
  const pick = (re) => {
    const i = names.findIndex((n) => re.test(n));
    return i > 0 ? num(values[i]) : null;
  };
  const mW = pick(/\\Energy Meter\([^)]*\)\\Power$/i);
  return {
    cpu: pick(/\\Processor Information\(_Total\)\\% Processor Utility$/i),
    availBytes: pick(/\\Memory\\Available Bytes$/i),
    diskFree: pick(/\\LogicalDisk\([^)]*\)\\% Free Space$/i),
    cpuW: mW == null ? null : mW / 1000,
  };
}

/** nvidia-smi's answer ("9, 42, 26.89"): { gpu, gpuTemp, gpuW } of the first GPU, or nulls. */
export function parseNvidia(text) {
  const line = String(text ?? "").split(/\r?\n/).find((l) => l.trim());
  const [gpu, temp, w] = (line ?? "").split(",").map((s) => num(s.trim()));
  return { gpu: gpu ?? null, gpuTemp: temp ?? null, gpuW: w ?? null };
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
  };
}

/**
 * What a row shows, rounded as drawn: two reads with the same key look the same, so the
 * collector publishes (and every mod redraws) only when this changes.
 */
export function shownKey(s) {
  if (!s) return "";
  const r = (v) => (v == null ? "" : Math.round(v));
  return [s.os, r(s.cpu), r(s.gpu), r(s.ram), r(s.disk), r(s.temp), s.tempFrom, r(s.watts), s.wattsFrom, r(s.cpuW), r(s.gpuW), s.raplLocked ? 1 : 0, s.error ? 1 : 0].join("|");
}
