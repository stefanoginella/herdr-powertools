import { View, div } from "gpui-kit";
import { InputState, SliderState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, keys, layout, layoutOptions, nextCommand, notify, openOverlay, props, readTextFile, run, shared, theme, window, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { platform } from "os";
import { pinPlaylist, readPins } from "./pins.js";
import { coverAsset, hasStatus, statusWidth } from "./display.js";
import { likedSongMenu, panel, statusBar } from "./views.js";

const MOD = "spotify-mini";
const enabled = () => (shared("powertools.features") ?? layoutOptions()).spotify_mini !== false;
const directory = () => appHome() + "/data/" + MOD;
const pinFile = () => directory() + "/playlists.json";
const message = e => String(e?.message ?? e);
const transportKeys = ["toggle", "play", "pause", "previous", "next", "louder", "quieter", "like"];

async function spotify(command, ...args) {
  // Leave time for macOS's first Automation / Accessibility prompts on a deliberate press.
  const timeout = command === "wait" ? 30000 : command === "state" ? 15000 : 90000;
  const r = await exec("osascript", ["-l", "JavaScript", appHome() + "/mods/" + MOD + "/macos.jxa", command, ...args],
    { timeout });
  if (r.code !== 0) throw new Error(r.stderr?.trim() || "The Spotify helper did not answer.");
  const result = JSON.parse(r.stdout.trim());
  if (!result.ok) throw new Error(result.error || "Spotify did not answer.");
  return result;
}

// Tab does nothing in the heart's menu. Herdr's own Tab goes through the stops of the whole window, so the
// keyboard would go to the player's buttons under the menu, and a binding runs before on_key_down.
let boundKeys = null;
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
    if (this.listening || !enabled()) return;
    this.listening = true;
    cx.spawn(async cx => {
      try {
        await this.refresh(cx);
        while (enabled()) {
          if (this.block && !this.player.error) {
            await this.refresh(cx, "wait");
          } else {
            await cx.sleep(this.player.error ? 10000 : 3500);
            if (window()?.active !== false) await this.refresh(cx);
          }
        }
      } finally {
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
    return generation;
  }

  async refresh(cx, command = "state") {
    if (!enabled()) return;
    const revision = this.revision;
    const started = Date.now();
    let state;
    try { state = await spotify(command); }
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
    if (this.volume && this.dragVolume == null) this.volume.set_value(state.volume ?? 0);
    if (this.block) {
      const width = statusWidth(state);
      if (width !== this.barWidth) {
        this.barWidth = width;
        run("layout.resize", { id: this.block, px: width });
      }
    } else {
      this.loadCover(cx, state.track?.art);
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
    this.coverRetry = Date.now() + 60000;
    cx.spawn(async cx => {
      const file = appHome() + "/" + path;
      try {
        if (!await fs.exists(file) && enabled()) await spotify("cover", url, file);
        if (!enabled()) return;
        const available = await fs.exists(file);
        if (enabled() && available && this.coverRequest === path) {
          this.cover = path;
          cx.notify();
        }
      } catch (_) { /* Keep the record sleeve while the art is unavailable. */ }
    });
  }

  openPanel() { if (enabled()) run("mod.open", { name: MOD }); }
  closePanel() { if (this.overlay) closeOverlay(this.overlay); }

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
        await spotify("toggle-liked-song", menu.track);
        if (enabled()) notify({ title: "Spotify", body: "Sent like / unlike to Spotify.", timeout: 1800 });
      } catch (e) { if (enabled()) notify({ title: "Spotify", body: message(e), level: "warning" }); }
      finally { this.closePanel(); }
    });
  }

  control(command, cx, value) {
    if (!enabled() || !this.mac) return;
    this.syncTransport();
    const s = this.player;
    if (command === "like") {
      this.openLikeMenu(value ?? s.track?.id);
      return;
    }
    if (command === "louder" || command === "quieter") {
      value = Math.max(0, Math.min(100, (s.volume ?? 0) + (command === "louder" ? 10 : -10)));
      command = "volume";
    }
    if (["previous", "next", "volume"].includes(command) && !s.running) return;
    const args = value == null ? [] : [String(value)];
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
          await spotify(command, ...args);
        } catch (e) { if (enabled()) notify({ title: "Spotify", body: message(e), level: "warning" }); }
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
    } else {
      this.playIntent = null;
    }
    this.revision++;
    // Slider releases and repeated volume keys can replace an unsent level.
    // Every skip and play/pause press keeps its place in the sequence.
    if (command === "volume" && this.requests.at(-1)?.command === "volume") this.requests.pop();
    this.requests.push({ command, button, args, intent: playback ? this.playIntent : null });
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
          await spotify(request.command, ...request.args);
        } catch (e) {
          if (!enabled()) break;
          if (generation !== this.syncTransport()) continue;
          if (request.intent && this.playIntent === request.intent) this.playIntent = null;
          notify({ title: "Spotify", body: message(e), level: "warning" });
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
        this.requests.push({ command: "pause", button: "toggle", args: [], intent });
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
      notify({ title: "Spotify", body: intent.playing ? "Spotify did not start playing." : "Spotify did not stay paused.", level: "warning" });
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

  render(cx) {
    if (!enabled() || this.disabled) {
      if (this.overlay && !this.closing && !checking()) {
        this.closing = true;
        cx.spawn(async cx => {
          await cx.sleep(0);
          this.closePanel();
          if (this.disabled) notify({ title: "Spotify Mini is off", body: "Turn it on in Power Tools Settings → Features." });
        });
      }
      return div().size_0();
    }
    if (!this.likeMenu) this.syncTransport();
    if (this.block && this.mac && !this.listening && !checking()) cx.spawn(async cx => {
      await cx.sleep(0);
      this.start(cx);
    });
    const t = theme();
    if (this.likeMenu) return likedSongMenu(this, t);
    return this.block ? statusBar(this, t, shared("names.hidden") === true, cx) : panel(this, t);
  }
}
