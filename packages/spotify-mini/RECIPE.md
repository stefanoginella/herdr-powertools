# Spotify Mini

Control Spotify Free on the Mac running Herdr. Open the current song to save it and open the playlists you use most.

![Spotify Mini](preview.png)

## What you see

Place a 32 px resting equalizer before the space navigation arrows in the 28 px status row. With a loaded track, expand it to 320 px for the track and artist, previous, play/pause, next and an outline heart. Animate the equalizer only during playback, in `#1ed760`, or in `#169c46` when the status row is light. The 460 × 468 px player has the Spotify wordmark, playing indicator, album cover, title, artist, album, elapsed time and duration. Put playback and volume on one row, with pinned playlists, **Spotify search** and **My playlists** underneath. The whole player has dark greens and light text under every theme: `#101512` for the header, `#101b17` behind the playback controls, `#1b3328` for the rest, `#f5fff6` for the text and `#1ed760` for Play and the volume. Every error in it is `#ff9b9b`. Herdr draws the cursor of a text field in the theme’s color, so under a light theme give the two pin fields a light background and dark text.

## How it behaves

When `shared("powertools.features")?.spotify_mini` is false, stop the listener after its pending call, discard its result and queued commands, close the player and block shortcuts. Leave Spotify and saved pins alone. Resume once when enabled. The neighboring status block increments shared `spotify-mini.generation` on switch-off. Check it before queuing or resuming commands so a quick off/on also discards pending skips.

Ctrl+Cmd+M or the status title opens the player. Space toggles playback, Left and Right change tracks and Up and Down change the app volume. The heart and L open a popup with a link to the current song in Spotify so the user can save it. Right-click the heart to also get **Toggle like / unlike**. The popup takes Up, Down, Enter and Escape, and lets no key go on to the player. Long labels scroll only when clipped. The status title moves slowly with ease-in-out and holds for two seconds at each end. Pausing preserves every item and its position. Bind Ctrl+Cmd+P to play/pause, Ctrl+Cmd+Left/Right to previous/next, Ctrl+Cmd+Up/Down to volume and Ctrl+Cmd+L to the song's Save menu throughout Herdr. A pin has a name and a Spotify playlist link. Save it, open it in Spotify or remove it. Saving the same playlist again updates its name.

When `shared("powertools.features")?.music_player` is `"apple_music"`, control Apple's Music app in the same place with the same keys. Its player is 340 × 340 px and rises from the status row, above the song, with a spring (360 ms, damping 0.65), and sinks on Escape or a click beside it. The speaker shows the volume in the place of the elapsed time for three seconds. The heart shows and changes the song’s favorite, and a scrolling list, three rows tall, of the person's playlists replaces the pins.

## Built from

Mount `spotify-mini` with props `{"statusBlock":"spotify-status"}` in a layout block with that ID. Register the player shortcut and the six transport actions from the package keymap. One status copy receives them through `nextCommand()`. The dialog also works on its own, and takes them where no status block shows: in a layout without one, or with the block hidden by a click or by a layout option. `layout()` doesn't apply options, so read the selected values from `layoutOptions()` and apply their `hidden` patches to the tree before looking for the block. The macOS helper runs through `osascript` and listens for Spotify's playback notifications. Only the open player downloads cover artwork from Spotify’s image CDN. Use a record sleeve if the cover is unavailable. **Toggle like / unlike** sends Option–Shift–B to Spotify's process through Core Graphics. **My playlists** foregrounds Spotify and sends its shortcut through System Events. The main heart, search and pinned links open through Launch Services. Pins use expected-text writes under the app home's private data directory.

## Watch out

The Power Tools layout starts the block hidden so the package is optional. Its status row shows it on macOS when installed and enabled. Keep status reads passive when Spotify is closed. Check the displayed track again before sending the right-click like / unlike toggle. Spotify may need macOS Automation permission, and simulated shortcuts need Accessibility. Preserve the user's focus when sending the toggle and show permission failures. Keep pin entry separate from player shortcuts. Escape ends the pin entry first, then closes the player: take Herdr’s `overlay.close` with `on_action` during the entry, since its binding of Escape runs before any `on_key_down`.

## Done when

Play a track, pause it and resume from Play in the status bar. Open the dialog with the keyboard, change volume, add a playlist by link and reopen the panel. The pin opens in Spotify, and unpinning it leaves the Spotify library intact.
