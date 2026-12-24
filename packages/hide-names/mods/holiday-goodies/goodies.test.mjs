import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";
import { today } from "./calendar.js";
import { COFFEE, GOODIES, goodieOf } from "./goodies.js";
import { MASCOTS, mascot } from "./mascots.js";

const on = (year, month, day) => {
  const found = today(GOODIES, new Date(year, month - 1, day, 12));
  return found && (found.goodie.daily ? `${found.goodie.id} ${found.day}` : found.goodie.id);
};
const claude = '<svg viewBox="0 0 24 24"><title>Claude</title><path d="M0 0h9v9z" fill="#D97757"></path></svg>';

test("fixed days, first and last included, and days that run over New Year", () => {
  assert.deepEqual([19, 20, 25, 26].map(d => on(2026, 12, d)), [null, "santa-hat", "santa-hat", "santa-hat"]);
  assert.deepEqual([27, 28, 29, 30].map(d => on(2026, 12, d)), ["kwanzaa 2", "kwanzaa 3", "kwanzaa 4", "kwanzaa 5"]);
  assert.deepEqual([on(2026, 12, 31), on(2027, 1, 1), on(2027, 1, 2)], ["new-year", "new-year", null]);
  assert.deepEqual([on(2027, 5, 4), on(2027, 4, 1), on(2027, 7, 1)], ["may-the-fourth", "april-fools", null]);
  assert.deepEqual([on(2028, 2, 29), on(2027, 2, 28), on(2027, 3, 1)], ["leap-day", null, null]);
  assert.deepEqual([on(2026, 7, 31), on(2027, 7, 30), on(2027, 7, 23)], ["sysadmin-day", "sysadmin-day", null]);
  assert.deepEqual([on(2026, 2, 13), on(2027, 8, 13), on(2028, 10, 13), on(2027, 7, 13)], ["friday-13", "friday-13", "friday-13", null]);
  // Day 256 is a day earlier in a leap year.
  assert.deepEqual([on(2027, 9, 13), on(2028, 9, 12), on(2028, 9, 13)], ["programmers-day", "programmers-day", null]);
});

test("Easter in both calendars", () => {
  const sundays = [[2027, 3, 28], [2028, 4, 16], [2030, 4, 21], [2031, 4, 13], [2027, 5, 2], [2029, 4, 8], [2030, 4, 28], [2038, 4, 25]];
  const easter = GOODIES.filter(g => g.id === "easter");
  for (const [y, m, d] of sundays) {
    assert.deepEqual([-1, 0, 1, 2].map(by => today(easter, new Date(y, m - 1, d + by, 12))?.day ?? 0), [0, 1, 2, 0], `${y}-${m}-${d}`);
  }
  // In 2029 it is April 1: the single day goes first, and Easter Monday is left.
  assert.deepEqual([on(2029, 4, 1), on(2029, 4, 2)], ["april-fools", "easter"]);
});

test("when Hanukkah and Christmas overlap they take turns, and the hat has December 25", () => {
  assert.deepEqual([24, 25, 28].map(d => on(2027, 12, d)), ["hanukkah 1", "santa-hat", "hanukkah 5"]);
  assert.deepEqual([12, 19].map(d => on(2028, 12, d)), ["hanukkah 1", "hanukkah 8"]);
});

test("every goodie has a day in each year the moving dates cover", () => {
  for (let year = 2027; year <= 2031; year++) {
    const seen = new Set();
    for (let day = new Date(year, 0, 1, 12); day.getFullYear() === year; day.setDate(day.getDate() + 1)) seen.add(today(GOODIES, day)?.goodie.id);
    assert.deepEqual(GOODIES.map(g => g.id).filter(id => !seen.has(id)), year === 2028 ? [] : ["leap-day"], String(year));
  }
});

test("a birthday goes before the day's goodie, and the nightcap is for nights with none", () => {
  const at = (month, day, hour, birthday) => goodieOf(new Date(2027, month - 1, day, hour), birthday)?.goodie.id ?? null;
  assert.deepEqual([at(5, 4, 12, "05-04"), at(5, 4, 12, "05-05"), at(5, 5, 1, "05-05")], ["birthday", "may-the-fourth", "birthday"]);
  assert.deepEqual([at(7, 2, 0), at(7, 2, 4), at(7, 2, 5), at(7, 1, 23), at(5, 4, 1)], ["nightcap", "nightcap", null, null, "may-the-fourth"]);
  for (const wrong of [undefined, null, "", "5-4", "tomorrow", 504]) assert.equal(at(7, 2, 12, wrong), null);
});

