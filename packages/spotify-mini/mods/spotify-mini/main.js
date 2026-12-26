import { View, div } from "gpui-kit";
import { InputState, SliderState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, keys, layout, layoutOptions, nextCommand, notify, openOverlay, props, readTextFile, run, setShared, settings, shared, theme, window, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { platform } from "os";
import { pinPlaylist, readPins } from "./pins.js";
import { RIM, clearArea, coverAsset, hasStatus, statusEdge, statusWidth } from "./display.js";
import { chosenPlayer } from "./players.js";
import { likedSongMenu, panel, risingPanel, statusBar } from "./views.js";

const MOD = "spotify-mini";
const enabled = () => (shared("powertools.features") ?? layoutOptions()).spotify_mini !== false;
const chosen = () => chosenPlayer(shared("powertools.features"));
// Counts the players that rose from the status row: only the newest stays open.
const RISEN = "spotify-mini.risen";
const directory = () => appHome() + "/data/" + MOD;
const pinFile = () => directory() + "/playlists.json";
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
// What the copies of this mod last read, so that a player opens with the song in it. Memory only.
let last = {};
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
    // Apple Music's player rises from the status row. Herdr opens the dialog of mod.json for the
    // shortcut and the palette, and that copy only hands over to one that rises.
    this.risen = p.risen;
    if (this.app.library && this.overlay && !this.risen && !p.likeMenu && !checking()) {
      this.handOver = true;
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
    this.generation = shared("spotify-mini.generation") ?? 0;
    this.observed = 0;
    this.requests = [];
    this.pins = [];
    this.marquees = new Map();
    if (!this.block) {
      this.focus = cx.focus_handle();
      this.volume = SliderState.new({ min: 0, max: 100, step: 1, value: 0 });
      this.volume.on("change", (v, cx) => { this.dragVolume = Number(v); cx.notify(); });
      this.volume.on("release", (v, cx) => { this.dragVolume = null; this.control("volume", cx, Number(v)); });
    }
    if (checking() || !enabled()) return;
    if (this.risen) {
      if (last.app === this.app) Object.assign(this, { player: last.player ?? {}, library: last.library ?? null });
      this.loadCover(cx, this.player.track?.art);
      this.volume.set_value(this.player.volume ?? 0);
      this.rise(cx);
    }
    if (!this.block) {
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
        this.playIntent = null;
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
    const generation = shared("spotify-mini.generation") ?? 0;
    if (this.generation !== generation) {
      this.generation = generation;
      this.requests.length = 0;
      this.playIntent = null;
      this.revision++;
    }
    const app = chosen();
    this.app ??= app;
    if (this.app !== app) {
      this.app = app;
      this.requests.length = 0;
      this.playIntent = null;
      this.player = {};
      this.cover = this.coverRequest = null;
      this.library = null;
      this.libraryRead = false;
      this.editing = false;
      this.observed = 0;
      this.revision++;
    }
    return generation;
  }

  async refresh(cx, command = "state") {
    if (!enabled()) return;
    this.syncTransport();
    const revision = this.revision, app = this.app;
    const started = Date.now();
    let state;
    try { state = await ask(app, command); }
    catch (e) { state = { error: message(e) }; }
    const observed = state.observed ?? (state.error ? started : Date.now());
    this.syncTransport();
    if (!enabled() || this.sending || revision !== this.revision || observed < this.observed) return;
    this.observed = observed;
    if (state.paused && !state.track && this.player.track) state.track = this.player.track;
    const intent = this.playIntent;
    if (intent && (!state.running || state.error || (state.track && state.track.id !== intent.track)))
      this.playIntent = null;
    this.player = this.playIntent ? { ...state, playing: this.playIntent.playing } : state;
    last = { ...(last.app === app ? last : null), app, player: this.player };
    if (this.volume && this.dragVolume == null) this.volume.set_value(state.volume ?? 0);
    if (this.block) {
      const width = statusWidth(state);
      if (width !== this.barWidth) {
        this.barWidth = width;
        run("layout.resize", { id: this.block, px: width });
      }
    } else {
      this.loadCover(cx, state.track?.art);
      if (app.library && state.running && !this.libraryRead) this.loadLibrary(cx);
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
        if (!await fs.exists(file) && enabled()) await ask(app, "cover", url, file);
        if (!enabled()) return;
        const available = await fs.exists(file);
        if (enabled() && available && this.coverRequest === path) {
          this.cover = path;
          cx.notify();
        }
      } catch (_) { /* Keep the record sleeve while the art is unavailable. */ }
    });
  }

  loadLibrary(cx) {
    const app = this.app;
    this.libraryRead = true;
    cx.spawn(async cx => {
      let library;
      try { library = { playlists: (await ask(app, "playlists")).playlists }; }
      catch (e) { library = { playlists: [], error: message(e) }; }
      if (!enabled() || this.app !== app) return;
      this.library = library;
      if (!library.error) last.library = library;
      cx.notify();
    });
  }

  openPanel() {
    if (!enabled()) return;
    if (chosen().library) this.openRisen();
    else run("mod.open", { name: MOD });
  }

  area() { return clearArea(globalThis.window?.viewport_size?.(), settings()?.zoom); }

  // The overlay is the whole window but for its rim, and draws nothing beside the player, so that
  // the player can spring past its size and a click anywhere else lets it sink.
  openRisen() {
    const risen = (Number(shared(RISEN)) || 0) + 1;
    setShared(RISEN, risen);
    openOverlay({ mod: MOD, kind: "popup", frame: "none", at: { x: RIM, y: RIM }, ...this.area(), props: { risen } });
  }

  // A spring runs when its target changes, so the player is drawn small once first.
  rise(cx) {
    this.up = false;
    cx.spawn(async cx => {
      await cx.sleep(16);
      if (this.sinking) return;
      this.up = true;
      cx.notify();
    });
  }

  closePanel(cx) {
    if (!this.overlay) return;
    if (!this.risen || !cx) { closeOverlay(this.overlay); return; }
    if (this.sinking) return;
    this.sinking = true;
    this.up = false;
    cx.notify();
    cx.spawn(async cx => {
      await cx.sleep(260);
      closeOverlay(this.overlay);
    });
  }

  openLikeMenu(track, at, allowToggle = false) {
    if (!enabled() || !this.mac || !track?.startsWith("spotify:track:")) return;
    openOverlay({
      mod: MOD, kind: "popup", at, width: 242, height: allowToggle ? 74 : 43,
      props: { likeMenu: { track, allowToggle, inPlayer: !this.block } },
    });
  }

  toggleLikedSong(cx) {
    const menu = this.likeMenu;
    if (!enabled() || !this.mac || this.desktopAction || !menu?.allowToggle || !menu.track?.startsWith("spotify:track:")) return;
    this.desktopAction = "toggle-liked-song";
    cx.notify();
    cx.spawn(async () => {
      try {
        await ask(chosen(), "toggle-liked-song", menu.track);
        if (enabled()) notify({ title: "Spotify", body: "Sent like / unlike to Spotify.", timeout: 1800 });
      } catch (e) { if (enabled()) notify({ title: "Spotify", body: message(e), level: "warning" }); }
      finally { this.closePanel(); }
    });
  }

  control(command, cx, value) {
    if (!enabled() || !this.mac) return;
    this.syncTransport();
    const s = this.player;
    if (command === "like" && !this.app.library) {
      this.openLikeMenu(value ?? s.track?.id);
      return;
    }
    if (command === "louder" || command === "quieter") {
      value = Math.max(0, Math.min(100, (s.volume ?? 0) + (command === "louder" ? 10 : -10)));
      command = "volume";
    }
    if (["previous", "next", "volume"].includes(command) && !s.running) return;
    let args = value == null ? [] : [String(value)];
    if (command === "like") {
      const track = s.track;
      // A click belongs to the song its heart was drawn for.
      if (typeof track?.liked !== "boolean" || value && value !== track.id) return;
      args = [track.id, String(!track.liked)];
      this.player = { ...s, track: { ...track, liked: !track.liked } };
    }
    if (command === "playlists") {
      // A first-time Accessibility prompt must not hold up playback commands.
      if (this.desktopAction) {
        notify({ title: "Spotify", body: "Waiting for Spotify to finish the previous shortcut." });
        return;
      }
      this.desktopAction = command;
      cx.notify();
      cx.spawn(async cx => {
        try {
          await ask(this.app, command, ...args);
        } catch (e) { if (enabled()) notify({ title: this.app.name, body: message(e), level: "warning" }); }
        finally { this.desktopAction = null; cx.notify(); }
      });
      return;
    }
    if (command === "toggle" && s.running && s.track) {
      command = s.playing ? "pause" : "play";
    }
    const playback = command === "play" || command === "pause";
    const button = playback ? "toggle" : command;
    if (playback) {
      const playing = command === "play";
      if (this.playIntent?.playing === playing) return;
      this.playIntent = { playing, track: s.track?.id };
      this.player = { ...s, playing };
    } else if (command === "volume") {
      this.player = { ...s, volume: value };
      this.volume?.set_value(value);
      if (this.risen) this.showVolume(cx);
    } else if (command !== "like") {
      this.playIntent = null;
    }
    this.revision++;
    // Slider releases and repeated volume keys can replace an unsent level.
    // Every skip and play/pause press keeps its place in the sequence.
    if (command === "volume" && this.requests.at(-1)?.command === "volume") this.requests.pop();
    this.requests.push({ app: this.app, command, button, args, intent: playback ? this.playIntent : null });
    cx.notify();
    this.drain(cx);
  }

  drain(cx) {
    if (this.sending) return;
    this.sending = true;
    cx.spawn(async cx => {
      while (this.requests.length && enabled()) {
        const generation = this.generation;
        const request = this.requests.shift();
        this.pressed = request.button;
        cx.notify();
        try {
          await ask(request.app, request.command, ...request.args);
        } catch (e) {
          if (!enabled()) break;
          if (generation !== this.syncTransport()) continue;
          if (request.intent && this.playIntent === request.intent) this.playIntent = null;
          notify({ title: request.app.name, body: message(e), level: "warning" });
        }
        this.syncTransport();
      }
      this.pressed = null;
      this.sending = false;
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

  async confirmPlayback(cx) {
    const intent = this.playIntent, revision = this.revision;
    if (!intent) { await this.refresh(cx); return; }
    let matches = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      const state = await this.refresh(cx);
      if (!enabled() || this.playIntent !== intent || revision !== this.revision) return;
      if (state) matches = state.playing === intent.playing ? matches + 1 : 0;
      if (matches === 2) { this.playIntent = null; return; }
      // Spotify can report its old state just after an Apple event. If a Pause
      // actually failed to stick on the same track, send one idempotent Pause.
      if (attempt === 2 && !intent.retried && !intent.playing && state?.playing && state.track?.id === intent.track) {
        intent.retried = true;
        this.requests.push({ app: this.app, command: "pause", button: "toggle", args: [], intent });
        this.drain(cx);
        return;
      }
      await cx.sleep(150);
      this.syncTransport();
      if (!enabled() || this.playIntent !== intent || revision !== this.revision) return;
    }
    this.playIntent = null;
    const state = await this.refresh(cx);
    if (revision === this.revision && state?.running && state.playing !== intent.playing)
      notify({ title: this.app.name, body: this.app.name + (intent.playing ? " did not start playing." : " did not stay paused."), level: "warning" });
  }

  openUri(uri, cx) {
    if (!enabled() || !this.mac) return;
    cx.spawn(async () => {
      try {
        const result = await exec("open", ["-b", "com.spotify.client", uri]);
        if (result.code !== 0) throw new Error("Couldn't open the Spotify desktop app.");
      } catch (e) { if (enabled()) notify({ title: "Spotify", body: message(e), level: "warning" }); }
      finally { if (this.likeMenu) this.closePanel(); }
    });
  }

  // Apple Music's player shows the volume in the place of the elapsed time, for as long as it is used.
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
    const app = this.app;
    exec("open", ["-b", app.bundle]).then(result => { if (result.code !== 0) throw new Error("Couldn't open " + app.name + "."); })
      .catch(e => { if (enabled()) notify({ title: app.name, body: message(e), level: "warning" }); });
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
      else this.closePanel(cx);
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

  render(cx) {
    if (this.handOver) {
      cx.spawn(async cx => {
        await cx.sleep(0);
        if (!this.handOver) return;
        this.handOver = false;
        closeOverlay(this.overlay);
        if (enabled()) this.openRisen();
      });
      return div().size_0();
    }
    if (!enabled() || this.disabled) {
      if (this.overlay && !this.closing && !checking()) {
        this.closing = true;
        cx.spawn(async cx => {
          await cx.sleep(0);
          this.closePanel();
          if (this.disabled) notify({ title: "Music player is off", body: "Turn it on in Power Tools Settings → Features." });
        });
      }
      return div().size_0();
    }
    if (!this.likeMenu) this.syncTransport();
    if (this.mac && !checking() && (this.listening ? this.listening.app !== this.app : this.block)) cx.spawn(async cx => {
      await cx.sleep(0);
      this.start(cx);
    });
    const t = theme();
    if (this.likeMenu) return likedSongMenu(this, t);
    if (this.block) return statusBar(this, t, shared("names.hidden") === true, cx);
    if (!this.risen) return panel(this, t);
    if (!this.sinking && (shared(RISEN) !== this.risen || !this.app.library)) cx.spawn(async cx => {
      await cx.sleep(0);
      this.closePanel(cx);
    });
    return risingPanel(this, this.area(), statusEdge(layout()));
  }
}
