import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import { readFileSync } from "node:fs";
import { pinPlaylist, playlistId, readPins } from "./pins.js";
import { coverAsset, hasStatus, scrollDistance, statusWidth } from "./display.js";

test("pausing keeps the transport visible while a closed or empty player folds to its launcher", () => {
  const state = { running: true, track: { id: "spotify:track:demo" } };
  assert.equal(statusWidth({ ...state, playing: true }), 320);
  assert.equal(statusWidth({ ...state, playing: false }), 320);
  assert.equal(statusWidth({ running: false }), 32);
  assert.equal(statusWidth({ running: true, track: null }), 32);
});

test("the marquee scrolls only the clipped width at the current Herdr zoom", () => {
  assert.equal(scrollDistance(500, 250, 2), 125);
  assert.equal(scrollDistance(249, 250, 1), 0);
  assert.equal(scrollDistance(undefined, 250, 1), 0);
  assert.equal(scrollDistance(200, undefined, 1), 0);
});

test("artwork cache paths are keyed by Spotify's CDN image ID", () => {
  const key = "a".repeat(40);
  assert.equal(coverAsset("https://i.scdn.co/image/" + key), "data/spotify-mini/art/" + key + ".jpg");
  for (const url of ["https://example.com/image/" + key, "file:///tmp/a.jpg", "https://i.scdn.co/image/../secret"]) {
    assert.equal(coverAsset(url), null);
  }
});

const statusBlock = { id: "spotify-status", type: "block", content: { mod: "spotify-mini", props: { statusBlock: "spotify-status" } } };
const withStatus = (block = statusBlock, options) => ({
  id: "root", type: "column", options,
  children: [{ id: "main", type: "block", content: { tab: "active" } }, { id: "status-row", type: "row", children: [block] }],
});

test("a status block counts only where the layout shows it", () => {
  const shows = (tree, values) => hasStatus(tree, values, "spotify-mini");
  assert.equal(shows(withStatus(), {}), true);
  assert.equal(shows(withStatus({ ...statusBlock, hidden: true }), {}), false);
  assert.equal(shows({ id: "root", type: "column", children: [] }, {}), false);
  assert.equal(shows(null, {}), false);
  // The player dialog and another mod's block are not status blocks.
  assert.equal(shows(withStatus({ id: "player", type: "block", content: { mod: "spotify-mini" } }), {}), false);
  assert.equal(shows(withStatus({ ...statusBlock, content: { ...statusBlock.content, mod: "other" } }), {}), false);
  const stack = active => ({ id: "root", type: "stack", active, children: [statusBlock, { id: "other", type: "block", content: { mod: "other" } }] });
  assert.equal(shows(stack("spotify-status"), {}), true);
  assert.equal(shows(stack("other"), {}), false);
  // Herdr shows a stack's first child that is not hidden when `active` names none of them.
  assert.equal(shows(stack(undefined), {}), true);
  assert.equal(shows(stack("gone"), {}), true);
  const hiddenFirst = stack("spotify-status");
  hiddenFirst.children[0] = { ...statusBlock, hidden: true };
  assert.equal(shows(hiddenFirst, {}), false);
  const hiddenOther = stack("other");
  hiddenOther.children[1] = { ...hiddenOther.children[1], hidden: true };
  assert.equal(shows(hiddenOther, {}), true);
});

