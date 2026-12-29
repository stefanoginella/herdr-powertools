import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import { readFileSync } from "node:fs";
import { pinPlaylist, playlistId, readPins } from "./pins.js";
import { coverAsset, hasStatus, playerPlace, scrollDistance, statusEdge, statusWidth } from "./display.js";
import { PLAYERS, chosenPlayer } from "./players.js";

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
  const calls = [], warnings = [], tasks = [], overlays = [], closed = [], ran = [];
  const track = { id: "spotify:track:" + id };
  const state = { ok: true, running: true, playing: true, volume: 60, track };
  const given = {}, files = {}, store = {};
  const viewType = vm.runInNewContext(viewScript + "\nSpotifyMini", {
    View: class {}, shared: k => k === "powertools.features" ? options : store[k] ?? shared(k), setShared: (k, value) => { store[k] = value; }, layoutOptions: () => ({}), appHome: () => "/demo", statusWidth, coverAsset, chosenPlayer, playerPlace, statusEdge, PLAYER_SIZE: { width: 340, height: 364 }, ScrollHandle: { new: () => ({}) }, checking: () => false, theme: () => ({}), props: () => given.props, platform: () => "darwin", readTextFile: async () => null, readPins, fs: { exists: async () => (files.checked?.(), false) },
    nextCommand: () => new Promise(() => {}), SliderState: { new: () => ({ on() {}, set_value() {} }) }, div: () => ({ size_0() {} }), window: () => ({}), settings: () => ({}), run: (name, args) => ran.push([name, args]),
    layout: () => ({}),
    openOverlay: overlay => overlays.push(overlay),
    closeOverlay: id => closed.push(id),
    notify: n => warnings.push(n.body),
    exec: (bin, args) => new Promise(resolve => calls.push({ helper: args[2]?.split("/").at(-1),
      name: bin === "open" ? "open" : args[3], args: bin === "open" ? args : args.slice(4),
      fail: () => resolve({ code: 1, stdout: "", stderr: "" }),
      reply: (result = { ok: true }) => resolve({ code: 0, stdout: JSON.stringify(result) }) })),
  });
  const v = Object.assign(new viewType(), { mac: true, block: "spotify-status", player: state, requests: [], generation: 0, revision: 0, observed: 0 });
  const cx = { notify() {}, async sleep() {}, spawn(fn) { tasks.push(fn(cx)); }, focus_handle: () => ({ focus() {} }) };
  const copy = props => { given.props = props; const own = new viewType(); own.init(null, cx); return own; };
  return { v, cx, copy, calls, tasks, warnings, state, overlays, closed, ran, files };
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
  const actions = new Map(), presses = new Map(), acts = new Map();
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
      control: (_t, id, action, o) => { presses.set(id, o.press); acts.set(id, action); return element(); } }, keys: () => [], settings: () => ({}), scrollDistance, formatShortcut: () => "" }, ["panel"]);
  const { v, cx, closed } = controlHarness();
  let keyboard;
  Object.assign(v, { app: PLAYERS.spotify, player: {}, marquees: new Map(), pins: [], focus: { focus() { keyboard = "player"; } } });
  const taken = () => { actions.clear(); panel(v, {}); return actions.get("overlay.close"); };
  assert.equal(taken(), undefined);
  v.editing = true;
  taken()({}, { ...cx, stop_propagation() {} });
  assert.deepEqual([v.editing, keyboard], [false, "player"]);
  assert.equal(taken(), undefined);
  keyboard = "elsewhere";
  presses.get("next")();
  assert.equal(keyboard, "player");
  // In the pin form a field that has the keyboard keeps it, and "Cancel" ends the form as Escape does.
  v.editing = true;
  v.overlay = "o1";
  keyboard = "field";
  taken();
  presses.get("next")();
  assert.equal(keyboard, "field");
  keyboard = "elsewhere";
  presses.get("next")();
  assert.equal(keyboard, "player");
  acts.get("cancel")(cx);
  assert.deepEqual([v.editing, closed.length], [false, 0]);
});

const LIGHT = { foreground: "#1b1b1e", chrome: "#f1f1ee" }, DARK = { foreground: "#eeeeef", chrome: "#101114" };
/** What views.js draws: `draw(name, …)` calls that function and gives each text its color, `fields` the colors a field gets, `controls` those of a control, and `colors` every color there is. */
function painted() {
  const seen = { texts: {}, fields: [], controls: new Map(), colors: new Set(), icons: new Set() };
  const element = () => {
    const own = {};
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "when" && args[0]) args[1](el);
      else if (["hover", "range_style"].includes(method)) args[0](el);
      if (["text_color", "bg", "border_color"].includes(method)) seen.colors.add(args[0]);
      if (method === "text_color") own.ink = args[0];
      if (method === "child" && typeof args[0] === "string") seen.texts[args[0]] = own;
      return el;
    } });
    return el;
  };
  const slider = { new: element };
  const C = { hasKeyboard: () => false, message: (t, text, error) => { seen.texts[text] = { ink: error ? t.ansi1 : t.dim }; return element(); },
    field: (t, _state, o) => { seen.fields.push({ ...t, error: o.error }); return element(); }, icon: element,
    control: (t, id, _action, o) => { seen.controls.set(id, t); o.hover(element()); return element(); } };
  const views = functionsFrom(new URL("./views.js", import.meta.url), { C, div: element, h_flex: element, v_flex: element, svg: path => { seen.icons.add(path); return element(); }, image: element,
    Slider: slider, SliderTrack: slider, SliderIndicator: slider, SliderThumb: slider, keys: () => [], settings: () => ({}), window: () => ({}), scrollDistance, formatShortcut: () => "" },
  ["panel", "statusBar", "likedSongMenu"]);
  const { v, cx } = controlHarness();
  Object.assign(v, { app: PLAYERS.spotify, marquees: new Map(), focus: {}, pins: [{ id, name: "Quiet mornings" }] });
  return { ...seen, v, cx, draw: (name, ...args) => views[name](v, ...args), ink: text => seen.texts[text]?.ink };
}

test("the whole player has its own colors under every theme, in the pin form too", () => {
  const PLAYER_COLOR = /^#[0-9a-f]{6}$/;
  for (const [app, accent, editing] of [["spotify", "#1ed760", false], ["spotify", "#1ed760", true], ["apple_music", "#ff5a73", false]]) {
    const p = painted();
    Object.assign(p.v, { app: PLAYERS[app], editing, pinError: "Paste a link." });
    // Every color of this theme would show, as "theme".
    p.draw("panel", new Proxy({}, { get: () => "theme" }));
    for (const color of p.colors) assert.match(color, PLAYER_COLOR);
    for (const [control, t] of p.controls) assert.match(t.accent, PLAYER_COLOR, control);
    // The border of the keyboard can be seen on the green buttons.
    for (const [control, t] of p.controls) assert.equal(t.accent === accent, !["toggle", "save"].includes(control), control);
  }
});

