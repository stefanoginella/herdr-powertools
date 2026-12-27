// The music apps the player can control, and the one chosen in Power Tools Settings → Features. One is
// active at a time. The player, its keys and the status row are the same for all: what differs is here,
// in each app's `helper` and in its colors in views.js. Another app needs those three.
//
// `helper`: the script osascript runs. Each answers the same state.
// `like`: "favorite" where the helper reads and changes the song's favorite, which a star shows as in
//   Music, "menu" where the app doesn't tell it and a heart opens a menu.
// `playlists`: "library" where the helper lists and plays them, "pins" where the person pins links.
// `links`: the buttons at the bottom, which open a `uri` in the app, send a `command` or just open it.
export const PLAYERS = {
  spotify: {
    id: "spotify", name: "Spotify", title: "Spotify Mini", bundle: "com.spotify.client", helper: "macos.jxa",
    coverRetry: 60000, like: "menu", playlists: "pins", logo: "mods/spotify-mini/spotify-logo.svg",
    links: [
      { id: "search", tip: "Open search in Spotify", text: "Search", uri: "spotify:search" },
      { id: "playlists", tip: "Open playlists in Spotify", text: "My playlists", command: "playlists" },
    ],
  },
  apple_music: {
    id: "apple_music", name: "Apple Music", title: "Apple Music", bundle: "com.apple.Music", helper: "music.jxa",
    coverRetry: 5000, like: "favorite", playlists: "library",
    links: [{ id: "open-app", tip: "Open Music", text: "Open Music" }],
  },
};

export const chosenPlayer = preferences =>
  preferences?.music_player === "apple_music" ? PLAYERS.apple_music : PLAYERS.spotify;
