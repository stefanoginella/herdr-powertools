// node --test packages/machine-stats/mods/machine-stats/collector.test.mjs
// The collector in main.js, run under node with a stand-in for Herdr: "herdr", "gpui-kit" and
// "gpui-base" resolve to the small modules below, and every command goes to `h.exec`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const STUBS = {
  herdr: `const h = () => globalThis.__herdr;
    export const machines = () => h().machines;
    export const shared = (k) => h().shared[k];
    export const setShared = (k, v) => { h().writes += 1; if (v == null) delete h().shared[k]; else h().shared[k] = v; };
    export const theme = () => ({});
    export const props = () => ({});
    export const window = () => ({ active: true, visible: true, platform: "macos" });
    export const checking = () => false;
    export const layoutOptions = () => h().options;
    export const settings = () => ({});
    export const exec = (cmd, args, opts) => h().exec(cmd, args, opts ?? {});
    export const run = () => {};
    export const spaces = () => [];`,
  "gpui-kit": `const el = () => new Proxy(function () {}, { get: (_t, p) => (p === "then" ? undefined : () => el()) });
    export class View {}
    export const div = el, svg = el;`,
  "gpui-base": `const el = () => new Proxy(function () {}, { get: (_t, p) => (p === "then" ? undefined : () => el()) });
    export const v_flex = el, h_flex = el, HoverCard = { new: el };`,
};
const hooks = `const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(spec, ctx, next) {
  if (Object.hasOwn(STUBS, spec)) return { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true };
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hooks));

const { default: MachineStats } = await import("./main.js");
const { UNAME, SH, WIN_ONCE, WIN_EXTRA } = await import("./parse.js");
const { currentStats, HEARTBEAT_MS, STATS_KEY } = await import("./stats-row.js");

const LINUX = "os=linux\ncpu=10\nram=20\ndisk=30\n";
const flush = () => new Promise((r) => setImmediate(r));

// One collector with a clock of its own. `answer(cmd, args, on)` gives a command's result.
async function start(answer, machineNames, saved = {}) {
  const calls = [];
  globalThis.__herdr = {
    machines: machineNames.map((name) => ({ name, layout: "ready" })),
    shared: { ...saved }, writes: 0, options: {},
    exec: (cmd, args, { on }) => { calls.push({ cmd, args, on: on ?? null }); return answer(cmd, args, on ?? null); },
  };
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  const tasks = [];
  const cx = { timer: { every() {} }, spawn: (fn) => tasks.push(fn()) };
  const view = new MachineStats();
  view.init({}, cx);
  const settle = async () => { for (let i = 0; i < 5; i++) await flush(); await Promise.all(tasks); };
  return {
    h: globalThis.__herdr, calls, cx, view, settle,
    tick: () => view.tick(cx),
    advance: (ms) => { now += ms; },
    stop: async () => { await view.close(); Date.now = realNow; },
  };
}

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const ok = (stdout) => Promise.resolve({ code: 0, stdout, stderr: "" });

test("a read begun before a machine left is dropped, even if the machine is back when it ends", async () => {
  const pending = [];
  const c = await start((cmd, args, on) => {
    if (args?.[1] === UNAME) return ok("Linux\n");
    if (args?.[1] === SH && on === "box") { const d = deferred(); pending.push(d); return d.promise; }
    if (args?.[1] === SH) return ok(LINUX);
    return Promise.resolve({ code: 1, stdout: "", stderr: "" });
  }, ["box"]);
  try {
    for (let i = 0; i < 5; i++) await flush(); // this computer is read; the box's read stays pending
    assert.equal(pending.length, 1, "the box's read started");

    c.h.machines = [];               // the box leaves...
    c.tick();
    c.h.machines = [{ name: "box", layout: "ready" }]; // ...and comes back before the read ends
    c.tick();                        // still busy: no second read yet
    assert.equal(pending.length, 1);

    pending[0].resolve({ code: 0, stdout: "os=linux\ncpu=99\nram=99\ndisk=99\n", stderr: "" });
    for (let i = 0; i < 5; i++) await flush();
    assert.equal(c.h.shared["machine-stats"]?.machines?.box, undefined, "the old read isn't shown");

    c.tick();                        // the next tick reads it again, at once
    for (let i = 0; i < 5; i++) await flush();
    assert.equal(pending.length, 2);
    pending[1].resolve({ code: 0, stdout: "os=linux\ncpu=5\nram=6\ndisk=7\n", stderr: "" });
    for (let i = 0; i < 5; i++) await flush();
    assert.equal(c.h.shared["machine-stats"].machines.box.cpu, 5);
  } finally {
    await c.stop();
  }
});

test("a failed Windows setup call isn't kept: it is asked again after the backoff, then read", async () => {
  let powershell = 0;
  const TYPEPERF = [
    '"(PDH-CSV 4.0)","\\\\W\\Processor Information(_Total)\\% Processor Utility","\\\\W\\Memory\\Available Bytes","\\\\W\\LogicalDisk(C:)\\% Free Space"',
    '"12/07/2026 09:12:01.157","19.4","32186875904","2.9"',
  ].join("\r\n");
  const c = await start((cmd, args, on) => {
    if (on === null) return args?.[1] === UNAME ? ok("Linux\n") : ok(LINUX);
    if (cmd === "sh") return Promise.resolve({ code: 127, stdout: "", stderr: "sh: not found" });
    if (cmd === "cmd") return ok("\r\nMicrosoft Windows [Version 10.0.26100]\r\n");
    if (cmd === "powershell" && args.at(-1) === WIN_EXTRA) return ok("");
    if (cmd === "powershell") {
      assert.equal(args.at(-1), WIN_ONCE);
      powershell += 1;
      // The first call fails as Get-CimInstance -ErrorAction Stop does: the drive, then exit 1.
      return powershell === 1 ? Promise.resolve({ code: 1, stdout: "drive=C:\r\n", stderr: "Get-CimInstance : Invalid class" }) : ok("drive=C:\r\nram_total=68634124288\r\n");
    }
    if (cmd === "typeperf") return ok(TYPEPERF);
    return Promise.resolve({ code: 1, stdout: "", stderr: "" }); // nvidia-smi: no NVIDIA GPU
  }, ["win"]);
  try {
    await c.settle();
    assert.equal(powershell, 1);
    const failed = c.h.shared["machine-stats"].machines.win;
    assert.match(failed.error, /powershell/);
    assert.equal(failed.ram, undefined);

    c.advance(10_000); c.tick(); await c.settle();   // inside the backoff (2 x 10 s): not asked
    assert.equal(powershell, 1);

    c.advance(11_000); c.tick(); await c.settle();   // past it: asked again, then read
    assert.equal(powershell, 2);
    const win = c.h.shared["machine-stats"].machines.win;
    assert.equal(win.error, undefined);
    assert.equal(win.os, "windows");
    assert.equal(Math.round(win.ram), 53);
    assert.equal(Math.round(win.disk), 97);
  } finally {
    await c.stop();
  }
});

test("a sample saved before Herdr restarted isn't shown before the first fresh read", async () => {
  let release;
  const first = new Promise((r) => { release = r; });
  const saved = { [STATS_KEY]: { machines: { "": { os: "linux", cpu: 77, ram: 77, disk: 77, at: 999_000 } } } };
  const c = await start((cmd, args) => (args?.[1] === UNAME ? ok("Linux\n") : first), [], saved);
  try {
    await flush();
    assert.equal(c.h.shared[STATS_KEY], undefined, "cleared when the collector starts");
    release({ code: 0, stdout: LINUX, stderr: "" });
    await c.settle();
    assert.equal(currentStats(c.h.shared[STATS_KEY], null).cpu, 10);
  } finally {
    await c.stop();
  }
});

test("closing the collector (the mod removed) takes its figures away", async () => {
  const c = await start((cmd, args) => ok(args?.[1] === UNAME ? "Linux\n" : LINUX), []);
  await c.settle();
  assert.equal(c.h.shared[STATS_KEY].machines[""].cpu, 10);
  await c.stop();
  assert.equal(c.h.shared[STATS_KEY], undefined);
});

test("unchanged figures are published again each minute, so they stay current", async () => {
  const c = await start((cmd, args) => ok(args?.[1] === UNAME ? "Linux\n" : LINUX), []);
  try {
    await c.settle();
    const writes = c.h.writes;
    for (let i = 0; i < 5; i++) { c.advance(10_000); c.tick(); await c.settle(); }
    assert.equal(c.h.writes, writes, "same figures: no writes inside the minute");
    c.advance(10_000); c.tick(); await c.settle();
    assert.equal(c.h.writes, writes + 1);
    // Ten minutes on, the row still has figures: the stamp kept up.
    for (let i = 0; i < 60; i++) { c.advance(10_000); c.tick(); await c.settle(); }
    assert.equal(currentStats(c.h.shared[STATS_KEY], null, Date.now()).cpu, 10);
  } finally {
    await c.stop();
  }
});

test("a Mac's disk kinds: a volume that goes takes its kind along, a new one is asked about", async () => {
  const fulls = [];
  let vols = ["vol=100|50|SSD|/", "vol=200|100|HDD|/Volumes/Backup"];
  const c = await start((cmd, args, on) => {
    if (args?.[1] === UNAME) return ok(on ? "Darwin\n" : "Linux\n");
    if (args?.[1] === SH && on === "mac") {
      const full = args[3] === "full";
      fulls.push(full);
      // diskutil's kinds come only on a full read.
      return ok(["os=mac", "cpu=1", "ram=2", "disk=3", ...vols.map((v) => (full ? v : v.replace(/\|(SSD|HDD)\|/, "||")))].join("\n"));
    }
    return ok(LINUX);
  }, ["mac"]);
  const kinds = () => Object.fromEntries(c.h.shared[STATS_KEY].machines.mac.more.disks.map((d) => [d.mount, d.kind]));
  const next = async () => { c.advance(10_000); c.tick(); await c.settle(); };
  try {
    await c.settle();
    assert.deepEqual(kinds(), { "/": "SSD", "/Volumes/Backup": "HDD" });
    await next();                                    // not full: the kinds are the kept ones
    assert.deepEqual(kinds(), { "/": "SSD", "/Volumes/Backup": "HDD" });
    vols = ["vol=100|50|SSD|/"];                     // the backup disk is unplugged...
    await next();
    vols = ["vol=100|50|SSD|/", "vol=500|400|SSD|/Volumes/Backup"]; // ...and another one mounts there
    await next();
    assert.equal(kinds()["/Volumes/Backup"], null, "not the old disk's HDD");
    await next();                                    // that new mount made this read a full one
    assert.deepEqual(kinds(), { "/": "SSD", "/Volumes/Backup": "SSD" });
    assert.deepEqual(fulls, [true, false, false, false, true]);
    await next();
    assert.equal(fulls.at(-1), false, "and back to plain reads");
  } finally {
    await c.stop();
  }
});

test("a full read that can't tell a kind or the CPU keeps what an earlier one did", async () => {
  let vols = ["vol=100|50|HDD|/"];
  let failing = false;
  const c = await start((cmd, args, on) => {
    if (args?.[1] === UNAME) return ok(on ? "Darwin\n" : "Linux\n");
    if (args?.[1] === SH && on === "mac") {
      const full = args[3] === "full";
      // diskutil and sysctl answering nothing: no cpu_name, no disk_kind, no volume kinds.
      const told = full && !failing;
      return ok([
        "os=mac", "cpu=1", "ram=2", "disk=3",
        ...(told ? ["cpu_name=Apple M2", "disk_kind=HDD"] : []),
        ...vols.map((v) => (told ? v : v.replace(/\|(SSD|HDD)\|/, "||"))),
      ].join("\n"));
    }
    return ok(LINUX);
  }, ["mac"]);
  const more = () => c.h.shared[STATS_KEY].machines.mac.more;
  const next = async () => { c.advance(10_000); c.tick(); await c.settle(); };
  try {
    await c.settle();
    assert.equal(more().diskKind, "HDD");
    vols = ["vol=100|50|HDD|/", "vol=500|400|SSD|/Volumes/Stick"];
    failing = true;
    await next();                                    // the new mount: next read is a full one...
    await next();                                    // ...whose diskutil fails
    assert.equal(more().diskKind, "HDD");
    assert.equal(more().cpuName, "Apple M2");
    assert.equal(more().disks.find((d) => d.mount === "/").kind, "HDD");
    await next();                                    // and the plain reads after it keep them too
    assert.equal(more().diskKind, "HDD");
    assert.equal(more().disks.find((d) => d.mount === "/").kind, "HDD");
  } finally {
    await c.stop();
  }
});

test("the card's Windows extras can fail or time out: the row stays, and they are asked again later", async () => {
  let extra = 0;
  const TYPEPERF = [
    '"(PDH-CSV 4.0)","\\\\W\\Processor Information(_Total)\\% Processor Utility","\\\\W\\Memory\\Available Bytes","\\\\W\\LogicalDisk(C:)\\% Free Space"',
    '"12/07/2026 09:12:01.157","19.4","32186875904","2.9"',
  ].join("\r\n");
  const c = await start((cmd, args, on) => {
    if (on === null) return args?.[1] === UNAME ? ok("Linux\n") : ok(LINUX);
    if (cmd === "sh") return Promise.resolve({ code: 127, stdout: "", stderr: "sh: not found" });
    if (cmd === "cmd") return ok("\r\nMicrosoft Windows [Version 10.0.26100]\r\n");
    if (cmd === "powershell" && args.at(-1) === WIN_ONCE) return ok("drive=C:\r\nram_total=68634124288\r\n");
    if (cmd === "powershell" && args.at(-1) === WIN_EXTRA) {
      extra += 1;
      // The first one times out, as exec does: it rejects.
      return extra === 1 ? Promise.reject(new Error("timed out")) : ok("cpu_name=Intel(R) Core(TM) i7-10700 CPU @ 2.90GHz\r\ndisk_kind=SSD\r\n");
    }
    if (cmd === "typeperf") return ok(TYPEPERF);
    return Promise.resolve({ code: 1, stdout: "", stderr: "" });
  }, ["win"]);
  const win = () => c.h.shared["machine-stats"].machines.win;
  try {
    await c.settle();
    assert.equal(extra, 1);
    assert.equal(win().error, undefined, "the row doesn't need them");
    assert.equal(Math.round(win().ram), 53);
    assert.equal(win().more.cpuName, null);
    for (let i = 0; i < 5; i++) { c.advance(10_000); c.tick(); await c.settle(); }
    assert.equal(extra, 1, "not asked at every read");
    c.advance(10 * 60_000); c.tick(); await c.settle();
    assert.equal(extra, 2, "asked again ten minutes on");
    assert.match(win().more.cpuName, /i7-10700/);
    assert.equal(win().more.diskKind, "SSD");
    c.advance(10 * 60_000); c.tick(); await c.settle();
    assert.equal(extra, 2, "and kept once it came");
  } finally {
    await c.stop();
  }
});