test("a field of the pin form has light text on dark, and dark text on light where the theme's cursor is dark", () => {
  const colors = theme => {
    const p = painted();
    Object.assign(p.v, { editing: true, pinWrong: "link" });
    p.draw("panel", theme);
    assert.deepEqual(p.fields.map(f => [f.error, f.blocked]), [[false, "#ff9b9b"], [true, "#ff9b9b"]]);
    return p.fields.map(f => [f.foreground, f.background]);
  };
  assert.deepEqual(colors(DARK), Array(2).fill(["#f5fff6", "#101b17"]));
  assert.deepEqual(colors(LIGHT), Array(2).fill(["#101b17", "#f5fff6"]));
});

test("every error in the player is light red, and what is no error is not", () => {
  const p = painted();
  Object.assign(p.v, { player: { error: "Spotify did not answer." }, pinError: "Paste a link." });
  p.draw("panel", LIGHT);
  for (const text of ["Spotify did not answer.", "Paste a link."]) assert.equal(p.ink(text), "#ff9b9b", text);
  p.v.player = { running: false };
  p.draw("panel", LIGHT);
  assert.equal(p.ink("Press Play to open Spotify"), "#b6c8bf");
});

test("the playing mark is a darker green on a light status row, and the bright one in the player", () => {
  const greens = (name, theme, ...more) => {
    const p = painted();
    p.draw(name, theme, ...more, p.cx);
    return [...p.colors].filter(color => ["#1ed760", "#169c46"].includes(color));
  };
  assert.deepEqual(greens("statusBar", DARK, false), ["#1ed760"]);
  assert.deepEqual(greens("statusBar", LIGHT, false), ["#169c46"]);
  assert.deepEqual(greens("panel", LIGHT), ["#1ed760"]);
});

test("the heart's menu has the player's colors over the player, and the theme's over the status row", () => {
  const { v, state, overlays } = controlHarness();
  v.openLikeMenu(state.track.id);
  v.block = undefined;
  v.openLikeMenu(state.track.id);
  const inks = overlays.map(({ props }) => {
    const p = painted();
    p.v.likeMenu = props.likeMenu;
    p.draw("likedSongMenu", { foreground: "ink" });
    return p.ink("Open song in Spotify to save");
  });
  assert.deepEqual(inks, ["ink", "#f5fff6"]);
});

/** The heart's menu as it is drawn: `press()` and `lift()` are a key going down and up, `at()` the row with the keyboard. */
function heartMenu(allowToggle) {
  const h = controlHarness();
  const seen = new Map();
  const element = () => {
    const own = {};
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "id") seen.set(args[0], own);
      if (method === "when") { if (args[0]) args[1](el); } else own[method] = args[0];
      return el;
    } });
    return el;
  };
  const { likedSongMenu } = functionsFrom(new URL("./views.js", import.meta.url), { div: element, h_flex: element, v_flex: element, svg: element }, ["likedSongMenu"]);
  Object.assign(h.v, { at: 0, focus: {}, overlay: "o1", likeMenu: { track: h.state.track.id, allowToggle } });
  let stopped = 0;
  const cx = { ...h.cx, stop_propagation() { stopped++; } };
  const draw = () => { seen.clear(); likedSongMenu(h.v, { selected: "selected", popover: "popover" }); };
  const send = (handler, keystroke, more) => { draw(); seen.get("like-menu")[handler]({ key: keystroke.split("-").at(-1), keystroke, ...more }, cx); };
  return { ...h, stopped: () => stopped, press: (key, more) => send("on_key_down", key, more), lift: key => send("on_key_up", key),
    at: () => { draw(); return [...seen].filter(([, el]) => el.bg === "selected").map(([id]) => id).join(); } };
}

test("the heart's menu takes Up, Down, Enter and Escape, and no key goes on from it", () => {
  const m = heartMenu(true);
  assert.equal(m.at(), "open-track");
  m.press("up");
  assert.equal(m.at(), "toggle-liked-song");
  m.press("down");
  assert.equal(m.at(), "open-track");
  // The player's own keys, and an Enter that was held when the menu came.
  for (const key of ["space", "left", "right", "l", "cmd-down"]) m.press(key);
  m.press("enter", { is_held: true });
  m.lift("enter");
  assert.equal(m.calls.length, 0);
  assert.equal(m.at(), "open-track");
  assert.equal(m.stopped(), 9);
  m.press("enter");
  m.press("enter", { is_held: true });
  assert.equal(m.calls.length, 0);
  m.lift("enter");
  m.lift("enter");
  assert.deepEqual(m.calls.map(c => c.name), ["open"]);
  m.press("escape");
  assert.deepEqual(m.closed, ["o1"]);
  const primary = heartMenu(false);
  primary.press("down");
  assert.equal(primary.at(), "open-track");
});

test("while the heart's menu waits for Spotify, its rows take no key but Escape", async () => {
  const m = heartMenu(true);
  m.press("down");
  m.press("enter");
  m.lift("enter");
  assert.deepEqual(m.calls.map(c => c.name), ["toggle-liked-song"]);
  m.press("up");
  m.press("enter");
  m.lift("enter");
  assert.equal(m.at(), "toggle-liked-song");
  assert.equal(m.calls.length, 1);
  m.press("escape");
  assert.deepEqual(m.closed, ["o1"]);
  m.calls[0].reply();
  await Promise.all(m.tasks);
});

test("Tab and Shift+Tab are bound to nothing in the heart's menu, again only when the keys changed", () => {
  const bound = [], root = {};
  const element = () => new Proxy({}, { get: (_, method) => (...args) => {
    if (["key_context", "on_action"].includes(method)) root[method] = args[0];
    return element();
  } });
  const { likedSongMenu } = functionsFrom(new URL("./views.js", import.meta.url), { div: element, h_flex: element, v_flex: element, svg: element }, ["likedSongMenu"]);
  let bindings = [];
  const v = view(new URL("./main.js", import.meta.url), {
    likedSongMenu, chosenPlayer, props: () => ({ overlay: "o1", likeMenu: { track: "spotify:track:" + id, allowToggle: true } }),
    shared: () => null, layoutOptions: () => ({}), platform: () => "darwin", checking: () => false, theme: () => ({}), keys: () => bindings,
  });
  const cx = { focus_handle: () => ({ focus() {} }), bind_keys: list => bound.push(...list) };
  v.init(null, cx);
  v.render(cx);
  assert.equal(root.key_context, "SpotifyHeartMenu");
  assert.deepEqual(bound.map(b => [b.keystroke, b.context, b.action]), ["tab", "shift-tab"].map(key => [key, root.key_context, root.on_action]));
  v.init(null, cx);
  assert.equal(bound.length, 2);
  bindings = [{ section: "global", keys: "cmd-t", action: "tab.new" }];
  v.init(null, cx);
  assert.equal(bound.length, 4);
});