test("every goodie draws on every mascot, on each of its days", () => {
  const night = goodieOf(new Date(2027, 6, 2, 1)).goodie, birthday = goodieOf(new Date(2027, 6, 2, 12), "07-02").goodie;
  const drawn = [...GOODIES, night, birthday, COFFEE].map(g => ({ ...g, length: g.on?.length ?? 1 }));
  for (const key of MASCOTS) for (const { id, art, length } of drawn) for (let day = 1; day <= length; day++) {
    const svg = art.draw(mascot(claude, key), day);
    assert.match(svg, new RegExp(`^<svg [^>]*viewBox="0 0 ${art.width} 24">.*</svg>\n$`), `${id} on ${key}`);
    assert.doesNotMatch(svg, /undefined|NaN|<title>/, `${id} on ${key}`);
    assert.equal(svg.split("<g").length, svg.split("</g>").length, `${id} on ${key}`);
  }
});

test("a mascot keeps its colors, and a one-color one gets a gray", () => {
  assert.match(mascot(claude, "claude").full(), /<path d="M0 0h9v9z" fill="#D97757">/);
  const glyph = mascot('<?xml version="1.0"?>\n<svg fill="currentColor" fill-rule="evenodd" viewBox="0 0 48 24"><path fill="#fff" d="M0 0h9v9z"/></svg>', "cursor").full();
  assert.match(glyph, /^<g transform="translate\(0 6\) scale\(0.5\)" fill-rule="evenodd" fill="#8f929c"><path fill="#8f929c"/);
  assert.equal(mascot(null, "claude"), null);
  assert.equal(mascot("not a picture", "claude"), null);
});

const FEATURES = "powertools.features", BIRTHDAY = "holiday-goodies.birthday";
function mod({ values = {}, files = { "/home/icons/claude.svg": claude }, day = [2026, 12, 24], overlay } = {}) {
  const log = [], clock = { day }, timers = [];
  const host = {
    View: class {}, div: () => ({}), checking: () => false, props: () => ({ overlay }), appHome: () => "/home", console: { log: text => log.push(text) },
    MASCOTS, mascot, COFFEE, goodieOf: (_now, birthday) => goodieOf(new Date(clock.day[0], clock.day[1] - 1, clock.day[2], 12), birthday),
    shared: key => values[key], setShared: (key, value) => { values[key] = value; log.push(key); },
    readTextFile: async path => files[path] ?? null,
    writeTextFile: async (path, text, expected) => {
      if (files.locked) throw new Error("changed on disk");
      assert.equal(expected, files[path] ?? null);
      files[path] = text; log.push("file");
    },
    notify: note => log.push(note.title), closeOverlay: id => log.push(`close ${id}`),
  };
  const { HolidayGoodies } = functionsFrom(new URL("main.js", import.meta.url), host, ["HolidayGoodies"]);
  const cx = { jobs: [], sleep: async () => {}, spawn(task) { this.jobs.push(task(cx)); }, timer: { every: (_ms, fn) => timers.push(fn) } };
  const view = new HolidayGoodies();
  view.init(null, cx);
  const settled = () => Promise.all(cx.jobs.splice(0));
  return { values, files, log, clock, settled, worn: () => values["holiday-goodies"],
    tick() { timers.forEach(fn => fn(cx)); return settled(); }, draw() { view.render(cx); return settled(); } };
}

