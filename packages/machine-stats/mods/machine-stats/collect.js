// Reads machines. `detect` tells a machine's OS once; `read` then asks it with that OS's
// commands only. Scripts and parsers are in parse.js.
//
// This computer goes through `sh()` (sh.js), which finds Git's sh.exe when Herdr runs on Windows;
// but on Windows (outside WSL mode) this computer is read as Windows, with typeperf. Another
// machine (`on`) is asked with `exec` directly, as sh.js does for it.
import { exec, settings, window } from "herdr";
import { sh } from "./sh.js";
import {
  UNAME, SH, WIN_ONCE, winCounters, TYPEPERF_TAIL, NVIDIA_ARGS,
  osFromUname, parseSh, parseWinOnce, parseTypeperf, parseNvidia, windowsStats,
} from "./parse.js";

const TIMEOUT = 15000;

const run = (cmd, args, on) => exec(cmd, args, { on, timeout: TIMEOUT });
// `args` become the script's $1...: "full" on a machine's first read (parse.js, SH).
const shell = (script, on, args = []) => (on ? run("sh", ["-c", script, "sh", ...args], on) : sh(["-c", script, "sh", ...args], { timeout: TIMEOUT }));
const ok = (r) => r && r.code === 0;

/**
 * The machine's OS and what reading it needs once: { os: "mac" | "linux" | "windows", once? }.
 * Throws when it can't tell (the machine is away, or answers neither sh nor cmd): the caller
 * asks again later, and keeps the answer once it has one.
 */
export async function detect(on) {
  let os = null;
  if (!on && window()?.platform === "windows" && !settings()?.wsl) os = "windows";
  if (!os) {
    try {
      const r = await shell(UNAME, on);
      if (ok(r)) os = osFromUname(r.stdout);
    } catch { /* no sh there */ }
  }
  if (!os && on) {
    // No sh on that machine (sh comes with Git for Windows only): Windows if cmd answers.
    const r = await run("cmd", ["/c", "ver"], on);
    if (ok(r) && /Windows/i.test(r.stdout)) os = "windows";
  }
  if (!os) throw new Error("couldn't tell this machine's OS");
  if (os !== "windows") return { os };
  const r = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", WIN_ONCE], on);
  // Not kept when it failed: the caller asks again later rather than keep a null RAM size.
  if (!ok(r)) throw new Error(`powershell: ${(r?.stderr || r?.stdout || "no answer").trim().slice(0, 150)}`);
  const once = parseWinOnce(r.stdout);
  return { os, once: { ...once, drive: once.drive ?? "C:" } };
}

/** One read of a machine whose `detect` answer is `info`. Throws when the machine doesn't answer. */
export async function read(on, info) {
  if (info.os === "windows") {
    const [perf, gpu] = await Promise.all([
      run("typeperf", [...winCounters(info.once), ...TYPEPERF_TAIL], on),
      // No NVIDIA GPU (or no driver): no GPU column, no GPU power.
      run("nvidia-smi", NVIDIA_ARGS, on).catch(() => null),
    ]);
    if (!ok(perf)) throw new Error(`typeperf exited ${perf.code}`);
    return windowsStats(parseTypeperf(perf.stdout, info.once.drive, info.once.counters), parseNvidia(ok(gpu) ? gpu.stdout : ""), info.once);
  }
  // The first good read also asks what doesn't change (the CPU's name, SSD or HDD), kept in
  // `info.fixed` for the reads after it.
  const r = await shell(SH, on, info.fixed ? [] : ["full"]);
  if (!r.stdout.includes("os=")) throw new Error(`stats script exited ${r.code}`);
  const s = parseSh(r.stdout);
  // A Mac's disk kinds come from diskutil on the first read only: kept by mount. A disk plugged
  // in later has no kind until the collector starts over.
  if (!info.fixed) {
    info.fixed = { cpuName: s.more.cpuName, diskKind: s.more.diskKind, kinds: Object.fromEntries((s.more.disks ?? []).map((d) => [d.mount, d.kind])) };
  } else {
    s.more.cpuName = info.fixed.cpuName;
    s.more.diskKind = info.fixed.diskKind;
    for (const d of s.more.disks ?? []) d.kind ??= info.fixed.kinds[d.mount] ?? null;
  }
  return s;
}