// ---- Apple Music

const SONG = { id: "D64C2B93FCA88552", title: "Song", artist: "Band", album: "Album", liked: false, duration: 180, position: 12 };
const music = () => {
  const h = controlHarness({ music_player: "apple_music" });
  h.v.player = { ok: true, running: true, playing: true, volume: 60, track: SONG };
  return h;
};
const tick = () => new Promise(resolve => setImmediate(resolve));

test("Spotify is the player until Apple Music is chosen", () => {
  for (const preferences of [null, undefined, {}, { music_player: "spotify" }, { music_player: "other" }])
    assert.equal(chosenPlayer(preferences).helper, "macos.jxa");
  assert.equal(chosenPlayer({ music_player: "apple_music" }).helper, "music.jxa");
});

test("a Music cover is kept under the song's hash and its ID, and no other path comes out of its name", () => {
  assert.equal(coverAsset("music:0123456789abcdef:D64C2B93FCA88552"), "data/spotify-mini/art/music-0123456789abcdef-D64C2B93FCA88552.jpg");
  // Two recordings can have one title, artist and album, and covers of their own.
  assert.notEqual(coverAsset("music:0123456789abcdef:D64C2B93FCA88552"), coverAsset("music:0123456789abcdef:D64C2B93FCA88553"));
  for (const art of ["music:../secret:D64C2B93FCA88552", "music:0123456789abcdef:x", "music:0123456789abcdef"]) assert.equal(coverAsset(art), null);
});

test("the star changes Music's favorite for the song it was drawn for, and follows each press", async () => {
  const { v, cx, calls, tasks, overlays } = music();
  v.control("like", cx, "0000000000000000");
  assert.equal(calls.length, 0);
  v.control("like", cx, SONG.id);
  assert.equal(v.latest("liked"), true);
  v.control("like", cx);
  assert.equal(v.latest("liked"), false);
  await tick();
  assert.deepEqual([calls[0].helper, calls[0].name, ...calls[0].args], ["music.jxa", "like", SONG.id, "true"]);
  calls[0].reply();
  await tick();
  assert.deepEqual([calls[1].name, ...calls[1].args], ["like", SONG.id, "false"]);
  calls[1].reply({ ok: false, error: "Music did not change the favorite." });
  await tick();
  // What Music says then is what shows.
  assert.equal(calls[2].name, "state");
  calls[2].reply({ ...v.player, track: { ...SONG, liked: true } });
  await Promise.all(tasks);
  assert.equal(v.latest("liked"), true);
  assert.equal(overlays.length, 0);
  // A radio station has no favorite.
  v.player = { ...v.player, track: { ...SONG, liked: null } };
  v.control("like", cx);
  assert.equal(calls.length, 3);
});

// The status row's copy and the open player, which each read the song for themselves.
const twoCopies = (options = { music_player: "apple_music" }, shared) => {
  const h = controlHarness(options, shared);
  const player = { ok: true, running: true, playing: true, volume: 60, track: SONG, observed: Date.now() - 1000 };
  const dialog = h.copy({ overlay: "p1", player: true });
  h.calls.length = h.tasks.length = 0;
  h.cx.sleep = tick;
  Object.assign(h.v, { app: dialog.app, player });
  Object.assign(dialog, { player, listening: false });
  return { ...h, dialog, player };
};
const likes = calls => calls.filter(c => c.name === "like").map(c => c.args[1]);

test("the shortcut and then L in the player add the favorite and take it away, in that order", async () => {
  const { v, dialog, cx, calls, player } = twoCopies();
  v.control("like", cx);
  // The player shows it before it has read the song again.
  assert.deepEqual([dialog.player.track.liked, dialog.latest("liked")], [false, true]);
  dialog.control("like", cx);
  assert.deepEqual([v.latest("liked"), dialog.latest("liked")], [false, false]);
  await tick();
  // The second helper starts when the first one is done.
  assert.deepEqual(likes(calls), ["true"]);
  calls.find(c => c.name === "like").reply();
  await tick();
  await tick();
  assert.deepEqual(likes(calls), ["true", "false"]);
  calls.filter(c => c.name === "like")[1].reply();
  await tick();
  assert.deepEqual([v.latest("liked"), dialog.latest("liked")], [false, false]);
  // A newer reading counts again: the favorite may have been changed in Music.
  dialog.player = { ...player, track: { ...SONG, liked: true }, observed: Date.now() + 1000 };
  assert.equal(dialog.latest("liked"), true);
});

test("a favorite Music refused, one of another song and one from before a switch show nowhere", async () => {
  let generation = 0;
  const { v, dialog, cx, calls } = twoCopies(undefined, key => key === "spotify-mini.generation" ? generation : null);
  v.control("like", cx);
  await tick();
  dialog.player = { ...dialog.player, track: { ...SONG, id: "0".repeat(16) } };
  assert.equal(dialog.latest("liked"), false);
  dialog.player = { ...dialog.player, track: SONG };
  assert.equal(dialog.latest("liked"), true);
  calls[0].reply({ ok: false, error: "Music did not change the favorite." });
  await tick();
  assert.equal(dialog.latest("liked"), false);
  v.sending = null;
  v.control("like", cx);
  assert.equal(dialog.latest("liked"), true);
  generation++;
  assert.equal(dialog.latest("liked"), false);
});

test("a favorite that waits for its turn is not sent once the other app is chosen", async () => {
  const options = { music_player: "apple_music" };
  const { v, dialog, cx, calls } = twoCopies(options);
  v.control("like", cx);
  dialog.control("like", cx);
  await tick();
  options.music_player = "spotify";
  calls[0].reply();
  await tick();
  assert.deepEqual(likes(calls), ["true"]);
});

