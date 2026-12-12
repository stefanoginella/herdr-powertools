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
const shell = (script, on) => (on ? run("sh", ["-c", script], on) : sh(["-c", script], { timeout: TIMEOUT }));
const ok = (r) => r && r.code === 0;

/**
 * The machine's OS and what reading it needs once: { os: "mac" | "linux" | "windows", once? }.
 * Throws when it can't tell (the machine is away, or answers neither sh nor cmd): the caller
 * asks again later, and keeps the answer once it has one.
 */
export async function detect(on, current = () => true) {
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
    if (!current()) return null;
    const r = await run("cmd", ["/c", "ver"], on);
    if (ok(r) && /Windows/i.test(r.stdout)) os = "windows";
  }
  if (!os) throw new Error("couldn't tell this machine's OS");
  if (os !== "windows") return { os };
  if (!current()) return null;
  const r = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", WIN_ONCE], on);
  // Not kept when it failed: the caller asks again later rather than keep a null RAM size.
  if (!ok(r)) throw new Error(`powershell: ${(r?.stderr || r?.stdout || "no answer").trim().slice(0, 150)}`);
  const once = parseWinOnce(r.stdout);
  return { os, once: { drive: once.drive ?? "C:", ramTotal: once.ramTotal } };
}

/** One read of a machine whose `detect` answer is `info`. Throws when the machine doesn't answer. */
export async function read(on, info) {
  if (info.os === "windows") {
    const [perf, gpu] = await Promise.all([
      run("typeperf", [...winCounters(info.once.drive), ...TYPEPERF_TAIL], on),
      // No NVIDIA GPU (or no driver): no GPU column, no GPU power.
      run("nvidia-smi", NVIDIA_ARGS, on).catch(() => null),
    ]);
    if (!ok(perf)) throw new Error(`typeperf exited ${perf.code}`);
    return windowsStats(parseTypeperf(perf.stdout), parseNvidia(ok(gpu) ? gpu.stdout : ""), info.once);
  }
  const r = await shell(SH, on);
  if (!r.stdout.includes("os=")) throw new Error(`stats script exited ${r.code}`);
  return parseSh(r.stdout);
}
