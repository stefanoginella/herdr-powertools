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
    export const v_flex = el, h_flex = el;`,
};
const hooks = `const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(spec, ctx, next) {
  if (Object.hasOwn(STUBS, spec)) return { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true };
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hooks));

const { default: MachineStats } = await import("./main.js");
const { UNAME, SH, WIN_ONCE } = await import("./parse.js");
const { currentStats, HEARTBEAT_MS, STATS_KEY } = await import("./stats-row.js");

const LINUX = "os=linux\ncpu=10\nram=20\ndisk=30\n";
const flush = () => new Promise((r) => setImmediate(r));

// One collector with a clock of its own. `answer(cmd, args, on)` gives a command's result.
async function start(answer, machineNames, saved = {}, options = {}) {
  const calls = [];
  globalThis.__herdr = {
    machines: machineNames.map((name) => ({ name, layout: "ready" })),
    shared: { ...saved }, writes: 0, options,
    exec: (cmd, args, { on }) => { calls.push({ cmd, args, on: on ?? null }); return answer(cmd, args, on ?? null); },
  };
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  const tasks = [];
  const timers = new Set();
  const cx = {
    timer: { every(_ms, fn) { timers.add(fn); return { cancel: () => timers.delete(fn) }; } },
    sleep: flush, spawn: (fn) => tasks.push(fn(cx)),
  };
  const view = new MachineStats();
  view.init({}, cx);
  const settle = async () => { for (let i = 0; i < 5; i++) await flush(); await Promise.all(tasks); };
  return {
    h: globalThis.__herdr, calls, cx, view, settle, timers,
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
    if (cmd === "powershell") {
      assert.equal(args.at(-1), WIN_ONCE);
      powershell += 1;
      // The first call fails as Get-CimInstance -ErrorAction Stop does: the drive, then exit 1.
      return powershell === 1 ? Promise.resolve({ code: 1, stdout: "C:\r\n", stderr: "Get-CimInstance : Invalid class" }) : ok("C:\r\n68634124288\r\n");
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

test("off has no timer, stops a hidden copy and rejects old results after re-enable", async () => {
  const options = { machine_stats: false }, pending = deferred();
  let first = true;
  const c = await start((_cmd, args) => {
    if (args[1] === UNAME) return ok("Linux\n");
    if (first) { first = false; return pending.promise; }
    return ok(LINUX);
  }, [], {}, options);
  try {
    assert.equal(c.timers.size, 0);
    assert.equal(c.calls.length, 0);
    options.machine_stats = true;
    c.view.render(c.cx);
    await flush(); await flush();
    assert.equal(c.timers.size, 1);
    assert.equal(c.calls.length, 2);
    options.machine_stats = false;
    for (const tick of c.timers) tick(c.cx);
    assert.equal(c.timers.size, 0);
    options.machine_stats = true;
    c.view.render(c.cx);
    c.view.render(c.cx);
    await flush(); await flush();
    pending.resolve({ code: 0, stdout: LINUX.replace("cpu=10", "cpu=99") });
    await c.settle();
    assert.equal(c.timers.size, 1);
    assert.equal(c.h.shared[STATS_KEY].machines[""].cpu, 10);
    options.machine_stats = false;
    c.tick();
    assert.equal(c.h.shared[STATS_KEY], undefined);
    assert.equal(c.timers.size, 0);
  } finally { await c.stop(); }
});