test("play/pause and the volume go on from the last press in either copy, for both apps", async () => {
  for (const music_player of ["spotify", "apple_music"]) {
    const { v, dialog, cx, calls, player } = twoCopies({ music_player });
    const sent = () => calls.filter(c => !["state", "playlists"].includes(c.name)).map(c => [c.name, ...c.args].join(" "));
    v.control("toggle", cx);
    assert.deepEqual([dialog.player.playing, dialog.latest("playing")], [true, false]);
    dialog.control("toggle", cx);
    assert.deepEqual([v.latest("playing"), dialog.latest("playing")], [true, true]);
    v.control("louder", cx);
    dialog.control("louder", cx);
    assert.deepEqual([v.latest("volume"), dialog.latest("volume")], [80, 80]);
    // The volume of the status row waits in its queue and is outdated by then.
    for (let i = 0; i < 40; i++) {
      for (const call of calls.filter(c => !c.done)) { call.done = true; call.reply(call.name === "state" ? { ...player, observed: undefined, volume: 80 } : undefined); }
      await tick();
    }
    assert.deepEqual(sent(), ["pause", "play", "volume 80"], music_player);
    // The Pause that was taken back is neither sent again nor reported.
    assert.deepEqual([v.playIntent, dialog.playIntent], [null, null]);
    assert.deepEqual([v.latest("playing"), dialog.latest("playing"), v.latest("volume")], [true, true, 80]);
  }
});

test("a Pause that waits in one copy is outdated by the other's Play, also after its Next", async () => {
  const { v, dialog, cx, calls, player } = twoCopies();
  v.control("next", cx);
  v.control("toggle", cx);
  dialog.control("toggle", cx);
  dialog.control("next", cx);
  for (let i = 0; i < 30; i++) {
    for (const call of calls.filter(c => !c.done)) { call.done = true; call.reply(call.name === "state" ? { ...player, observed: undefined } : undefined); }
    await tick();
  }
  assert.deepEqual(calls.map(c => c.name).filter(name => !["state", "playlists"].includes(name)).sort(), ["next", "next", "play"]);
});

test("a command the old app never answers holds up none of the new one's", async () => {
  const options = { music_player: "spotify" };
  const { v, cx, calls, player } = twoCopies(options);
  v.control("toggle", cx);
  options.music_player = "apple_music";
  v.syncTransport();
  v.player = player;
  v.control("toggle", cx);
  await tick();
  assert.deepEqual(calls.map(c => [c.helper, c.name]), [["macos.jxa", "pause"], ["music.jxa", "pause"]]);
});

test("the open player's slider follows the shortcut's volume, but not while it is dragged", () => {
  const { v, dialog, cx } = twoCopies();
  const set = [];
  dialog.volume = { set_value: value => set.push(value) };
  // What it draws doesn't matter here.
  const draw = () => { try { dialog.render(cx); } catch (e) { assert.match(e.message, /panel is not defined/); } };
  draw();
  v.control("louder", cx);
  draw();
  draw();
  dialog.dragVolume = 20;
  v.control("louder", cx);
  draw();
  assert.deepEqual(set, [60, 70]);
  dialog.dragVolume = null;
  draw();
  assert.deepEqual(set, [60, 70, 80]);
});

test("the slider follows another copy back to a level it had before", async () => {
  const open = () => {
    const h = twoCopies(), slider = {};
    h.dialog.volume = { set_value: value => { slider.value = value; } };
    h.dialog.volumeShown = true;
    // What it draws doesn't matter here.
    const draw = () => { try { h.dialog.render(h.cx); } catch (e) { assert.match(e.message, /panel is not defined/); } };
    draw();
    assert.equal(slider.value, 60);
    return { ...h, slider, draw };
  };
  const pressed = open();
  pressed.dialog.control("louder", pressed.cx);
  assert.equal(pressed.slider.value, 70);
  pressed.v.control("quieter", pressed.cx);
  pressed.draw();
  assert.equal(pressed.slider.value, 60);
  // Unanswered, it would keep the other copy waiting for its turn.
  pressed.calls[0].reply();

  const read = open(), player = { ...read.player, volume: 50, observed: Date.now() };
  const reading = read.dialog.refresh(read.cx);
  read.calls.at(-1).reply(player);
  await reading;
  assert.equal(read.slider.value, 50);
  read.v.player = player;
  read.v.control("louder", read.cx);
  read.draw();
  assert.equal(read.slider.value, 60);
});

test("a Pause of a closed player counts until the next reading", async () => {
  const { v, dialog, cx, calls, player } = twoCopies();
  dialog.control("toggle", cx);
  calls[0].reply();
  await tick();
  await dialog.close();
  assert.equal(v.latest("playing"), false);
  v.player = { ...player, observed: Date.now() + 2000 };
  assert.equal(v.latest("playing"), true);
});

test("three quick presses in both copies end with the last one", async () => {
  const { v, dialog, cx, calls } = twoCopies();
  v.control("like", cx);
  dialog.control("like", cx);
  v.control("like", cx);
  assert.equal(dialog.latest("liked"), true);
  for (let i = 0; i < 20; i++) {
    for (const call of calls.filter(c => c.name === "like" && !c.done)) { call.done = true; call.reply(); }
    await tick();
  }
  // The second one is outdated before its turn.
  assert.deepEqual(likes(calls), ["true", "true"]);
});

test("a player finds its waiting favorite as it closes, also after a switch away and back", async () => {
  let generation = 0;
  const options = { music_player: "apple_music" };
  const { dialog, cx, calls, player } = twoCopies(options, key => key === "spotify-mini.generation" ? generation : null);
  dialog.control("like", cx);
  for (const app of ["spotify", "apple_music"]) { options.music_player = app; generation++; dialog.syncTransport(); }
  dialog.player = player;
  dialog.control("like", cx);
  calls[0].reply();
  await tick();
  await tick();
  assert.equal(likes(calls).length, 2);
  await dialog.close();
  const [request] = dialog.inTurn;
  assert.ok(request.turn.until < Date.now() + 5000);
});

test("a player that closes with its favorite under way holds up the next one only for a moment", async () => {
  const { v, dialog, cx, calls } = twoCopies();
  dialog.control("like", cx);
  await tick();
  // Herdr ends the tasks of a closed copy, so the answer never comes.
  await dialog.close();
  v.control("like", cx);
  assert.equal(v.latest("liked"), false);
  await tick();
  await tick();
  assert.deepEqual(likes(calls), ["true"]);
  v.control.constructor("const now = Date.now; Date.now = () => now() + 3500")();
  await tick();
  await tick();
  assert.deepEqual(likes(calls), ["true", "false"]);
});

test("a favorite still in the queue of a player that closes is not shown any more", async () => {
  const { v, dialog, cx, calls } = twoCopies();
  dialog.control("next", cx);
  dialog.control("like", cx);
  assert.equal(v.latest("liked"), true);
  await dialog.close();
  assert.equal(v.latest("liked"), false);
  assert.deepEqual(likes(calls), []);
});

