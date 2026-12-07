// The vitals row: CPU GPU RAM SSD as label-over-number columns, then power over temperature.
// Drawn by machine-stats' own panel and by spaces-sidebar under each machine header:
//   const s = shared(STATS_KEY)?.machines?.[machine ?? ""];
//   if (s) items.push(statsRow(s, theme(), { id: machine ?? "local" }));
// The same file is in machine-stats and spaces-sidebar (a mod imports from its own folder only,
// docs/check-shared.py): change both copies together.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";

/** The shared-state key the collector publishes under: { machines: { [name, or "" here]: stats } }. */
export const STATS_KEY = "machine-stats";

// Every line is the machine header's type size, so the columns' two lines and the last
// column's two lines (power, temperature) sit on the same rows.
const SIZE = 11;
const SIZE_COMPACT = 10;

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
  if (!s || (s.cpu == null && s.ram == null)) {
    return h_flex().id(`stats-${id}`).flex_none().px(px).pb(5).text_size(size).text_color(t.dim)
      .when(Boolean(s?.error), (el) => el.tooltip(namesHidden ? "couldn't read this machine" : s.error))
      .child(s?.error ? "stats unavailable" : "reading stats…");
  }
  // A failed read keeps the last numbers, dimmed.
  const c = (v) => (s.error ? t.dim : load(v, t));
  const side = [s.watts == null ? null : `${int(s.watts)}W`, s.temp == null ? null : `${int(s.temp)}°`].filter(Boolean);
  return h_flex().id(`stats-${id}`).flex_none().px(px).pt(1).pb(5).gap(6).items_start().text_size(size)
    .tooltip(tooltipOf(s, namesHidden))
    .child(col("CPU", pct(s.cpu), c(s.cpu), t))
    // No GPU reading (no NVIDIA GPU on Linux or Windows): no GPU column.
    .when(s.gpu != null, (el) => el.child(col("GPU", pct(s.gpu), c(s.gpu), t)))
    .child(col("RAM", pct(s.ram), c(s.ram), t))
    .child(col("SSD", pct(s.disk), s.error ? t.dim : t.foreground, t))
    // Power and temperature only when the machine tells them.
    .when(side.length > 0, (el) => el.child(v_flex().flex_none().items_end().font_semibold()
      .text_color(s.error ? t.dim : t.foreground)
      .children(side.map((text) => div().child(text)))));
}