test("a layout option's selected value hides or shows the status block over the saved click", () => {
  const shows = (tree, values) => hasStatus(tree, values, "spotify-mini");
  const off = { kind: "switch", label: "Spotify Mini", default: true, set: { off: { "spotify-status": { hidden: true } } } };
  assert.equal(shows(withStatus(statusBlock, { spotify_mini: off }), { spotify_mini: true }), true);
  assert.equal(shows(withStatus(statusBlock, { spotify_mini: off }), { spotify_mini: false }), false);
  // A value Herdr did not report leaves the layout as written.
  assert.equal(shows(withStatus(statusBlock, { spotify_mini: off }), {}), true);
  assert.equal(shows(withStatus(statusBlock, { spotify_mini: off }), undefined), true);
  // An option can hide the row the block is in, and a choice names its value.
  const row = { kind: "choice", label: "Status row", default: "show", set: { hide: { "status-row": { hidden: true } } } };
  assert.equal(shows(withStatus(statusBlock, { row }), { row: "hide" }), false);
  assert.equal(shows(withStatus(statusBlock, { row }), { row: "show" }), true);
  // A selected value that shows the block wins over a saved Hide click.
  const on = { kind: "switch", label: "Spotify Mini", default: false, set: { on: { "spotify-status": { hidden: false } } } };
  assert.equal(shows(withStatus({ ...statusBlock, hidden: true }, { spotify_mini: on }), { spotify_mini: true }), true);
  assert.equal(shows(withStatus({ ...statusBlock, hidden: true }, { spotify_mini: on }), { spotify_mini: false }), false);
  // Several options on the same field: the last one in file order wins.
  assert.equal(shows(withStatus(statusBlock, { spotify_mini: off, later: on }), { spotify_mini: false, later: true }), true);
  // `"hidden": null` clears a saved Hide click.
  const clear = { kind: "switch", label: "Spotify Mini", default: false, set: { on: { "spotify-status": { hidden: null } } } };
  assert.equal(shows(withStatus({ ...statusBlock, hidden: true }, { clear }), { clear: true }), true);
  // An option that hides a stack's active child leaves the stack on its next one.
  const stacked = hide => ({
    id: "root", type: "stack", active: "other", options: { hide },
    children: [statusBlock, { id: "other", type: "block", content: { mod: "other" } }],
  });
  const hideOther = { kind: "switch", label: "Other", default: true, set: { off: { other: { hidden: true } } } };
  assert.equal(shows(stacked(hideOther), { hide: true }), false);
  assert.equal(shows(stacked(hideOther), { hide: false }), true);
  // A patch of other fields leaves the visibility alone.
  const size = { kind: "switch", label: "Wide", default: false, set: { on: { "spotify-status": { size: { px: 64 } } } } };
  assert.equal(shows(withStatus(statusBlock, { size }), { size: true }), true);
});

test("the Power Tools layout loads without this package and the status block starts hidden", () => {
  // Herdr asks for the mod of every block unless the block is hidden in the file or the `set`
  // of some option hides it or a node above it (issue #19).
  const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));
  const hideable = new Set(Object.values(layout.options ?? {}).flatMap(option => Object.values(option.set ?? {}))
    .flatMap(patches => Object.entries(patches)).filter(([, patch]) => patch.hidden === true).map(([id]) => id));
  const required = [], blocks = [];
  const visit = (node, optional) => {
    optional ||= node.hidden === true || hideable.has(node.id);
    if (node.content?.mod === "spotify-mini") { blocks.push(node.id); if (!optional) required.push(node.id); }
    for (const child of node.children ?? []) visit(child, optional);
  };
  visit(layout, false);
  assert.deepEqual(blocks, ["spotify-status"]);
  assert.deepEqual(required, []);
  // Herdr always asks for the mod of a pane or stack header, and this walk reads no floating
  // block: the mod is named nowhere but in that block.
  assert.equal(JSON.stringify(layout).split('"mod":"spotify-mini"').length - 1, blocks.length);
  // Herdr refuses the whole layout for a `set` value its option doesn't have.
  for (const [key, option] of Object.entries(layout.options)) {
    const values = option.kind === "switch" ? ["on", "off"] : option.choices.map(choice => choice.value);
    for (const value of Object.keys(option.set ?? {})) assert.ok(values.includes(value), key + ".set." + value);
  }
  assert.equal(layout.options.spotify_mini, undefined);
  assert.equal(hasStatus(layout, {}, "spotify-mini"), false);
});

const id = "a234567890123456789012";
const uri = "spotify:playlist:" + id;
test("Spotify share links and URIs update the same pin without saving tracking parameters", () => {
  const first = pinPlaylist([], "First name", "https://open.spotify.com/intl-it/playlist/" + id + "?si=private");
  assert.deepEqual(first, [{ id, name: "First name" }]);
  assert.deepEqual(pinPlaylist(first, " New name ", uri), [{ id, name: "New name" }]);
  assert.deepEqual(readPins(JSON.stringify(first)), first);
  assert.deepEqual(readPins(null), []);
});