test("Music's favorite is a star, filled when it is one, and Spotify keeps its heart", () => {
  const glyphs = (app, liked) => {
    const p = painted();
    Object.assign(p.v, { app: PLAYERS[app], player: { running: true, track: { ...SONG, id: app === "spotify" ? "spotify:track:" + id : SONG.id, liked } } });
    p.draw("panel", DARK);
    return [...p.icons].filter(path => /like|star/.test(path)).map(path => path.split("/").at(-1));
  };
  assert.deepEqual(glyphs("apple_music", false), ["star.svg"]);
  assert.deepEqual(glyphs("apple_music", true), ["star-filled.svg"]);
  assert.deepEqual(glyphs("spotify", undefined), ["like.svg"]);
});

test("choosing the other app drops the queue and the old app's answer, and listens to the new one at once", async () => {
  const options = {};
  const { v, cx, calls, state, tasks } = controlHarness(options);
  v.marquees = new Map();
  v.listen(cx);
  calls[0].reply(state);
  await tick();
  assert.deepEqual([calls[1].helper, calls[1].name], ["macos.jxa", "wait"]);
  options.music_player = "apple_music";
  v.syncTransport();
  assert.equal(v.player.track, undefined);
  v.listen(cx);
  v.listen(cx);
  assert.equal(calls.length, 3);
  assert.deepEqual([calls[2].helper, calls[2].name], ["music.jxa", "state"]);
  calls[2].reply({ ok: true, running: true, playing: true, track: SONG });
  await tick();
  assert.equal(calls[3].name, "wait");
  // The old wait ends last. Its answer changes nothing and its loop does not go on.
  calls[1].reply(state);
  await tick();
  assert.equal(v.player.track.id, SONG.id);
  assert.equal(calls.length, 4);
  options.spotify_mini = false;
  calls[3].reply(state);
  await Promise.all(tasks);
  assert.equal(v.listening, false);
});

test("after its wait an app is read only while it is the chosen one and switched on", async () => {
  for (const [helper, other] of [["macos.jxa", "apple_music"], ["music.jxa", "spotify"]]) for (const change of ["none", "off", "other", "and back"]) {
    const options = { music_player: other === "spotify" ? "apple_music" : "spotify" };
    let generation = 0;
    const { v, cx, calls, state } = controlHarness(options, () => generation);
    v.marquees = new Map();
    v.listen(cx);
    calls[0].reply(state);
    await tick();
    assert.deepEqual([calls[1].helper, calls[1].name], [helper, "wait"]);
    if (change === "off") options.spotify_mini = false;
    if (change === "other") options.music_player = other;
    if (change === "and back") generation += 2;
    // Of a change and of its timeout the wait says the same.
    calls[1].reply();
    await tick();
    const after = calls.slice(2).filter(c => c.helper === helper).map(c => c.name);
    assert.deepEqual(after, { none: ["state"], off: [], other: [], "and back": ["wait"] }[change], helper + " " + change);
    if (change !== "none") continue;
    calls[2].reply(state);
    await tick();
    assert.equal(calls[3].name, "wait");
    // An app that closed is not asked.
    calls[3].reply({ ok: true, running: false });
    await tick();
    assert.deepEqual([v.player.running, calls[4].name], [false, "wait"]);
  }
});

test("a helper's wait asks the app nothing, whatever ends it", () => {
  for (const [file, note] of [["macos.jxa", "spotify:"], ["music.jxa", "music:"]]) for (const end of ["note", "timeout", "launch", "quit"]) {
    let now = 0, methods, asked = 0;
    const bundle = file === "macos.jxa" ? "com.spotify.client" : "com.apple.Music";
    const app = name => methods["app:"].implementation({ name, userInfo: { objectForKey: () => ({ bundleIdentifier: bundle }) } });
    const center = { addObserverSelectorNameObject() {} };
    const names = { NSWorkspaceDidLaunchApplicationNotification: "DidLaunch", NSWorkspaceDidTerminateApplicationNotification: "DidTerminate" };
    const waiter = { alloc: { init: {} } };
    const ctx = vm.createContext({ Date: { now: () => now }, Application() { asked++; return {}; },
      ObjC: { import() {}, unwrap: s => s, registerSubclass(c) { methods = c.methods; } },
      $: Object.assign(() => null, names, { SpotifyModWaiter: waiter, MusicModWaiter: waiter,
        NSWorkspace: { sharedWorkspace: { notificationCenter: center } }, NSDistributedNotificationCenter: { defaultCenter: center },
        NSRunningApplication: { runningApplicationsWithBundleIdentifier() { asked++; return { count: "0" }; } },
        NSDate: { dateWithTimeIntervalSinceNow: s => s }, NSRunLoop: { currentRunLoop: { runModeBeforeDate(_mode, seconds) {
          now += Math.max(1, seconds * 1000);
          if (now < 3000) return;
          if (end === "note") methods[note].implementation();
          if (end === "launch") app("DidLaunch");
          if (end === "quit") app("DidTerminate");
        } } } }) });
    vm.runInContext(readFileSync(new URL("./" + file, import.meta.url), "utf8"), ctx);
    const answer = JSON.parse(ctx.run(["wait"]));
    assert.deepEqual([answer.ok, answer.running, asked], [true, end === "quit" ? false : undefined, 0], file + " " + end);
    assert.equal(now >= 20000, end === "timeout");
  }
});

test("choosing the other app drops the queue, and an old command that never answers holds up nothing", async () => {
  const options = {};
  const { v, cx, calls, warnings, tasks } = controlHarness(options);
  v.control("next", cx);
  v.control("next", cx);
  options.music_player = "apple_music";
  v.syncTransport();
  v.player = { running: true, playing: true, track: SONG, volume: 50 };
  v.control("next", cx);
  assert.deepEqual(calls.map(c => [c.helper, c.name]), [["macos.jxa", "next"], ["music.jxa", "next"]]);
  // Spotify's late failure is not told, and does not end the new app's turn.
  calls[0].reply({ ok: false, error: "Spotify is late." });
  await tick();
  assert.deepEqual([warnings.length, calls.length, Boolean(v.sending)], [0, 2, true]);
  calls[1].reply();
  await tick();
  assert.deepEqual([calls[2].helper, calls[2].name], ["music.jxa", "state"]);
  calls[2].reply({ ok: true, running: false });
  await Promise.all(tasks);
  assert.equal(calls.length, 3);
});

test("nothing of Spotify's own is sent while Apple Music is chosen", () => {
  const { v, cx, calls, overlays } = music();
  v.openUri("spotify:search", cx);
  v.openLikeMenu("spotify:track:" + id, undefined, true);
  v.likeMenu = { track: "spotify:track:" + id, allowToggle: true };
  v.toggleLikedSong(cx);
  assert.deepEqual([calls.length, overlays.length], [0, 0]);
});

