import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";

import { keys, settings, window } from "herdr";
import * as C from "./controls.js";
import { RIM, scrollDistance } from "./display.js";
import { formatShortcut } from "./shortcut.js";

const GREEN = "#1ed760";
// The green of the playing mark on a light status row, where GREEN has a contrast of 1.7 to 1.
const DARKER_GREEN = "#169c46";
// The player's own colors, by the names a theme gives them. The whole dialog has them, under every theme.
const PLAYER = {
  foreground: "#f5fff6", muted: "#b6c8bf", dim: "#b6c8bf", accent: GREEN, ansi1: "#ff9b9b", blocked: "#ff9b9b",
  popover: "#1b3328", background: "#101b17", hover: "#2f4237", selected: "#3b4b43", border: "#3b4b43", input: "#435b4b",
  ink: "#082412", // on the accent
};
// Apple Music's player: a dark one with Music's red.
const RED = "#ff5a73", DARKER_RED = "#d42c4b";
const MUSIC = {
  foreground: "#fbf4f6", muted: "#c3b3b9", dim: "#c3b3b9", accent: RED, ansi1: "#ffb09b", blocked: "#ffb09b",
  popover: "#241c21", background: "#241c21", hover: "#3a2d34", selected: "#47373f", border: "#47373f", input: "#594650",
  ink: "#2a0a12",
};
// Whether a color of the theme is a dark one. settings().dark says what the system or the person asks for,
// and one theme can be set for light and dark alike.
const isDark = color => [299, 587, 114].reduce((sum, weight, i) => sum + weight * parseInt(color?.slice(1 + 2 * i, 3 + 2 * i), 16), 0) < 128000;
// A text field keeps the theme's colors for its cursor, its placeholder and what is selected in it, and a
// mod can't change them. Under a light theme they need a light field with dark text.
const fieldColors = t => isDark(t.foreground) ? { ...PLAYER, foreground: PLAYER.background, background: PLAYER.foreground } : PLAYER;
const STATUS_SCROLL_PAUSE_MS = 2000;
const file = name => "mods/spotify-mini/" + name + ".svg";
const icon = (name, size) => svg(file(name)).size(size).flex_none();
const label = (text, size, color) => div().min_w(0).truncate().text_size(size).text_color(color).child(text);
const canLike = (v, s) => v.app?.library ? typeof s.track?.liked === "boolean" : Boolean(s.track?.id?.startsWith("spotify:track:"));
const likeTip = "Save song in Spotify · Right-click for like / unlike";
// A key as Herdr's own labels write it ("ctrl-cmd-p": "⌃⌘P"). `mac` is the view's: the local OS.
function globalChord(command, bindings, mac) {
  const key = bindings.find(binding => binding.section === "global" && binding.action === "spotify-mini." + command);
  return key ? formatShortcut(key.keys, mac) : undefined;
}

function scrollStatus(line, m, distance, cx) {
  if (distance <= 1 || window()?.visible === false) {
    m.motion = null;
    return;
  }
  if (m.motion?.distance !== distance) m.motion = { distance, offset: 0 };
  const motion = m.motion;
  const duration = Math.max(2000, Math.ceil(distance * 90));
  line.left(motion.offset).transition("left", { duration, easing: "ease-in-out" });
  if (motion.pending) return;
  motion.pending = true;

  // GPUI moves the label. Wake the view only to send the next destination.
  cx.spawn(async cx => {
    await cx.sleep(STATUS_SCROLL_PAUSE_MS + (motion.started ? duration : 0));
    if (m.motion !== motion) return;
    if (window()?.visible === false) {
      m.motion = null;
      return;
    }
    motion.offset = motion.offset === 0 ? -distance : 0;
    motion.started = true;
    motion.pending = false;
    cx.notify();
  });
}

