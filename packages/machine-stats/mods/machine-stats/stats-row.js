// The vitals row: CPU GPU RAM SSD as label-over-number columns, then power over temperature.
// Drawn by machine-stats' own panel and by spaces-sidebar under each machine header:
//   const s = currentStats(shared(STATS_KEY), machine);
//   if (s) items.push(statsRow(s, theme(), { id: machine ?? "local", machine }));
// The same file is in machine-stats and spaces-sidebar (a mod imports from its own folder only,
// docs/check-shared.py): change both copies together.
import { div } from "gpui-kit";
import { v_flex, h_flex, HoverCard } from "gpui-base";
import * as alias from "./alias.js";

/** The shared-state key the collector publishes under: { machines: { [name, or "" here]: stats } }. */
export const STATS_KEY = "machine-stats";

// The collector stamps each machine's figures with `at` when it publishes, and publishes again at
// least every HEARTBEAT_MS while it reads. Shared state outlives the collector (it is saved with
// Herdr's state), so figures older than STALE_MS are an old sample, not current ones: after the
// collector was removed, or from before Herdr restarted.
export const HEARTBEAT_MS = 60 * 1000;
export const STALE_MS = 3 * HEARTBEAT_MS;

/** One machine's published figures, or null when there are none or they are stale. */
export function currentStats(value, machine, now = Date.now()) {
  const s = value?.machines?.[machine ?? ""];
  return s && typeof s.at === "number" && now - s.at < STALE_MS ? s : null;
}

// Every line is the machine header's type size, so the columns' two lines and the last
// column's two lines (power, temperature) sit on the same rows.
const SIZE = 11;
const SIZE_COMPACT = 10;
// The power and temperature column's width, room for "105W": fixed, so
// the four columns don't shift sideways each time the watts gain or lose a digit.
const SIDE_W = 34;
const SIDE_W_COMPACT = 31;

const pct = (v) => (v == null ? "–" : `${Math.round(v)}%`);
const int = (v) => Math.round(v);

// Load: blue, then magenta, then bright magenta. Not yellow and red, which the sidebar uses for
// Working and Needs you. Theme colors, so light and dark both read.
// By the figure as drawn (rounded), so "70%" is never in the under-70 color.
function load(v, t) {
  if (v == null) return t.dim;
  const n = Math.round(v);
  if (n >= 85) return t.ansi13;
  if (n >= 70) return t.ansi5;
  return t.ansi4;
}

function col(label, value, color, t) {
  return v_flex().flex_1().min_w(0)
    .child(div().text_color(t.muted).truncate().child(label))
    .child(div().font_semibold().text_color(color).truncate().child(value));
}

// The hover card: a terminal-style readout of the machine, in the theme's mono face on the
// terminals' background. Load bars and per-core bars take the row's load colors.
const MONO = "Geist Mono";
const CARD_W = 300;
const BAR = 16;
// Per-core bars: each core a small box, filled from the bottom by its load, so an idle core is
// still a visible empty box.
const CORE_W = 5;
const CORE_H = 14;
const OS = { mac: "macOS", linux: "Linux", windows: "Windows" };

