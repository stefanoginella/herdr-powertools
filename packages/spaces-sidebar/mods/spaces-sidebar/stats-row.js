// The vitals row: CPU GPU RAM SSD as label-over-number columns, then power over temperature.
// Drawn by machine-stats' own panel and by spaces-sidebar under each machine header:
//   const s = shared(STATS_KEY)?.machines?.[machine ?? ""];
//   if (s) items.push(statsRow(s, theme(), { id: machine ?? "local" }));
// The same file is in machine-stats and spaces-sidebar (a mod imports from its own folder only,
// docs/check-shared.py): change both copies together.
import { run, spaces } from "herdr";
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";

// sudo owns the password prompt in a terminal on the selected machine. Its rule
// permits one fixed read for the invoking uid. Dotted temp files are ignored by sudo.
const ENABLE_POWER = `sensor=/sys/class/powercap/intel-rapl:0/energy_uj
enable() {
  [ -f "$sensor" ] || return 1
  echo "Enable CPU power for this account on $(hostname). Administrator approval is required once."
  /usr/bin/sudo /bin/sh -ec '
    PATH=/usr/sbin:/usr/bin:/sbin:/bin
    case "$SUDO_UID" in ""|*[!0-9]*) exit 1;; esac
    file=$(mktemp /etc/sudoers.d/.herdr-rapl.XXXXXXXX)
    trap "rm -f -- $file" EXIT
    printf "#%s ALL=(root) NOPASSWD: %s\\n" "$SUDO_UID" "/bin/cat /sys/class/powercap/intel-rapl\\:0/energy_uj" > "$file"
    chmod 0440 "$file"
    visudo -cf "$file"
    mv -f "$file" "/etc/sudoers.d/herdr-rapl-$SUDO_UID"
  ' && /usr/bin/sudo -kn /bin/cat "$sensor" >/dev/null &&
    mkdir -p "$HOME/.config/herdr-powertools" && touch "$HOME/.config/herdr-powertools/machine-stats-rapl"
}
if enable; then echo "CPU power enabled."
else echo "Could not enable CPU power. Press Enter to close."; read -r reply; exit 1
fi`;

function enablePower(machine) {
  const space = spaces().find(s => (s.machine ?? null) === machine);
  const argv = ["/bin/sh", "-c", ENABLE_POWER];
  if (space) run("tab.new", { space: space.id, name: "Enable CPU power", argv });
  else run("space.new", { machine: machine ?? "", name: "Enable CPU power", argv });
}

/** The shared-state key the collector publishes under: { machines: { [name, or "" here]: stats } }. */
export const STATS_KEY = "machine-stats";

// Every line is the machine header's type size, so the columns' two lines and the last
// column's two lines (power, temperature) sit on the same rows.
const SIZE = 11;
const SIZE_COMPACT = 10;
// The power and temperature column's width, room for "105W" (and the button's padding): fixed, so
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
export function statsRow(s, t, { id = "local", compact = false, px = 8, namesHidden = false, machine = null } = {}) {
  const size = compact ? SIZE_COMPACT : SIZE;
  if (!s || (s.cpu == null && s.ram == null)) {
    return h_flex().id(`stats-${id}`).flex_none().px(px).pb(5).text_size(size).text_color(t.dim)
      .when(Boolean(s?.error), (el) => el.tooltip(namesHidden ? "couldn't read this machine" : s.error))
      .child(s?.error ? "stats unavailable" : "reading stats…");
  }
  // A failed read keeps the last numbers, dimmed.
  const c = (v) => (s.error ? t.dim : load(v, t));
  const canEnable = s.raplLocked && !s.error;
  const watts = s.watts == null ? null : `${int(s.watts)}W`;
  return h_flex().id(`stats-${id}`).flex_none().px(px).pt(1).pb(5).gap(6).items_start().text_size(size)
    .tooltip(tooltipOf(s, namesHidden))
    .child(col("CPU", pct(s.cpu), c(s.cpu), t))
    // No GPU reading (no NVIDIA GPU on Linux or Windows): no GPU column.
    .when(s.gpu != null, (el) => el.child(col("GPU", pct(s.gpu), c(s.gpu), t)))
    .child(col("RAM", pct(s.ram), c(s.ram), t))
    .child(col("SSD", pct(s.disk), s.error ? t.dim : t.foreground, t))
    .when(Boolean(canEnable || watts || s.temp != null), el => el.child(v_flex().flex_none().w(compact ? SIDE_W_COMPACT : SIDE_W).items_end().font_semibold()
      .text_color(s.error ? t.dim : t.foreground)
      .when(canEnable, column => column.child(div().id(`enable-power-${id}`)
        .px(2).rounded(2).bg(t.raised).cursor_pointer().text_color(t.ansi4)
        .hover(style => style.bg(t.hover)).tooltip("Enable CPU power readings for this account")
        .on_click((_e, cx) => { cx.stop_propagation(); enablePower(machine); })
        .child(watts ?? "W")))
      .when(Boolean(!canEnable && watts), column => column.child(watts))
      .when(s.temp != null, column => column.child(div().child(`${int(s.temp)}°`)))));
}
