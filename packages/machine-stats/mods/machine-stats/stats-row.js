// The vitals row: CPU GPU RAM SSD as label-over-number columns, then power over temperature.
// Drawn by machine-stats' own panel and by spaces-sidebar under each machine header:
//   const s = currentStats(shared(STATS_KEY), machine);
//   if (s) items.push(statsRow(s, theme(), { id: machine ?? "local", machine }));
// The same file is in machine-stats and spaces-sidebar (a mod imports from its own folder only,
// docs/check-shared.py): change both copies together.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";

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

// What hovering the row says. While names are hidden, a failure says no more than that (its
// message can carry the machine's name).
function tooltipOf(s, namesHidden) {
  const lines = [s.os ?? "?", `CPU ${pct(s.cpu)} · GPU ${pct(s.gpu)} · RAM ${pct(s.ram)} · disk ${pct(s.disk)}`];
  if (s.temp != null) lines.push(`${int(s.temp)}°C (${s.tempFrom})`);
  if (s.watts != null) {
    lines.push(`${int(s.watts)} W (${s.wattsFrom})`);
    // Its parts, each on its own line: "  CPU 18 W" / "  GPU 25 W".
    for (const [name, w] of [["CPU", s.cpuW], ["GPU", s.gpuW]]) if (w != null) lines.push(`  ${name} ${int(w)} W`);
  }
  if (s.error) lines.push(namesHidden ? "last read failed" : `last read failed: ${s.error}`);
  return lines.join("\n");
}

/**
 * One machine's row. `s` is what the collector published for it; `t` is theme().
 * Options: `id` (unique per row), `compact` (smaller type), `px` (side padding),
 * `namesHidden` (hide names is on).
 */
export function statsRow(s, t, { id = "local", compact = false, px = 8, namesHidden = false } = {}) {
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
  return h_flex().id(`stats-${id}`).flex_none().px(px).pt(1).pb(5).gap(6).items_start().text_size(size)
    .tooltip(tooltipOf(s, namesHidden))
    .child(col("CPU", pct(s.cpu), c(s.cpu), t))
    // No GPU reading (no NVIDIA GPU on Linux or Windows): no GPU column.
    .when(s.gpu != null, (el) => el.child(col("GPU", pct(s.gpu), c(s.gpu), t)))
    .child(col("RAM", pct(s.ram), c(s.ram), t))
    .child(col("SSD", pct(s.disk), s.error ? t.dim : t.foreground, t))
    .when(Boolean(watts || s.temp != null), el => el.child(v_flex().flex_none().w(compact ? SIDE_W_COMPACT : SIDE_W).items_end().font_semibold()
      .text_color(s.error ? t.dim : t.foreground)
      .when(Boolean(watts), column => column.child(watts))
      .when(s.temp != null, column => column.child(div().child(`${int(s.temp)}°`)))));
}