// Measure the natural unwrapped label and the actual space left by its siblings.
function marquee(v, id, text, size, color, { bold = false, statusContext } = {}) {
  let m = v.marquees.get(id);
  if (!m || m.text !== text) {
    if (m) m.motion = null;
    m = { text, generation: (m?.generation ?? 0) + 1 };
    v.marquees.set(id, m);
  }
  const key = id + "-" + m.generation;
  const measure = part => (bounds, cx) => {
    if (v.marquees.get(id) !== m || bounds.width === m[part]) return;
    m[part] = bounds.width;
    cx.notify();
  };
  const distance = scrollDistance(m.natural, m.clip, settings()?.zoom);
  const line = div().id(key + "-text").flex_none().relative().whitespace_nowrap()
    .text_size(size).text_color(color).when(bold, el => el.font_semibold())
    .on_size_change(measure("natural")).child(text);
  if (statusContext) scrollStatus(line, m, distance, statusContext);
  else if (distance > 1) line.loop("left", { from: 0, to: -distance, period: Math.max(2600, distance * 75), easing: "linear" });
  return h_flex().id(key + "-clip").w_full().min_w(0).overflow_hidden()
    .on_size_change(measure("clip")).child(line);
}

// A press on a control stops there. In the player it gives the player the keyboard, for its keys.
// In the pin form a field that has it keeps it.
const toPlayer = v => () => { if (!v.editing || ![v.nameField, v.linkField].some(state => C.hasKeyboard(state))) v.focus.focus(); };

// `status`: one of the status row's icon buttons. The player's have a look of their own.
function button(t, id, title, action, { glyph, size = 24, primary = false, disabled = false, pressed = false, status = false, name, text, press, onRightClick } = {}) {
  let el;
  if (status) {
    el = C.icon(t, id, file(glyph), title, action, { place: "status", name, off: disabled });
    if (pressed) el.bg(t.hover).text_color(t.foreground);
  } else {
    // The border of the keyboard is green, and the green button needs another one.
    el = C.control(primary ? { ...t, accent: t.foreground } : t, id, action, { name, tip: title, off: disabled, press, hover: s => primary ? s.opacity(0.85) : s.bg(t.hover) })
      .h(size).rounded(primary ? size / 2 : 5).text_size(12).gap(6).text_color(primary ? t.ink : t.foreground);
    if (text) el.px(7); else el.w(size);
    if (primary) el.bg(t.accent);
    else if (pressed) el.bg(t.hover);
    if (glyph) el.child(icon(glyph, size >= 36 ? 19 : 14));
    if (text) el.child(text);
  }
  if (onRightClick && !disabled) el.on_mouse_down("right", (e, cx) => {
    cx.stop_propagation();
    onRightClick(e.position);
  });
  return el;
}

function controls(v, t, small) {
  const s = v.player;
  const library = v.app?.library, liked = Boolean(library && s.track?.liked);
  const group = h_flex().items_center().gap(small ? 1 : 6).flex_none();
  const items = [
    ["previous", "previous", "Previous track", "left", !s.running],
    ["toggle", s.playing ? "pause" : "play", s.playing ? "Pause" : "Play", "space", false],
    ["next", "next", "Next track", "right", !s.running],
    ["like", liked ? "like-filled" : "like", !library ? likeTip : liked ? "Remove from favorites" : "Add to favorites", "l", !canLike(v, s)],
  ];
  // It evens the heart out on the other side, so Play is in the middle.
  if (library && !small) group.child(button(t, "volume", v.volumeShown ? "Hide volume" : "Volume (" + ["up", "down"].map(k => formatShortcut(k, v.mac)).join(" / ") + ")", cx => v.toggleVolume(cx),
    { glyph: "volume", size: 36, pressed: v.volumeShown, press: toPlayer(v), name: "Volume", disabled: !v.mac || !s.running }));
  const bindings = keys();
  for (const [cmd, glyph, tip, localKey, disabled] of items) {
    const global = globalChord(cmd, bindings, v.mac);
    const key = small ? global : [formatShortcut(localKey, v.mac) + " in player", global && (global + " in Herdr")].filter(Boolean).join(" · ");
    // A click belongs to the glyph that was drawn. A delayed/duplicate Pause
    // callback must still send Pause even if the underlying model now says paused.
    const action = cmd === "toggle" && s.running && s.track ? (s.playing ? "pause" : "play") : cmd;
    const el = button(t, cmd, key ? tip + " (" + key + ")" : tip,
      cx => v.control(action, cx, cmd === "like" ? s.track.id : undefined), {
      glyph, disabled: !v.mac || disabled, pressed: v.pressed === cmd || v.desktopAction === cmd,
      status: small, press: toPlayer(v), name: tip, size: cmd === "toggle" ? 46 : 36, primary: !small && cmd === "toggle",
      onRightClick: cmd === "like" && !library ? at => v.openLikeMenu(s.track.id, at, true) : undefined,
    });
    if (cmd === "like" && liked) el.text_color(small && !isDark(t.chrome) ? DARKER_RED : RED);
    group.child(el);
  }
  return group;
}

