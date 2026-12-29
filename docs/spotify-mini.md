# Spotify Mini

Control the Spotify desktop app, or Apple's Music app, on the Mac running Herdr, including from a space on another machine. Spotify Free works. Your sign-in stays in Spotify.

![Stargazer by Bird of Prey in Spotify Mini, with its controls in the status row paused and playing](images/spotify-mini.webp)

The preview shows the 5:34 version from *Stray Feathers*. [Listen to Stargazer on Spotify](https://open.spotify.com/track/1gWKIOySPIvxvV3GwGA5Rf)

## Playback and Like

The status bar keeps the track, artist, Previous, Play/Pause, Next and Like visible while playing **and while paused**. The equalizer at the left animates during playback and stays still on pause. Long text scrolls slowly beside the controls. It eases into motion, slows to a stop and rests for two seconds at each end. Click the equalizer or track to open the player right above it, and again to close it. When Spotify closes or has no track, the resting equalizer opens the player. Hide Names changes the status text and tooltip to “Spotify.”

Turn off **Music player** in **[Power Tools Settings](powertools-settings.md) → Features** to remove the status item, close the player and stop listening for playback changes. The current helper can finish. The shortcut and palette entry tell you where to turn it back on. Spotify itself keeps playing and your pins stay saved. On other platforms the panel says **Requires macOS**. Without the package, the status bar leaves the space free.

Click the heart and choose **Open song in Spotify to save** to open the track and save it to **Liked Songs** in Spotify. Opening the song leaves its saved state alone, so repeated clicks cannot remove it. Right-click the heart to also get **Toggle like / unlike**. Selecting that item sends Spotify's shortcut while Herdr keeps focus. It adds an unsaved track or removes a saved one. In the heart's menu, Up and Down choose a row, Enter runs it and Escape closes the menu. The outline stays neutral because Spotify's desktop scripting interface supplies no reliable saved-state indicator. [Spotify's keyboard shortcuts](https://support.spotify.com/us/article/keyboard-shortcuts/)

Spotify Mini uses the local desktop app so it works with Spotify Free. Spotify's Web API provides a separate save action that leaves an already-saved track in Liked Songs. Owning a personal Development Mode app for that API requires Spotify Premium. [Spotify’s save API](https://developer.spotify.com/documentation/web-api/reference/save-library-items) · [Spotify’s development-mode guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide)

### Keyboard controls

The middle column works anywhere in the active Herdr window while Spotify Mini is in the status bar, including when you are typing in a terminal. In a layout without a status item, those keys work while the player is open. When Spotify Mini is switched off, transport keys can show a Herdr command error and send nothing to Spotify. The right column works inside the open player. The pin form keeps ordinary text-editing keys.

| Action | Anywhere in Herdr | In the player |
|---|---|---|
| Open or close the player | Ctrl+Cmd+M | Escape, or a click beside it, closes |
| Play or pause | Ctrl+Cmd+P | Space |
| Previous / next | Ctrl+Cmd+Left / Right | Left / Right |
| Lower / raise volume by 10 points | Ctrl+Cmd+Down / Up | Down / Up |
| Open the song’s Save menu | Ctrl+Cmd+L | L |

Hover over a status button for its configured shortcut. The global bindings live in `keys.json`.

The player shows album art, album name, elapsed time and track length. The speaker, or Up and Down, shows the volume slider in the place of the time. It goes away after three seconds without use. Long titles and artist names scroll independently. The sleeve shows a record while artwork is unavailable. The playback keys apply while browsing the player. Letters, spaces and arrow keys in the pin form edit your text. Escape closes the form first, then the player.

## Pinned playlists

1. In Spotify, use **Share → Copy link to playlist**.
2. In the mini-player, select **+ Pin**, enter a name, paste the link and select **Save pin**. A Spotify playlist URI also works.
3. Click the saved name to open that playlist in Spotify. Use **−** to unpin it. Pinning the same link with another name updates its existing entry.

The list shows three pins and scrolls.

**Search** opens search in the desktop app. **My playlists** takes you to Spotify's playlists view. Saved pins live in `data/spotify-mini/playlists.json` on this Mac. Git ignores that directory. The mod stores the display names and playlist IDs and discards sharing parameters.

The Mac app’s scripting interface provides the current track and playback controls. It exposes no playlist collection, and the tested desktop app exposed no playlist links in its Playlists accessibility view.

Opening the player can download the current album cover from Spotify’s image CDN. The eight newest downloaded covers stay in the ignored `data/spotify-mini/art/` directory.

## Apple Music

Choose **Apple Music** under **[Power Tools Settings](powertools-settings.md) → Features → Music app** to control Apple's Music app in the same place, with the same shortcuts. Spotify is the choice at first. The status bar changes at once, and nothing is sent to the other app.

- The player is the same one, in Music's red.
- A star, as in Music, takes the place of the heart and is filled for a favorite. Clicking it, Ctrl+Cmd+L or L in the player adds or removes the favorite. A radio station has none.
- **Playlists** lists your own playlists and those you added from Apple Music. The list shows three and scrolls. Click one to play it. Music's own smart playlists are left out. While Music is closed, the player keeps the last list it read, so a playlist you renamed or deleted can still show until Music is open again.
- The cover comes from the Music app, not from the network. The eight newest stay in `data/spotify-mini/art/`.

Allow Herdr to control Music when macOS asks. It needs no Accessibility permission.

## macOS permissions

Allow Herdr to control Spotify when macOS asks. The heart menu's **Toggle like / unlike** and the **My playlists** button send keyboard shortcuts and require **System Settings → Privacy & Security → Accessibility**. **My playlists** also needs **Automation → System Events**. Playback, search and opening a pinned playlist use the Spotify app directly. The mod needs no developer app, token or subscription.

[Back to the tour](../README.md#spotify-mini)