test("switched off, neither app is asked or commanded", () => {
  for (const music_player of ["spotify", "apple_music"]) {
    const { v, cx, calls, overlays } = controlHarness({ spotify_mini: false, music_player });
    Object.assign(v, { app: PLAYERS[music_player], marquees: new Map() });
    v.listen(cx);
    v.refresh(cx);
    v.openPanel();
    v.openApp();
    v.openUri("spotify:search", cx);
    for (const command of ["toggle", "play", "pause", "previous", "next", "louder", "like", "playlists", "play-playlist"]) v.control(command, cx);
    assert.deepEqual([calls.length, overlays.length], [0, 0], music_player);
  }
});

test("both players open right above the song, at any zoom, and close at once", () => {
  const size = { width: 340, height: 364 };
  assert.deepEqual(playerPlace({ width: 1470, height: 923 }, 1, 92, size), { x: 1038, y: 525 });
  assert.deepEqual(playerPlace({ width: 1470, height: 923 }, 1.5, 92, size), { x: 822, y: 326 });
  assert.deepEqual(playerPlace({ width: 300, height: 200 }, 1, null, size), { x: 0, y: 0 });
  for (const h of [controlHarness(), music()]) {
    h.v.openPanel();
    assert.deepEqual([h.overlays[0].kind, h.overlays[0].width, h.overlays[0].props.player], ["popup", 340, true]);
    h.v.overlay = "o1";
    h.v.closePanel();
    assert.deepEqual(h.closed, ["o1"]);
  }
});

test("the shortcut opens the player, and closes the one there is", async () => {
  const { cx, copy, overlays, closed } = music();
  const shortcut = async overlay => { copy({ overlay }); await tick(); };
  await shortcut("s1");
  assert.deepEqual([overlays.length, closed], [1, ["s1"]]);
  const player = copy({ overlay: "p1", player: true });
  await shortcut("s2");
  assert.deepEqual([overlays.length, closed], [1, ["s1", "s2", "p1"]]);
  await player.close();
  await shortcut("s3");
  assert.equal(overlays.length, 2);
});

test("a click on the song opens the player, and the next one closes it", async () => {
  const { v, copy, overlays, closed } = music();
  const click = async (down = () => {}) => { v.pressSong(); await down(); v.clickSong(); };
  await click();
  assert.equal(overlays.length, 1);
  // Herdr closes the popup on the press, before or after the song hears of it.
  const first = copy({ overlay: "p1", player: true });
  await click(() => first.close());
  assert.equal(overlays.length, 1);
  await copy({ overlay: "p2", player: true }).close();
  await click();
  assert.equal(overlays.length, 1);
  // Or it leaves the popup open.
  const third = copy({ overlay: "p3", player: true });
  await click();
  assert.deepEqual([overlays.length, closed], [1, ["p3"]]);
  await third.close();
  v.control.constructor("const now = Date.now; Date.now = () => now() + 1000")();
  await click();
  assert.equal(overlays.length, 2);
});

test("the player opens with what was read last, unless that is old", async () => {
  const { v, cx, copy, calls, state } = controlHarness();
  Object.assign(v, { app: PLAYERS.spotify, block: undefined, coverRequest: null });
  const read = v.refresh(cx);
  calls[0].reply(state);
  await read;
  assert.equal(copy({ overlay: "p1", player: true }).player.track.id, state.track.id);
  // The mod runs in a context of its own, which has its own clock.
  v.control.constructor("const now = Date.now; Date.now = () => now() + 60000")();
  assert.equal(copy({ overlay: "p2", player: true }).player.track, undefined);
});

test("the player is over the status block, whatever follows the block in its row", () => {
  const block = (px, more) => ({ type: "block", size: { px }, ...more });
  const status = { content: { mod: "spotify-mini", props: { statusBlock: "spotify-status" } } };
  const tree = (...row) => ({ type: "row", children: [{ type: "column", children: [{ type: "row", children: row }] }] });
  const edge = (tree, values) => {
    const px = statusEdge(tree, values, "spotify-mini");
    // Both read the same layout: there is a place exactly where the block shows.
    assert.equal(px !== null, hasStatus(tree, values, "spotify-mini"));
    return px;
  };
  assert.equal(edge(tree(block(9), block(32, status), block(58), block(34))), 92);
  assert.equal(edge(tree(block(32, status), block(58, { hidden: true }), block(34))), 34);
  assert.equal(edge(tree(block(58))), null);
  assert.equal(edge(tree(block(32, { ...status, hidden: true }), block(58))), null);
  // A row nobody sees has no place, whatever hides it.
  const row = (id, px, more) => ({ id, type: "row", children: [block(32, status), block(px)], ...more });
  assert.equal(edge({ type: "column", hidden: true, children: [row("a", 58)] }), null);
  assert.equal(edge({ type: "column", children: [{ type: "column", hidden: true, children: [row("a", 58)] }, row("b", 34)] }), 34);
  assert.equal(edge({ type: "stack", active: "b", children: [row("a", 58), row("b", 34)] }), 34);
  assert.equal(edge({ type: "stack", active: "b", children: [{ id: "a", type: "column", children: [row("c", 58)] }, { id: "b", type: "block" }] }), null);
  // An option hides or shows a node, or gives it another width.
  const options = { slim: { set: { on: { a: { hidden: true } }, off: { a: { hidden: null } } } }, wide: { set: { on: { next: { size: { px: 80 } } } } } };
  const optional = { type: "column", options, children: [row("a", 58, { hidden: true, children: [block(32, status), block(58, { id: "next" })] })] };
  assert.equal(edge(optional, { slim: true }), null);
  assert.equal(edge(optional, { slim: false }), 58);
  assert.equal(edge(optional, { slim: false, wide: true }), 80);
  assert.equal(edge(null), null);
});

