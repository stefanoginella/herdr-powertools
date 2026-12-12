// Machine stats: reads this computer and every connected machine (CPU, GPU, RAM, disk,
// temperature, power) and publishes the numbers in shared state under "machine-stats", so any
// mod can draw them (spaces-sidebar puts a row under each machine header).
//
// Props:
//   headless: true   collect only, draw nothing (a 0 px block in a layout whose sidebar draws them)
//   interval: s      seconds between reads when the layout has no "stats_interval" option (default 10, at least 5)
//   compact: true    smaller type in the standalone panel
//
// Without `headless` it draws its own panel (machine name + row each), for any layout.
//
// What it costs, and what keeps it small:
// - One copy collects, whichever started first (module scope is shared by every copy of the mod).
// - Nothing runs while the layout's "machine_stats" switch is off, or while Herdr isn't the active window.
// - Each machine has its own schedule: a slow or unreachable one holds no other row back, and one
//   that keeps failing is asked less often (doubling, up to 5 minutes).
// - A machine's OS is decided once per enabled period; then it's asked with that OS's commands only (collect.js).
// - Shared state is written only when a number as drawn changes (every write redraws every mod),
//   and once a minute besides: each machine's figures carry when they were published, and a row
//   drops figures older than three minutes (stats-row.js, currentStats). Shared state is saved with
//   Herdr's, so without that an old sample would show as current after the collector is gone.
//   The collector also clears its figures when it starts and when it closes.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { machines, shared, setShared, theme, props, window, checking, layoutOptions } from "herdr";
import { detect, read } from "./collect.js";
import { shownKey } from "./parse.js";
import { statsRow, currentStats, STATS_KEY, HEARTBEAT_MS } from "./stats-row.js";
import * as alias from "./alias.js";

const DEFAULT_SEC = 10;
const MIN_SEC = 5;
const MAX_BACKOFF_MS = 5 * 60 * 1000;

// The copy that collects, shared by every copy of this module.
let collector = null;

const namesHidden = () => shared("names.hidden") === true;

export default class MachineStats extends View {
  init(_p, cx) {
    this.machines = new Map(); // "" (this computer) or name -> { info, busy, next, fails, epoch }
    this.data = {};            // the same keys -> stats, as published
    this.shown = {};           // the same keys -> shownKey of what was published
    this.live = new Set();     // the keys the last tick asked for
    this.gen = 0;              // bumped when the switch turns off: reads begun before it are dropped
    this.publishedAt = 0;      // when the figures were last written
    // props() may answer for another copy after an await: keep what it says now.
    this.propSec = Number(props()?.interval) || 0;
    if (checking()) return;
    this.start(cx);
  }

  start(cx) {
    if (this.timer || !this.on()) return;
    this.timer = cx.timer.every(1000, cx => this.tick(cx));
    this.tick(cx);
  }

  stop() {
    this.timer?.cancel();
    this.timer = null;
    this.gen++;
    this.live.clear();
    this.machines.clear();
    this.data = {};
    this.shown = {};
    if (collector === this) {
      collector = null;
      if (shared(STATS_KEY) != null) setShared(STATS_KEY, null);
    }
  }

  async close() {
    this.stop();
  }

  on() {
    return layoutOptions()?.machine_stats !== false;
  }

  intervalMs() {
    const sec = Number(layoutOptions()?.stats_interval) || this.propSec || DEFAULT_SEC;
    return Math.max(MIN_SEC, sec) * 1000;
  }

  publish() {
    const at = this.publishedAt = Date.now();
    const machines = {};
    for (const [k, s] of Object.entries(this.data)) machines[k] = { ...s, at };
    setShared(STATS_KEY, { machines });
  }

  // Reads may start: the switch is on and Herdr is the active window.
  allowed() {
    return this.on() && !!window()?.active;
  }

