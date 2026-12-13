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

const { statsRow, currentStats, mountShown, labelShown, madeUp, STALE_MS } = await import("./stats-row.js");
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

// A made-up name is one of alias.js's folder names ("Clients", "Lab"), with a number when they run out.
const MADE = "[A-Z][A-Za-z]*(?: \\d+)?";
// The parts of a path as drawn, to compare whole names with: "~/Lab/Tools" -> ["~", "Lab", "Tools"].
const drawn = (shown) => shown.split("/").filter(Boolean);

test("while names are hidden, the card titles a remote machine \"remote\" and draws no name of a mount", () => {
  const s = parseSh([
    "os=linux", "cpu=10", "ram=20", "disk=30",
    "vol=104857600|52428800|SSD|/",
    "vol=1920000000|1590000000|HDD|/home/alice/Storage/blue",
    "vol=1920000000|1590000000|HDD|/mnt/client-name",
  ].join("\n"));
  // The texts the card draws, one each.
  const card = (namesHidden) => texts(statsRow(s, {}, { machine: "qz-machine", namesHidden }).kids[1]);
  assert.ok(card(false).includes("qz-machine"));
  assert.ok(card(false).includes("/home/alice/Storage/blue"));
  assert.ok(card(false).includes("/mnt/client-name"));
  const hidden = card(true);
  assert.ok(hidden.includes("remote") && !hidden.includes("qz-machine"));
  assert.ok(hidden.some((x) => new RegExp(`^~/${MADE}/${MADE}$`).test(x)), "the home mount");
  assert.ok(hidden.some((x) => new RegExp(`^/mnt/${MADE}$`).test(x)), "the /mnt mount");
  for (const name of ["alice", "Storage", "blue", "client-name"]) assert.ok(!hidden.some((x) => drawn(x).includes(name)), name);
});

test("mountShown: what names no one stays, and every other part of the path is made up", () => {
  const shown = (mount) => mountShown(mount, true);
  // Nothing to hide: the root, a drive's letter, a folder every Unix has, a home folder as "~".
  for (const [mount, as] of [["/", "/"], ["C:", "C:"], ["d:", "d:"], ["/home", "/home"], ["/mnt", "/mnt"], ["/media", "/media"],
    ["/home/alice", "~"], ["/Users/alice", "~"], ["/Users/alice/", "~"]]) assert.equal(shown(mount), as, mount);
  // Each real path, and what it is drawn as: what stays of it, then one made-up name for each name it holds.
  const real = [
    ["/home/alice/Storage/blue", "~", ["alice", "Storage", "blue"], 2],
    ["/Users/alice/data", "~", ["alice", "data"], 1],
    ["/mnt/client-name", "/mnt", ["client-name"], 1],
    ["/srv/users/alice/Storage", "/srv", ["users", "alice", "Storage"], 3],
    ["/var/lib/client-db", "/var", ["lib", "client-db"], 2],
    ["/opt/alice tools/inner", "/opt", ["alice tools", "inner"], 2],
    ["/Volumes/Alice Backup", "/Volumes", ["Alice Backup"], 1],
    ["/Volumes/Alice Backup/sub", "/Volumes", ["Alice Backup", "sub"], 2],
    // A first folder that isn't standard can be anyone's name.
    ["/acme", "", ["acme"], 1],
    ["/homework/inner", "", ["homework", "inner"], 2],
    ["/mediaplayer", "", ["mediaplayer"], 1],
    // A removable disk: "/media/<account>/<label>" loses the account, and the label is made up.
    ["/media/alice/AliceUSB", "/media", ["alice", "AliceUSB"], 1],
    ["/media/alice/AliceUSB/deep", "/media", ["alice", "AliceUSB", "deep"], 2],
    ["/media/usb-stick", "/media", ["usb-stick"], 1],
    ["/run/media/alice/AliceUSB", "/run/media", ["alice", "AliceUSB"], 1],
    ["/run/media/alice/AliceUSB/deep", "/run/media", ["alice", "AliceUSB", "deep"], 2],
    ["/run/media/usb-stick", "/run/media", ["usb-stick"], 1],
  ];
  for (const [mount, stays, names, made] of real) {
    const as = shown(mount);
    assert.match(as, new RegExp(`^${stays}${`/${MADE}`.repeat(made)}$`), `${mount} drawn as ${as}`);
    for (const name of names) assert.ok(!drawn(as).includes(name), `${mount}: "${name}" in ${as}`);
    assert.equal(shown(mount), as, "the same each time");
    assert.equal(mountShown(mount, false), mount, "and itself with names shown");
  }
  // Whatever it is, what isn't a path or a drive letter isn't drawn as it is.
  assert.match(shown("HarddiskVolume5"), new RegExp(`^${MADE}$`));
  assert.equal(labelShown("Alice's data", false), "Alice's data");
  assert.match(labelShown("Alice's data", true), new RegExp(`^${MADE}$`));
  assert.equal(labelShown(null, true), null);
});