const musicHelper = readFileSync(new URL("./music.jxa", import.meta.url), "utf8");
function musicApp({ closed = false, gone = false, radio = false, stuck = false, skips = false, moves = 0 } = {}) {
  const fail = errorNumber => { throw Object.assign(new Error("Can't get object."), { errorNumber }); };
  const byBundle = [];
  let liked = false;
  const track = {
    persistentID: () => gone ? fail(-2700) : SONG.id, name: () => radio ? "Station" : "Song",
    artist: () => radio ? fail(-1728) : "Band", album: () => radio ? fail(-1728) : "Album", duration: () => radio ? fail(-1728) : 180,
    get favorited() { return () => radio ? fail(-1728) : liked; }, set favorited(value) { if (!stuck) liked = value; },
  };
  // `currentTrack` is what plays at each use, and its get() the song itself. With `skips` Music goes on right after that.
  const others = [], other = { persistentID: () => "0".repeat(16), favorited: () => false };
  let playing = track;
  const current = new Proxy({}, {
    get: (_, key) => key === "get" ? () => { const song = playing; if (skips) playing = other; return song; } : playing[key],
    set: (_, key, value) => { if (playing === other) others.push(value); else playing[key] = value; return true; },
  });
  const app = { playerState: () => gone ? fail(-2700) : "playing", playerPosition: () => 12, soundVolume: () => 40,
    currentStreamTitle: () => radio ? "On air" : null, currentTrack: current,
    // With `moves` that many reads of the names come after Music took the first playlist away.
    userPlaylists: { name: () => { if (moves-- > 0) lists.push(lists.shift()); return ["Music", "Mine", "Top 25"]; }, persistentID: () => lists.map(c => c.repeat(16)),
      specialKind: () => ["Music", "none", "none"], smart: () => [false, false, true] },
    subscriptionPlaylists: { name: () => ["Added"], persistentID: () => ["D".repeat(16)] } };
  const lists = ["A", "B", "C"];
  let now = 0;
  const ctx = vm.createContext({ ObjC: { import() {}, unwrap: s => s }, Date: { now: () => now += 50 },
    $: { NSWorkspace: {}, NSDefaultRunLoopMode: "", NSDate: { dateWithTimeIntervalSinceNow() {} }, NSRunLoop: { currentRunLoop: { runModeBeforeDate() {} } },
      NSRunningApplication: { runningApplicationsWithBundleIdentifier: () => ({ count: closed ? "0" : "1", objectAtIndex: () => ({ processIdentifier: "42", isTerminated: false }) }) } },
    Application(target) { if (target !== 42) byBundle.push(target); return app; } });
  vm.runInContext(musicHelper, ctx);
  return { send: (...args) => JSON.parse(ctx.run(args)), byBundle, liked: () => liked, others };
}

test("reading Music goes through its process and never starts it", () => {
  const open = musicApp();
  const { track, ...state } = open.send("state");
  assert.deepEqual([state.running, state.playing, state.volume], [true, true, 40]);
  assert.deepEqual([track.id, track.title, track.liked, track.duration], [SONG.id, "Song", false, 180]);
  assert.match(coverAsset(track.art), /music-/);
  for (const options of [{ closed: true }, { gone: true }]) {
    const app = musicApp(options);
    assert.equal(app.send("state").running, false);
    assert.deepEqual(app.byBundle, []);
  }
  assert.deepEqual(musicApp({ closed: true }).send("playlists").playlists, []);
});

test("a radio station shows the song of its stream, with no favorite and no length", () => {
  const { track } = musicApp({ radio: true }).send("state");
  assert.deepEqual([track.title, track.artist, track.liked, track.duration], ["On air", "", null, 0]);
});

test("the helper changes the favorite of the expected song only, and says when Music did not", () => {
  const app = musicApp();
  assert.match(app.send("like", "0".repeat(16), "true").error, /track changed/);
  assert.equal(app.liked(), false);
  assert.equal(app.send("like", SONG.id, "true").ok, true);
  assert.equal(app.liked(), true);
  assert.match(musicApp({ stuck: true }).send("like", SONG.id, "true").error, /did not change/);
  // Music goes on to the next song between the check and the change: the change is still the first one's.
  const next = musicApp({ skips: true });
  assert.equal(next.send("like", SONG.id, "true").ok, true);
  assert.deepEqual([next.liked(), next.others], [true, []]);
});

test("the playlists are the person's own and the added ones, without Music's library and smart ones", () => {
  assert.deepEqual(musicApp().send("playlists").playlists.map(p => p.name), ["Added", "Mine"]);
  // A name never goes with the ID of another playlist: the list is read again when it changed meanwhile, or refused.
  assert.equal(musicApp({ moves: 1 }).send("playlists").playlists.find(p => p.name === "Mine").id, "C".repeat(16));
  assert.match(musicApp({ moves: 9 }).send("playlists").error, /playlists changed/);
  assert.match(musicApp().send("play-playlist", "x").error, /Unknown playlist/);
});

test("the volume takes the place of the time while it is used, and leaves by itself", async () => {
  const { v } = music();
  const tasks = [], naps = [];
  const cx = { notify() {}, sleep: () => new Promise(resolve => naps.push(resolve)), spawn(fn) { tasks.push(fn(cx)); } };
  v.showVolume(cx);
  v.showVolume(cx);
  assert.deepEqual([v.volumeShown, tasks.length], [true, 1]);
  // It stays through a drag, however long.
  v.volumeUntil = 0;
  v.dragVolume = 30;
  naps.shift()();
  await tick();
  assert.equal(v.volumeShown, true);
  v.dragVolume = null;
  naps.shift()();
  await Promise.all(tasks);
  assert.equal(v.volumeShown, false);
  v.toggleVolume(cx);
  assert.equal(v.volumeShown, true);
  v.toggleVolume(cx);
  assert.equal(v.volumeShown, false);
});

test("the playlists are read once while Music is open, again after a failure, and again when it reopens", async () => {
  const { v, cx, calls, tasks } = music();
  Object.assign(v, { block: undefined, volume: null, coverRequest: null });
  const clock = ms => v.control.constructor("const now = Date.now; Date.now = () => now() + " + ms)();
  const reads = () => calls.filter(c => c.name === "playlists");
  const refresh = async state => {
    const read = v.refresh(cx);
    calls.at(-1).reply({ ok: true, observed: Date.now() + 1e9, ...state });
    await read;
  };
  await refresh({ running: true });
  await refresh({ running: true });
  assert.equal(reads().length, 1);
  reads()[0].reply({ ok: false, error: "Music is busy." });
  await tick();
  assert.equal(v.library.error, "Music is busy.");
  // Not at each readback, and the error stays until there is something better.
  await refresh({ running: true });
  assert.equal(reads().length, 1);
  clock(11000);
  await refresh({ running: true });
  assert.deepEqual([reads().length, v.library.error], [2, "Music is busy."]);
  reads()[1].reply({ ok: true, playlists: [{ id: "A".repeat(16), name: "Mine" }] });
  await tick();
  assert.deepEqual([v.library.error, v.library.playlists.length], [undefined, 1]);
  clock(60000);
  await refresh({ running: true });
  assert.equal(reads().length, 2);
  await refresh({ running: false });
  assert.equal(v.library.playlists.length, 1);
  await refresh({ running: true });
  assert.equal(reads().length, 3);
  reads()[2].reply({ ok: true, playlists: [] });
  await Promise.all(tasks);
  await refresh({ running: false });
  assert.equal(v.library, null);
});

