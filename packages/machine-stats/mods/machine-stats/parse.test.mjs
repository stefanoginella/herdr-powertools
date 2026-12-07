// node --test mods/machine-stats/parse.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SH, WIN_ONCE, osFromUname, parseSh, parseWinOnce, parseTypeperf, parseNvidia, windowsStats, parts, shownKey,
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

test("a locked Linux CPU meter offers setup even with a GPU reading", () => {
  const sample = "os=linux\ngpu_power=20\n";
  const locked = parseSh(sample + "rapl_locked=1\n");
  const missing = parseSh(sample);
  assert.equal(locked.raplLocked, true);
  assert.equal(missing.raplLocked, false);
  assert.deepEqual([locked.watts, locked.wattsFrom], [20, "GPU"]);
  assert.notEqual(shownKey(locked), shownKey(missing));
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
    const cpu = SH.match(/^ *cpu\(\) \{.*\}$/m)[0].replaceAll("/proc/stat", '"$1"');
    const out = execFileSync("sh", ["-c", `${cpu}\ncpu "$1"`, "sh", stat]).toString();
    assert.equal(out, "12345679017 345679012\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("WIN_ONCE stops on a failed CIM query, so the call exits nonzero and is asked again", () => {
  assert.match(WIN_ONCE, /Get-CimInstance Win32_ComputerSystem -ErrorAction Stop/);
});

test("parseWinOnce", () => {
  assert.deepEqual(parseWinOnce("C:\r\n68634124288\r\n"), { drive: "C:", ramTotal: 68634124288 });
  assert.deepEqual(parseWinOnce(""), { drive: null, ramTotal: null });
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
  assert.deepEqual(parseTypeperf("Error: No valid counters."), { cpu: null, availBytes: null, diskFree: null, cpuW: null });
});

test("parseNvidia", () => {
  assert.deepEqual(parseNvidia("9, 42, 26.89\r\n"), { gpu: 9, gpuTemp: 42, gpuW: 26.89 });
  assert.deepEqual(parseNvidia(""), { gpu: null, gpuTemp: null, gpuW: null });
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