test("a different host, track, corrupted store, or empty name cannot replace the pins", () => {
  for (const url of ["https://open.spotify.com.example/playlist/" + id, "spotify:track:" + id,
    "https://open.spotify.com/playlist/" + id + "/more", "file:///tmp/playlist"]) {
    assert.equal(playlistId(url), null);
  }
  assert.throws(() => pinPlaylist([], " ", uri), { field: "name" });
  assert.throws(() => pinPlaylist([], "Name", "https://example.com"), { field: "link" });
  for (const bad of ["", "{}", '[{"id":"x","name":"track"}]']) assert.throws(() => readPins(bad));
});

const helper = readFileSync(new URL("./macos.jxa", import.meta.url), "utf8");
function desktop({ changed = false, denied = false, terminated = false, closed = false, quitting = false, exited = false } = {}) {
  const track = "spotify:track:" + id;
  const pid = 42;
  const presses = [];
  let front = "Herdr", current = track;
  let didTerminate = exited;
  const target = { processIdentifier: String(pid), get isTerminated() { return didTerminate; } };
  const running = { count: closed ? "0" : "1", objectAtIndex: () => target };
  const workspace = { get frontmostApplication() { return { bundleIdentifier: front }; } };
  const byBundle = [];
  const gone = () => { if (quitting) throw Object.assign(new Error("Application can't be found."), { errorNumber: -2700 }); };
  const app = {
    running: () => !closed,
    activate() { front = "com.spotify.client"; },
    playerState: () => (gone(), "paused"),
    playerPosition: () => 12,
    soundVolume: () => 40,
    currentTrack: { id: () => (gone(), current), name: () => "Song", artist: () => "Band", album: () => "Album",
      artworkUrl: () => "", duration: () => 180000 },
  };
  const events = { keystroke(key, { using }) {
    assert.equal(front, "com.spotify.client");
    presses.push([key, ...using]);
  } };
  const ctx = vm.createContext({
    ObjC: { import() {}, bindFunction() {}, unwrap: s => s },
    $: {
      NSWorkspace: { sharedWorkspace: workspace },
      NSRunningApplication: { runningApplicationsWithBundleIdentifier(bundle) {
        assert.equal(bundle, "com.spotify.client");
        return running;
      } },
      CGPreflightPostEventAccess: () => !denied && !changed && !terminated,
      CGRequestPostEventAccess() {
        if (changed) current = "spotify:track:new";
        if (terminated) didTerminate = true;
        return !denied;
      },
      CGEventCreateKeyboardEvent: (_source, key, down) => ({ key, down }),
      CGEventSetFlags: (event, flags) => { event.flags = flags; },
      CGEventPostToPid: (pid, event) => { presses.push({ pid, ...event }); },
      kCGEventFlagMaskAlternate: "524288",
      kCGEventFlagMaskShift: "131072",
    },
    Application(target) {
      if (target === "com.spotify.client") { byBundle.push(target); return app; }
      return target === pid ? app : events;
    },
  });
  vm.runInContext(helper, ctx);
  return { send: (cmd, value) => JSON.parse(ctx.run([cmd, value])), track, pid, presses, byBundle, front: () => front };
}

test("a state poll reads the running Spotify through its process, not its bundle", () => {
  const d = desktop();
  const state = d.send("state");
  assert.equal(state.running, true);
  assert.equal(state.paused, true);
  assert.equal(state.track.id, d.track);
  assert.deepEqual(d.byBundle, []);
});

test("a state poll that reaches Spotify after it quit reports it closed and never relaunches it", () => {
  for (const options of [{ quitting: true }, { exited: true }, { closed: true }]) {
    const d = desktop(options);
    const state = d.send("state");
    assert.equal(state.ok, true);
    assert.equal(state.running, false);
    assert.deepEqual(d.byBundle, []);
  }
});