test("a player opened with Music closed lists what Music had last, until Music is open again", async () => {
  const { dialog, copy, cx, calls, player, warnings } = twoCopies();
  const id = "A".repeat(16), names = v => Array.from(v.library.playlists, p => p.name);
  const read = async (v, state) => {
    const reading = v.refresh(cx);
    calls.findLast(c => c.name === "state").reply({ ...player, ...state, observed: Date.now() });
    await reading;
  };
  await read(dialog);
  calls.findLast(c => c.name === "playlists").reply({ ok: true, playlists: [{ id, name: "Old name" }] });
  await tick();
  await dialog.close();

  // Renamed or deleted in Music since, and Music quit.
  const again = copy({ overlay: "p2", player: true });
  again.listening = false;
  await read(again, { running: false, playing: false, track: undefined });
  assert.deepEqual(names(again), ["Old name"]);
  again.control("play-playlist", cx, id);
  await tick();
  const play = calls.findLast(c => c.name === "play-playlist");
  assert.deepEqual(Array.from(play.args), [id]);
  play.reply({ ok: false, error: "Music no longer has this playlist." });
  await tick();
  assert.ok(warnings.includes("Music no longer has this playlist."));
  await read(again);
  calls.findLast(c => c.name === "playlists").reply({ ok: true, playlists: [{ id: "B".repeat(16), name: "Another" }] });
  await tick();
  assert.deepEqual(names(again), ["Another"]);
});

test("the list of playlists always says something", () => {
  const says = (player, more) => {
    const p = painted();
    Object.assign(p.v, { app: PLAYERS.apple_music, player, ...more });
    p.draw("panel", DARK);
    return Object.keys(p.texts);
  };
  for (const [player, more, text] of [
    [{}, {}, "Loading playlists…"], [{ running: true }, {}, "Loading playlists…"], [{ running: true }, { library: { playlists: [] } }, "No playlists"],
    [{ running: false }, {}, "Open Apple Music to see your playlists"], [{ error: "No." }, {}, "Your playlists show here once Apple Music answers"],
    [{}, { mac: false }, "Requires macOS"], [{ running: true }, { library: { playlists: [], error: "Denied." } }, "Denied."],
  ]) assert.ok(says(player, more).includes(text), text);
});

test("a playlist is a control of the keyboard in both players, and Tab brings it into sight", () => {
  const acts = new Map(), scrolled = [], ups = [];
  const element = () => {
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "on_key_up") ups.push(a);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const { panel } = functionsFrom(new URL("./views.js", import.meta.url), { div: element, h_flex: element, v_flex: element, svg: element, image: element,
    C: { message: element, hasKeyboard: () => false, control: (_t, id, action, o) => { acts.set(id, [action, o.name]); return element(); } },
    keys: () => [], settings: () => ({}), scrollDistance, formatShortcut: () => "" }, ["panel"]);
  const { v, cx, calls } = music();
  const playlists = ["A", "B"].map(c => ({ id: c.repeat(16), name: c }));
  Object.assign(v, { app: PLAYERS.apple_music, marquees: new Map(), library: { playlists }, playlistScroll: { scroll_to_item: at => scrolled.push(at) } });
  panel(v, {});
  const [play, name] = acts.get("playlist-" + playlists[1].id);
  assert.equal(name, "Play B");
  play(cx);
  assert.deepEqual([calls[0].name, ...calls[0].args], ["play-playlist", playlists[1].id]);
  ups[1]({ key: "tab" });
  ups[1]({ key: "enter" });
  assert.deepEqual(scrolled, [1]);
  // The pins come after the message of an error.
  Object.assign(v, { app: PLAYERS.spotify, pins: [{ id, name: "Pin" }], pinError: "Wrong." });
  ups.length = scrolled.length = 0;
  panel(v, {});
  assert.equal(acts.get("pin-" + id)[1], "Open Pin in Spotify");
  ups[0]({ key: "tab" });
  assert.deepEqual(scrolled, [1]);
});

test("what was begun for one app asks and tells nothing once the other is chosen", async () => {
  const track = "spotify:track:" + id, late = { ok: false, error: "Late." };
  const begun = {
    openApp: v => v.openApp(), openUri: (v, cx) => v.openUri("spotify:search", cx), playlists: (v, cx) => v.control("playlists", cx),
    failed: (v, cx) => { v.likeMenu = { track, allowToggle: true }; v.toggleLikedSong(cx); },
    sent: (v, cx) => { v.likeMenu = { track, allowToggle: true }; v.toggleLikedSong(cx); },
  };
  // The other app is chosen, or it was and the first one is back.
  for (const [name, begin] of Object.entries(begun)) for (const other of [false, "chosen", "and back"]) {
    const options = {};
    let generation = 0;
    const { v, cx, calls, warnings } = controlHarness(options, () => generation);
    v.app = PLAYERS.spotify;
    begin(v, cx);
    assert.equal(calls.length, 1, name);
    if (other) generation++;
    if (other === "chosen") options.music_player = "apple_music";
    // `open` answers with a code, the helper with its JSON.
    if (calls[0].name === "open") calls[0].fail();
    else calls[0].reply(name === "sent" ? undefined : late);
    await tick();
    assert.equal(warnings.length, other ? 0 : 1, name);
  }
  // The choice changes while the cover's file is looked for.
  for (const other of [false, true]) {
    const options = {};
    const { v, cx, calls, files } = controlHarness(options);
    v.app = PLAYERS.spotify;
    files.checked = () => { if (other) options.music_player = "apple_music"; };
    v.loadCover(cx, "https://i.scdn.co/image/" + "a".repeat(40));
    await tick();
    assert.equal(calls.length, other ? 0 : 1);
  }
});

test("a choice of the other app and back drops the queue too", async () => {
  const options = {}, store = {};
  const shared = key => key === "powertools.features" ? options : store[key];
  const dialog = view(new URL("../../../powertools-settings/mods/powertools-settings/main.js", import.meta.url), {
    layoutOptions: () => ({}), shared, setShared: (key, value) => { if (key === "powertools.features") Object.assign(options, value); else store[key] = value; },
  });
  const { v, cx, calls, state, tasks } = controlHarness(options, shared);
  v.control("next", cx);
  v.control("previous", cx);
  dialog.setMusicPlayer("apple_music");
  dialog.setMusicPlayer("spotify");
  // The choice there is changes nothing.
  dialog.setMusicPlayer("spotify");
  assert.equal(store["spotify-mini.generation"], 2);
  calls[0].reply();
  await tick();
  assert.deepEqual(calls.map(c => c.name), ["next", "state"]);
  calls[1].reply(state);
  await Promise.all(tasks);
});