export function likedSongMenu(v, theme) {
  const t = v.likeMenu.inPlayer ? PLAYER : theme;
  const rows = [["open-track", "Open song in Spotify to save", cx => v.openUri(v.likeMenu.track, cx)]];
  if (v.likeMenu.allowToggle)
    rows.push(["toggle-liked-song", v.desktopAction ? "Sending shortcut…" : "Toggle like / unlike", cx => v.toggleLikedSong(cx)]);
  // No key goes on from here. Enter acts when it is let go, and only when it was pressed here: a held one
  // would go on in the terminal or the player once the menu is gone.
  return v_flex().id("like-menu").track_focus(v.focus).key_context("SpotifyHeartMenu").on_action("spotify-mini.stay", () => {}).size_full().p(5).bg(t.popover)
    .on_key_down((e, cx) => {
      cx.stop_propagation();
      if (e.keystroke === "escape") v.closePanel();
      else if (v.desktopAction) return;
      else if (e.keystroke === "up" || e.keystroke === "down") {
        v.at = (v.at + (e.keystroke === "down" ? 1 : rows.length - 1)) % rows.length;
        cx.notify();
      } else if (e.keystroke === "enter" && !e.is_held) v.enter = true;
    })
    .on_key_up((e, cx) => {
      cx.stop_propagation();
      if (e.key !== "enter" || !v.enter) return;
      v.enter = false;
      if (!v.desktopAction) rows[v.at][2](cx);
    })
    .children(rows.map(([id, title, action], i) => h_flex().id(id).h(31).px(8).gap(9).items_center().rounded(7)
      .text_size(12.8).text_color(t.foreground).role("button").accessibility_label(title)
      .when(i === v.at, row => row.bg(t.selected))
      .when(!v.desktopAction, row => row.cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => action(cx)))
      .child(icon("like", 14).text_color(t.muted)).child(title)));
}

export function statusBar(v, t, hidden, cx) {
  const s = v.player;
  const { name, title, library } = v.app ?? { name: "Spotify", title: "Spotify Mini" };
  const [bright, darker] = library ? [RED, DARKER_RED] : [GREEN, DARKER_GREEN];
  const bar = h_flex().size_full().min_w(0).px(3).items_center().bg(t.chrome);
  if (!v.mac) return bar;
  const open = h_flex().id("open-spotify-mini").h_full().min_w(0).flex_1().items_center().gap(6).px(3).rounded(4)
    .cursor_pointer().role("button").accessibility_label("Open " + title + "…")
    .hover(h => h.bg(t.hover)).on_click(() => v.openPanel()).child(playingMark(s.playing, t.muted, isDark(t.chrome) ? bright : darker));
  if (s.running && s.track) {
    const song = hidden ? name : [s.track.title, s.track.artist].filter(Boolean).join(" · ") || name;
    open.tooltip(song + " — Open player…").child(div().flex_1().min_w(0)
      .child(marquee(v, "status-title", song, 11.5, t.foreground, { statusContext: cx })));
  } else {
    const marquee = v.marquees.get("status-title");
    if (marquee) marquee.motion = null;
    open.tooltip("Open " + title + "…");
  }
  bar.child(open);
  if (s.running && s.track) bar.child(controls(v, t, true));
  return bar;
}

function volume(v, t) {
  const level = v.dragVolume ?? v.player.volume ?? 0;
  return h_flex().gap(12).items_center().h(24)
    .child(label("Volume", 12, t.muted))
    .child(div().flex_1().min_w(0).child(Slider.new(v.volume).w_full().child(
      SliderTrack.new(v.volume).h(20).w_full().flex().items_center().cursor_pointer().child(
        SliderIndicator.new(v.volume).relative().w_full().h(4).rounded(2).bg(t.border)
          .range_style(fill => fill.bg(t.accent).rounded(2))
          .child(SliderThumb.new(v.volume).id("volume-thumb").size(12).rounded(6).bg(t.foreground).ml(-6).mt(-4))))))
    .child(div().w(36).text_right().text_size(11).text_color(t.muted).child(level + "%"));
}

