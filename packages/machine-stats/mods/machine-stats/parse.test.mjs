// node --test packages/machine-stats/mods/machine-stats/parse.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SH, WIN_ONCE, WIN_EXTRA, WIN_COUNTERS, winCounters, osFromUname, parseSh, parseWinOnce, parseTypeperf, parseNvidia, windowsStats, parts, shownKey,
} from "./parse.js";

test("osFromUname", () => {
  assert.equal(osFromUname("Darwin\n"), "mac");
  assert.equal(osFromUname("Linux"), "linux");
  assert.equal(osFromUname("MINGW64_NT-10.0-26100"), "windows");
  assert.equal(osFromUname("MSYS_NT-10.0"), "windows");
  assert.equal(osFromUname(""), null);
  assert.equal(osFromUname(undefined), null);
});

test("parts sums what there is and says what it counts", () => {
  assert.deepEqual(parts(60, 25), [85, "CPU+GPU"]);
  assert.deepEqual(parts(null, 25), [25, "GPU"]);
  assert.deepEqual(parts(18, null), [18, "CPU"]);
  assert.deepEqual(parts(null, null), [null, null]);
});

test("macOS with macmon", () => {
  const macmon = JSON.stringify({
    cpu_usage_pct: 0.54, gpu_usage: [444, 0.03], memory: { ram_total: 16e9, ram_usage: 12e9 },
    temp: { cpu_temp_avg: 48.8, gpu_temp_avg: 45 }, sys_power: 24.05, all_power: 3.56, cpu_power: 2.57, gpu_power: 0.03,
  });
  const s = parseSh(`os=mac\nmacmon=${macmon}\ndisk=94\n`);
  assert.equal(s.os, "mac");
  assert.equal(Math.round(s.cpu), 54);
  assert.equal(Math.round(s.gpu), 3);
  assert.equal(s.ram, 75);
  assert.equal(s.disk, 94);
  assert.deepEqual([s.temp, s.tempFrom], [48.8, "CPU"]);
  assert.deepEqual([s.watts, s.wattsFrom], [24.05, "system"]);
  assert.deepEqual([s.cpuW, s.gpuW], [2.57, 0.03]);
});

test("macOS without macmon: no temperature or power", () => {
  const s = parseSh("os=mac\ncpu=27\ngpu=4\nram=80.1\ndisk=94\n");
  assert.deepEqual([s.cpu, s.gpu, s.ram, s.disk], [27, 4, 80.1, 94]);
  assert.equal(s.temp, null);
  assert.equal(s.watts, null);
});

test("macOS with a cut macmon line keeps the rest", () => {
  const s = parseSh('os=mac\nmacmon={"cpu_usage\ndisk=94\n');
  assert.equal(s.disk, 94);
  assert.equal(s.cpu, null);
});

test("Linux with RAPL and an NVIDIA GPU", () => {
  const s = parseSh("os=linux\ncpu=12.5\ncpu_power=14.2\nram=40\ncpu_temp=51.0\nzone_temp=45.0\ndisk=60\ngpu=9\ngpu_temp=42\ngpu_power=26.9\n");
  assert.deepEqual([s.cpu, s.gpu, s.ram, s.disk], [12.5, 9, 40, 60]);
  assert.deepEqual([s.temp, s.tempFrom], [51, "CPU"]);
  assert.equal(s.wattsFrom, "CPU+GPU");
  assert.equal(Math.round(s.watts * 10) / 10, 41.1);
});

test("the script reads Linux CPU power only when the counter is readable as is: no sudo", () => {
  assert.doesNotMatch(SH, /sudo/);
  assert.match(SH, /\[ -r "\$rapl" \] && cat "\$rapl"/);
  assert.equal("raplLocked" in parseSh("os=linux\nrapl_locked=1\n"), false);
});

test("Linux with nothing but /proc and df", () => {
  const s = parseSh("os=linux\ncpu=3\nram=20\ndisk=50\n");
  assert.deepEqual([s.gpu, s.temp, s.watts], [null, null, null]);
});

test("the sh script never uses shell arithmetic (it ends the script on an empty read)", () => {
  assert.ok(!SH.includes("$(("), "use awk for numbers read from files");
});

