// The music apps the player can control, and the one chosen in Power Tools Settings → Features.
// `helper` is the script osascript runs. Both answer the same state, so the views draw either one.
export const PLAYERS = {
  spotify: { id: "spotify", name: "Spotify", title: "Spotify Mini", bundle: "com.spotify.client",
    helper: "macos.jxa", coverRetry: 60000 },
  // `library`: the helper tells whether the song is a favorite, can change that, and lists the playlists.
  apple_music: { id: "apple_music", name: "Apple Music", title: "Apple Music", bundle: "com.apple.Music",
    helper: "music.jxa", coverRetry: 5000, library: true },
};

export const chosenPlayer = preferences =>
  preferences?.music_player === "apple_music" ? PLAYERS.apple_music : PLAYERS.spotify;