test("the explicit toggle posts Option–Shift–B directly to Spotify without activating it", () => {
  const d = desktop();
  assert.equal(d.send("toggle-liked-song", d.track).ok, true);
  assert.deepEqual(d.presses, [
    { pid: d.pid, key: 0x0b, down: true, flags: 655360 },
    { pid: d.pid, key: 0x0b, down: false, flags: 655360 },
  ]);
  assert.equal(d.front(), "Herdr");
});

test("the toggle skips a changed track, ad, closed Spotify or a process that quit during permission", () => {
  for (const options of [{ changed: true }, { terminated: true }, { closed: true }]) {
    const d = desktop(options);
    assert.match(d.send("toggle-liked-song", d.track).error, /track changed/);
    assert.deepEqual(d.presses, []);
    assert.equal(d.front(), "Herdr");
  }
  const d = desktop();
  assert.equal(d.send("toggle-liked-song", "spotify:ad:x").ok, false);
  assert.deepEqual(d.presses, []);
});

test("the toggle explains denied Accessibility without posting a key", () => {
  const d = desktop({ denied: true });
  assert.deepEqual(d.send("toggle-liked-song", d.track), {
    ok: false, error: "Allow Herdr in Privacy & Security → Accessibility to toggle Liked Songs.",
  });
  assert.deepEqual(d.presses, []);
  assert.equal(d.front(), "Herdr");
});

test("My Playlists opens Spotify and leaves it focused", () => {
  const d = desktop();
  assert.equal(d.send("playlists").ok, true);
  assert.deepEqual(d.presses, [["1", "option down", "shift down"]]);
  assert.equal(d.front(), "com.spotify.client");
});

const viewScript = readFileSync(new URL("./main.js", import.meta.url), "utf8")
  .replace(/^import .*;\r?\n/gm, "").replace("export default class SpotifyMini", "class SpotifyMini");

function controlHarness(options = {}, shared = () => null) {
  const calls = [], warnings = [], tasks = [], overlays = [], closed = [];
  const track = { id: "spotify:track:" + id };
  const state = { ok: true, running: true, playing: true, volume: 60, track };
  const viewType = vm.runInNewContext(viewScript + "\nSpotifyMini", {
    View: class {}, shared: k => k === "powertools.features" ? options : shared(k), layoutOptions: () => ({}), appHome: () => "/demo", statusWidth, run() {},
    openOverlay: overlay => overlays.push(overlay),
    closeOverlay: id => closed.push(id),
    notify: n => warnings.push(n.body),
    exec: (bin, args) => new Promise(resolve => calls.push({
      name: bin === "open" ? "open" : args[3], args: bin === "open" ? args : args.slice(4),
      reply: (result = { ok: true }) => resolve({ code: 0, stdout: JSON.stringify(result) }) })),
  });
  const v = Object.assign(new viewType(), { mac: true, block: "spotify-status", player: state, requests: [], generation: 0, revision: 0, observed: 0 });
  const cx = { notify() {}, async sleep() {}, spawn(fn) { tasks.push(fn(cx)); } };
  return { v, cx, calls, tasks, warnings, state, overlays, closed };
}

test("the primary heart only offers to open the track, even on repeated presses", async () => {
  const { v, cx, calls, tasks, state, overlays, closed } = controlHarness();
  v.control("like", cx);
  v.control("like", cx);
  assert.equal(calls.length, 0);
  assert.equal(overlays.length, 2);
  for (const overlay of overlays) {
    assert.equal(overlay.props.likeMenu.track, state.track.id);
    assert.equal(overlay.props.likeMenu.allowToggle, false);
  }
  v.likeMenu = overlays[0].props.likeMenu;
  v.overlay = "o1";
  v.toggleLikedSong(cx);
  assert.equal(calls.length, 0);
  v.openUri(v.likeMenu.track, cx);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "open");
  assert.deepEqual(Array.from(calls[0].args), ["-b", "com.spotify.client", state.track.id]);
  calls[0].reply();
  await Promise.all(tasks);
  assert.deepEqual(closed, ["o1"]);
});