function pinList(v, t, field) {
  const area = v_flex().flex_1().min_h(0).gap(6);
  if (v.editing) {
    area.child(C.field(field, v.nameField, { error: v.pinWrong === "name" })).child(C.field(field, v.linkField, { error: v.pinWrong === "link" }))
      .child(h_flex().gap(4).justify_end()
        .child(button(t, "cancel", "Cancel", cx => v.endEdit(cx), { text: "Cancel", disabled: v.saving }))
        .child(button(t, "save", "Save pinned playlist", cx => v.savePin(cx), { text: "Save pin", primary: true, press: toPlayer(v), disabled: v.saving })));
  } else {
    const list = v_flex().id("pins").w_full().flex_1().min_h(0).overflow_y_scrollbar();
    const hues = ["#2b594b", "#61455b", "#635035", "#355269", "#564a70"];
    for (const pin of v.pins) {
      const color = hues[parseInt(pin.id.slice(-4), 36) % hues.length];
      list.child(h_flex().items_center().h(39).flex_none().gap(6)
        .child(h_flex().id("pin-" + pin.id).h_full().flex_1().min_w(0).gap(10).px(3).items_center()
          .rounded(5).cursor_pointer().hover(h => h.bg(t.hover)).tooltip("Open " + pin.name + " in Spotify")
          .on_click((_e, cx) => v.openUri("spotify:playlist:" + pin.id, cx))
          .child(h_flex().size(29).flex_none().rounded(4).bg(color).text_color("#ffffff").items_center().justify_center().child(icon("playlist", 16)))
          .child(label(pin.name, 13, t.foreground).font_medium()))
        .child(button(t, "remove-" + pin.id, "Unpin " + pin.name, cx => v.updatePins(cx, pins => pins.filter(p => p.id !== pin.id)),
          { text: "−", name: "Unpin " + pin.name, press: toPlayer(v), disabled: v.saving })));
    }
    if (!v.pins.length) list.child(C.message(t, "Pin a playlist with its Spotify share link"));
    area.child(list);
  }
  if (v.pinError) area.child(div().text_size(12).text_color(t.ansi1).child(v.pinError));
  return area;
}

function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

function playingMark(playing, restingColor = PLAYER.muted, green = GREEN) {
  const bars = h_flex().flex_none().gap(2).h(13).items_end();
  for (const [i, height] of [7, 12, 9].entries()) {
    bars.child(div().id("beat-" + i).w(2).h(height).rounded(1).bg(playing ? green : restingColor)
      .when(playing, el => el.loop("height", { from: 3, to: height, period: 700 + i * 190 })));
  }
  return bars;
}