test("an empty or missing sensor file prints nothing and the script goes on", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "ms-"));
  try {
    writeFileSync(join(dir, "empty"), "");
    writeFileSync(join(dir, "temp"), "47000\n");
    const milli = SH.match(/^milli\(\) \{.*\}$/m)[0];
    const out = execFileSync("sh", ["-c", `${milli}\nmilli a "$1"; milli b "$2"; milli c "$3"; echo done=1`, "sh",
      join(dir, "empty"), join(dir, "missing"), join(dir, "temp")]).toString();
    assert.equal(out, "c=47.0\ndone=1\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Linux CPU sums print as whole numbers past 2^31 (mawk would print 1.23457e+10)", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "ms-"));
  try {
    const stat = join(dir, "stat");
    writeFileSync(stat, "cpu  9000000000 0 3000000000 345678912 100 0 5 0 0 0\ncpu0 1 2 3 4\n");
    const cpus = SH.match(/^ *cpus\(\) \{.*\}$/m)[0].replaceAll("/proc/stat", '"$1"');
    const out = execFileSync("sh", ["-c", `${cpus}\ncpus "$1"`, "sh", stat]).toString();
    assert.equal(out, "cpu 12345679017 345679012\ncpu0 10 4\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WIN_ONCE stops on a failed CIM query, so the call exits nonzero and is asked again", () => {
  assert.match(WIN_ONCE, /Get-CimInstance Win32_ComputerSystem -ErrorAction Stop/);
});

test("the Storage module and the card's other extras are in WIN_EXTRA, not WIN_ONCE", () => {
  for (const c of ["Get-PhysicalDisk", "Get-Partition", "Get-Volume", "Win32_Processor", "Win32_PageFileUsage"]) {
    assert.ok(!WIN_ONCE.includes(c), c);
    assert.ok(WIN_EXTRA.includes(c), c);
  }
});

test("parseWinOnce", () => {
  assert.deepEqual(
    parseWinOnce("drive=c:\r\nram_total=68634124288\r\ncpu_name=Intel(R) Core(TM) i7-10700 CPU @ 2.90GHz\r\ndisk_kind=SSD\r\nswap_total_mb=9728\r\n"),
    { drive: "C:", ramTotal: 68634124288, cpuName: "Intel(R) Core(TM) i7-10700 CPU @ 2.90GHz", diskKind: "SSD", swapTotal: 9728 * 2 ** 20, kinds: {}, labels: {}, sizes: {}, counters: null });
  // A disk Windows can't classify, and no page file: no kind, no swap.
  assert.deepEqual(parseWinOnce("drive=C:\r\nram_total=1\r\ndisk_kind=Unspecified\r\nswap_total_mb=\r\n"),
    { drive: "C:", ramTotal: 1, cpuName: null, diskKind: null, swapTotal: null, kinds: {}, labels: {}, sizes: {}, counters: null });
  assert.deepEqual(parseWinOnce(""), { drive: null, ramTotal: null, cpuName: null, diskKind: null, swapTotal: null, kinds: {}, labels: {}, sizes: {}, counters: null });
  // Each lettered drive's kind and label; an unnamed volume and an unknown kind are left out.
  const o = parseWinOnce("drive=C:\r\nram_total=1\r\nkind_C=SSD\r\nkind_d=HDD\r\nkind_E=Unspecified\r\nlabel_C=\r\nlabel_D=Backup\r\n");
  assert.deepEqual([o.kinds, o.labels], [{ "C:": "SSD", "D:": "HDD" }, { "D:": "Backup" }]);
});

const TYPEPERF = [
  "",
  '"(PDH-CSV 4.0)","\\\\HOST\\Processor Information(_Total)\\% Processor Utility","\\\\HOST\\Memory\\Available Bytes","\\\\HOST\\LogicalDisk(C:)\\% Free Space","\\\\HOST\\Energy Meter(RAPL_Package0_PKG)\\Power"',
  '"12/07/2026 09:12:01.157","19.381611","32186875904.000000","2.912814","17959.197988"',
  "Exiting, please wait...",
  "The command completed successfully.",
].join("\r\n");

test("parseTypeperf reads columns by counter name", () => {
  const p = parseTypeperf(TYPEPERF);
  assert.equal(Math.round(p.cpu), 19);
  assert.equal(p.availBytes, 32186875904);
  assert.equal(Math.round(p.diskFree * 10) / 10, 2.9);
  assert.equal(Math.round(p.cpuW * 10) / 10, 18);
});

test("parseTypeperf without the Energy Meter counter (AMD, or a non-English Windows)", () => {
  const text = [
    '"(PDH-CSV 4.0)","\\\\HOST\\Processor Information(_Total)\\% Processor Utility","\\\\HOST\\Memory\\Available Bytes"',
    '"12/07/2026 09:13:02.490","24.539371","32199712768.000000"',
  ].join("\n");
  const p = parseTypeperf(text);
  assert.equal(Math.round(p.cpu), 25);
  assert.equal(p.cpuW, null);
  assert.equal(p.diskFree, null);
});

test("parseTypeperf on garbage", () => {
  assert.deepEqual(parseTypeperf("Error: No valid counters."), {
    cpu: null, availBytes: null, diskFree: null, cpuW: null, cores: null, cpuMHz: null, diskFreeMB: null, pagingPct: null, uptime: null, drives: null,
  });
});

test("parseNvidia", () => {
  assert.deepEqual(parseNvidia("9, 42, 26.89, NVIDIA GeForce RTX 3090, 210, 1140, 24576\r\n"),
    { gpu: 9, gpuTemp: 42, gpuW: 26.89, gpuName: "NVIDIA GeForce RTX 3090", gpuMHz: 210, vramUsed: 1140 * 2 ** 20, vramTotal: 24576 * 2 ** 20 });
  // A card that can't tell its power says "[N/A]".
  assert.equal(parseNvidia("9, 42, [N/A], Quadro, 300, 10, 100").gpuW, null);
  assert.deepEqual(parseNvidia(""), { gpu: null, gpuTemp: null, gpuW: null, gpuName: null, gpuMHz: null, vramUsed: null, vramTotal: null });
});

test("windowsStats puts the parts together", () => {
  const s = windowsStats(parseTypeperf(TYPEPERF), parseNvidia("2, 33, 13.56"), { drive: "C:", ramTotal: 68634124288 });
  assert.equal(s.os, "windows");
  assert.equal(Math.round(s.ram), 53);
  assert.equal(Math.round(s.disk), 97);
  assert.equal(s.gpu, 2);
  assert.deepEqual([s.temp, s.tempFrom], [33, "GPU"]);
  assert.equal(s.wattsFrom, "CPU+GPU");
  assert.equal(Math.round(s.watts), 32);
});

test("windowsStats without a GPU", () => {
  const s = windowsStats(parseTypeperf(TYPEPERF), parseNvidia(""), { drive: "C:", ramTotal: 68634124288 });
  assert.equal(s.gpu, null);
  assert.equal(s.temp, null);
  assert.equal(s.wattsFrom, "CPU");
});

test("shownKey changes only when a drawn number does", () => {
  const a = { os: "mac", cpu: 10.2, gpu: 3.1, ram: 80.4, disk: 94, temp: 40.2, tempFrom: "CPU", watts: 15.1, wattsFrom: "system" };
  assert.equal(shownKey(a), shownKey({ ...a, cpu: 9.6, watts: 14.9 }));
  assert.notEqual(shownKey(a), shownKey({ ...a, cpu: 11 }));
  assert.notEqual(shownKey(a), shownKey({ ...a, error: "away" }));
  assert.equal(shownKey(null), "");
});

// The hover card's figures.

test("Linux details: cores, clock, sizes, SSD or HDD, uptime", () => {
  const s = parseSh([
    "os=linux", "cpu=19.3", "cores=12,26", "cpu_mhz=1519", "uptime=12129",
    "cpu_name=Intel(R) Pentium(R) CPU G3220 @ 3.00GHz", "disk_kind=HDD",
    "ram=13.8", "ram_used_kb=1053932", "ram_total_kb=7636984", "swap_used_kb=239872", "swap_total_kb=7883772",
    "disk=70", "disk_total_kb=106910156", "disk_free_kb=31278784",
    "gpu=9", "gpu_name=NVIDIA GeForce RTX 3090", "gpu_mhz=210", "vram_used_mb=1140", "vram_total_mb=24576", "",
  ].join("\n"));
  const m = s.more;
  assert.deepEqual(m.cores, [12, 26]);
  assert.equal(m.cpuMHz, 1519);
  assert.equal(m.cpuName, "Intel(R) Pentium(R) CPU G3220 @ 3.00GHz");
  assert.equal(m.diskKind, "HDD");
  assert.equal(m.ramTotal, 7636984 * 1024);
  assert.equal(m.swapUsed, 239872 * 1024);
  assert.equal(m.diskFree, 31278784 * 1024);
  assert.equal(m.vramTotal, 24576 * 2 ** 20);
  assert.equal(m.gpuName, "NVIDIA GeForce RTX 3090");
  assert.equal(m.uptime, 12129);
  assert.equal(m.clusters, null);
});

test("macOS with macmon: clusters P first, GPU clock and unified memory, swap", () => {
  const core = (r, f) => ({ scaled_ratio: r, active_ratio: 1, freq_mhz: f });
  const j = {
    cpu_usage_pct: 0.3, gpu_usage: [444, 0.09], gpu_freq_mhz: 444, gpu_mem_in_use: 293453824, uptime: 1663936,
    memory: { ram_total: 17179869184, ram_usage: 13653049344, swap_total: 11811160064, swap_usage: 10889330688 },
    cpu_tiers: [
      { label: "E", freq_mhz: 1372, cores: [core(0.2, 1409), core(0.18, 1363)] },
      { label: "P", freq_mhz: 3285, cores: [core(0.33, 3315), core(0.57, 3188)] },
    ],
  };
  const m = parseSh(`os=mac\nmacmon=${JSON.stringify(j)}\ndisk=96\n`).more;
  assert.deepEqual(m.clusters.map((c) => [c.label, c.mhz, c.cores.map(Math.round)]), [["P", 3285, [33, 57]], ["E", 1372, [20, 18]]]);
  assert.equal(m.gpuMHz, 444);
  assert.equal(m.gpuMem, 293453824);
  assert.deepEqual([m.ramUsed, m.ramTotal, m.swapUsed, m.swapTotal], [13653049344, 17179869184, 10889330688, 11811160064]);
  assert.equal(m.uptime, 1663936);
});

test("an older macmon without cpu_tiers still gives the two clusters", () => {
  const j = { cpu_usage_pct: 0.3, pcpu_freq_mhz: 3285, pcpu_cores: [{ scaled_ratio: 0.5 }], ecpu_usage: [1372, 0.2], ecpu_cores: [{ scaled_ratio: 0.25 }] };
  const m = parseSh(`os=mac\nmacmon=${JSON.stringify(j)}\n`).more;
  assert.deepEqual(m.clusters, [{ label: "P", mhz: 3285, cores: [50] }, { label: "E", mhz: 1372, cores: [25] }]);
});

test("the Linux script gives each core's load from two samples", { skip: process.platform === "win32" }, () => {
  const awk = SH.match(/printf '%s\\n%s\\n' "\$s1" "\$s2" \| awk '[\s\S]*?\}'\n/)[0];
  const s1 = "cpu 1000 800\ncpu0 500 400\ncpu1 500 400";
  const s2 = "cpu 1200 900\ncpu0 600 410\ncpu1 600 490";
  const out = execFileSync("sh", ["-c", `s1='${s1}'; s2='${s2}'\n${awk}`]).toString();
  assert.equal(out, "cpu=50.0\ncores=90,10\n");
});

const TYPEPERF_CORES = [
  '"(PDH-CSV 4.0)","\\\\W\\Processor Information(0,0)\\% Processor Utility","\\\\W\\Processor Information(0,10)\\% Processor Utility","\\\\W\\Processor Information(0,2)\\% Processor Utility","\\\\W\\Processor Information(0,_Total)\\% Processor Utility","\\\\W\\Processor Information(_Total)\\% Processor Utility","\\\\W\\Processor Information(_Total)\\Processor Frequency","\\\\W\\Processor Information(_Total)\\% Processor Performance","\\\\W\\Memory\\Available Bytes","\\\\W\\LogicalDisk(C:)\\% Free Space","\\\\W\\LogicalDisk(C:)\\Free Megabytes","\\\\W\\Paging File(_Total)\\% Usage","\\\\W\\System\\System Up Time"',
  '"12/09/2026 15:32:30.731","10","100","20","43","43","2904","97.848825","34359738368","25","100000","10","56489"',
].join("\r\n");

test("parseTypeperf: each core in core order, the clock now, free space, swap, uptime", () => {
  const p = parseTypeperf(TYPEPERF_CORES);
  assert.deepEqual(p.cores, [10, 20, 100]);
  assert.equal(p.cpu, 43);
  assert.equal(Math.round(p.cpuMHz), 2842);
  assert.deepEqual([p.diskFreeMB, p.pagingPct, p.uptime], [100000, 10, 56489]);
});

test("windowsStats fills the card from typeperf, nvidia-smi and the once call", () => {
  const once = { drive: "C:", ramTotal: 68719476736, cpuName: "i7", diskKind: "SSD", swapTotal: 10 * 2 ** 30 };
  const m = windowsStats(parseTypeperf(TYPEPERF_CORES), parseNvidia("0, 45, 27.89, NVIDIA GeForce RTX 3090, 210, 1140, 24576"), once).more;
  assert.equal(m.ramUsed, 68719476736 - 34359738368);
  assert.equal(m.swapUsed, 2 ** 30);
  assert.equal(m.diskFree, 100000 * 2 ** 20);
  assert.equal(m.diskTotal, 400000 * 2 ** 20);
  assert.deepEqual([m.cpuName, m.diskKind, m.gpuName, m.gpuMHz], ["i7", "SSD", "NVIDIA GeForce RTX 3090", 210]);
});

test("shownKey follows the card's figures as coarsely as it draws them", () => {
  const base = { os: "linux", cpu: 10, more: { cores: [10, 20], ramUsed: 2 ** 30, uptime: 3600 } };
  // A core's bar is 14 px: 10% and 8% are both 1 px, 20% and 19% both 3 px.
  const same = { ...base, more: { cores: [8, 19], ramUsed: 2 ** 30 + 1000, uptime: 3700 } };
  const core = { ...base, more: { ...base.more, cores: [10, 90] } };
  const ram = { ...base, more: { ...base.more, ramUsed: 2 * 2 ** 30 } };
  assert.equal(shownKey(base), shownKey(same));
  assert.notEqual(shownKey(base), shownKey(core));
  assert.notEqual(shownKey(base), shownKey(ram));
  // Clocks as drawn: "2.00 GHz" and "2.05 GHz" differ, 2001 and 2004 MHz both read "2.00 GHz".
  const at = (mhz) => shownKey({ ...base, more: { ...base.more, cpuMHz: mhz } });
  assert.notEqual(at(2001), at(2049));
  assert.equal(at(2001), at(2004));
  assert.notEqual(at(998), at(999));
  // The uptime in whole hours, as "up 1h": 1 h 59 min is still 1 h.
  assert.equal(shownKey(base), shownKey({ ...base, more: { ...base.more, uptime: 7199 } }));
});

test("Windows: a full drive stays in the list, its size from Get-Volume", () => {
  const text = [
    '"(PDH-CSV 4.0)","\\\\W\\LogicalDisk(C:)\\% Free Space","\\\\W\\LogicalDisk(D:)\\% Free Space","\\\\W\\LogicalDisk(C:)\\Free Megabytes","\\\\W\\LogicalDisk(D:)\\Free Megabytes"',
    '"12/11/2026 17:40:01.994","0","50","0","500000"',
  ].join("\r\n");
  const once = parseWinOnce(`drive=C:\r\nram_total=1\r\nsize_C=${1000 * 2 ** 30}\r\nsize_d=${1000000 * 2 ** 20}\r\n`);
  assert.deepEqual(once.sizes, { "C:": 1000 * 2 ** 30, "D:": 1000000 * 2 ** 20 });
  const disks = windowsStats(parseTypeperf(text, "C:"), parseNvidia(""), once).more.disks;
  assert.deepEqual(disks.map((d) => [d.mount, d.system, d.total / 2 ** 30, d.free]), [["C:", true, 1000, 0], ["D:", false, 976.5625, 500000 * 2 ** 20]]);
  // Without a size (Get-Volume failed), a full drive can't be drawn and is left out.
  assert.deepEqual(windowsStats(parseTypeperf(text, "C:"), parseNvidia(""), { drive: "C:", ramTotal: 1 }).more.disks.map((d) => d.mount), ["D:"]);
});

test("the system disk is marked, and none is when the list doesn't have it", () => {
  const disks = (lines) => parseSh(["os=linux", "disk=90", ...lines].join("\n")).more.disks.map((d) => [d.mount, d.system]);
  assert.deepEqual(disks(["vol=200|100|SSD|/data", "vol=100|50|SSD|/"]), [["/", true], ["/data", false]]);
  // A container's overlay root isn't a /dev disk: the data volume isn't the system one.
  assert.deepEqual(disks(["vol=200|100|SSD|/data"]), [["/data", false]]);
});

test("every local disk, the system one first, each with its kind", () => {
  const s = parseSh([
    "os=linux", "disk=70",
    "vol=1922659820|625652956|HDD|/home/me/Storage/blue",
    "vol=106910156|31269308|SSD|/",
    "vol=1922659820|1748120324||/mnt/my disk|odd",
    "vol=0|0|SSD|/empty", "",
  ].join("\n"));
  assert.deepEqual(s.more.disks.map((d) => [d.mount, d.kind, Math.round(d.total / 1024)]), [
    ["/", "SSD", 106910156], ["/home/me/Storage/blue", "HDD", 1922659820], ["/mnt/my disk|odd", null, 1922659820],
  ]);
});

test("the Linux script lists /dev disks once, without snaps or /boot", { skip: process.platform === "win32" }, () => {
  const part = SH.match(/ {2}set --\n[\s\S]*?\n {2}done\n/)[0];
  const dir = mkdtempSync(join(tmpdir(), "ms-"));
  // /proc/mounts escapes a space as \040; NFS, CIFS and snaps are mounted too.
  const mounts = [
    "udev /dev devtmpfs rw 0 0",
    "/dev/sda2 / ext4 rw 0 0",
    "/dev/loop10 /snap/gtk/1535 squashfs ro 0 0",
    "/dev/sda1 /boot/efi vfat rw 0 0",
    "/dev/sdc1 /home/me/Storage/my\\040blue ext4 rw 0 0",
    "nas:/export /mnt/nas nfs4 rw 0 0",
    "//nas/share /mnt/share cifs rw 0 0",
    "/dev/sda2 /var/bind ext4 rw 0 0",
  ].join("\n");
  writeFileSync(join(dir, "mounts"), mounts);
  const rows = {
    "/": "/dev/sda2 106910156 70183904 31269308 70% /",
    "/home/me/Storage/my blue": "/dev/sdc1 1922659820 1199314808 625652956 66% /home/me/Storage/my blue",
    "/var/bind": "/dev/sda2 106910156 70183904 31269308 70% /var/bind",
  };
  // df prints what it was asked about, and notes each path it got: a network mount is never one.
  const df = `df() { shift; echo "Filesystem 1024-blocks Used Available Capacity Mounted on"; for p in "$@"; do echo "$p" >> ${join(dir, "asked")}; case "$p" in ${Object.entries(rows).map(([k, v]) => `"${k}") echo "${v}";;`).join(" ")} esac; done; }`;
  const out = execFileSync("sh", ["-c", `${df}\n${part.replace("/proc/mounts", join(dir, "mounts"))}`]).toString();
  assert.deepEqual(out.trim().split("\n").map((l) => l.replace(/\|(SSD|HDD)?\|/, "|k|")), [
    "vol=106910156|31269308|k|/", "vol=1922659820|625652956|k|/home/me/Storage/my blue",
  ]);
  assert.deepEqual(readFileSync(join(dir, "asked"), "utf8").trim().split("\n"), ["/", "/home/me/Storage/my blue", "/var/bind"]);
  rmSync(dir, { recursive: true });
});

