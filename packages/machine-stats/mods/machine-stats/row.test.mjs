// node --test packages/machine-stats/mods/machine-stats/row.test.mjs
// The row in stats-row.js, drawn with stand-ins for "gpui-kit" and "gpui-base" that keep each element's
// children, so a test can read the text a row shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// Every element records what it's given: .child, .children, a HoverCard's .trigger and .content.
// .when(cond, fn) applies fn when cond holds; any other style call returns the element.
const ELEMENT = `const el = () => {
  const kids = [];
  const self = new Proxy(function () {}, { get: (_t, k) => {
    if (k === "then") return undefined;
    if (k === "kids") return kids;
    return (...a) => {
      if (k === "child" || k === "trigger" || k === "content") kids.push(a[0]);
      else if (k === "children") kids.push(...a[0]);
      else if (k === "when" && a[0]) a[1](self);
      return self;
    };
  } });
  return self;
};`;
const STUBS = {
  "gpui-kit": `${ELEMENT} export const div = el, svg = el; export class View {}`,
  "gpui-base": `${ELEMENT} export const v_flex = el, h_flex = el, HoverCard = { new: el };`,
};
const hooks = `const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(spec, ctx, next) {
  if (Object.hasOwn(STUBS, spec)) return { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true };
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hooks));

const { statsRow, currentStats, mountShown, labelShown, STALE_MS } = await import("./stats-row.js");
const { parseSh, parseTypeperf, parseNvidia, windowsStats } = await import("./parse.js");
const TYPEPERF_DRIVES = [
  '"(PDH-CSV 4.0)","\\\\W\\LogicalDisk(C:)\\% Free Space","\\\\W\\LogicalDisk(D:)\\% Free Space","\\\\W\\LogicalDisk(C:)\\Free Megabytes","\\\\W\\LogicalDisk(D:)\\Free Megabytes"',
  '"12/11/2026 17:40:01.994","50","50","500000","500000"',
].join("\r\n");

const texts = (node) => (node == null || node === false ? [] : typeof node === "string" ? [node] : node.kids.flatMap(texts));
// The row itself: a HoverCard's trigger (its first child), not the card.
const rowTexts = (s) => texts(statsRow(s, {}).kids[0]);

test("a cut read that kept the disk shows the disk, with dashes for CPU and RAM", () => {
  const s = parseSh('os=mac\nmacmon={"cpu_usage\ndisk=94\n');
  assert.equal(s.disk, 94);
  assert.deepEqual(rowTexts(s), ["CPU", "–", "RAM", "–", "SSD", "94%"]);
});

test("no figures at all: reading stats…", () => {
  assert.deepEqual(texts(statsRow(parseSh("os=mac\n"), {})), ["reading stats…"]);
  assert.deepEqual(texts(statsRow(null, {})), ["reading stats…"]);
});

test("no power reading: no power button, nothing in its place", () => {
  const s = parseSh("os=linux\ncpu=10\nram=20\ndisk=30\n");
  assert.deepEqual(rowTexts(s), ["CPU", "10%", "RAM", "20%", "SSD", "30%"]);
});

test("currentStats: a sample with no stamp or an old one isn't current", () => {
  const now = 10_000_000;
  const value = { machines: { "": { cpu: 1, at: now - 1000 }, old: { cpu: 2, at: now - STALE_MS }, saved: { cpu: 3 } } };
  assert.equal(currentStats(value, null, now).cpu, 1);
  assert.equal(currentStats(value, "old", now), null);
  assert.equal(currentStats(value, "saved", now), null);
  assert.equal(currentStats(value, "gone", now), null);
  assert.equal(currentStats(undefined, null, now), null);
});

test("while names are hidden, the card titles a remote machine \"remote\" and shortens home mounts", () => {
  const s = parseSh([
    "os=linux", "cpu=10", "ram=20", "disk=30",
    "vol=104857600|52428800|SSD|/",
    "vol=1920000000|1590000000|HDD|/home/alice/Storage/blue",
  ].join("\n"));
  const card = (namesHidden) => texts(statsRow(s, {}, { machine: "box", namesHidden }).kids[1]).join(" ");
  assert.match(card(false), /box/);
  assert.match(card(false), /\/home\/alice\/Storage\/blue/);
  assert.doesNotMatch(card(true), /box|alice/);
  assert.match(card(true), /remote/);
  assert.match(card(true), /~\/Storage\/blue/);
  assert.equal(mountShown("/Users/alice", true), "~");
  assert.equal(mountShown("/homework", true), "/homework");
  // A disk's own name, and the account in a removable disk's path: made-up, the same each time.
  const backup = mountShown("/Volumes/Alice Backup", true);
  assert.match(backup, /^\/Volumes\/[A-Z][A-Za-z ]*$/);
  assert.doesNotMatch(backup, /Alice/);
  assert.equal(mountShown("/Volumes/Alice Backup", true), backup);
  assert.equal(mountShown("/Volumes/Alice Backup/sub", true), `${backup}/…`);
  for (const root of ["/media", "/run/media"]) {
    const m = mountShown(`${root}/alice/AliceUSB`, true);
    assert.match(m, new RegExp(`^${root}/[A-Z][A-Za-z ]*$`));
    assert.doesNotMatch(m, /alice/i);
    assert.equal(mountShown(`${root}/alice`, true), root);
  }
  assert.equal(mountShown("/media/alice/AliceUSB", false), "/media/alice/AliceUSB");
  assert.equal(mountShown("/mediaplayer/x", true), "/mediaplayer/x");
  assert.equal(labelShown("Alice's data", false), "Alice's data");
  assert.doesNotMatch(labelShown("Alice's data", true), /Alice/);
  assert.equal(labelShown(null, true), null);
});

test("while names are hidden, a Windows drive's label is a made-up one", () => {
  const s = windowsStats(parseTypeperf(TYPEPERF_DRIVES, "C:"), parseNvidia(""), { drive: "C:", ramTotal: 1, kinds: {}, labels: { "D:": "Alice" } });
  const card = (namesHidden) => texts(statsRow(s, {}, { machine: "pc", namesHidden }).kids[1]).join(" ");
  assert.match(card(false), /Alice/);
  assert.doesNotMatch(card(true), /Alice/);
  assert.match(card(true), /D:/);
});

test("the card gives the row's disk figure to the system disk only", () => {
  const s = parseSh(["os=linux", "cpu=10", "ram=20", "disk=90", "vol=1000|500|SSD|/data"].join("\n"));
  const card = texts(statsRow(s, {}, { machine: "box" }).kids[1]).join(" ");
  assert.match(card, /\/data/);
  assert.match(card, /50%/);
  assert.doesNotMatch(card, /90%/);
});