export function panel(v, t) {
  const s = v.player, track = s.track;
  const status = !v.mac ? "Requires macOS" : s.error ? "Unavailable" : s.playing ? "Now playing" :
    track ? "Paused" : s.running ? "Idle" : s.running === false ? "Spotify closed" : "Connecting";
  const title = track?.title || "Spotify Mini";
  const subtitle = track?.artist || s.error || (s.running === false ? "Press Play to resume in Spotify" : "");
  const root = v_flex().id("spotify-panel").size_full().min_h(0).bg(PLAYER.popover).text_color(PLAYER.foreground)
    .track_focus(v.focus).on_key_down((e, cx) => v.key(e, cx))
    // Herdr binds Escape to overlay.close in every dialog, and a binding runs before
    // on_key_down: taking that command is what ends the edit and keeps the player open.
    .when(Boolean(v.editing), el => el.on_action("overlay.close", (_e, cx) => {
      cx.stop_propagation();
      v.endEdit(cx);
    }));
  const head = h_flex().h(46).flex_none().px(17).gap(10).items_center().bg("#101512")
    .child(image("mods/spotify-mini/spotify-logo.svg").w(84).h(23).flex_none())
    .child(div().flex_1()).child(playingMark(s.playing)).child(label(status, 11, s.error ? PLAYER.ansi1 : PLAYER.muted))
    .child(C.esc(PLAYER, cx => v.editing ? v.endEdit(cx) : v.closePanel()));
  const info = v_flex().flex_1().min_w(0).gap(5)
    .child(marquee(v, "player-title", title, 22, PLAYER.foreground, { bold: true }));
  if (subtitle) info.child(track ? marquee(v, "player-artist", subtitle, 14, "#cee6d6") :
    div().text_size(12).text_color(s.error ? PLAYER.ansi1 : PLAYER.muted).child(subtitle));
  if (track?.album && track.album !== title) info.child(label(track.album, 11, "#a8c0af").tooltip(track.album));
  const sleeve = v.cover ? image(v.cover) : image("mods/spotify-mini/record.svg");
  const hero = v_flex().flex_none().px(18).py(12).gap(10).bg(PLAYER.popover)
    .child(h_flex().gap(17).items_center().child(sleeve.size(88).flex_none().rounded(4)).child(info));
  if (track?.duration > 0) {
    const fraction = Math.min(1, Math.max(0, (track.position || 0) / track.duration));
    hero.child(h_flex().gap(8).items_center().h(13)
      .child(label(clock(track.position), 10, "#cee6d6"))
      .child(div().flex_1().min_w(0).h(3).rounded(2).bg("#435b4b")
        .child(div().w((fraction * 100) + "%").h_full().rounded(2).bg("#b8e7c6")))
      .child(label(clock(track.duration), 10, "#cee6d6")));
  }
  const deck = h_flex().h(62).flex_none().px(18).gap(16).items_center().bg(PLAYER.background)
    .child(controls(v, PLAYER, false));
  if (s.running) deck.child(div().flex_1().min_w(0).child(volume(v, PLAYER)));
  return root.child(head).child(hero).child(deck)
    .child(v_flex().flex_1().min_h(0).px(18).pt(10).pb(5).gap(6)
      .child(h_flex().h(28).items_center().justify_between().child(label("Pinned playlists", 14, PLAYER.foreground).font_semibold())
        .when(!v.editing, el => el.child(button(PLAYER, "new-pin", "Pin a playlist", cx => v.editPin(cx), { text: "+ Pin", press: toPlayer(v) }))))
      .child(pinList(v, PLAYER, fieldColors(t))))
    .child(h_flex().h(38).px(10).items_center().justify_between().border_t(1).border_color(PLAYER.border)
      .child(button(PLAYER, "search", "Open search in Spotify", cx => v.openUri("spotify:search", cx), { glyph: "open", text: "Spotify search", press: toPlayer(v), disabled: !v.mac }))
      .child(button(PLAYER, "playlists", "Open playlists in Spotify", cx => v.control("playlists", cx), { glyph: "open", text: "My playlists", press: toPlayer(v), disabled: !v.mac })));
}

// ---- Apple Music's player, which rises from the status row

const WIDE = 340, START = 150;
// The list is three playlists tall and scrolls. The rest of the player is 244 px.
const PLAYLIST = 32, TALL = 244 + 3 * PLAYLIST;
// The springs of a drop let go: it goes a little past its size and comes back. On the way down it hardly does.
const RISE = { response: 360, damping: 0.65 }, SINK = { response: 320, damping: 0.82 };
const DROPS = [[14, 8], [34, 14], [58, 18]];

function playlistRows(v, t) {
  const list = v_flex().id("playlists").w_full().flex_1().min_h(0).overflow_y_scrollbar();
  const { playlists = [], error } = v.library ?? {};
  for (const p of playlists) {
    list.child(h_flex().id("playlist-" + p.id).h(PLAYLIST).flex_none().gap(9).px(6).items_center().rounded(8).cursor_pointer()
      .role("button").accessibility_label("Play " + p.name).hover(h => h.bg(t.hover))
      .on_click((_e, cx) => v.control("play-playlist", cx, p.id))
      .child(icon("playlist", 14).text_color(t.accent)).child(label(p.name, 12.5, t.foreground)));
  }
  if (error) list.child(C.message(t, error, true));
  else if (!playlists.length) list.child(C.message(t, v.player.running === false ? "Open Music to see your playlists" : v.library ? "No playlists" : ""));
  return list;
}