test("the macOS script gives df the local volumes under /Volumes only", { skip: process.platform === "win32" }, () => {
  const part = SH.match(/ {2}set -- "\$vol"\n[\s\S]*?\nVOLS\n/)[0];
  const lines = [
    "/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)",
    "/dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled, nobrowse)",
    "/dev/disk5s1 on /Volumes/My Disk (apfs, local, nodev, nosuid, journaled, noowners)",
    "//me@nas/share on /Volumes/share (smbfs, nodev, nosuid, mounted by me)",
    "nas:/export on /Volumes/nfs (nfs, nodev, nosuid, mounted by me)",
    "/dev/disk6s1 on /Volumes/USB (msdos, local, nodev, nosuid, noowners)",
  ].join("\n");
  const mount = `mount() { cat <<'EOF'\n${lines}\nEOF\n}`;
  const out = execFileSync("sh", ["-c", `${mount}\nvol=/System/Volumes/Data\n${part}printf '%s\\n' "$@"`]).toString();
  assert.deepEqual(out.trim().split("\n"), ["/System/Volumes/Data", "/Volumes/My Disk", "/Volumes/USB"]);
});

test("Windows: every lettered drive, its size from free MB and % free, its kind and label", () => {
  const text = [
    '"(PDH-CSV 4.0)","\\\\W\\LogicalDisk(HarddiskVolume1)\\% Free Space","\\\\W\\LogicalDisk(D:)\\% Free Space","\\\\W\\LogicalDisk(C:)\\% Free Space","\\\\W\\LogicalDisk(_Total)\\% Free Space","\\\\W\\LogicalDisk(HarddiskVolume1)\\Free Megabytes","\\\\W\\LogicalDisk(D:)\\Free Megabytes","\\\\W\\LogicalDisk(C:)\\Free Megabytes","\\\\W\\LogicalDisk(_Total)\\Free Megabytes"',
    '"12/09/2026 17:40:01.994","100","50","25","40","196","500000","100000","600196"',
  ].join("\r\n");
  const p = parseTypeperf(text, "C:");
  assert.deepEqual([p.diskFree, p.diskFreeMB], [25, 100000]);
  const once = { drive: "C:", ramTotal: 1, kinds: { "C:": "SSD", "D:": "HDD" }, labels: { "D:": "Backup" } };
  const disks = windowsStats(p, parseNvidia(""), once).more.disks;
  assert.deepEqual(disks.map((d) => [d.mount, d.label, d.kind, d.total / 2 ** 20, d.free / 2 ** 20]), [
    ["C:", null, "SSD", 400000, 100000], ["D:", "Backup", "HDD", 1000000, 500000],
  ]);
});

