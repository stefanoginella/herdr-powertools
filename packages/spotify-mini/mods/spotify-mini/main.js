import { View, div } from "gpui-kit";
import { InputState, ScrollHandle, SliderState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, keys, layout, layoutOptions, nextCommand, notify, openOverlay, props, readTextFile, run, setShared, settings, shared, theme, window, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { platform } from "os";
import { pinPlaylist, readPins } from "./pins.js";
import { coverAsset, hasStatus, playerPlace, statusEdge, statusWidth } from "./display.js";
import { chosenPlayer } from "./players.js";
import { PLAYER_SIZE, likedSongMenu, panel, statusBar } from "./views.js";

const MOD = "spotify-mini";
const enabled = () => (shared("powertools.features") ?? layoutOptions()).spotify_mini !== false;
const chosen = () => chosenPlayer(shared("powertools.features"));
const directory = () => appHome() + "/data/" + MOD;
const pinFile = () => directory() + "/playlists.json";
// Goes up with each choice of an app, and when the player is switched off.
const generation = () => shared("spotify-mini.generation") ?? 0;
// Whether an app may be asked, and what it answers used. Ask again after each wait.
const active = app => enabled() && chosen() === app;
// For what tells how it ended: the answer is false for good after a switch, also once the same app is back.
const sinceNow = () => {
  const app = chosen(), begun = generation();
  return () => active(app) && generation() === begun;
};
const message = e => String(e?.message ?? e);
const transportKeys = ["toggle", "play", "pause", "previous", "next", "louder", "quieter", "like"];

async function ask(app, command, ...args) {
  // Leave time for macOS's first Automation / Accessibility prompts on a deliberate press.
  const timeout = command === "wait" ? 30000 : command === "state" ? 15000 : 90000;
  const r = await exec("osascript", ["-l", "JavaScript", appHome() + "/mods/" + MOD + "/" + app.helper, command, ...args],
    { timeout });
  if (r.code !== 0) throw new Error(r.stderr?.trim() || "The " + app.name + " helper did not answer.");
  const result = JSON.parse(r.stdout.trim());
  if (!result.ok) throw new Error(result.error || app.name + " did not answer.");
  return result;
}

// Tab does nothing in the heart's menu. Herdr's own Tab goes through the stops of the whole window, so the
// keyboard would go to the player's buttons under the menu, and a binding runs before on_key_down.
let boundKeys = null;
// The copies of a mod share its module, and so the overlay of the open player and what any copy last
// read, for a player to open with the song in it. Memory only.
let opened = null, closedAt = 0, last = {};
// The status row's copy reads at least this often. An older state may be of another song.
const FRESH_MS = 25000;
// What was asked for last, in any copy: whether the song plays, whether it is a favorite, and the volume. Each
// copy reads the app for itself, so one can be pressed before it has read what another changed. All of them
// show this and go on from it until they have a newer reading. Memory only: the shared value just makes them draw.
// `until`: readings begun before it are older. While the helper is at work that is its timeout and a bit more.
const ASK_MS = 95000;
const asks = {};
// The helper at work on each of them, by app and for all copies. Two at once could end in the other order.
const turns = {};
let presses = 0;
function askFor(by, field, value) {
  asks[field] = { press: ++presses, by, app: by.app, track: by.player.track?.id, value, generation: generation(), until: Date.now() + ASK_MS };
  setShared("spotify-mini.asked", presses);
  return { ...asks[field], field };
}
function endAsk({ field, press }, done, until = Date.now()) {
  if (asks[field]?.press !== press) return;
  // What came to nothing shows nowhere, but still outdates the presses before it.
  asks[field].until = done ? until : 0;
  setShared("spotify-mini.asked", -press);
}
// Whether another copy asked for something else since. One copy sends its own presses in their order.
function outdated({ field, press, by, track }) {
  const last = asks[field];
  return Boolean(last) && last.press > press && last.by !== by && (field !== "liked" || last.track === track);
}
function bindMenuKeys(cx) {
  const version = JSON.stringify(keys());
  if (version === boundKeys) return;
  cx.bind_keys(["tab", "shift-tab"].map(keystroke => ({ keystroke, action: MOD + ".stay", context: "SpotifyHeartMenu" })));
  boundKeys = version;
}

export default class SpotifyMini extends View {
  init(_p, cx) {
    const p = props() ?? {};
    this.block = p.statusBlock;
    this.overlay = p.overlay;
    if (!enabled() && !this.block) {
      this.disabled = true;
      return;
    }
    // The status block can initialize before Herdr's first window snapshot exists.
    const localOS = platform();
    this.mac = localOS === "darwin" || localOS === "macos";
    this.app = chosen();
    // Herdr opens the overlay of mod.json for the shortcut and the palette, at the pointer. That copy
    // draws nothing, and opens the player in its place or closes the one there is.
    if (this.overlay && !p.player && !p.likeMenu && !checking()) {
      this.handOver = true;
      // Not in render(): Herdr draws nothing while its window is covered.
      cx.spawn(async cx => {
        await cx.sleep(0);
        closeOverlay(this.overlay);
        if (opened) closeOverlay(opened);
        else this.openPanel();
      });
      return;
    }
    this.likeMenu = p.likeMenu;
    if (this.likeMenu) {
      this.at = 0; // the row the keyboard is on
      this.focus = cx.focus_handle();
      this.focus.focus();
      if (!checking()) bindMenuKeys(cx);
      return;
    }
    this.player = {};
    this.revision = 0;
    this.generation = generation();
    this.observed = 0;
    this.requests = [];
    this.pins = [];
    this.marquees = new Map();
    if (!this.block) {
      this.focus = cx.focus_handle();
      this.playlistScroll = ScrollHandle.new();
      this.volume = SliderState.new({ min: 0, max: 100, step: 1, value: 0 });
      this.volume.on("change", (v, cx) => { this.dragVolume = Number(v); cx.notify(); });
      this.volume.on("release", (v, cx) => { this.dragVolume = null; this.control("volume", cx, Number(v)); });
    }
    if (checking() || !enabled()) return;
    if (!this.block) {
      opened = this.overlay;
      if (last.app === this.app) {
        if (Date.now() - last.at < FRESH_MS) this.player = last.player;
        // Of any age: with the app closed there is no newer list, and a click on a playlist opens the app.
        this.library = last.library ?? null;
      }
      this.loadCover(cx, this.player.track?.art);
      this.setSlider(this.latest("volume") ?? 0);
      this.focus.focus();
      cx.spawn(async cx => {
        try {
          const text = await readTextFile(pinFile());
          if (!enabled()) return;
          this.pins = readPins(text);
        }
        catch (e) { this.pinError = message(e); }
        cx.notify();
      });
    }
    if (this.mac) this.start(cx);
  }

  start(cx) {
    if (!enabled()) return;
    this.listen(cx);
    // Keep a single passive command receiver across status block hide/show cycles.
    if (this.commands) return;
    this.commands = true;
    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        // Herdr broadcasts to shown copies. The mounted status block owns the
        // global binding; a dialog handles it too where no status block shows:
        // a layout without one, or one whose option hides it.
        if (enabled() && transportKeys.includes(command) && (this.block || !hasStatus(layout(), layoutOptions(), MOD)))
          this.control(command, cx);
      }
    });
  }

  // A hidden status copy gets no redraw on switch-off. End its loop as soon as the
  // current helper or sleep returns. The next shown render can start one new loop.
  listen(cx) {
    if (this.listening && this.listening.app === this.app || !enabled()) return;
    // Another app chosen in Settings gets a loop of its own at once. The old one ends when its helper answers.
    const loop = this.listening = { app: this.app };
    cx.spawn(async cx => {
      try {
        await this.refresh(cx);
        while (enabled() && this.listening === loop) {
          if (this.block && !this.player.error) {
            await this.refresh(cx, "wait");
          } else {
            await cx.sleep(this.player.error ? 10000 : 3500);
            if (window()?.active !== false) await this.refresh(cx);
          }
        }
      } finally {
        if (this.listening !== loop) return;
        this.listening = false;
        this.player = {};
        this.endIntent(false);
        this.requests.length = 0;
        this.revision++;
        for (const m of this.marquees.values()) m.motion = null;
        this.marquees.clear();
      }
    });
  }

  // The status row records a disable even when Herdr skips the hidden block's draw.
  // Retire pending work before accepting new input or continuing the old queue.
  syncTransport() {
    const now = generation();
    if (this.generation !== now) {
      this.generation = now;
      this.requests.length = 0;
      this.playIntent = null;
      this.revision++;
    }
    const app = chosen();
    this.app ??= app;
    if (this.app !== app) {
      this.app = app;
      // A command the old app hasn't answered holds up nothing of the new one.
      this.sending = null;
      this.pressed = null;
      this.requests.length = 0;
      this.playIntent = null;
      this.player = {};
      this.cover = this.coverRequest = null;
      this.library = null;
      this.libraryRead = null;
      this.editing = false;
      this.observed = 0;
      this.revision++;
    }
    // Another copy's press takes the place of this one's: nothing is left to confirm or to send again.
    if (this.playIntent && outdated(this.playIntent.ask)) this.playIntent = null;
    return now;
  }

  async refresh(cx, command = "state") {
    if (!enabled()) return;
    this.syncTransport();
    const revision = this.revision, app = this.app;
    const started = Date.now();
    let state;
    try {
      state = await ask(app, command);
      // The wait only hears of a change and asks the app nothing: by now it may be switched off, or not
      // the chosen one. `running` is there when it heard the app close, and that is all there is to know.
      if (command === "wait" && state.running === undefined) {
        this.syncTransport();
        if (!active(app) || this.sending || revision !== this.revision) return;
        state = await ask(app, "state");
      }
    }
    catch (e) { state = { error: message(e) }; }
    const observed = state.observed ?? (state.error ? started : Date.now());
    this.syncTransport();
    if (!enabled() || this.sending || revision !== this.revision || observed < this.observed) return;
    this.observed = observed;
    if (state.paused && !state.track && this.player.track) state.track = { ...this.player.track, liked: this.latest("liked") };
    state.observed = observed;
    const intent = this.playIntent;
    if (intent && (!state.running || state.error || (state.track && state.track.id !== intent.track)))
      this.endIntent(false);
    this.player = this.playIntent ? { ...state, playing: this.playIntent.playing } : state;
    last = { ...(last.app === app ? last : null), app, player: this.player, at: Date.now() };
    if (this.dragVolume == null) this.setSlider(this.latest("volume") ?? 0);
    if (this.block) {
      const width = statusWidth(state);
      if (width !== this.barWidth) {
        this.barWidth = width;
        run("layout.resize", { id: this.block, px: width });
      }
    } else {
      this.loadCover(cx, state.track?.art);
      if (app.playlists === "library") {
        if (state.running) this.loadLibrary(cx);
        // A closed app lists nothing. What it lists when it is open again is read again.
        else if (!state.error) {
          this.libraryRead = null;
          if (!this.library?.playlists.length) this.library = null;
        }
      }
    }
    cx.notify();
    return state;
  }

  loadCover(cx, url) {
    const path = coverAsset(url);
    if (path === this.coverRequest && (this.cover || Date.now() < this.coverRetry)) return;
    this.coverRequest = path;
    this.cover = null;
    if (!path) return;
    this.coverRetry = Date.now() + this.app.coverRetry;
    const app = this.app;
    cx.spawn(async cx => {
      const file = appHome() + "/" + path;
      try {
        if (!await fs.exists(file) && active(app)) await ask(app, "cover", url, file);
        if (!active(app)) return;
        const available = await fs.exists(file);
        if (active(app) && available && this.coverRequest === path) {
          this.cover = path;
          cx.notify();
        }
      } catch (_) { /* Keep the record sleeve while the art is unavailable. */ }
    });
  }

  // Once for each time the app is open. After a failure the next readback tries again, in ten seconds or later.
  loadLibrary(cx) {
    if (this.libraryRead && Date.now() < this.libraryRead.retry) return;
    const app = this.app, read = this.libraryRead = { retry: Infinity };
    cx.spawn(async cx => {
      let library;
      try { library = { playlists: (await ask(app, "playlists")).playlists }; }
      catch (e) { library = { playlists: [], error: message(e) }; }
      if (this.libraryRead !== read) return;
      if (!active(app)) { this.libraryRead = null; return; }
      this.library = library;
      if (library.error) read.retry = Date.now() + 10000;
      else if (last.app === app) last.library = library;
      cx.notify();
    });
  }

  openPanel() {
    if (!enabled()) return;
    const at = playerPlace(globalThis.window?.viewport_size?.(), settings()?.zoom, statusEdge(layout(), layoutOptions(), MOD), PLAYER_SIZE);
    openOverlay({ mod: MOD, kind: "popup", at, ...PLAYER_SIZE, props: { player: true } });
  }

  closePanel() { if (this.overlay) closeOverlay(this.overlay); }

  async close() {
    // What was not sent yet goes with this copy. A helper at work goes on, but a closed copy never hears of
    // its end. Give it the time it takes: it waits two seconds at most for Music to change the favorite.
    if (this.playIntent) this.endIntent(true, Date.now() + 1000);
    for (const { ask, turn } of [...this.inTurn ?? [], ...this.requests ?? []]) {
      if (!ask) continue;
      const until = Date.now() + (ask.field === "liked" ? 3000 : 1000);
      if (turn) turn.until = until;
      endAsk(ask, Boolean(turn), until);
    }
    if (!this.overlay || opened !== this.overlay) return;
    opened = null;
    closedAt = Date.now();
  }

  // A click on the song opens the player, and closes the one there is. Herdr closes a popup as the
  // mouse goes down beside it, so the click that follows has to know that it was open then.
  pressSong() { this.wasOpen = Boolean(opened) || Date.now() - closedAt < 150; }

  clickSong() {
    const wasOpen = this.wasOpen ?? Boolean(opened);
    this.wasOpen = undefined;
    if (opened) closeOverlay(opened);
    else if (!wasOpen) this.openPanel();
  }

  openLikeMenu(track, at, allowToggle = false) {
    if (!enabled() || !this.mac || chosen().like !== "menu" || !track?.startsWith("spotify:track:")) return;
    openOverlay({
      mod: MOD, kind: "popup", at, width: 242, height: allowToggle ? 74 : 43,
      props: { likeMenu: { track, allowToggle, inPlayer: !this.block } },
    });
  }

  toggleLikedSong(cx) {
    const menu = this.likeMenu, app = chosen();
    if (!enabled() || !this.mac || app.like !== "menu" || this.desktopAction || !menu?.allowToggle || !menu.track?.startsWith("spotify:track:")) return;
    this.desktopAction = "toggle-liked-song";
    const current = sinceNow();
    cx.notify();
    cx.spawn(async () => {
      try {
        await ask(app, "toggle-liked-song", menu.track);
        if (current()) notify({ title: "Spotify", body: "Sent like / unlike to Spotify.", timeout: 1800 });
      } catch (e) { if (current()) notify({ title: "Spotify", body: message(e), level: "warning" }); }
      finally { this.closePanel(); }
    });
  }

  // "playing", "liked" or "volume": what was asked for last, or a newer reading.
  latest(field) {
    const { track, observed = 0 } = this.player, asked = asks[field];
    if (asked && asked.app === this.app && asked.generation === generation() && observed < asked.until && (field === "volume" || asked.track === track?.id))
      return asked.value;
    return field === "liked" ? track?.liked : this.player[field];
  }

  endIntent(done, until) {
    if (this.playIntent) endAsk(this.playIntent.ask, done, until);
    this.playIntent = null;
  }

  control(command, cx, value) {
    if (!enabled() || !this.mac) return;
    this.syncTransport();
    const s = this.player;
    if (command === "like" && this.app.like === "menu") {
      this.openLikeMenu(value ?? s.track?.id);
      return;
    }
    if (command === "louder" || command === "quieter") {
      value = Math.max(0, Math.min(100, (this.latest("volume") ?? 0) + (command === "louder" ? 10 : -10)));
      command = "volume";
    }
    if (["previous", "next", "volume"].includes(command) && !s.running) return;
    let args = value == null ? [] : [String(value)];
    let asked;
    if (command === "like") {
      const track = s.track, liked = this.latest("liked");
      // A click belongs to the song its heart was drawn for.
      if (typeof liked !== "boolean" || value && value !== track.id) return;
      args = [track.id, String(!liked)];
      asked = askFor(this, "liked", !liked);
    }
    if (command === "playlists") {
      // A first-time Accessibility prompt must not hold up playback commands.
      if (this.desktopAction) {
        notify({ title: "Spotify", body: "Waiting for Spotify to finish the previous shortcut." });
        return;
      }
      this.desktopAction = command;
      const app = this.app, current = sinceNow();
      cx.notify();
      cx.spawn(async cx => {
        try {
          await ask(app, command, ...args);
        } catch (e) { if (current()) notify({ title: app.name, body: message(e), level: "warning" }); }
        finally { this.desktopAction = null; cx.notify(); }
      });
      return;
    }
    if (command === "toggle" && s.running && s.track) {
      command = this.latest("playing") ? "pause" : "play";
    }
    const playback = command === "play" || command === "pause";
    const button = playback ? "toggle" : command;
    if (playback) {
      const playing = command === "play";
      if (this.playIntent?.playing === playing) return;
      asked = askFor(this, "playing", playing);
      this.playIntent = { playing, track: s.track?.id, ask: asked };
      this.player = { ...s, playing };
    } else if (command === "volume") {
      asked = askFor(this, "volume", value);
      this.player = { ...s, volume: value };
      this.setSlider(value);
      if (!this.block) this.showVolume(cx);
    } else if (command !== "like") {
      this.endIntent(false);
    }
    this.revision++;
    // Slider releases and repeated volume keys can replace an unsent level.
    // Every skip and play/pause press keeps its place in the sequence.
    if (command === "volume" && this.requests.at(-1)?.command === "volume") this.requests.pop();
    this.requests.push({ app: this.app, command, button, args, intent: playback ? this.playIntent : null, ask: asked, current: sinceNow() });
    cx.notify();
    this.drain(cx);
  }

  drain(cx) {
    if (this.sending) return;
    // Choosing another app takes this away, and with it what the old one still answers.
    const turn = this.sending = {};
    cx.spawn(async cx => {
      while (this.requests.length && enabled()) {
        const generation = this.generation;
        const request = this.requests.shift();
        this.pressed = request.button;
        cx.notify();
        try {
          if (request.ask) await this.sendInTurn(request, cx);
          else await ask(request.app, request.command, ...request.args);
        } catch (e) {
          if (!enabled()) break;
          const now = this.syncTransport();
          if (this.sending !== turn) return;
          if (generation !== now) continue;
          if (request.intent && this.playIntent === request.intent) this.endIntent(false);
          if (request.ask && outdated(request.ask)) continue;
          notify({ title: request.app.name, body: message(e), level: "warning" });
        }
        this.syncTransport();
        if (this.sending !== turn) return;
      }
      this.pressed = null;
      this.sending = null;
      if (!enabled()) {
        this.requests.length = 0;
        this.playIntent = null;
        return;
      }
      cx.notify();
      // A readback is independent of the next press.
      await this.confirmPlayback(cx);
    });
  }

  // Sends what askFor() noted, once the helper another copy started for the same thing is done.
  async sendInTurn(request, cx) {
    const { app, command, args, current } = request, { field } = request.ask, key = app.id + "." + field;
    const wanted = () => current() && !outdated(request.ask);
    // More than one after a switch away and back: the old one still waits for its helper.
    (this.inTurn ??= new Set()).add(request);
    try {
      while (wanted() && turns[key] && Date.now() < turns[key].until) await cx.sleep(50);
      if (!wanted()) return;
      const turn = turns[key] = request.turn = { until: Date.now() + ASK_MS };
      try { await ask(app, command, ...args); }
      finally { if (turns[key] === turn) delete turns[key]; }
      // An app can say for a moment longer that it plays, or doesn't. confirmPlayback() ends that one.
      if (field !== "playing") endAsk(request.ask, true);
    } catch (e) {
      endAsk(request.ask, false);
      throw e;
    } finally { this.inTurn.delete(request); }
  }

  async confirmPlayback(cx) {
    const intent = this.playIntent, revision = this.revision;
    if (!intent) { await this.refresh(cx); return; }
    let matches = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      const state = await this.refresh(cx);
      if (!enabled() || this.playIntent !== intent || revision !== this.revision) return;
      if (state) matches = state.playing === intent.playing ? matches + 1 : 0;
      if (matches === 2) { this.endIntent(true); return; }
      // Spotify can report its old state just after an Apple event. If a Pause
      // actually failed to stick on the same track, send one idempotent Pause.
      if (attempt === 2 && !intent.retried && !intent.playing && state?.playing && state.track?.id === intent.track) {
        intent.retried = true;
        this.requests.push({ app: this.app, command: "pause", button: "toggle", args: [], intent, ask: intent.ask, current: sinceNow() });
        this.drain(cx);
        return;
      }
      await cx.sleep(150);
      this.syncTransport();
      if (!enabled() || this.playIntent !== intent || revision !== this.revision) return;
    }
    this.endIntent(false);
    const state = await this.refresh(cx);
    if (asks.playing?.press === intent.ask.press && revision === this.revision && state?.running && state.playing !== intent.playing)
      notify({ title: this.app.name, body: this.app.name + (intent.playing ? " did not start playing." : " did not stay paused."), level: "warning" });
  }

  openUri(uri, cx) {
    if (!enabled() || !this.mac || chosen().id !== "spotify") return;
    const current = sinceNow();
    cx.spawn(async () => {
      try {
        const result = await exec("open", ["-b", "com.spotify.client", uri]);
        if (result.code !== 0) throw new Error("Couldn't open the Spotify desktop app.");
      } catch (e) { if (current()) notify({ title: "Spotify", body: message(e), level: "warning" }); }
      finally { if (this.likeMenu) this.closePanel(); }
    });
  }

  // `render()` goes by `level`, so whatever moves the slider keeps it too.
  setSlider(level) {
    this.level = level;
    this.volume?.set_value(level);
  }

  // The player shows the volume in the place of the elapsed time, for as long as it is used.
  showVolume(cx) {
    this.volumeUntil = Date.now() + 3000;
    cx.notify();
    if (this.volumeShown) return;
    this.volumeShown = true;
    cx.spawn(async cx => {
      while (this.volumeShown && (this.dragVolume != null || Date.now() < this.volumeUntil))
        await cx.sleep(Math.max(200, this.volumeUntil - Date.now()));
      this.volumeShown = false;
      cx.notify();
    });
  }

  toggleVolume(cx) {
    if (!this.volumeShown) { this.showVolume(cx); return; }
    this.volumeUntil = 0;
    this.volumeShown = false;
    cx.notify();
  }

  openApp() {
    if (!enabled() || !this.mac) return;
    const app = this.app, current = sinceNow();
    exec("open", ["-b", app.bundle]).then(result => { if (result.code !== 0) throw new Error("Couldn't open " + app.name + "."); })
      .catch(e => { if (current()) notify({ title: app.name, body: message(e), level: "warning" }); });
  }

  editPin(cx) {
    this.pinError = "";
    this.pinWrong = null;
    this.nameField = InputState.new({ placeholder: "Playlist name" });
    this.linkField = InputState.new({ placeholder: "Paste Spotify playlist link" });
    this.nameField.on("submit", () => this.linkField.focus());
    this.linkField.on("submit", (_e, cx) => this.savePin(cx));
    this.editing = true;
    cx.notify();
    this.nameField.focus();
  }

  endEdit(cx) {
    this.editing = false;
    this.pinError = "";
    this.focus.focus();
    cx.notify();
  }

  savePin(cx) {
    const name = this.nameField.value(), link = this.linkField.value();
    this.updatePins(cx, pins => pinPlaylist(pins, name, link));
  }

  updatePins(cx, change) {
    if (!enabled() || this.saving) return;
    this.saving = true;
    cx.spawn(async cx => {
      try {
        await fs.mkdir(directory(), { recursive: true });
        if (!enabled()) return;
        const text = await readTextFile(pinFile());
        if (!enabled()) return;
        const pins = change(readPins(text));
        await writeTextFile(pinFile(), JSON.stringify(pins, null, 2) + "\n", text);
        if (!enabled()) return;
        this.pins = pins;
        this.endEdit(cx);
      } catch (e) { this.pinError = message(e); this.pinWrong = e?.field; }
      finally { this.saving = false; cx.notify(); }
    });
  }

  key(e, cx) {
    const key = e.keystroke;
    if (key === "escape") {
      if (this.editing) this.endEdit(cx);
      else this.closePanel();
    } else if (this.editing) return;
    else if (key === "up" || key === "down") {
      this.control(key === "up" ? "louder" : "quieter", cx);
    } else {
      const command = { space: "toggle", left: "previous", right: "next", l: "like" }[key];
      if (!command) return;
      this.control(command, cx);
    }
    cx.stop_propagation();
  }

  closeSoon(cx) {
    if (!this.overlay || this.closing || checking()) return;
    this.closing = true;
    cx.spawn(async cx => {
      await cx.sleep(0);
      this.closePanel();
      if (this.disabled) notify({ title: "Music player is off", body: "Turn it on in Power Tools Settings → Features." });
    });
  }

  render(cx) {
    if (this.handOver) return div().size_0();
    if (!enabled() || this.disabled) {
      this.closeSoon(cx);
      return div().size_0();
    }
    if (!this.likeMenu) this.syncTransport();
    if (this.mac && !checking() && (this.listening ? this.listening.app !== this.app : this.block)) cx.spawn(async cx => {
      await cx.sleep(0);
      this.start(cx);
    });
    // The slider follows a volume that another copy asked for.
    const level = this.volume && this.latest("volume");
    if (level != null && this.dragVolume == null && level !== this.level) this.setSlider(level);
    const t = theme();
    if (this.likeMenu) {
      if (chosen().like !== "menu") this.closeSoon(cx);
      return likedSongMenu(this, t);
    }
    return this.block ? statusBar(this, t, shared("names.hidden") === true, cx) : panel(this, t);
  }
}