test("rapid transport presses survive a pending command and a slow readback", async () => {
  const { v, cx, calls, tasks, state } = controlHarness();
  const tick = () => new Promise(resolve => setImmediate(resolve));
  v.control("toggle", cx);
  assert.equal(v.player.playing, false);
  v.control("toggle", cx);
  assert.equal(v.player.playing, true);
  v.control("next", cx);
  v.control("next", cx);
  v.control("louder", cx);
  v.control("louder", cx);
  assert.equal(v.player.volume, 80);
  for (const [i, expected] of ["pause", "play", "next", "next", "volume"].entries()) {
    assert.equal(calls[i].name, expected);
    if (expected === "volume") assert.equal(calls[i].args[0], "80");
    calls[i].reply();
    await tick();
  }
  assert.equal(calls[5].name, "state");
  v.control("toggle", cx);
  assert.equal(calls[6].name, "pause");
  calls[5].reply(state);
  await tick();
  assert.equal(v.player.playing, false);
  calls[6].reply();
  await tick();
  calls[7].reply({ ...state, playing: false, paused: true, track: null });
  await tick();
  calls[8].reply({ ...state, playing: false, paused: true, track: null });
  await Promise.all(tasks);
  assert.equal(v.player.track.id, state.track.id);
});

test("the heart menu sends the toggle only after selection and leaves playback available", async () => {
  const { v, cx, calls, tasks, warnings, state, overlays, closed } = controlHarness();
  v.openLikeMenu(state.track.id, { x: 90, y: 40 }, true);
  assert.equal(calls.length, 0);
  assert.equal(overlays[0].props.likeMenu.track, state.track.id);
  v.likeMenu = overlays[0].props.likeMenu;
  v.overlay = "o1";
  v.toggleLikedSong(cx);
  v.toggleLikedSong(cx);
  v.control("toggle", cx);
  assert.deepEqual(calls.map(c => c.name), ["toggle-liked-song", "pause"]);
  assert.deepEqual(Array.from(calls[0].args), [state.track.id]);
  calls[0].reply({ ok: false, error: "Accessibility permission needed" });
  calls[1].reply();
  await new Promise(resolve => setImmediate(resolve));
  calls[2].reply({ ...state, playing: false });
  await new Promise(resolve => setImmediate(resolve));
  calls[3].reply({ ...state, playing: false });
  await Promise.all(tasks);
  assert.deepEqual(warnings, ["Accessibility permission needed"]);
  assert.deepEqual(closed, ["o1"]);
});

test("one Pause survives stale playing reports and a duplicate click on the same rendered glyph", async () => {
  const { v, cx, calls, tasks, state } = controlHarness();
  const tick = () => new Promise(resolve => setImmediate(resolve));
  v.control("pause", cx);
  v.control("pause", cx);
  assert.equal(calls.length, 1);
  calls[0].reply();
  await tick();
  // Spotify initially confirms the command but continues reporting Playing.
  for (let i = 1; i <= 3; i++) {
    assert.equal(calls[i].name, "state");
    calls[i].reply(state);
    await tick();
    assert.equal(v.player.playing, false);
  }
  assert.equal(calls[4].name, "pause");
  calls[4].reply();
  await tick();
  for (let i = 5; i <= 6; i++) {
    calls[i].reply({ ...state, playing: false });
    await tick();
  }
  await Promise.all(tasks);
  assert.deepEqual(calls.filter(c => c.name !== "state").map(c => c.name), ["pause", "pause"]);
  assert.equal(v.player.track.id, state.track.id);
  assert.equal(v.playIntent, null);
});

test("switching off during the notification wait drops its answer and ends the loop", async () => {
  const options = {};
  const { v, cx, calls, state, tasks } = controlHarness(options);
  v.marquees = new Map();
  v.listen(cx);
  calls[0].reply(state);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[1].name, "wait");
  options.spotify_mini = false;
  calls[1].reply(state);
  await Promise.all(tasks);
  assert.equal(v.listening, false);
  assert.equal(v.player.track, undefined);
  v.listen(cx);
  v.control("play", cx);
  assert.equal(calls.length, 2);
  options.spotify_mini = true;
  v.listen(cx);
  v.listen(cx);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].name, "state");
  options.spotify_mini = false;
  calls[2].reply(state);
  await Promise.all(tasks);
});