test("the headless copy follows the date, and writes nothing while the goodie stays", async () => {
  const m = mod();
  await m.settled();
  assert.equal(JSON.stringify(m.worn()), JSON.stringify({ height: 16,
    day: { id: "santa-hat", width: 16, icons: { "icons/claude.svg": "holiday-goodies/santa-hat/claude.svg" } },
    coffee: { id: "coffee", width: 27.3, icons: { "icons/claude.svg": "holiday-goodies/coffee/claude.svg" } } }));
  assert.deepEqual(m.log.splice(0), ["file", "file", "holiday-goodies"]);
  await m.tick();
  await m.draw();
  assert.deepEqual(m.log, []);
  m.clock.day = [2026, 12, 28];
  await m.tick();
  assert.equal(m.worn().day.id, "kwanzaa-3");
  m.clock.day = [2027, 1, 2];
  await m.tick();
  assert.equal(m.worn().day, null);
  assert.ok(m.worn().coffee);
  m.log.length = 0;
  await m.tick();
  assert.deepEqual(m.log, []);
});

test("the switch and the birthday of Power Tools Settings work at the next draw", async () => {
  const m = mod({ day: [2027, 7, 2], values: { [FEATURES]: { issues: false } } });
  await m.settled();
  assert.equal(m.worn().day, null);
  m.values[BIRTHDAY] = "07-02";
  await m.draw();
  assert.equal(m.worn().day.id, "birthday");
  m.values[FEATURES] = { holiday_goodies: false };
  await m.draw();
  assert.equal(m.worn(), null);
  m.log.length = 0;
  await m.tick();
  assert.deepEqual(m.log, []);
  m.values[FEATURES] = { holiday_goodies: true };
  await m.draw();
  assert.equal(m.worn().day.id, "birthday");
});

test("turned off while the pictures are being written, it ends off", async () => {
  const m = mod();
  m.values[FEATURES] = { holiday_goodies: false };
  await m.draw();
  assert.equal(m.worn() ?? null, null);
});

test("opened as an overlay, the mod flips the switch and leaves the other features alone", async () => {
  const values = { [FEATURES]: { issues: false } };
  const off = mod({ values, overlay: "o1" });
  await off.settled();
  assert.deepEqual(off.log, [FEATURES, "Goodies are off", "close o1"]);
  assert.equal(JSON.stringify(values[FEATURES]), JSON.stringify({ issues: false, holiday_goodies: false }));
  const back = mod({ values, overlay: "o2" });
  await back.settled();
  assert.deepEqual(back.log, [FEATURES, "Ho ho ho!", "close o2"]);
  assert.equal(values[FEATURES].holiday_goodies, true);
  assert.equal(values["holiday-goodies"], undefined);
});

test("a picture that can't be written puts nothing on, and the next check tries again", async () => {
  const files = { "/home/icons/claude.svg": claude, locked: true };
  const m = mod({ files });
  await m.settled();
  assert.deepEqual(m.log, ["holiday-goodies: changed on disk"]);
  assert.equal(m.worn(), undefined);
  files.locked = false;
  await m.tick();
  assert.equal(m.worn().day.id, "santa-hat");
});

test("a pane gets the day's goodie, and coffee after an hour of work", () => {
  const hat = { width: 16, icons: { "icons/claude.svg": "hat" } }, mug = { width: 26.7, icons: { "icons/claude.svg": "mug" } };
  const now = Date.now(), minutes = n => now - n * 60000;
  const picture = ({ on = { height: 16, day: hat, coffee: mug }, status = "working", since = minutes(5), icon = "icons/claude.svg" } = {}) => {
    const { goodie } = functionsFrom(new URL("../tabs-names/goodie.js", import.meta.url),
      { shared: () => on, agents: () => [{ address: "t2", since: minutes(500) }, { address: "t1", since }] }, ["goodie"]);
    return goodie({ terminal: "t1", status, program: { icon } })?.path ?? null;
  };
  assert.deepEqual([picture(), picture({ since: minutes(61) }), picture({ since: minutes(61), status: "idle" }), picture({ since: null })],
    ["hat", "mug", "hat", "hat"]);
  assert.deepEqual([picture({ on: null }), picture({ icon: "my/own.svg", since: minutes(61) }), picture({ on: { height: 16, day: null, coffee: mug } })],
    [null, null, null]);
});

test("the layout has one headless copy, which takes no room", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));
  const blocks = [];
  const visit = node => { if (node.content?.mod === "holiday-goodies") blocks.push(node); (node.children ?? []).forEach(visit); };
  visit(layout);
  assert.deepEqual(blocks.map(b => [b.size, b.content.props, b.hidden]), [[{ px: 0 }, { headless: true }, undefined]]);
});