// A German Windows, its names as the reporter of issue #74 gave them. The counters it wasn't
// asked for here come back empty, as for a counter the machine doesn't have.
const GERMAN = {
  0: "\\Prozessorinformationen(*)\\Prozessorauslastung",
  3: "\\Arbeitsspeicher\\Verfügbare Bytes",
  4: "\\Logischer Datenträger(*)\\Freier Speicherplatz (%)",
  8: "\\Energiemessung(RAPL_Package0_PKG)\\Leistung",
};
const GERMAN_ONCE = ["drive=C:", "ram_total=68634124288", ...WIN_COUNTERS.map((_, i) => `counter_${i}=${GERMAN[i] ?? ""}`)].join("\r\n");

test("WIN_ONCE asks Windows for each counter's local name, in a try", () => {
  assert.match(WIN_ONCE, /try \{ Add-Type -TypeDefinition '[^']*PdhAddEnglishCounterW[^']*' -ErrorAction Stop;/);
  for (const c of WIN_COUNTERS) assert.ok(WIN_ONCE.includes(`'${c}'`), c);
  assert.doesNotMatch(WIN_ONCE.slice(WIN_ONCE.indexOf("Add-Type")), /\n/, "one line");
});

test("a non-English Windows: typeperf gets the local names, less the ones it doesn't have", () => {
  const once = parseWinOnce(GERMAN_ONCE);
  assert.equal(once.counters.length, WIN_COUNTERS.length);
  assert.deepEqual(winCounters(once), [GERMAN[0], GERMAN[3], GERMAN[4], GERMAN[8]]);
  // No local names (PDH failed, or an English machine's older answer): the English ones.
  assert.deepEqual(winCounters(parseWinOnce("drive=C:\r\nram_total=1\r\n")), WIN_COUNTERS);
  assert.deepEqual(winCounters(undefined), WIN_COUNTERS);
});

test("a non-English Windows: typeperf's local columns and decimal commas read as English ones", () => {
  const once = parseWinOnce(GERMAN_ONCE);
  const text = [
    '"(PDH-CSV 4.0) (W. Europe Standard Time)(-60)","\\\\PC\\Prozessorinformationen(0,0)\\Prozessorauslastung","\\\\PC\\Prozessorinformationen(0,1)\\Prozessorauslastung","\\\\PC\\Prozessorinformationen(_Total)\\Prozessorauslastung","\\\\PC\\Arbeitsspeicher\\Verfügbare Bytes","\\\\PC\\Logischer Datenträger(C:)\\Freier Speicherplatz (%)","\\\\PC\\Logischer Datenträger(_Total)\\Freier Speicherplatz (%)","\\\\PC\\Energiemessung(RAPL_Package0_PKG)\\Leistung"',
    '"12.11.2026 09:12:01.157","10,5","30,5","20,5","32186875904,000000","25,000000","40","17959,197988"',
  ].join("\r\n");
  const p = parseTypeperf(text, "C:", once.counters);
  assert.equal(p.cpu, 20.5);
  assert.deepEqual(p.cores, [10.5, 30.5]);
  assert.equal(p.availBytes, 32186875904);
  assert.equal(p.diskFree, 25);
  assert.equal(Math.round(p.cpuW * 10) / 10, 18);
  const s = windowsStats(p, parseNvidia(""), once);
  assert.equal(Math.round(s.ram), 53);
  assert.equal(s.disk, 75);
});

test("WIN_ONCE has PowerShell answer in UTF-8, before anything it prints", () => {
  assert.ok(WIN_ONCE.startsWith("[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false"));
});

test("a non-English Windows: typeperf's CP 850 header (U+FFFD for an umlaut) still matches", () => {
  const once = parseWinOnce(GERMAN_ONCE);
  // As issue #74's reporter saw it: "ü" and "ä" written as CP 850 bytes, read back as U+FFFD.
  const text = [
    '"(PDH-CSV 4.0) (W. Europe Standard Time)(-60)","\\\\PC\\Prozessorinformationen(_Total)\\Prozessorauslastung","\\\\PC\\Arbeitsspeicher\\Verf\uFFFDgbare Bytes","\\\\PC\\Logischer Datentr\uFFFDger(C:)\\Freier Speicherplatz (%)"',
    '"12.11.2026 09:12:01.157","20,5","32186875904,000000","25,000000"',
  ].join("\r\n");
  const p = parseTypeperf(text, "C:", once.counters);
  assert.equal(p.cpu, 20.5);
  assert.equal(p.availBytes, 32186875904);
  assert.equal(p.diskFree, 25);
});

test("a folded match is only a fallback: an exact name wins over a look-alike", () => {
  // Two made-up local names that differ only past ASCII, for the RAM and the uptime: the column
  // typeperf names exactly is the uptime, not the RAM its folded name also matches.
  const local = WIN_COUNTERS.map(() => null);
  local[3] = "\\Speicher\\Verfügbar";
  local[7] = "\\Speicher\\Verfügbär";
  const text = ['"(PDH-CSV 4.0)","\\\\PC\\Speicher\\Verfügbär"', '"x","7200"'].join("\r\n");
  const p = parseTypeperf(text, "C:", local);
  assert.equal(p.uptime, 7200);
  assert.equal(p.availBytes, null);
});