  tick(cx) {
    // A hidden block need not draw again. Stop the timer on its first wake while off.
    if (!this.on()) return this.stop();
    if (collector && collector !== this) return;
    if (!collector) {
      collector = this;
      // What's there is from before this collector (a sample saved before Herdr restarted):
      // nothing shows until its own first read.
      if (shared(STATS_KEY) != null) setShared(STATS_KEY, null);
    }
    // Before the active check: a machine that leaves while Herdr is in the background loses its
    // figures then, so they can't come back as current when it reconnects. Writes only on a change.
    const names = [null, ...machines().filter((m) => m.name && m.layout !== "unavailable").map((m) => m.name)];
    const live = this.live = new Set(names.map((m) => m ?? ""));
    // A read still running for a machine that left belongs to before it left: drop it even if
    // the machine comes back (its first read included, before it had figures).
    for (const [k, st] of this.machines) if (!live.has(k)) st.epoch += 1;
    const gone = Object.keys(this.data).filter((k) => !live.has(k));
    if (gone.length) {
      for (const k of gone) { delete this.data[k]; delete this.shown[k]; }
      this.publish();
    }

    const now = Date.now();
    // Also while Herdr is in the background: its figures stay current, only not read.
    if (Object.keys(this.data).length && now - this.publishedAt >= HEARTBEAT_MS) this.publish();

    if (!window()?.active) return;

    for (const m of names) {
      const k = m ?? "";
      if (!this.machines.has(k)) this.machines.set(k, { info: null, busy: false, next: 0, fails: 0, epoch: 0 });
      const st = this.machines.get(k);
      if (st.busy || now < st.next) continue;
      st.busy = true;
      const gen = this.gen, epoch = st.epoch;
      // Dropped if the switch went off meanwhile, or the machine left the list (even if it is back).
      const stale = () => gen !== this.gen || epoch !== st.epoch || !this.on() || !this.live.has(k);
      cx.spawn(async () => {
        let s;
        try {
          st.info ??= await detect(m, () => !stale() && this.allowed());
          // detect() can take a while: don't start a read that is no longer wanted.
          if (!st.info || stale() || !this.allowed()) return;
          s = await read(m, st.info);
          if (stale()) return;
          st.fails = 0;
          st.next = Date.now() + this.intervalMs();
        } catch (e) {
          if (stale()) return;
          st.fails += 1;
          st.next = Date.now() + Math.min(MAX_BACKOFF_MS, this.intervalMs() * 2 ** st.fails);
          // Keep the last numbers (they dim) and say why.
          s = { ...(this.data[k] ?? { os: st.info?.os ?? null }), error: String(e?.message ?? e).slice(0, 200) };
        } finally {
          st.busy = false;
        }
        if (stale()) return;
        this.data[k] = s;
        const key = shownKey(s);
        if (key !== this.shown[k]) {
          this.shown[k] = key;
          this.publish();
        }
      });
    }
  }

  render(cx) {
    // Reading the option here makes Herdr redraw the retained copy on re-enable.
    const on = this.on();
    if (!checking() && on !== Boolean(this.timer)) cx.spawn(async cx => {
      await cx.sleep(0);
      if (this.on()) this.start(cx);
      else this.stop();
    });
    if (!on) return div().size_0();
    const p = props() ?? {};
    if (p.headless) return div().id("machine-stats").size_0();
    const t = theme();
    const value = shared(STATS_KEY);
    const hidden = namesHidden();
    const keys = ["", ...Object.keys(value?.machines ?? {}).filter((k) => k && currentStats(value, k)).sort()];
    return v_flex().id("machine-stats").size_full().overflow_y_scrollbar().bg(t.chrome).py(4).gap(2).children(
      keys.map((k) => v_flex().flex_none()
        .child(h_flex().h(22).px(8).gap(7).items_center().text_size(11).text_color(t.dim)
          .child(svg(`mods/workspace-chrome/${k ? "server" : "monitor"}.svg`).size(13).flex_none())
          .child(div().flex_1().truncate().child(k ? (hidden ? alias.machine(k) : k) : "This computer")))
        .child(statsRow(currentStats(value, k), t, { id: k || "local", compact: !!p.compact, namesHidden: hidden }))));
  }
}