const GiB = 2 ** 30;
const gb = (b) => { const g = b / GiB; return g >= 100 ? `${Math.round(g)}` : g.toFixed(1); };
const clock = (mhz) => (mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`);
function upFor(sec) {
  const h = Math.floor(sec / 3600);
  if (h < 1) return "up <1h";
  const d = Math.floor(h / 24);
  return d ? `up ${d}d ${h % 24}h` : `up ${h}h`;
}

const span = (text, color) => div().flex_none().text_color(color).child(text);
const line = (...parts) => h_flex().gap(6).items_center().whitespace_nowrap().children(parts.filter(Boolean));

// [████████░░░░░░░░] 52%
function meter(v, color, t) {
  const n = v == null ? 0 : Math.round((Math.min(100, Math.max(0, v)) / 100) * BAR);
  return line(
    h_flex().flex_none()
      .when(n > 0, el => el.child(span("█".repeat(n), color)))
      .when(n < BAR, el => el.child(span("░".repeat(BAR - n), t.dim))),
    span(pct(v).padStart(4), color));
}

const coreBars = (loads, t) => h_flex().flex_wrap().gap(2).children(loads.map(v => {
  const h = Math.round((Math.min(100, Math.max(0, v ?? 0)) / 100) * CORE_H);
  return v_flex().flex_none().w(CORE_W).h(CORE_H).justify_end().rounded(1).bg(t.border)
    .when(h > 0, el => el.child(div().w_full().h(h).rounded(1).bg(load(v, t))));
}));

// "Intel(R) Core(TM) i7-10700 CPU @ 2.90GHz" -> "Intel Core i7-10700": the marks, "CPU" and the
// base clock (the card shows the clock now) take room the name needs.
const cpuLabel = (n) => n.replace(/\((R|TM|C)\)/gi, "").replace(/@.*$/, "").replace(/\s+\d+-Core Processor\s*$/i, "")
  .replace(/\b(CPU|Processor)\b/gi, "").replace(/\s+/g, " ").trim() || n;

function section(label, t, lines) {
  return h_flex().items_start().gap(8)
    .child(div().w(28).flex_none().font_semibold().text_color(t.ansi2).child(label))
    .child(v_flex().flex_1().min_w(0).gap(1).children(lines.filter(Boolean)));
}

// "18.2 / 63.9 GB  45.7 free", in TB from 1000 GB on (a 2 TB disk reads 1.79 / 1.79, not 1834).
function usedOf(used, total, t, free = total - used) {
  const tb = total >= 1000 * GiB;
  const f = (b) => (tb ? (b / 2 ** 40).toFixed(2) : gb(b));
  return line(span(`${f(used)} / ${f(total)} ${tb ? "TB" : "GB"}`, t.foreground), span(`${f(free)} free`, t.dim));
}

// While names are hidden, no name a disk's mount path or label holds is drawn: any part of a
// path can be an account's, a client's or a project's ("/home/alice/Storage/blue",
// "/mnt/client-name", "/Volumes/Alice Backup"). What stays is what names no one: "/", a Windows
// drive's letter, and a first folder every Unix has (STANDARD: "/mnt", "/media", "/home"...).
// A home folder with its account is "~", a removable disk's account goes
// ("/media/<account>/<label>", "/run/media/<account>/<label>"), and every other part of the
// path, like a label, is a made-up name from alias.js ("~/Archive/Clients", "/mnt/Prototypes").
const STANDARD = new Set([
  "bin", "boot", "dev", "etc", "home", "lib", "lib32", "lib64", "libx32", "media", "mnt", "opt", "proc",
  "root", "run", "sbin", "srv", "sys", "tmp", "usr", "var", "Users", "Volumes",
]);

/**
 * One card's made-up names: a name gets the same one wherever it comes on the card, and two
 * different names never get the same one (as the sidebar's folders: alias.js, `folder()`), so
 * "/mnt/a" and "/mnt/b" don't read alike. Given in the order asked: the same disks, the same names.
 */
export function madeUp() {
  const made = new Map(), taken = new Set();
  return (name) => {
    if (!made.has(name)) {
      // alias.js gives a name of spaces no name at all, and can give a name itself ("Hardware" is
      // one of its folders, in any case): neither is drawn. The next free one instead.
      const real = name.trim().toLowerCase(), avoid = new Set(taken);
      let n = alias.folder(real ? name : `blank ${name.length}`, avoid);
      while (n.toLowerCase() === real) {
        avoid.add(n);
        n = alias.folder(name, avoid);
      }
      taken.add(n);
      made.set(name, n);
    }
    return made.get(name);
  };
}

/** A disk's mount as drawn: itself, or while names are hidden with every name in it made up. */
export function mountShown(mount, namesHidden, fake = madeUp()) {
  if (!namesHidden || /^[A-Za-z]:$/.test(mount)) return mount;
  // Not a path and not a drive letter: nothing of it is known to be no one's name.
  if (!mount.startsWith("/")) return fake(mount);
  let parts = mount.split("/").filter(Boolean), head = "";
  if ((parts[0] === "home" || parts[0] === "Users") && parts.length > 1) { head = "~"; parts = parts.slice(2); }
  else if (parts[0] === "media") { head = "/media"; parts = parts.slice(parts.length > 2 ? 2 : 1); }
  else if (parts[0] === "run" && parts[1] === "media") { head = "/run/media"; parts = parts.slice(parts.length > 3 ? 3 : 2); }
  else if (STANDARD.has(parts[0])) { head = `/${parts[0]}`; parts = parts.slice(1); }
  return [head, ...parts.map(fake)].join("/") || "/";
}

/** A disk's label as drawn: itself, or a made-up name while names are hidden. */
export const labelShown = (label, namesHidden, fake = madeUp()) => (label && namesHidden ? fake(label) : label);

function card(s, t, { title, namesHidden }) {
  const m = s.more ?? {};
  const c = (v) => (s.error ? t.dim : load(v, t));
  const head = line(span("▍", t.ansi2), span(title, t.foreground).font_semibold(),
    span([OS[s.os] ?? s.os ?? "?", m.uptime != null && upFor(m.uptime)].filter(Boolean).join(" · "), t.dim));
  const rule = div().overflow_hidden().whitespace_nowrap().text_color(t.border).child("─".repeat(60));

  const cpu = section("CPU", t, [
    m.cpuName && div().text_color(t.muted).truncate().child(cpuLabel(m.cpuName)),
    line(meter(s.cpu, c(s.cpu), t), m.cpuMHz != null && span(clock(m.cpuMHz), t.dim)),
    ...(m.clusters ?? []).map(k => line(span(`${k.label}-cores`, t.muted), coreBars(k.cores, t), k.mhz != null && span(clock(k.mhz), t.dim))),
    m.cores?.length > 0 && h_flex().gap(6).items_center().child(span("cores", t.muted)).child(coreBars(m.cores, t)),
  ]);
  const gpuName = m.gpuName ?? (s.os === "mac" && /^Apple/.test(m.cpuName ?? "") ? `${cpuLabel(m.cpuName)} GPU` : null);
  const gpu = (s.gpu != null || gpuName) && section("GPU", t, [
    gpuName && div().text_color(t.muted).truncate().child(gpuName),
    s.gpu != null && line(meter(s.gpu, c(s.gpu), t), m.gpuMHz != null && span(clock(m.gpuMHz), t.dim)),
    m.vramTotal != null && m.vramUsed != null && line(span("vram", t.muted), usedOf(m.vramUsed, m.vramTotal, t)),
    m.gpuMem != null && line(span("mem", t.muted), span(`${gb(m.gpuMem)} GB`, t.foreground), span("unified", t.dim)),
  ]);
  const ram = section("RAM", t, [
    meter(s.ram, c(s.ram), t),
    m.ramTotal != null && m.ramUsed != null && usedOf(m.ramUsed, m.ramTotal, t),
    m.swapTotal > 0 && m.swapUsed != null && line(span("swap", t.muted), span(`${gb(m.swapUsed)} / ${gb(m.swapTotal)} GB`, t.foreground)),
  ]);
  // Every local disk when the machine lists them (the system one first, as the row's), else the
  // system disk alone.
  const ink = s.error ? t.dim : t.foreground;
  // One set of made-up names for the whole card: a name two disks share reads the same on both,
  // and two names never read the same.
  const fake = madeUp();
  const disk = m.disks?.length
    ? section("DSK", t, m.disks.flatMap((d, i) => [
      line(div().min_w(0).truncate().text_color(t.foreground).child(mountShown(d.mount, namesHidden, fake)), d.label && span(labelShown(d.label, namesHidden, fake), t.muted), d.kind && span(d.kind, t.dim))
        .when(i > 0, el => el.mt(4)),
      meter(d.system && s.disk != null ? s.disk : (100 * (d.total - d.free)) / d.total, ink, t),
      usedOf(d.total - d.free, d.total, t, d.free),
    ]))
    : section(diskLabel(s), t, [
      meter(s.disk, ink, t),
      m.diskTotal != null && m.diskFree != null && usedOf(m.diskTotal - m.diskFree, m.diskTotal, t, m.diskFree),
    ]);
  const power = s.watts != null ? section("PWR", t, [line(
    span(`${int(s.watts)} W`, t.foreground), span(s.wattsFrom, t.dim),
    ...[["cpu", s.cpuW], ["gpu", s.gpuW]].filter(([, w]) => w != null).map(([n, w]) => span(`${n} ${int(w)}`, t.muted)))])
    : null;
  const temp = s.temp != null && section("TMP", t, [line(span(`${int(s.temp)}°C`, t.foreground), span(s.tempFrom, t.dim))]);
  const err = s.error && line(span("!", t.ansi5), div().min_w(0).text_color(t.dim).truncate().child(namesHidden ? "last read failed" : `last read failed: ${s.error}`));

  return v_flex().w(CARD_W).p(10).gap(6).font_family(MONO).text_size(11)
    .bg(t.background).border_1().border_color(t.border).rounded(6)
    .children([head, rule, cpu, gpu, ram, disk, power, temp, err].filter(Boolean));
}

// "HDD" when the machine says its disk spins; "SSD" otherwise, as before the card knew.
const diskLabel = (s) => (s.more?.diskKind === "HDD" ? "HDD" : "SSD");

/**
 * One machine's row. `s` is what the collector published for it; `t` is theme().
 * Options: `id` (unique per row), `compact` (smaller type), `px` (side padding),
 * `namesHidden` (hide names is on).
 */
export function statsRow(s, t, { id = "local", compact = false, px = 8, namesHidden = false, machine = null } = {}) {
  const size = compact ? SIZE_COMPACT : SIZE;
  // Any figure is worth a row: a cut read can bring the disk alone ("–" for the rest).
  if (!s || (s.cpu == null && s.ram == null && s.disk == null)) {
    return h_flex().id(`stats-${id}`).flex_none().px(px).pb(5).text_size(size).text_color(t.dim)
      .when(Boolean(s?.error), (el) => el.tooltip(namesHidden ? "couldn't read this machine" : s.error))
      .child(s?.error ? "stats unavailable" : "reading stats…");
  }
  // A failed read keeps the last numbers, dimmed.
  const c = (v) => (s.error ? t.dim : load(v, t));
  const watts = s.watts == null ? null : `${int(s.watts)}W`;
  const row = h_flex().id(`stats-${id}`).flex_none().px(px).pt(1).pb(5).gap(6).items_start().text_size(size)
    .child(col("CPU", pct(s.cpu), c(s.cpu), t))
    // No GPU reading (no NVIDIA GPU on Linux or Windows): no GPU column.
    .when(s.gpu != null, (el) => el.child(col("GPU", pct(s.gpu), c(s.gpu), t)))
    .child(col("RAM", pct(s.ram), c(s.ram), t))
    .child(col(diskLabel(s), pct(s.disk), s.error ? t.dim : t.foreground, t))
    .when(Boolean(watts || s.temp != null), el => el.child(v_flex().flex_none().w(compact ? SIDE_W_COMPACT : SIDE_W).items_end().font_semibold()
      .text_color(s.error ? t.dim : t.foreground)
      .when(Boolean(watts), column => column.child(watts))
      .when(s.temp != null, column => column.child(div().child(`${int(s.temp)}°`)))));
  // While names are hidden the card is titled by the OS's place, not the machine's name.
  const title = machine == null ? "this computer" : namesHidden ? "remote" : machine;
  // flex_none: the card's own wrapper is what the spaces list holds, whose other children don't
  // shrink; without it a list long enough to scroll squashes the row.
  return HoverCard.new(`stats-card-${id}`).anchor("top_left").open_delay(400).close_delay(150)
    .flex_none().trigger(row).content(card(s, t, { title, namesHidden }));
}