test("switching off drops queued transport commands and their readback", async () => {
  const options = {};
  const { v, cx, calls, tasks } = controlHarness(options);
  v.control("next", cx);
  v.control("previous", cx);
  options.spotify_mini = false;
  calls[0].reply();
  await Promise.all(tasks);
  assert.deepEqual(calls.map(c => c.name), ["next"]);
  assert.equal(v.requests.length, 0);
});

test("the visible status row invalidates queued skips across a quick off/on while preserving new input", async () => {
  const options = { spotify_mini: true }, store = {};
  const shared = key => key === "powertools.features" ? options : store[key];
  const status = view(new URL("../../../hide-names/mods/hide-names/main.js", import.meta.url), {
    layoutOptions: () => options, shared, setShared: (key, value) => { store[key] = value; },
  });
  const { v, cx, calls, state, tasks } = controlHarness(options, shared);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  status.noteSpotifySwitch();
  v.control("next", cx);
  v.control("previous", cx);
  options.spotify_mini = false;
  status.noteSpotifySwitch();
  status.noteSpotifySwitch();
  options.spotify_mini = true;
  status.noteSpotifySwitch();
  assert.equal(store["spotify-mini.generation"], 1);
  v.control("next", cx);
  v.control("louder", cx);
  calls[0].reply();
  await tick();
  assert.equal(calls[1].name, "next");
  calls[1].reply();
  await tick();
  assert.equal(calls[2].name, "volume");
  calls[2].reply();
  await tick();
  assert.equal(calls[3].name, "state");
  calls[3].reply(state);
  await Promise.all(tasks);
  assert.equal(calls.length, 4);
});

test("the old queue expires even if no input follows re-enable", async () => {
  const options = { spotify_mini: true };
  let generation = 0;
  const { v, cx, calls, state, tasks } = controlHarness(options, () => generation);
  v.control("next", cx);
  v.control("previous", cx);
  options.spotify_mini = false;
  generation++;
  options.spotify_mini = true;
  calls[0].reply();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.map(c => c.name), ["next", "state"]);
  calls[1].reply(state);
  await Promise.all(tasks);
});

test("Escape ends the edit of a pin before it closes the player, and a press on a button gives the player its keys", () => {
  const actions = new Map(), presses = new Map();
  let esc;
  const element = () => {
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "on_action") actions.set(a, b);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const { panel } = functionsFrom(new URL("./views.js", import.meta.url), { div: element, h_flex: element, v_flex: element,
    svg: element, image: element, C: { field: element, message: element, hasKeyboard: () => keyboard === "field",
      control: (_t, id, _action, o) => { presses.set(id, o.press); return element(); }, esc: (_t, action) => { esc = action; return element(); } }, keys: () => [], settings: () => ({}), scrollDistance, formatShortcut: () => "" }, ["panel"]);
  const { v, cx, closed } = controlHarness();
  let keyboard;
  Object.assign(v, { player: {}, marquees: new Map(), pins: [], focus: { focus() { keyboard = "player"; } } });
  const taken = () => { actions.clear(); panel(v, {}); return actions.get("overlay.close"); };
  assert.equal(taken(), undefined);
  v.editing = true;
  taken()({}, { ...cx, stop_propagation() {} });
  assert.deepEqual([v.editing, keyboard], [false, "player"]);
  assert.equal(taken(), undefined);
  keyboard = "elsewhere";
  presses.get("next")();
  assert.equal(keyboard, "player");
  // In the pin form a field that has the keyboard keeps it, and "Esc" ends the form as the key does.
  v.editing = true;
  v.overlay = "o1";
  keyboard = "field";
  taken();
  presses.get("next")();
  assert.equal(keyboard, "field");
  keyboard = "elsewhere";
  presses.get("next")();
  assert.equal(keyboard, "player");
  esc(cx);
  assert.deepEqual([v.editing, closed.length], [false, 0]);
  taken();
  esc(cx);
  assert.deepEqual(closed, ["o1"]);
});