test("one card's made-up names: a name is the same wherever it comes, and two names are never the same", () => {
  const fake = madeUp();
  // More names than alias.js has folders: none repeats.
  const names = Array.from({ length: 60 }, (_, i) => `disk-${i}`);
  const made = names.map(fake);
  assert.equal(new Set(made).size, names.length);
  assert.deepEqual(names.map(fake), made, "asked again, the same ones");
  // Two folders can differ by a capital only.
  assert.notEqual(fake("Data"), fake("data"));
  // Two disks under one folder read as two disks, and share that folder's made-up name.
  const disks = ["/mnt/storage/blue", "/mnt/storage/red"].map((m) => mountShown(m, true, fake));
  assert.notEqual(disks[0], disks[1]);
  assert.equal(disks[0].split("/")[2], disks[1].split("/")[2]);
  // A label that is a path's name gets that name's made-up one.
  assert.equal(labelShown("blue", true, fake), disks[0].split("/")[3]);
  // What is dropped tells nothing apart: two accounts' home folders are both "~".
  assert.equal(mountShown("/home/alice", true, fake), mountShown("/home/bob", true, fake));
});

test("a made-up name is never the name itself, nor no name at all", () => {
  // alias.js has forty folder names and gives each real name one of them: for some names, itself.
  // "Hardware" is one (a folder of alias.js that alias.js gives "Hardware").
  const itself = ["Hardware", "hardware", " HARDWARE "];
  for (const name of itself) {
    const shown = mountShown(`/mnt/${name}`, true);
    assert.match(shown, new RegExp(`^/mnt/${MADE}$`));
    assert.notEqual(shown.slice(5).toLowerCase(), "hardware", `${JSON.stringify(name)} drawn as ${shown}`);
  }
  assert.notEqual(labelShown("Hardware", true).toLowerCase(), "hardware");
  // A name of spaces gets a name too, and two of them two names.
  const fake = madeUp();
  const spaces = [mountShown("/mnt/ ", true, fake), mountShown("/mnt/  ", true, fake)];
  for (const shown of spaces) assert.match(shown, new RegExp(`^/mnt/${MADE}$`));
  assert.notEqual(spaces[0], spaces[1]);
});

test("while names are hidden, disks under different names read differently on a card", () => {
  // Thirty disks under /mnt: without one set of names for the card, some would share a made-up one.
  const vols = Array.from({ length: 30 }, (_, i) => `vol=1000|500|SSD|/mnt/client-${i}`);
  const s = parseSh(["os=linux", "cpu=10", "ram=20", "disk=30", "vol=1000|500|SSD|/", ...vols].join("\n"));
  const mounts = texts(statsRow(s, {}, { machine: "qz-machine", namesHidden: true }).kids[1]).filter((x) => x.startsWith("/mnt/"));
  assert.equal(mounts.length, 30);
  assert.equal(new Set(mounts).size, 30);
  assert.ok(mounts.every((x) => new RegExp(`^/mnt/${MADE}$`).test(x)));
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