function musicPlayer(v) {
  const t = MUSIC, s = v.player, track = s.track;
  const title = track?.title || "Apple Music";
  const subtitle = !v.mac ? "Requires macOS" : track?.artist || s.error || (s.running === false ? "Press Play to open Music" : s.running ? "Nothing playing" : "Connecting…");
  const info = v_flex().flex_1().min_w(0).gap(4).child(marquee(v, "player-title", title, 16, t.foreground, { bold: true }))
    .child(track ? marquee(v, "player-artist", subtitle, 12.5, t.muted) : div().text_size(12).text_color(s.error ? t.ansi1 : t.muted).child(subtitle));
  if (track?.album && track.album !== title) info.child(label(track.album, 11, t.dim).tooltip(track.album));
  const sleeve = v.cover ? image(v.cover) : image("mods/spotify-mini/record.svg");
  const body = v_flex().w(WIDE).h(TALL).flex_none().px(18).pt(18).pb(14).gap(12)
    .child(h_flex().flex_none().gap(14).items_center().child(sleeve.size(76).flex_none().rounded(10)).child(info)
      .child(playingMark(s.playing, t.muted, RED)));
  // The row keeps its place without a length, which a radio station doesn't have.
  const timed = track?.duration > 0, fraction = timed ? Math.min(1, Math.max(0, (track.position || 0) / track.duration)) : 0;
  body.child(v.volumeShown && s.running ? volume(v, t).flex_none() : h_flex().flex_none().gap(8).items_center().h(24)
    .child(label(timed ? clock(track.position) : "–:––", 10, t.muted))
    .child(div().flex_1().min_w(0).h(3).rounded(2).bg(t.input).child(div().w((fraction * 100) + "%").h_full().rounded(2).bg(t.accent)))
    .child(label(timed ? clock(track.duration) : "–:––", 10, t.muted)));
  body.child(h_flex().flex_none().justify_center().child(controls(v, t, false)));
  return body.child(v_flex().flex_1().min_h(0).gap(4)
    .child(h_flex().h(26).flex_none().items_center().justify_between().child(label("Playlists", 12.5, t.muted).font_semibold())
      .child(button(t, "open-music", "Open Music", () => v.openApp(), { glyph: "open", text: "Open Music", press: toPlayer(v), disabled: !v.mac })))
    .child(playlistRows(v, t)));
}

export function risingPanel(v, area, edge) {
  const up = v.up === true, motion = v.sinking ? SINK : RISE;
  const player = div().id("music-shell").flex_none().overflow_hidden().rounded(22).bg(MUSIC.popover).shadow_xl()
    .w(up ? WIDE : START).spring("width", motion).h(up ? TALL : 0).spring("height", motion)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(h_flex().w_full().justify_center().child(div().id("music-body").flex_none()
      .opacity(up ? 1 : 0).transition("opacity", { duration: up ? 180 : 110, delay: up ? 70 : 0, easing: "ease-out" }).child(musicPlayer(v))));
  // The middle of the upper edge leads the corners by a few px on the way, as a drop does, and is
  // level with them at rest: narrower drops behind the player, as tall, each a little faster.
  const drops = DROPS.map(([inset, faster]) => div().id("music-drop-" + inset).flex_none().rounded(40).bg(MUSIC.popover)
    .w((up ? WIDE : START) - 2 * inset).spring("width", motion).h(up ? TALL : 0)
    .spring("height", { ...motion, response: motion.response - faster }));
  const place = el => div().absolute().bottom(34 - RIM).right((edge ?? 12) - RIM).w(WIDE).h(TALL + 60)
    .child(h_flex().size_full().items_end().justify_center().child(el));
  return div().id("music-window").w(area.width).h(area.height).relative().text_color(MUSIC.foreground).track_focus(v.focus)
    .on_key_down((e, cx) => v.key(e, cx))
    // Herdr's Escape would take the player away at once.
    .on_action("overlay.close", (_e, cx) => { cx.stop_propagation(); v.closePanel(cx); })
    .on_mouse_down("left", (_e, cx) => v.closePanel(cx))
    .children([...drops, player].map(place));
}
